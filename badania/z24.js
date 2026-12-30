// Prawdziwe pomiary mostu Z24 przez ten sam model i to samo wnioskowanie. Nic nie jest dostrajane do stanów uszkodzonych.
const P = require('../silnik/pomiar.js'),
  Md = require('../silnik/model.js'),
  H = require('../silnik/hipotezy.js'),
  W = require('../silnik/wnioski.js'),
  fs = require('fs'),
  { log, abs, sqrt } = Math;
const R = JSON.parse(fs.readFileSync(__dirname + '/../dane/pomiary-rzeczywiste.json')).z24,
  BL = JSON.parse(fs.readFileSync(__dirname + '/../dane/blad.json')).most,
  D = JSON.parse(fs.readFileSync(__dirname + '/../dane/most-kalibracja.json'));
const M = P.modele('most'),
  d = P.dopasuj(M, D),
  KOL = [0, 1, 2, 3, 5, 6],
  n = 6; // tony 1-6 z Z24; piąty mod modelu (boczny 11,9 Hz) nie był raportowany
const f0 = Array.from({ length: 8 }, (_, i) => D.przypadki[0].zdrowy.f[i]);
KOL.forEach((k, i) => (f0[k] = R.f['02'][i]));
P.dostroj(M, f0, d.perm);
const Hs = [];
for (const szer of [0, 4, 8, 12])
  for (let x = 1; x <= 57; x += 1)
    for (const a of H.geo(0.08, 0.6, 9)) Hs.push({ typ: 'pekniecie', x, strona: 0, a, szer });
for (const x of H.lin(3, 55, 27))
  for (const L of [4, 8]) for (const q of H.geo(0.08, 0.65, 6)) Hs.push({ typ: 'ubytek', x, L, strona: 0, d: q });
for (const filar of [0, 1]) for (const q of H.geo(0.06, 0.9, 12)) Hs.push({ typ: 'luz', filar, q });
const s0 = [...M.lam].sort((a, b) => a - b),
  mu = new Float32Array(Hs.length * n),
  mody = d.perm;
Hs.forEach((h, i) => {
  // śledzenie modów po kształcie: kolejność tonów w Z24 podana jest kształtem
  const { d: w, V } = Md.widmo(M, H.zmiana(M, h), true);
  KOL.forEach((k, j) => {
    const m = mody[k];
    let b = 0,
      bv = 0;
    for (let r = 0; r < 14; r++) {
      const v = abs(V[r * M.nm + m]) * sqrt(M.lam[m] / w[r]);
      if (v > bv) {
        bv = v;
        b = r;
      }
    }
    mu[i * n + j] = 0.5 * log(w[b] / M.lam[m]);
  });
});
const T = { n, H: Hs, mu },
  sig = 0.005,
  wsp = 0.008,
  C = Float64Array.from({ length: 36 }, (_, q) => (q % 7 === 0 ? sig * sig : 0) + wsp * wsp);
console.log(
  'szum pomiaru 0,5% na ton (rozrzut między metodami identyfikacji wg źródła 0,04 Hz), wspólna temperatura ±0,8%\n',
);
const wyn = {};
for (const e in R.f) {
  if (e === '02') continue;
  const y = Float64Array.from(R.f[e], (v, i) => log(v / R.f['02'][i])),
    p = W.posterior('most', T, { y, C, n }, BL),
    m = new Float64Array(58);
  Hs.forEach((h, i) => {
    if (h.typ === 'pekniecie') m[h.x] += p.w[i];
  });
  const s = m.reduce((a, b) => a + b, 0) || 1,
    ob = [
      ...W.obszar(
        m.map((v) => v / s),
        0.8,
      ),
    ].sort((a, b) => a - b),
    pas = [];
  ob.forEach((x) => {
    const q = pas[pas.length - 1];
    q && x - q[1] <= 1 ? (q[1] = x) : pas.push([x, x]);
  });
  let b = 0;
  p.w.forEach((v, i) => {
    if (v > p.w[b]) b = i;
  });
  wyn[e] = { lB: p.lB, p: p.p, typy: p.typy, mapa: [...m].map((v) => +v.toFixed(4)), najl: Hs[b] };
  console.log(
    e,
    R.etap[e].padEnd(36),
    'Δf%',
    [...y].map((v) => (v * 100).toFixed(1).padStart(5)).join(' '),
    '| P(uszk.)',
    p.p.toFixed(3),
    '| ' +
      Object.entries(p.typy)
        .map(([k, v]) => k + ' ' + (100 * v).toFixed(0) + '%')
        .join(', '),
    p.p > 0.5 && p.typy.pekniecie > 0.3 ? '| rysy 80%: x=' + pas.map((q) => q.join('–')).join(', ') + ' m' : '',
  );
}
fs.writeFileSync(__dirname + '/../dane/wynik-z24.json', JSON.stringify(wyn));
