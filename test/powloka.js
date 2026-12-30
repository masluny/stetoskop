// Test elementu powłokowego i solvera modów na rozwiązaniach ścisłych
const P = require('../silnik/powloka.js');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const { PI, sqrt, abs } = Math;
{
  // mody sztywne + stałe odkształcenie na nieregularnym trójkącie w przestrzeni
  const T = [
      [0.1, 0.2, 0.3],
      [1.2, 0.1, 0.7],
      [0.4, 1.1, -0.2],
    ],
    s = P.shellTri(T, [0.05, 0.05, 0.05], 1, 0.3, 1);
  let r = 0;
  for (let k = 0; k < 6; k++) {
    const u = new Float64Array(18);
    T.forEach((p, i) => {
      if (k < 3) u[i * 6 + k] = 1;
      else {
        const w = [0, 0, 0];
        w[k - 3] = 1;
        u.set([w[1] * p[2] - w[2] * p[1], w[2] * p[0] - w[0] * p[2], w[0] * p[1] - w[1] * p[0], ...w], i * 6);
      }
    });
    for (let i = 0; i < 18; i++) {
      let q = 0;
      for (let j = 0; j < 18; j++) q += s.K[i * 18 + j] * u[j];
      r = Math.max(r, abs(q));
    }
  }
  ok('6 ruchów sztywnych bez energii', r < 1e-15, r.toExponential(1));
  const e = P.eigSym(s.K, 18).d;
  ok(
    'dokładnie 6 zer w widmie elementu',
    e[5] < 1e-14 && e[6] > 1e-9,
    `λ6=${e[5].toExponential(1)} λ7=${e[6].toExponential(1)}`,
  );
  const x = [0, 1.1, 0.3],
    y = [0, 0.2, 0.9],
    B = P.bendB(x, y, 0.2, 0.3),
    u = []; // w = x²/2·a + y²/2·b + xy·c
  const [a, b, c] = [1.3, -0.7, 0.4];
  for (let i = 0; i < 3; i++)
    u.push((a * x[i] ** 2) / 2 + (b * y[i] ** 2) / 2 + c * x[i] * y[i], b * y[i] + c * x[i], -(a * x[i] + c * y[i]));
  const k = B.map((r) => r.reduce((s, v, i) => s + v * u[i], 0));
  ok(
    'stała krzywizna w płycie',
    abs(k[0] + a) + abs(k[1] + b) + abs(k[2] + 2 * c) < 1e-12,
    k.map((v) => v.toFixed(4)),
  );
}
const grid = (nx, ny, f) => {
  const X = [],
    T = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) X.push(f(i / nx, j / ny));
  const id = (i, j) => i * (ny + 1) + j;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const a = id(i, j),
        b = id(i + 1, j),
        c = id(i + 1, j + 1),
        d = id(i, j + 1);
      if ((i + j) % 2) T.push([a, b, c], [a, c, d]);
      else T.push([a, b, d], [b, c, d]);
    }
  return { X, T, id };
};
{
  // płyta swobodnie podparta 1x0.7: ścisłe
  const E = 210e9,
    nu = 0.3,
    rho = 7850,
    h = 0.005,
    a = 1,
    b = 0.7,
    g = grid(30, 21, (u, v) => [u * a, v * b, 0]);
  const S = P.build({
    ...g,
    t: g.X.map(() => h),
    E,
    nu,
    rho,
    springs: g.X.map((p, i) => ({
      node: i,
      k: [
        1e9 * (i === 0),
        1e9 * (i === 0 || i === 22 * 30),
        1e14 * (p[0] < 1e-9 || p[0] > a - 1e-9 || p[1] < 1e-9 || p[1] > b - 1e-9),
      ],
    })),
  });
  const t = Date.now(),
    r = P.modes(S, 12),
    D = (E * h ** 3) / 12 / (1 - nu * nu),
    ex = [];
  for (let m = 1; m < 8; m++)
    for (let n = 1; n < 8; n++) ex.push((PI / 2) * sqrt(D / rho / h) * ((m / a) ** 2 + (n / b) ** 2));
  ex.sort((p, q) => p - q);
  const err = [...r.f].slice(0, 8).map((f, i) => (f / ex[i] - 1) * 100);
  ok(
    'płyta podparta, 8 modów',
    Math.max(...err.map(abs)) < 0.7,
    err.map((e) => e.toFixed(2)).join(' ') + ' %  ' + (Date.now() - t) + ' ms',
  );
}
{
  // belka swobodna zginana w płaszczyźnie tarczy i z płaszczyzny (Euler-Bernoulli)
  const E = 210e9,
    rho = 7850,
    g = grid(60, 3, (u, v) => [u, v * 0.04, 0]),
    S = P.build({ ...g, t: g.X.map(() => 0.01), E, nu: 0.3, rho }),
    r = P.modes(S, 14, { free: true, fs: 40 });
  const q = [4.73004, 7.8532, 10.9956],
    out = q.map((b) => ((b * b) / 2 / PI) * sqrt((E * 0.01 ** 2) / 12 / rho)),
    inp = q.slice(0, 1).map((b) => ((b * b) / 2 / PI) * sqrt((E * 0.04 ** 2) / 12 / rho));
  const near = (t) => (r.f.reduce((s, f) => (abs(f - t) < abs(s - t) ? f : s), 0) / t - 1) * 100;
  ok(
    'belka z płaszczyzny',
    out.every((f) => abs(near(f)) < 0.5),
    out.map(near).map((e) => e.toFixed(2)) + ' %',
  );
  ok('belka w płaszczyźnie tarczy', abs(near(inp[0])) < 1.2, near(inp[0]).toFixed(2) + ' %');
  ok(
    '6 modów sztywnych',
    r.f[5] < 0.5 && r.f[6] > 20,
    [...r.f]
      .slice(4, 8)
      .map((f) => f.toFixed(3))
      .join(' '),
  );
}
{
  // rura: mody owalizacji pierścienia (Love), test zakrzywionej powłoki
  const E = 210e9,
    rho = 7850,
    R = 0.1,
    h = 0.002,
    L = 0.02,
    g = grid(96, 2, (u, v) => [R * Math.cos(2 * PI * u), R * Math.sin(2 * PI * u), v * L]);
  const m = new Map(),
    id = g.X.map((p, i) => (i >= 96 * 3 ? i - 96 * 3 : i));
  const S = P.build({
      X: g.X.slice(0, 96 * 3),
      T: g.T.map((t) => t.map((i) => id[i])),
      t: Array(288).fill(h),
      E,
      nu: 0,
      rho,
    }),
    r = P.modes(S, 14, { free: true, fs: 40 });
  const ring = (n) => (((n * (n * n - 1)) / sqrt(n * n + 1) / 2 / PI) * sqrt((E * h * h) / 12 / rho)) / R / R,
    e2 = r.f[6] / ring(2) - 1;
  ok(
    'pierścień: owalizacja n=2',
    abs(e2) < 0.01,
    (e2 * 100).toFixed(2) + ' %, dublet: ' + r.f[6].toFixed(6) + ' / ' + r.f[7].toFixed(6),
  );
}
console.log(bad ? 'BŁĘDY: ' + bad : 'powłoka: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
