/* Paczka tak, jak dostanie ją ktoś obcy: npm pack → instalacja w pustym katalogu → polecenia i strona.
   Sprawdza też, że strona nie sięga do internetu i że serwer nie wydaje plików spoza niej. */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const K = path.join(__dirname, '..');
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-paczka-'));
const WIN = process.platform === 'win32';
const npm = (arg, cwd) =>
  spawnSync(
    'npm',
    arg.map((a) => (WIN && / /.test(a) ? `"${a}"` : a)),
    {
      cwd,
      shell: WIN, // w Windows npm to plik .cmd
      encoding: 'utf8',
      env: { ...process.env, npm_config_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false' },
    },
  );
const pobierz = (port, adres) =>
  new Promise((g, z) =>
    http
      .get({ port, host: '127.0.0.1', path: adres }, (o) => {
        const b = [];
        o.on('data', (d) => b.push(d)).on('end', () =>
          g({ kod: o.statusCode, typ: o.headers['content-type'], tresc: Buffer.concat(b) }),
        );
      })
      .on('error', z),
  );

(async () => {
  const p = JSON.parse(npm(['pack', '--json', '--pack-destination', D], K).stdout)[0];
  const pliki = p.files.map((f) => f.path);
  ok('waga paczki', p.size < 5e6, `${(p.size / 1e6).toFixed(2)} MB, ${pliki.length} plików`);
  ok('bez danych badawczych, narzędzi i testów', !pliki.some((f) => /^(dane|narzedzia|badania|prawda|test)\//.test(f)));
  ok(
    'licencje w środku',
    ['LICENSE.md', 'LICENCJE.md', 'strona/czcionki/OFL.txt'].every((f) => pliki.includes(f)),
  );
  const cel = path.join(D, 'czysty katalog ze spacją');
  fs.mkdirSync(cel);
  fs.writeFileSync(path.join(cel, 'package.json'), '{"name":"obcy","version":"1.0.0"}');
  const i = npm(['install', path.join(D, p.filename)], cel);
  const bin = path.join(cel, 'node_modules/.bin/stetoskop');
  ok('instalacja', i.status === 0 && fs.existsSync(bin), i.stderr.slice(0, 200));
  // w Windows polecenie jest skryptem .cmd, więc wołamy ten sam plik przez Node
  const POL = WIN ? [process.execPath, path.join(cel, 'node_modules/stetoskop/stetoskop.js')] : [bin];
  const run = (...a) => spawnSync(POL[0], [...POL.slice(1), ...a], { cwd: cel, encoding: 'utf8' });
  ok('wersja', run('--version').stdout.trim() === require('../package.json').version);
  ok('nieznane polecenie: kod 1', run('monitro').status === 1);
  ok('literówka w opcji: kod 1', run('monitor', 'a.csv', '--zdrowe', '2024').status === 1);

  const m = (n) => path.join(K, 'dane/modele', n);
  const q = run('model', m('plyta-hex20.inp'), m('plyta-hex20.frd'));
  ok('polecenie model działa z paczki', q.status === 0 && /Zgodność plików/.test(q.stdout), q.stderr);
  const pr = run('pudelko', 'proba', '--dni', '70', '--uszkodzenie', '999');
  ok('próba pudełka działa z paczki', pr.status === 0 && /bez alarmu/.test(pr.stdout), pr.stderr);
  ok(
    'sterownik czujnika i instalator w paczce',
    pliki.includes('pudelko/czujnik_adxl355.py') && pliki.includes('pudelko/instalacja.sh'),
  );
  const s = spawn(POL[0], [...POL.slice(1), 'otworz', '--port', '18793', '--bez-przegladarki'], { cwd: cel });
  const port = await new Promise((g, z) => {
    let t = '';
    s.stdout.on('data', (d) => {
      t += d;
      const m = /localhost:(\d+)/.exec(t);
      if (m) g(+m[1]);
    });
    s.on('exit', () => z(Error('serwer padł')));
    setTimeout(() => z(Error('serwer milczy')), 8000).unref();
  });
  const html = (await pobierz(port, '/')).tresc.toString();
  const zasoby = [...html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css|json))"/g)].map((m) => m[1]);
  const css = (await pobierz(port, '/strona/czcionki/czcionki.css')).tresc.toString();
  zasoby.push(...[...css.matchAll(/url\(([^)]+)\)/g)].map((m) => 'strona/czcionki/' + m[1]));
  zasoby.push(
    ...pliki.filter((f) => /^strona\/dane\//.test(f)),
    ...pliki.filter((f) => /^silnik\//.test(f)),
    'strona/robotnik.js',
  );
  const R = await Promise.all(zasoby.map((z) => pobierz(port, '/' + z)));
  ok(
    'wszystkie pliki strony są w paczce',
    R.every((r) => r.kod === 200),
    `${R.length} plików`,
  );
  const zewn = zasoby
    .map((z, k) => [
      z,
      /\.(js|css)$/.test(z) && /(?:fetch|importScripts|url|@import)\s*\(?\s*['"]?https?:/.test(R[k].tresc),
    ])
    .filter((q) => q[1]);
  ok('strona nie sięga do internetu', !zewn.length && !/<(?:link|script|img)[^>]+https?:/.test(html), zewn.join());
  const zle = [
    '/../package.json',
    '/%2e%2e/package.json',
    '/strona/../../package.json',
    '/package.json',
    '/stetoskop.js',
    '/strona/%2e%2e/%2e%2e/%2e%2e/etc/hosts',
    '/strona',
    '/%00',
    '/%zz',
  ];
  const Z = await Promise.all(zle.map((z) => pobierz(port, z)));
  ok(
    'serwer nie wydaje plików spoza strony',
    Z.every((r) => r.kod === 404),
    Z.map((r) => r.kod).join(' '),
  );
  const s2 = spawn(POL[0], [...POL.slice(1), 'otworz', '--port', String(port), '--bez-przegladarki'], { cwd: cel });
  const drugi = await new Promise((g) => s2.stdout.on('data', (d) => g(/localhost:(\d+)/.exec(d)?.[1])));
  ok('zajęty port: bierze następny', +drugi === port + 1, drugi);
  s.removeAllListeners('exit');
  // Windows nie skasuje katalogu, dopóki żyje proces, który w nim działał
  await Promise.all([s, s2].map((q) => new Promise((g) => (q.on('exit', g), q.kill()))));
  fs.rmSync(D, { recursive: true, maxRetries: 10, retryDelay: 200 });
  console.log(bad ? 'BŁĘDY: ' + bad : 'paczka: wszystko w porządku');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.error('ŹLE', e);
  process.exit(1);
});
