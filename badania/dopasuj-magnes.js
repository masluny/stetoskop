/* Błąd modelu dla ciężarka: jak dobrze program przewiduje, o ile uszkodzenie zmieni wpływ ciężarka na tony.
   node dopasuj-magnes.js bryla|blacha|belka [zapisz]. Potrzebuje par z: node ocena-magnes.js kal-magnes <część> pary */
const fs = require('fs');
const S = require('./obce.js');
const W = require('../silnik/wnioski.js');
const { exp } = Math;
const n = S.ile;
const blad = S.czyt('blad-obcy');
const ROD = S.RODZINY[process.argv[2] || 'bryla'];
const PAR = ROD.kal.flatMap((c) => {
  const f = `${require('os').tmpdir()}/pary-magnes-${c}.json`;
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).map((p) => ({ ...p, c })) : [];
});
const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
for (const c of ROD.kal)
  for (const t of ['pekniecie', 'ubytek'])
    for (const k of [0, 1]) {
      const L = PAR.filter((p) => p.typ === t && p.c === c).filter((_, i) => i % 2 === k);
      if (!L.length) continue;
      const st = L.map((p) => {
        const mm = p.D.reduce((s, v) => s + v * v, 0),
          my = p.D.reduce((s, v, i) => s + v * p.y[i], 0),
          yy = p.y.reduce((s, v) => s + v * v, 0);
        return [
          my / mm,
          my / Math.sqrt(mm * yy),
          Math.sqrt(yy / n),
          Math.sqrt(p.P.reduce((s, v, i) => s + (i % (n + 1) ? 0 : v), 0) / n),
        ];
      });
      console.log(c, t, 'punkt', k, L.length, 'skala', med(st.map((s) => s[0])).toFixed(2), 'korelacja', med(st.map((s) => s[1])).toFixed(2), 'zmiana', med(st.map((s) => s[2])).toExponential(1), 'błąd przyklejenia', med(st.map((s) => s[3])).toExponential(1)); // prettier-ignore
    }
console.log(
  'spadek od ciężarka, model kontra prawda: mediana |różnicy| log',
  med(PAR.flatMap((p) => p.r.map(Math.abs))).toExponential(1),
);
/* Zmiana wpływu ciężarka: y = b·D·(1 ± τ) ± w1·|b·D| na każdym tonie ± w2 wspólnie ± przyklejenie */
/* Pary, w których sam ton zmienił się o ponad 3%, pomijamy: to duże uszkodzenia, poza zakresem opisu liniowego */
const MALE = PAR.filter((p) => Math.max(...p.y0.map(Math.abs)) < 0.03);
const nll = ([b, tau, w1, w2]) => {
  const L = MALE.map((p) => {
    const D = p.D.map((v) => v * b),
      q = D.reduce((s, v) => s + v * v, 0) / n;
    const A = Float64Array.from(p.P);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i * n + j] += tau ** 2 * D[i] * D[j];
      A[i * n + i] += (w1 * D[i]) ** 2 + w2 ** 2 * q + 1e-10;
    }
    for (const [i, j] of p.pary) {
      const v = (0.3 * (p.m0[i] - p.m0[j])) ** 2; // MIESZANIE z magnes.js
      A[i * n + i] += v;
      A[j * n + j] += v;
    }
    return -W.llg(
      W.chol(A, n),
      n,
      Float64Array.from(p.y, (v, i) => v - D[i]),
      new Float64Array(n),
    );
  }).sort((a, b) => a - b);
  return L.slice(0, Math.ceil(0.94 * L.length)).reduce((a, b) => a + b, 0);
};
let p = [1, 0.4, 0.5, 0.15],
  v = nll(p),
  st = 0.5;
while (st > 1e-3) {
  let l = false;
  for (const k of [0, 1, 2, 3])
    for (const z of [1, -1]) {
      const r = [...p];
      r[k] = Math.max(1e-3, r[k] * exp(z * st));
      const w = nll(r);
      if (w < v) ((p = r), (v = w), (l = true));
    }
  if (!l) st /= 2;
}
const wyn = Object.fromEntries(['b', 'tau', 'w1', 'w2'].map((k, i) => [k, +p[i].toFixed(4)]));
console.log(MALE.length + ' z ' + PAR.length + ' par', JSON.stringify(wyn));
if (process.argv[3] === 'zapisz') {
  blad['magnes' + ROD.p] = wyn;
  fs.writeFileSync(S.K + '/dane/blad-obcy.json', JSON.stringify(blad, null, 1));
}
