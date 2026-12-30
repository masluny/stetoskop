/* Belka swobodna z pęknięciem: analityczne mody Eulera–Bernoulliego + podatność szczeliny. Do sprawdzenia na prawdziwych pomiarach. */
const Belka = (() => {
  const Md = typeof Model !== 'undefined' ? Model : require('../silnik/model.js'),
    W = typeof Wnioski !== 'undefined' ? Wnioski : require('../silnik/wnioski.js'),
    { PI, log, exp, cos, sin, cosh, sinh } = Math;
  const bL = (k) => {
      let x = ((2 * k + 3) * PI) / 2;
      for (let i = 0; i < 30; i++) x -= (cos(x) * cosh(x) - 1) / (cos(x) * sinh(x) - sin(x) * cosh(x));
      return x;
    },
    B = Array.from({ length: 12 }, (_, k) => bL(k));
  const mom = (k, s) => {
    const b = B[k],
      g = (cosh(b) - cos(b)) / (sinh(b) - sin(b)),
      x = b * s; // stabilnie dla dużych b
    return (exp(x) * (1 - g) + exp(-x) * (1 + g)) / 2 - cos(x) + g * sin(x);
  }; // φ''/β², ∫(…)²ds = 1
  // C: podatność obrotowa · EI/L; zwraca log(f/f0) dla n tonów
  function skutek(s, c, n) {
    const N = 12,
      m = Array.from({ length: N }, (_, k) => mom(k, s));
    const M = { nm: N, lam: Float64Array.from(B, (b) => b ** 4), m: { free: false } },
      S = Float64Array.from(m, (v, k) => v * B[k] ** 2),
      g = m.reduce((a, v) => a + v * v, 0),
      A = new Float64Array(N * N),
      q = c / (1 + c * g);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) A[i * N + j] = (i === j ? B[i] ** 4 : 0) - q * S[i] * S[j];
    const e = Md.Pw.eigSym(A, N);
    return Array.from({ length: n }, (_, i) => 0.5 * log(e.d[i] / B[i] ** 4));
  }
  // podatność nacięcia od dołu (Dimarogonas) i z boku (płyta zginana)
  const FI = (a) =>
    0.6272 * a ** 2 -
    1.04533 * a ** 3 +
    4.5948 * a ** 4 -
    9.9736 * a ** 5 +
    20.2948 * a ** 6 -
    33.0351 * a ** 7 +
    47.1063 * a ** 8 -
    40.7556 * a ** 9 +
    19.6 * a ** 10;
  const cDol = (a, h, L, nu = 0.3) => 6 * PI * (1 - nu * nu) * (h / L) * FI(a / h),
    cBok = (a, t, b, L, nu = 0.3) => ((Md.podatnosc(a, t, 1, nu, true, b)[2] / (b * b)) * ((b * t ** 3) / 12)) / L;
  function wnioskuj(y, model, { sig = 1e-3, wsp = 1e-3, r1 = 0.15, tau = 0.2, amax } = {}) {
    const n = y.length,
      X = Array.from({ length: 99 }, (_, i) => (i + 1) / 100),
      A = Array.from({ length: 40 }, (_, i) => amax * 0.03 ** (1 - i / 39)),
      C0 = Float64Array.from({ length: n * n }, (_, q) => (q % (n + 1) === 0 ? sig * sig : 0) + wsp * wsp),
      z = new Float64Array(n),
      l0 = W.llg(W.chol(C0, n), n, Float64Array.from(y), z),
      ll = [];
    let mx = -1e9;
    for (const s of X)
      for (const a of A) {
        const m = skutek(s, model(a), n),
          K = Float64Array.from(C0);
        let q = 0;
        m.forEach((v) => (q += (v * v) / n));
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) K[i * n + j] += tau * tau * m[i] * m[j];
          K[i * n + i] += (r1 * m[i]) ** 2 + 1e-3 * q;
        }
        const l = W.llg(
          W.chol(K, n),
          n,
          Float64Array.from(y, (v, i) => v - m[i]),
          z,
        );
        ll.push([s, a, l]);
        mx = Math.max(mx, l);
      }
    let s = 0;
    ll.forEach((q) => (s += q[2] = exp(q[2] - mx)));
    const ps = X.map(() => 0),
      pa = A.map(() => 0);
    ll.forEach((q, i) => {
      ps[(i / A.length) | 0] += q[2] / s;
      pa[i % A.length] += q[2] / s;
    });
    return { lB: mx + log(s / ll.length) - l0, X, ps, A, pa };
  }
  return { skutek, cDol, cBok, wnioskuj, B, mom };
})();
if (typeof module !== 'undefined') module.exports = Belka;
if (typeof module !== 'undefined')
  module.exports.rzeczywiste = () => {
    // cztery zmierzone belki z literatury
    const R = JSON.parse(require('fs').readFileSync(__dirname + '/../dane/pomiary-rzeczywiste.json')),
      B = Belka,
      kw = (X, p, q) => {
        let c = 0;
        for (let i = 0; i < X.length; i++) if ((c += p[i]) >= q) return X[i];
        return X[X.length - 1];
      },
      out = [];
    const licz = (nazwa, r, L, prawda) => {
      const pol = r.X.map((x, i) => (x <= 0.5 ? r.ps[i] + (x < 0.5 ? r.ps[r.X.length - 1 - i] : 0) : 0)),
        top = pol.indexOf(Math.max(...pol));
      out.push({
        nazwa,
        p: 1 / (1 + Math.exp(-r.lB)),
        x: r.X[top] * L,
        x05: kw(r.X, pol, 0.05) * L,
        x95: kw(r.X, pol, 0.95) * L,
        a: kw(r.A, r.pa, 0.5),
        a05: kw(r.A, r.pa, 0.05),
        a95: kw(r.A, r.pa, 0.95),
        prawda,
      });
    };
    const a = R.belka_swobodna_nacieta_od_dolu,
      b = R.belka_swobodna_nacieta_z_boku,
      y = (f, f0) => f.map((v, i) => Math.log(v / f0[i]));
    licz(
      'Belka 75 cm, nacięcie od dołu 1 mm',
      B.wnioskuj(y(a.f['1'], a.f0), (x) => B.cDol(x, a.h, a.L), { amax: 0.0048 }),
      a.L,
      { x: '37,5 cm', a: '1 mm' },
    );
    licz(
      'Belka 75 cm, nacięcie od dołu 3 mm',
      B.wnioskuj(y(a.f['3'], a.f0), (x) => B.cDol(x, a.h, a.L), { amax: 0.0048 }),
      a.L,
      { x: '37,5 cm', a: '3 mm' },
    );
    licz(
      'Belka 1 m, nacięcie z boku 12,5 mm',
      B.wnioskuj(y(b.f['1'], b.f0), (x) => B.cBok(x, b.h, b.b, b.L), { amax: 0.035 }),
      b.L,
      { x: '29–36 cm', a: '12,5 mm' },
    );
    licz(
      'Belka 1 m, nacięcia 12,5 i 13,3 mm',
      B.wnioskuj(y(b.f['2'], b.f0), (x) => B.cBok(x, b.h, b.b, b.L), { amax: 0.035 }),
      b.L,
      { x: '29–36 cm', a: 'równoważne 18,3 mm' },
    );
    return out;
  };
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module)
  for (const r of module.exports.rzeczywiste())
    console.log(
      r.nazwa,
      '| P(uszk.)',
      r.p.toFixed(4),
      '| miejsce',
      (r.x * 100).toFixed(1),
      'cm,',
      (r.x05 * 100).toFixed(1) + '–' + (r.x95 * 100).toFixed(1),
      '| głębokość',
      (r.a * 1e3).toFixed(1),
      'mm,',
      (r.a05 * 1e3).toFixed(1) + '–' + (r.a95 * 1e3).toFixed(1),
      '| prawda',
      JSON.stringify(r.prawda),
    );
