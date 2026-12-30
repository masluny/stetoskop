// Wiersz poleceń: zdrowa seria, seria ze zmianą, błędne dane
const { spawnSync } = require('child_process'),
  fs = require('fs'),
  os = require('os'),
  path = require('path'),
  P = require('../silnik/pomiar.js');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-')),
  run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '../stetoskop.js'), ...a], { encoding: 'utf8' }),
  plik = (n, zmiana) => {
    const r = P.losowe(4),
      L = ['data;temperatura;f1;f2;f3'];
    for (let h = 0; h < 160 * 24; h += 3) {
      const T = 10 + 8 * Math.sin(h / 900) + 3 * Math.sin((h / 24) * 6.283) + r.n();
      L.push(
        [
          new Date(Date.UTC(2024, 0, 1, h)).toISOString().slice(0, 16).replace('T', ' '),
          T.toFixed(1).replace('.', ','),
          ...[2, 3.3, 5.1].map((f) =>
            (f * Math.exp(-0.0005 * T + 0.001 * r.n() + (h > 110 * 24 ? zmiana : 0))).toFixed(5).replace('.', ','),
          ),
        ].join(';'),
      );
    }
    fs.writeFileSync(path.join(D, n), L.join('\n'));
    return path.join(D, n);
  };
let q = run('monitor', plik('a.csv', 0), '--zdrowe-do', '2024-03-10');
ok('zdrowa: kod 0', q.status === 0 && /Bez trwałej zmiany/.test(q.stdout), q.stdout.split('\n')[1]);
q = run('monitor', plik('b.csv', -0.005), '--zdrowe-do', '2024-03-10');
ok(
  'zmiana −0,5% od 20 kwietnia: kod 2 i data',
  q.status === 2 && /2024-04-(19|20|21)/.test(q.stdout),
  q.stdout.split('\n')[2],
);
q = run('monitor', path.join(D, 'b.csv'), '--zdrowe-do', '2024-03-10', '--json');
ok('JSON do odczytu', JSON.parse(q.stdout).trwaly > 0);
q = run('monitor', path.join(D, 'b.csv'));
ok('brak --zdrowe-do: kod 1 i podpowiedź', q.status === 1 && /zdrowe-do/.test(q.stderr));
q = run('monitor', path.join(D, 'nie-ma.csv'), '--zdrowe-do', '2024-01-01');
ok('brak pliku: kod 1', q.status === 1);
q = run();
ok('pomoc', q.status === 0 && /stetoskop monitor/.test(q.stdout));
fs.rmSync(D, { recursive: true });
console.log(bad ? 'BŁĘDY: ' + bad : 'cli: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
