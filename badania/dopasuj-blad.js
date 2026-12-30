// Błąd modelu z zestawu KALIBRACYJNEGO: skala b, jej rozrzut τ, błąd względny r1 i wspólny r2, osobno dla typu. node dopasuj-blad.js lopatka
const fs = require('fs'),
  O = require('./ocena.js'),
  P = require('../silnik/pomiar.js'),
  W = require('../silnik/wnioski.js'),
  { log, exp, abs, hypot } = Math;
const ob = process.argv[2],
  T = O.tablica(ob),
  D = O.czyt(ob + '-kalibracja'),
  n = T.n,
  typy = [...new Set(T.H.map((h) => h.typ))],
  out = {};
// odległość miejsca w jednostkach siatki
const odl = (u, h) =>
  ob === 'lopatka'
    ? u.typ === 'pekniecie'
      ? abs(u.s - h.s) / 0.02 + (u.brzeg !== h.brzeg) * 99
      : u.typ === 'ubytek'
        ? hypot((u.xi - h.xi) / 0.2, (u.s - h.s) / 0.05, ((u.R - h.R) / 0.005) * 0.5)
        : u.typ === 'luz'
          ? abs(u.strona - h.strona) * 9
          : abs(u.s - h.s) / 0.08 + (u.kat * h.kat < 0) * 99
    : u.typ === 'luz'
      ? (u.filar !== h.filar) * 9
      : abs(u.x - h.x) + (u.strona !== h.strona) * 99 + (u.typ === 'ubytek' ? abs(u.L - h.L) * 0.3 : 0);
for (const t of typy) {
  const pary = [];
  for (const c of D.przypadki.filter((c) => c.u.typ === t)) {
    const L = T.H.map((h, i) => [h, i]).filter((q) => q[0].typ === t),
      dm = Math.min(...L.map((q) => odl(c.u, q[0]))),
      K = L.filter((q) => odl(c.u, q[0]) < dm + 1e-9).sort((a, b) => O.wielkosc(a[0]) - O.wielkosc(b[0])),
      v = O.wielkosc(c.u);
    let k = 0;
    while (k < K.length - 2 && O.wielkosc(K[k + 1][0]) < v) k++;
    const [a, b] = [K[k], K[k + 1]],
      x = Math.max(0, Math.min(1, log(v / O.wielkosc(a[0])) / log(O.wielkosc(b[0]) / O.wielkosc(a[0]))));
    pary.push([
      Array.from({ length: n }, (_, i) => T.mu[a[1] * n + i] * (1 - x) + T.mu[b[1] * n + i] * x),
      Array.from({ length: n }, (_, i) => log(c.chory.f[i] / c.zdrowy.f[i])),
    ]);
  }
  const s0 = ob === 'most' ? 3e-4 : 3e-5,
    nll = (q) => {
      const [b, tau, r1, r2] = q;
      let s = 0;
      for (const [m0, y] of pary) {
        const m = m0.map((v) => v * b),
          rm = m.reduce((a, v) => a + v * v, 0) / n,
          A = new Float64Array(n * n),
          z = new Float64Array(n);
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++)
            A[i * n + j] = tau * tau * m[i] * m[j] + (i === j ? (r1 * m[i]) ** 2 + r2 * r2 * rm + s0 * s0 : 0);
        s -= W.llg(
          W.chol(A, n),
          n,
          Float64Array.from(y, (v, i) => v - m[i]),
          z,
        );
      }
      return s;
    };
  let q = null,
    best = Infinity;
  for (const s of [
    [1, 0.1, 0.15, 0.05],
    [0.88, 0.06, 0.08, 0.03],
    [0.88, 0.12, 0.05, 0.1],
    [1.2, 0.2, 0.3, 0.02],
    [1, 0.05, 0.1, 0.15],
    [0.7, 0.15, 0.2, 0.05],
  ]) {
    let p0 = [...s],
      b0 = nll(p0),
      st = [0.12, 0.5, 0.5, 0.5];
    for (let it = 0; it < 80; it++) {
      let imp = false;
      for (let k = 0; k < 4; k++)
        for (const z of [1, -1]) {
          const p = [...p0];
          p[k] *= exp(z * st[k]);
          if (p[1] < 0.03) p[1] = 0.03;
          if (p[2] < 0.02) p[2] = 0.02;
          if (p[3] < 0.01) p[3] = 0.01;
          const v = nll(p);
          if (v < b0 - 1e-9) {
            b0 = v;
            p0 = p;
            imp = true;
          }
        }
      if (!imp) {
        st = st.map((v) => v / 2);
        if (st[0] < 1e-3) break;
      }
    }
    if (b0 < best) {
      best = b0;
      q = p0;
    }
  }
  // skończona próba: rozrzut skali i błąd lekko w górę
  const inf = 1 + 1 / Math.max(3, pary.length - 2);
  out[t] = {
    b: +q[0].toFixed(4),
    tau: +(q[1] * inf).toFixed(4),
    r1: +(q[2] * inf).toFixed(4),
    r2: +(q[3] * inf).toFixed(4),
    n: pary.length,
  };
}
const F = __dirname + '/../dane/blad.json',
  A = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {};
A[ob] = out;
fs.writeFileSync(F, JSON.stringify(A, null, 1));
console.log(ob, JSON.stringify(out));
