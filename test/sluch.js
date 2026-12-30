// Tryb z mikrofonem na sygnałach syntetycznych: dokładność tonów, fałszywe alarmy, wykrywanie plasteliny. (Prawdziwego stukania tu nie ma.)
const S = require('../silnik/sluch.js'),
  P = require('../silnik/pomiar.js'),
  { PI, exp, sin, abs, log } = Math;
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
ok('rozkład F: P(F>4,10; 2,10)=0,05', abs(S.ogonF(4.1028, 2, 10) - 0.05) < 1e-4, S.ogonF(4.1028, 2, 10).toFixed(5));
{
  const fs = 48000,
    r = P.losowe(5),
    F = [1480.37, 1493.1, 3120.9, 5210.4],
    x = new Float64Array(fs);
  for (let i = 0; i < fs; i++) {
    const t = (i - 4800) / fs;
    x[i] =
      1e-3 * r.n() +
      (t >= 0 ? F.reduce((s, f, k) => s + 0.2 * exp(-(12 + 5 * k) * t) * sin(2 * PI * f * t + k), 0) : 0);
  }
  const T = S.stukniecia(x, fs),
    t = S.tony(x, fs, T[0].i),
    e = F.map((f) => Math.min(...t.map((q) => abs(q.f / f - 1))));
  ok(
    'jedno stuknięcie, para tonów co 13 Hz',
    T.length === 1 && Math.max(...e) < 3e-5,
    'błąd względny ' + e.map((v) => v.toExponential(1)).join(' '),
  );
}
const t0 = Date.now(),
  proba = (z, o1, o2) => {
    const r = P.losowe(z),
      a = S.kubek(r, { ile: 8, ...o1 }),
      b = S.kubek(r, { ile: 8, ...o2 });
    return S.porownaj(S.analizuj(a.x, a.fs).seria, S.analizuj(b.x, b.fs).seria);
  };
const N = +process.argv[2] || 12,
  cz = process.argv[3] || 'wszystko',
  SER = +process.argv[4] || 0,
  ile = (fn) => {
    let k = 0,
      brak = 0;
    for (let i = 0; i < N; i++) {
      const q = fn(i + SER);
      if (q.za_malo) brak++;
      else if (q.zmiana) k++;
    }
    return [k, brak];
  };
if (cz === 'wszystko' || cz === 'zero') {
  const [k, b] = ile((i) => proba(100 + i, {}, {}));
  ok('bez zmian: fałszywe alarmy', k <= 1 && !b, `${k}/${N}, za mało tonów: ${b}`);
}
if (cz === 'wszystko' || cz === 'cieplo') {
  const [k] = ile((i) => proba(300 + i, {}, { dT: 4 }));
  ok('tylko cieplej o 4 °C: fałszywe alarmy', k <= 1, `${k}/${N}`);
}
if (cz === 'wszystko' || cz === 'szum') {
  const [k] = ile((i) => proba(500 + i, { szum: 0.012 }, { szum: 0.012 }));
  ok('głośny pokój, bez zmian', k <= 1, `${k}/${N}`);
}
if (cz === 'wszystko' || cz === 'masa')
  for (const [m, prog] of [
    [0.0003, 0],
    [0.001, 0.9],
    [0.002, 0.95],
  ]) {
    const [k] = ile((i) => proba(700 + i, {}, { masa: m, kat: 0.3 + 0.05 * i, dT: 1.5 }));
    ok(`plastelina ${m * 1000} g na kubku 310 g wykryta`, k >= prog * N, `${k}/${N}`);
  }
{
  const r = P.losowe(9),
    x = Float32Array.from({ length: 96000 }, () => 0.001 * r.n());
  ok(
    'cisza: brak stuknięć i brak wyniku',
    S.analizuj(x, 48000).seria.length === 0,
    S.stukniecia(x, 48000).length + ' stuknięć',
  );
  ok('puste nagranie nie wywraca programu', S.analizuj(new Float32Array(10), 48000).seria.length === 0);
}
console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s');
console.log(bad ? 'BŁĘDY: ' + bad : 'słuch: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
