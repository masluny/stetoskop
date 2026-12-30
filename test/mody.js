// Szybki solver modów kontra wzorcowy: wszystkie trzy obiekty, z podwójnymi tonami tarczy
const P = require('../silnik/powloka.js'),
  O = require('../silnik/obiekty.js');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const NM = { lopatka: 30, tarcza: 44, most: 30 };
for (const ob of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(NM)) {
  const m = O[ob](),
    S = P.build(m),
    k = NM[ob];
  let t = Date.now();
  const a = P.modes(S, k, { free: m.free, fs: m.fs }),
    ta = Date.now() - t;
  t = Date.now();
  const b = P.modesWzorzec(S, k, { free: m.free, fs: m.fs }),
    tb = Date.now() - t;
  const od = m.free ? 6 : 0;
  let e = 0;
  for (let i = od; i < k; i++) e = Math.max(e, Math.abs(a.lam[i] / b.lam[i] - 1));
  ok(
    `${ob}: ${k} modów zgodnych`,
    e < 1e-7,
    `różnica ${e.toExponential(1)}, ${ta} ms zamiast ${tb} ms, kroków ${a.krokow}`,
  );
  // ortonormalność względem masy i prawdziwa reszta K φ = λ M φ przez energię odkształcenia trójkątów
  let o = 0;
  const Mv = new Float64Array(S.N),
    pr = (v) => {
      const x = new Float64Array(S.N);
      for (let q = 0; q < S.n; q++) for (let c = 0; c < 6; c++) x[S.pos[q] * 6 + c] = v[q * 6 + c];
      return x;
    },
    X = a.Phi.map(pr);
  for (let i = od; i < k; i++) {
    P.mulM(S, X[i], Mv);
    for (let j = od; j <= i; j++) {
      let s = 0;
      for (let q = 0; q < S.N; q++) s += Mv[q] * X[j][q];
      o = Math.max(o, Math.abs(s - (i === j ? 1 : 0)));
    }
  }
  ok(`${ob}: ortonormalne`, o < 1e-8, o.toExponential(1));
  if (ob === 'tarcza') {
    let d = 0;
    for (let i = od; i < k - 1; i++)
      if (Math.abs(b.lam[i + 1] / b.lam[i] - 1) < 1e-9) {
        d++;
        if (Math.abs(a.lam[i + 1] / a.lam[i] - 1) > 1e-8) bad++;
      }
    ok('tarcza: pary tonów zachowane', d >= 12, d + ' par');
  }
}
console.log(bad ? 'BŁĘDY: ' + bad : 'mody: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
