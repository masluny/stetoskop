// Dobiera stałe podatności rysy w dźwigarze wyłącznie na zestawie KALIBRACYJNYM mostu (nigdy na testowym)
const P = require('../silnik/pomiar.js'),
  H = require('../silnik/hipotezy.js'),
  Md = require('../silnik/model.js'),
  fs = require('fs'),
  { log, exp, sqrt } = Math;
const D = JSON.parse(fs.readFileSync(__dirname + '/../dane/most-kalibracja.json')),
  M = P.modele('most', { nn: [10, 21, 10] }),
  n = 8,
  d = P.dopasuj(M, D);
P.dostroj(M, D.przypadki[0].zdrowy.f, d.perm);
const s0 = [...M.lam].sort((a, b) => a - b),
  C = D.przypadki
    .filter((c) => c.u.typ === 'pekniecie')
    .map((c) => ({ u: c.u, y: Array.from({ length: n }, (_, i) => log(c.chory.f[i] / c.zdrowy.f[i])) }));
const bl = () => {
  const out = C.map((c) => {
    const w = Md.widmo(M, H.zmiana(M, c.u));
    let e = 0,
      p = 0,
      m2 = 0,
      mp = 0;
    c.y.forEach((y, i) => {
      const m = 0.5 * log(w[i] / s0[i]);
      e += (m - y) ** 2;
      p += y * y;
      m2 += m * m;
      mp += m * y;
    });
    return [e / (p + n * 3e-4 ** 2), mp / sqrt(p * m2), mp / p, c];
  });
  return out;
};
const J = () => bl().reduce((s, q) => s + Math.min(1.5, sqrt(q[0])), 0) / C.length,
  N = Md.NAS,
  st = { al: 0.15, l: 0.15, l1: 0.5, m: 0.2, m1: 0.5, t1: 0.3, t2: 0.3, p: 0.3, v: 0.2 };
let best = J(),
  t0 = Date.now();
console.log('start', best.toFixed(3));
while (Date.now() - t0 < 55000) {
  let im = false;
  for (const k in st)
    for (const z of [1, -1]) {
      const o = N[k];
      N[k] = o * exp(z * st[k]);
      const v = J();
      if (v < best - 1e-4) {
        best = v;
        im = true;
      } else N[k] = o;
    }
  if (!im) {
    for (const k in st) st[k] /= 2;
    if (st.al < 0.03) break;
  }
}
console.log(
  'koniec',
  best.toFixed(3),
  JSON.stringify(N, (k, v) => (typeof v === 'number' ? +v.toPrecision(3) : v)),
);
const o = bl().sort((a, b) => a[1] - b[1]);
const q = (k, f) => o.map((x) => x[k]).sort((a, b) => a - b)[Math.floor(f * (o.length - 1))];
console.log(
  'cos 10/50%',
  q(1, 0.1).toFixed(3),
  q(1, 0.5).toFixed(3),
  'skala',
  [0.1, 0.5, 0.9].map((f) => q(2, f).toFixed(2)).join(' '),
);
o.slice(0, 5).forEach((x) => console.log(x[1].toFixed(3), x[2].toFixed(2), JSON.stringify(x[3].u)));
