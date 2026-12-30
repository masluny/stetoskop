/* Trzy obiekty jako cienkie powłoki (model wnioskujący). Geometria z parametry.js.
   Każdy zwraca model dla Powloka.build oraz opis parametryczny: q[i] = współrzędne węzła na obiekcie. */
const Obiekty = (() => {
  const P = typeof PARAMETRY !== 'undefined' ? PARAMETRY : require('./parametry.js');
  const { PI, cos, sin, tan, abs, max, min, round } = Math,
    rad = PI / 180,
    lin = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

  function lopatka({ nx = 14, ns = 36, wgiecie = 0, s0 = 0.75, zamek = 1 } = {}) {
    const p = P.lopatka,
      X = [],
      q = [],
      t = [],
      T = [],
      id = (i, j) => j * (nx + 1) + i;
    const pt = (xi, s) => {
      const c = p.c0 + (p.c1 - p.c0) * s,
        b = (p.skret0 + (p.skret1 - p.skret0) * s) * rad,
        h = (p.strzalka0 + (p.strzalka1 - p.strzalka0) * s) * c;
      const u = (xi * c) / 2,
        w = h * (1 - xi * xi) + max(0, s - s0) * p.H * tan(wgiecie * rad);
      return [u * cos(b) - w * sin(b), u * sin(b) + w * cos(b), s * p.H];
    };
    const th = (xi, s) => (p.t0 + (p.t1 - p.t0) * s) * (p.krawedz + (1 - p.krawedz) * (1 - xi * xi));
    for (let j = 0; j <= ns; j++)
      for (let i = 0; i <= nx; i++) {
        const xi = -1 + (2 * i) / nx,
          s = j / ns;
        X.push(pt(xi, s));
        q.push([xi, s]);
        t.push(th(xi, s));
      }
    for (let j = 0; j < ns; j++)
      for (let i = 0; i < nx; i++) {
        const a = id(i, j),
          b = id(i + 1, j),
          c = id(i + 1, j + 1),
          d = id(i, j + 1);
        if ((i + j) % 2) T.push([a, b, c], [a, c, d]);
        else T.push([a, b, d], [b, c, d]);
      }
    const springs = [];
    for (let i = 0; i <= nx; i++) {
      const L = (p.c0 / nx) * (i === 0 || i === nx ? 0.5 : 1),
        h = t[i],
        k = p.zamek * zamek * L * h,
        r = (p.zamek * zamek * L * h ** 3) / 12;
      springs.push({ node: i, k: [k, k, k, r, r, r] });
    }
    return { X, T, t, q, springs, E: p.E, nu: p.nu, rho: p.rho, pt, th, nx, ns, fs: 100 };
  }

  function tarcza({ nt = 80, nr = 6, nh = 3, nd = 5, wichr = null } = {}) {
    const p = P.tarcza,
      X = [],
      q = [],
      T = [],
      tT = [],
      prof = [];
    for (const r of lin(p.R0, p.Rk, nd)) prof.push([r, p.H]); // płaszczyzna mocowania
    for (const z of lin(p.H, 0, nh).slice(1)) prof.push([p.Rk, z]); // ścianka dzwonu
    for (const r of lin(p.Rk, p.R1, nr).slice(1)) prof.push([r, 0]); // pierścień cierny
    const m = prof.length,
      id = (i, j) => (i % nt) * m + j;
    for (let i = 0; i < nt; i++)
      for (let j = 0; j < m; j++) {
        const a = (2 * PI * i) / nt,
          [r, z] = prof[j],
          dz = wichr && j > nd + nh ? (wichr.A * cos(wichr.n * a) * (r - p.Rk)) / (p.R1 - p.Rk) : 0;
        X.push([r * cos(a), r * sin(a), z + dz]);
        q.push([a, j]);
      }
    for (let i = 0; i < nt; i++)
      for (let j = 0; j < m - 1; j++) {
        // przekątne zawsze w tę samą stronę: siatka ma dokładną symetrię obrotową
        const a = id(i, j),
          b = id(i, j + 1),
          c = id(i + 1, j + 1),
          d = id(i + 1, j),
          h = j < nd + nh ? p.gk : p.g;
        T.push([a, b, c], [a, c, d]);
        tT.push([h, h, h], [h, h, h]);
      }
    return { X, T, tT, q, E: p.E, nu: p.nu, rho: p.rho, prof, nt, m, nd, nh, nr, free: true, fs: 300 };
  }

  function most({ filar = [1, 1], przyczolek = [1, 1], nn = [13, 28, 13], zm = {} } = {}) {
    const p = { ...P.most, ...zm },
      [a, b, c] = p.przesla,
      w = p.wspornik,
      L = a + b + c,
      B = p.B,
      e = (B - p.Bs) / 2,
      X = [],
      q = [],
      T = [],
      tT = [],
      ex = [],
      map = new Map();
    const node = (x, y, z, s) => {
      const k = [x, y, z].map((v) => round(v * 1e5)).join();
      if (!map.has(k)) {
        map.set(k, X.length);
        X.push([x, y, z]);
        q.push(s);
      }
      return map.get(k);
    };
    const y0 = e + p.ts / 2,
      y1 = B - y0,
      ym = B / 2,
      f0 = ym - p.filarB / 2,
      f1 = ym + p.filarB / 2,
      zb = p.td / 2,
      zt = p.h - p.tg / 2;
    const gx = [
      ...lin(-w, 0, 3),
      ...lin(0, a, nn[0]).slice(1),
      ...lin(a, a + b, nn[1]).slice(1),
      ...lin(a + b, L, nn[2]).slice(1),
      ...lin(L, L + w, 3).slice(1),
    ];
    const yb = [y0, f0, (f0 + ym) / 2, ym, (ym + f1) / 2, f1, y1],
      yt = [0, y0 / 2, ...yb, B - y0 / 2, B],
      zw = lin(zb, zt, 2);
    const quad = (A, B2, C, D, h, k, extra = 0) => {
      const s =
        k % 2
          ? [
              [A, B2, C],
              [A, C, D],
            ]
          : [
              [A, B2, D],
              [B2, C, D],
            ];
      for (const t of s) {
        T.push(t);
        tT.push([h, h, h]);
        ex.push(extra);
      }
    };
    for (let i = 0; i < gx.length - 1; i++) {
      const x = gx[i],
        X1 = gx[i + 1];
      yt.slice(1).forEach((y, j) =>
        quad(
          node(x, yt[j], zt, 'g'),
          node(X1, yt[j], zt, 'g'),
          node(X1, y, zt, 'g'),
          node(x, y, zt, 'g'),
          p.tg,
          i + j,
          p.asfalt,
        ),
      );
      yb.slice(1).forEach((y, j) =>
        quad(node(x, yb[j], zb, 'd'), node(X1, yb[j], zb, 'd'), node(X1, y, zb, 'd'), node(x, y, zb, 'd'), p.td, i + j),
      );
      for (const [y, h] of [
        [y0, p.ts],
        [ym, p.tm],
        [y1, p.ts],
      ])
        zw.slice(1).forEach((z, j) =>
          quad(node(x, y, zw[j], 's'), node(X1, y, zw[j], 's'), node(X1, y, z, 's'), node(x, y, z, 's'), h, i + j),
        );
    }
    const plate = (x, h) => {
      for (let j = 0; j < yb.length - 1; j++)
        for (let k = 0; k < 2; k++)
          quad(
            node(x, yb[j], zw[k], 'p'),
            node(x, yb[j + 1], zw[k], 'p'),
            node(x, yb[j + 1], zw[k + 1], 'p'),
            node(x, yb[j], zw[k + 1], 'p'),
            h,
            j + k,
          );
    };
    for (const s of [0, 1])
      for (let k = 0; k <= 3; k++) plate(s ? L + (w * k) / 3 : (-w * k) / 3, k === 0 || k === 3 ? w / 6 : w / 3);
    plate(a, p.filarT);
    plate(a + b, p.filarT);
    const springs = [],
      yp = yb.filter((y) => y > f0 - 1e-6 && y < f1 + 1e-6),
      zp = [...lin(-p.filarH, 0, 4), zb];
    for (const [s, x] of [a, a + b].entries()) {
      for (let k = 0; k < zp.length - 1; k++)
        for (let j = 0; j < yp.length - 1; j++)
          quad(
            node(x, yp[j], zp[k], 'f'),
            node(x, yp[j + 1], zp[k], 'f'),
            node(x, yp[j + 1], zp[k + 1], 'f'),
            node(x, yp[j], zp[k + 1], 'f'),
            p.filarT,
            j + k,
          );
      yp.forEach((y, j) => {
        const l = ((yp[j + 1] ?? y) - (yp[j - 1] ?? y)) / 2,
          A = l * p.filarT * filar[s],
          K = p.kFilar;
        springs.push({
          node: node(x, y, -p.filarH, 'f'),
          grupa: 'filar' + s,
          k: [K[0] * A, K[1] * A, K[2] * A, 0, (K[2] * A * p.filarT ** 2) / 12, 0],
        });
      });
    }
    for (let i = 0; i < gx.length; i++)
      if (gx[i] < 1e-9 || gx[i] > L - 1e-9)
        yb.forEach((y, j) => {
          const s = gx[i] < 1e-9 ? 0 : 1,
            lx = (min(gx[i + 1] ?? gx[i], s ? 1e9 : 0) - max(gx[i - 1] ?? gx[i], s ? L : -1e9)) / 2;
          const wy =
              j === 0
                ? p.ts / 2 + (yb[1] - yb[0]) / 2
                : j === yb.length - 1
                  ? p.ts / 2 + (yb[j] - yb[j - 1]) / 2
                  : (yb[j + 1] - yb[j - 1]) / 2,
            A = abs(lx) * wy * przyczolek[s];
          springs.push({ node: node(gx[i], y, zb, 'd'), grupa: 'przyczolek' + s, k: p.kPrzyczolek.map((k) => k * A) });
        });
    return { X, T, tT, q, rhoExtra: ex, springs, E: p.E, nu: p.nu, rho: p.rho, gx, yb, yt, L, fs: 1 };
  }
  return { lopatka, tarcza, most, P };
})();
if (typeof module !== 'undefined') module.exports = Obiekty;
