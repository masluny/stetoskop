/* Od nagrań stukania do wskazanego miejsca: syntetyczne stuknięcia w płaskownik o tonach z solvera bryłowego, zapisane do plików
   dźwiękowych w różnych formatach, przez polecenia „nagrania” i „model”. Prawdziwych nagrań tu nie ma: patrz docs/PROBA.md. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const N = require('../silnik/nagrania.js');
const Pl = require('../silnik/plaskownik.js');
const B = require('../silnik/bryly.js');
const P = require('../silnik/pomiar.js');
const St = require('./stuki.js');
const K = path.join(__dirname, '..');
const { abs, max } = Math;
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const blad = (n, f, w) => {
  let e = null;
  try {
    f();
  } catch (q) {
    e = q.message;
  }
  ok(n, e !== null && w.test(e), e && e.slice(0, 120));
};
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

// ───────── nazwy i formaty ─────────
const q = N.zNazwy('nagrania/zdrowy 3 20,5C w116+298.m4a');
ok('nazwa: stan, temperatura, ciężarki', q.stan === 'zdrowy' && q.T === 20.5 && q.ciezarek === '116+298');
ok(
  'nazwa: podkreślenia, mróz, bez ciężarków',
  JSON.stringify(N.zNazwy('teraz_1_-3.5C.wav')) === '{"stan":"teraz","T":-3.5,"ciezarek":""}',
);
ok('nazwa: bez temperatury', N.zNazwy('zdrowy4.wav').T === null);
blad('nazwa: nie wiadomo jaki stan', () => N.zNazwy('nagranie 1.wav'), /zdrowy/);
{
  const x = Float32Array.from({ length: 4800 }, (_, i) => 0.5 * Math.sin(i / 7));
  for (const [bit, kan, e] of [
    [8, 1, 0.01],
    [16, 2, 1e-4],
    [24, 1, 1e-6],
    [32, 2, 1e-7],
  ]) {
    // prettier-ignore
    const w = N.wav(ab(St.wav({ x, fs: 44100 }, bit, kan)));
    ok(
      `WAV ${bit} bitów, kanałów ${kan}`,
      w.fs === 44100 && w.x.length === 4800 && w.x.every((v, i) => abs(v - x[i]) < e),
    );
  }
  ok('to nie WAV', N.wav(ab(Buffer.from('ID3 nie wav '.repeat(10)))) === null);
  blad('WAV bez danych', () => N.wav(ab(St.wav({ x, fs: 44100 }).subarray(0, 36).toString('latin1').padEnd(60, '\0').split('').reduce((b, c, i) => (b.writeUInt8(c.charCodeAt(0), i), b), Buffer.alloc(60)))), /brak danych/); // prettier-ignore
}

// ───────── przypisanie tonów ─────────
{
  const cel = [100, 200, 300, 400, 500];
  const G = [50, 101, 202, 250, 404, 505].map((f, i) => ({ f, A: i === 0 || i === 3 ? 0.01 : 1, staly: true }));
  ok(
    'tony: brzęczenie i ton obcy pominięte, brakujący zostaje pusty',
    N.przypisz(cel, G, { sd: 0.02 }).join() === '1,2,-1,4,5',
  );
  const D = [98, 200, 295, 400, 499].map((f) => ({ f, A: 1, staly: true }));
  ok(
    'tony po uszkodzeniu: spadek do 3% dozwolony',
    N.przypisz(cel, D, { sd: 0.004, dol: 0.03 }).join() === '0,1,2,3,4',
  );
}

// ───────── cała droga ─────────
const z = Pl.zrob('300x30x5:stal');
const M = B.przygotuj(z.model, z.drgania),
  ksz = St.ksztalty(M);
const prawda = JSON.parse(fs.readFileSync(path.join(K, 'dane/plaskownik-prawda.json'), 'utf8'));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-nagrania-'));
const run = (...a) => spawnSync(process.execPath, [path.join(K, 'stetoskop.js'), ...a], { encoding: 'utf8', cwd: D });
const c = prawda[1]; // 4 mm od wąskiego boku, 95 mm od końca
const r = P.losowe(7);
const kat = path.join(D, 'nagrania');
fs.mkdirSync(kat);
const MOD = ['--model', 'plaskownik:300x30x5:stal'];
const mac = spawnSync('afconvert', ['-h']).error === undefined;
const zapisz = (n, f, T, bit = 16) => {
  const x = St.nagranie(r, f.slice(0, 14), ksz, { dT: T - 20, fs: bit === 24 ? 44100 : 48000 });
  fs.writeFileSync(path.join(kat, n), St.wav(x, bit));
  if (mac && n.startsWith('teraz 2')) {
    // jedno nagranie w M4A, jak z dyktafonu w telefonie
    const m = path.join(kat, n.replace('.wav', '.m4a'));
    const p = spawnSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '128000', path.join(kat, n), m]);
    if (p.status === 0) fs.rmSync(path.join(kat, n));
  }
};
[19.6, 20.1, 20.4, 19.9].forEach((T, i) =>
  zapisz(`zdrowy ${i + 1} ${String(T).replace('.', ',')}C.wav`, c.zdrowy, T, i === 2 ? 24 : 16),
);
[22.1, 21.8, 22.4].forEach((T, i) => zapisz(`teraz ${i + 1} ${String(T).replace('.', ',')}C.wav`, c.uszkodzony, T));
fs.writeFileSync(path.join(kat, 'notatki.txt'), 'to nie nagranie');
let p = run('nagrania', 'nagrania', ...MOD, '--zapisz', 'tony.csv');
ok(
  'polecenie nagrania: kod 0' + (mac ? ', z plikiem M4A' : ''),
  p.status === 0,
  p.stderr.split('\n').slice(-3).join(' '),
);
const L = fs.readFileSync(path.join(D, 'tony.csv'), 'utf8').trim().split('\n').map((l) => l.split(';')); // prettier-ignore
ok(
  'tabela: 4 sesje zdrowe, 3 bieżące, co najmniej 8 tonów',
  L.length === 8 && L[0].length >= 10 && L.filter((l) => l[0] === 'teraz').length === 3,
);
{
  // tony z nagrań kontra te, które włożono, po odjęciu temperatury
  const e = L.slice(1).flatMap((l) => {
    const f = l[0] === 'zdrowy' ? c.zdrowy : c.uszkodzony;
    const T = Number(l[1].replace(',', '.'));
    return l
      .slice(2)
      .map((v, i) =>
        v ? abs(Number(v.replace(',', '.')) / f[+L[0][i + 2].split(' ')[1] - 1] / (1 - 2.5e-4 * (T - 20)) - 1) : 0,
      );
  });
  ok('tony z nagrań dokładne do 0,02%', max(...e) < 2e-4, (100 * max(...e)).toFixed(4) + '%');
}
p = run('model', MOD[1], '--pomiary', 'tony.csv', '--blad', '0,01', '--json');
{
  const w = JSON.parse(p.stdout);
  // bez ciężarków oba końce i oba boki brzmią tak samo: liczy się położenie wzdłuż płaskownika z dokładnością do odbicia
  const odl = w.plamy.slice(0, 3).map((q2) => Math.min(abs(q2.p[0] - 95), abs(300 - q2.p[0] - 95)));
  ok(
    'nacięcie 4 mm znalezione z nagrań: każda z trzech plam na właściwej długości',
    p.status === 2 && w.rodzaj === 'pekniecie' && max(...odl) < 8,
    `${odl.map((v) => v.toFixed(1)).join(', ')} mm od prawdy`,
  );
  ok('nacięcie 4 mm: długość w podanym przedziale', w.wielkosc.od < 4.4 && w.wielkosc.doo > 3.6, w.wielkoscOpis);
}
{
  // próba zerowa: ta sama sztuka nagrana drugi raz, o 3 °C cieplej, ma nie dać alarmu
  const zero = path.join(D, 'zero');
  fs.mkdirSync(zero);
  for (const f of fs.readdirSync(kat))
    if (f.startsWith('zdrowy')) fs.copyFileSync(path.join(kat, f), path.join(zero, f));
  [22.9, 23.2, 23.0].forEach((T, i) =>
    fs.writeFileSync(
      path.join(zero, `teraz ${i + 1} ${String(T).replace('.', ',')}C.wav`),
      St.wav(St.nagranie(r, c.zdrowy.slice(0, 14), ksz, { dT: T - 20 })),
    ),
  );
  const a = run('nagrania', 'zero', ...MOD, '--zapisz', 'zero.csv');
  p = run('model', MOD[1], '--pomiary', 'zero.csv', '--blad', '0,02');
  ok(
    'próba zerowa: bez alarmu',
    a.status === 0 && p.status === 0 && /Bez uszkodzenia/.test(p.stdout),
    p.stdout.split('\n').find((l) => /uszkodz/.test(l)),
  );
}
// ───────── złe nagrania ─────────
const pusty = path.join(D, 'pusty');
fs.mkdirSync(pusty);
ok('pusty katalog: kod 1', run('nagrania', 'pusty', ...MOD).status === 1);
fs.writeFileSync(path.join(pusty, 'zdrowy 1.wav'), St.wav(St.nagranie(r, c.zdrowy.slice(0, 14), ksz, { ile: 2 })));
p = run('nagrania', 'pusty', ...MOD);
ok('za mało stuknięć: powiedziane wprost', p.status === 1 && /tylko 2 stuk/.test(p.stderr), p.stderr.trim());
fs.writeFileSync(path.join(pusty, 'zdrowy 1.wav'), 'to nie dźwięk');
p = run('nagrania', 'pusty', ...MOD);
ok('uszkodzony plik: kod 1', p.status === 1 && /Nie umiem odczytać/.test(p.stderr), p.stderr.trim());
{
  // inna część: tony nie pasują do modelu
  fs.writeFileSync(
    path.join(pusty, 'zdrowy 1.wav'),
    St.wav(St.nagranie(r, [410, 977, 1333, 2051, 2990, 4120], () => 0.7)),
  );
  p = run('nagrania', 'pusty', ...MOD);
  ok('nagranie innej części: kod 1', p.status === 1 && /tonów modelu/.test(p.stderr), p.stderr.trim().slice(0, 110));
}
p = run('nagrania', 'nagrania');
ok('brak modelu: podpowiedź', p.status === 1 && /--model/.test(p.stderr));
fs.rmSync(D, { recursive: true });
console.log(bad ? 'BŁĘDY: ' + bad : 'nagrania: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
