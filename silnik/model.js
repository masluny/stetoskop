/* Zredukowany model wnioskujący: baza modów zdrowej powłoki + zmiana sztywności od uszkodzenia
   wzięta z mechaniki pękania (energia uwalniana przez szczelinę), a nie z ponownej siatki.
     pęknięcie:  ΔK = −Σ C(a)·s sᵀ,  s = modalne siły i momenty w poprzek szczeliny
     ubytek:     ΔK z utraconej grubości, z koncentracją odkształceń inkluzji, ΔM z brakującej masy
     luz:        ΔK z osłabionych podpór
   Częstotliwości uszkodzonego obiektu to widmo macierzy rzędu kilkudziesięciu. */
const Model = (() => {
  const Pw = typeof Powloka !== 'undefined' ? Powloka : require('./powloka.js'),
    Ob = typeof Obiekty !== 'undefined' ? Obiekty : require('./obiekty.js');
  const { PI, sqrt, abs, min, max, hypot, log } = Math;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = (a) => {
      const l = hypot(...a);
      return a.map((v) => v / l);
    };

  // kierunek normalny do szczeliny w danym trójkącie (globalny)
  const KIER = {
    lopatka: () => [0, 0, 1], // szczelina wzdłuż cięciwy, normalna wzdłuż pióra
    tarcza: (c) => unit([-c[1], c[0], 0]), // szczelina promieniowa, normalna obwodowa
    most: () => [1, 0, 0],
  };
  function przygotuj(nazwa, nm, opcje = {}) {
    const m = Ob[nazwa](opcje),
      S = Pw.build(m),
      r = Pw.modes(S, nm, { free: m.free, fs: m.fs, tol: 1e-8 }),
      nT = m.T.length;
    const kt = [],
      st = new Float64Array(nT * 6 * nm); // ε(3), κ(3) w osiach (n,t) szczeliny
    const cen = [],
      A = new Float64Array(nT),
      h = new Float64Array(nT);
    m.T.forEach((t, e) => {
      const el = S.el[e],
        c = [0, 1, 2].map((k) => (m.X[t[0]][k] + m.X[t[1]][k] + m.X[t[2]][k]) / 3),
        nn = KIER[nazwa](c);
      cen.push(c);
      A[e] = el.A;
      h[e] = el.h;
      const cc = dot(nn, el.R[0]),
        ss = dot(nn, el.R[1]),
        l = hypot(cc, ss) || 1,
        C = cc / l,
        Z = ss / l;
      kt.push([0, 1, 2].map((q) => C * el.R[1][q] - Z * el.R[0][q]));
      for (let k = 0; k < nm; k++) {
        const s = new Float64Array(6),
          v = r.Phi[k];
        for (let a = 0; a < 6; a++) {
          let q = 0;
          for (let b = 0; b < 3; b++) for (let d = 0; d < 6; d++) q += el.B[a * 18 + b * 6 + d] * v[t[b] * 6 + d];
          s[a] = q;
        }
        for (const o of [0, 3]) {
          const [x, y, g] = [s[o], s[o + 1], s[o + 2]];
          st[(e * 6 + o) * nm + k] = C * C * x + Z * Z * y + C * Z * g;
          st[(e * 6 + o + 1) * nm + k] = Z * Z * x + C * C * y - C * Z * g;
          st[(e * 6 + o + 2) * nm + k] = 2 * C * Z * (y - x) + (C * C - Z * Z) * g;
        }
      }
    });
    return { nazwa, m, S, nm, lam: r.lam, f: r.f, Phi: r.Phi, st, kt, cen, A, h, E: m.E, nu: m.nu, rho: m.rho };
  }
  // siły wewnętrzne trójkąta e: [Nn, Nnt, Mn, Mnt] × mody
  function sily(M, e, out = new Float64Array(4 * M.nm)) {
    const { nm, st, E, nu } = M,
      t = M.h[e],
      Dm = (E * t) / (1 - nu * nu),
      Db = (Dm * t * t) / 12,
      G = (1 - nu) / 2,
      o = e * 6 * nm;
    for (let k = 0; k < nm; k++) {
      out[k] = Dm * (st[o + k] + nu * st[o + nm + k]);
      out[nm + k] = Dm * G * st[o + 2 * nm + k];
      out[2 * nm + k] = Db * (st[o + 3 * nm + k] + nu * st[o + 4 * nm + k]);
      out[3 * nm + k] = Db * G * st[o + 5 * nm + k];
    }
    return out;
  }
  // udział zginania i skręcania w energii szczeliny: od grubej płyty do granicy Kirchhoffa (Sih, Paris, Erdogan 1962; Hui, Zehnder 1993)
  const gB = (c, t, nu) => {
    const k = (1 + nu) / (3 + nu);
    return k + (1 - k) / (1 + (2.6 * c) / t);
  };
  const gT = (c, t, nu) => {
    const k = (3 + nu) / (1 + nu);
    return k + (1 + nu - k) / (1 + (2.6 * c) / t);
  };
  // podatność szczeliny przelotowej: brzegowej o długości a albo wewnętrznej o długości 2c=a; kolejność [Nn, Nnt, Mn, Mnt]
  function podatnosc(a, t, E, nu, brzeg, W = Infinity) {
    const c = brzeg ? a : a / 2,
      r = min(a / W, 0.7),
      F = brzeg ? 1.12 - 0.231 * r + 10.55 * r * r - 21.72 * r ** 3 + 30.39 * r ** 4 : 1,
      Fb = brzeg ? 1 + 1.5 * r * r : 1,
      q = ((brzeg ? 1 : 2) * PI * c * c) / E;
    return [
      (q * F * F) / t,
      q / t,
      (12 * q * gB(c, t, nu) * Fb * Fb) / t ** 3,
      (12 * q * gT(c, t, nu) * Fb * Fb) / t ** 3,
    ];
  }
  const nowa = (M) => ({ dK: new Float64Array(M.nm * M.nm), dM: new Float64Array(M.nm * M.nm) });
  /* Dodatkowa podatność C (blok R×R) działająca na siły S (R wierszy × nm): podatności się dodają,
     K'⁻¹ = Λ⁻¹ + Λ⁻¹Sᵀ C S Λ⁻¹,  czyli ΔK = −Sᵀ (C⁻¹ + SΛ⁻¹Sᵀ)⁻¹ S. Zawsze zostaje dodatnio określone. */
  function szeregowo(M, S, C) {
    const { nm, lam } = M,
      n = S.length,
      R = nowa(M),
      sk = M.sk ?? (M.m.free ? 6 : 0),
      B = []; // (I + C G) X = C  →  X = (C⁻¹+G)⁻¹
    for (let i = 0; i < n; i++) {
      const r = new Float64Array(2 * n);
      for (let j = 0; j < n; j++) {
        let g = 0;
        for (let q = 0; q < n; q++)
          if (C[i][q]) {
            let z = 0;
            for (let k = sk; k < nm; k++) z += (S[q][k] * S[j][k]) / lam[k];
            g += C[i][q] * z;
          }
        r[j] = g + (i === j ? 1 : 0);
        r[n + j] = C[i][j];
      }
      B.push(r);
    }
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (abs(B[k][i]) > abs(B[p][i])) p = k;
      [B[i], B[p]] = [B[p], B[i]];
      const d = B[i][i];
      for (let j = i; j < 2 * n; j++) B[i][j] /= d;
      for (let k = 0; k < n; k++)
        if (k !== i && B[k][i]) {
          const f = B[k][i];
          for (let j = i; j < 2 * n; j++) B[k][j] -= f * B[i][j];
        }
    }
    for (let a = 0; a < n; a++) {
      const v = new Float64Array(nm);
      for (let b = 0; b < n; b++) {
        const x = B[a][n + b];
        for (let k = 0; k < nm; k++) v[k] += x * S[b][k];
      }
      for (let i = 0; i < nm; i++) {
        const u = S[a][i];
        for (let j = 0; j <= i; j++) R.dK[i * nm + j] -= (u * v[j] + S[a][j] * v[i]) / 2;
      }
    }
    return R;
  }
  const diag = (c) => c.map((v, i) => c.map((_, j) => (i === j ? v : 0)));
  // średnie siły z listy trójkątów [e, waga, odległość od krawędzi]: waga energii ∫2a'σ²da'
  function sredniaSil(M, lista) {
    const { nm } = M,
      S = [0, 1, 2, 3].map(() => new Float64Array(nm)),
      t = new Float64Array(4 * nm);
    let w = 0,
      h = 0;
    for (const [e, q, r] of lista) {
      w += q * r;
      h += q * r * M.h[e];
    }
    h /= w;
    for (const [e, q, r] of lista) {
      sily(M, e, t);
      const x = h / M.h[e];
      for (let c = 0; c < 4; c++) {
        const f = ((q * r) / w) * (c < 2 ? sqrt(x) : x * sqrt(x));
        for (let k = 0; k < nm; k++) S[c][k] += f * t[c * nm + k];
      }
    }
    return { S, h };
  }

  // ───────── szczeliny ─────────
  function pekniecie(M, p) {
    const { nm, m, nazwa } = M,
      R = nowa(M),
      lista = [];
    if (nazwa === 'lopatka') {
      // p: {s, brzeg:-1|1, a}
      const c = Ob.P.lopatka.c0 + (Ob.P.lopatka.c1 - Ob.P.lopatka.c0) * p.s,
        L = (2 * p.a) / c,
        j = p.s * m.ns - 0.5,
        j0 = max(0, min(m.ns - 2, Math.floor(j))),
        w = max(0, min(1, j - j0));
      for (let i = 0; i < m.nx; i++) {
        const a = -1 + (2 * i) / m.nx,
          b = a + 2 / m.nx,
          o = p.brzeg < 0 ? min(b, -1 + L) - a : b - max(a, 1 - L);
        if (o > 1e-9)
          for (const [jj, q] of [
            [j0, 1 - w],
            [j0 + 1, w],
          ])
            if (q)
              for (const z of [0, 1])
                lista.push([
                  2 * (jj * m.nx + i) + z,
                  o * q,
                  p.brzeg < 0 ? (max(a, -1) + min(b, -1 + L)) / 2 + 1 : 1 - (min(b, 1) + max(a, 1 - L)) / 2,
                ]);
      }
      const { S, h } = sredniaSil(M, lista);
      return szeregowo(M, S, diag(podatnosc(p.a, h, M.E, M.nu, true, c)));
    } else if (nazwa === 'tarcza') {
      // p: {th, a} szczelina od krawędzi zewnętrznej w głąb
      const { nt, m: mm, nd, nh, nr } = m,
        g = Ob.P.tarcza,
        W = (g.R1 - g.Rk) / nr,
        x = ((p.th / (2 * PI)) * nt + nt - 0.5) % nt,
        i0 = Math.floor(x),
        w = x - i0;
      for (let j = 0; j < nr; j++) {
        const r0 = g.Rk + j * W,
          o = min(W, r0 + W - max(r0, g.R1 - p.a));
        if (o > 1e-9)
          for (const [i, q] of [
            [i0, 1 - w],
            [(i0 + 1) % nt, w],
          ])
            if (q)
              for (const z of [0, 1])
                lista.push([2 * (i * (mm - 1) + nd + nh + j) + z, o * q, g.R1 - (r0 + W + max(r0, g.R1 - p.a)) / 2]);
      }
      const { S, h } = sredniaSil(M, lista);
      return szeregowo(M, S, diag(podatnosc(p.a, h, M.E, M.nu, true, g.R1 - g.Rk)));
    } else {
      // most, p: {x, strona: 0|-1|1, a: ułamek wysokości, szer: długość strefy rys}
      const g = Ob.P.most,
        H = g.h,
        { K0, sec } = przekroj(M),
        strefa = p.szer || 0,
        dC = podatnoscPrzekroju(p.strona, p.a, K0);
      const cols = strefa
        ? sec
            .filter((q) => abs(q.x - p.x) < strefa / 2 + q.dx / 2)
            .map((q) => [q, max(0, min(q.x + q.dx / 2, p.x + strefa / 2) - max(q.x - q.dx / 2, p.x - strefa / 2))])
        : (() => {
            let b = 0;
            for (let i = 0; i < sec.length - 1; i++) if (sec[i].x <= p.x) b = i;
            const t = max(0, min(1, (p.x - sec[b].x) / (sec[b + 1].x - sec[b].x)));
            return [
              [sec[b], (1 - t) * 0.75 * H],
              [sec[b + 1], t * 0.75 * H],
            ];
          })();
      const L = cols.filter((q) => q[1] > 0),
        S = L.flatMap(([q]) => q.F),
        C = S.map((_, i) =>
          S.map((_, j) => (((i / 5) | 0) === ((j / 5) | 0) ? L[(i / 5) | 0][1] * dC[i % 5][j % 5] : 0)),
        );
      return szeregowo(M, S, C);
    }
    return R;
  }
  // przekrój mostu: siły N, My, Mz w kolumnach x z sił modalnych płyt
  function przekroj(M) {
    if (M._sec) return M._sec;
    const { nm, m } = M,
      g = Ob.P.most,
      zc = (() => {
        let a = 0,
          b = 0;
        for (const [A, z] of czesci()) {
          a += A;
          b += A * z;
        }
        return b / a;
      })(),
      sec = [];
    const by = new Map();
    M.cen.forEach((c, e) => {
      const t = m.T[e],
        xs = t.map((i) => m.X[i][0]),
        dx = max(...xs) - min(...xs);
      if (dx < 1e-6) return;
      const k = Math.round(min(...xs) * 1e4);
      if (!by.has(k)) by.set(k, { x: (max(...xs) + min(...xs)) / 2, dx, L: [] });
      by.get(k).L.push(e);
    });
    const s = new Float64Array(4 * nm);
    for (const q of [...by.values()].sort((a, b) => a.x - b.x)) {
      const F = [0, 1, 2, 3, 4].map(() => new Float64Array(nm));
      for (const e of q.L) {
        sily(M, e, s);
        const w = M.A[e] / q.dx,
          z = M.cen[e][2] - zc,
          y = M.cen[e][1] - g.B / 2,
          [, ty, tz] = M.kt[e];
        for (let k = 0; k < nm; k++) {
          const n = s[k] * w,
            v = s[nm + k] * w;
          F[0][k] += n;
          F[1][k] += n * z;
          F[2][k] += n * y;
          F[3][k] += v * (y * tz - z * ty);
          F[4][k] += v * tz;
        }
      }
      sec.push({ x: q.x, dx: q.dx, F });
    }
    const K0 = zero();
    for (const [A, z, y, Iz, Iy] of czesci()) dodaj(K0, M.E, A, z - zc, y - g.B / 2, Iz, Iy);
    return (M._sec = { sec, K0, zc });
  }
  /* Podatność na metr rysy: [N, My, Mz] z utraconych włókien, skręcanie T z otwarcia komór skrzynki (Bredt), ścinanie V z przeciętych środników.
     Nośność za rysą odbudowuje się na odcinku ~wysokości, więc utrata sztywności nasyca się: κ → κ/(1+κ/κ∞).
     Rysa płytsza niż płyta dolna działa słabiej niż utrata przekroju (potęga al) i prawie nie otwiera komory na skręcanie (potęga p). */
  const NAS = { al: 3.64, l: 1.01, l1: 1.7, m: 8.73, m1: 289, t1: 0.573, t2: 1.82, p: 29.7, v: 1.65 }; // stałe dobrane na zestawie kalibracyjnym: test/kalibruj-most.js
  function podatnoscPrzekroju(strona, a, K0) {
    const g = Ob.P.most,
      d = min(a * g.h, g.h - g.tg),
      pr = min(1, d / g.td),
      aE = d < g.td ? (g.td * pr ** NAS.al) / g.h : a,
      d3 = odejmij(K0, utrata(strona, aE)),
      C = [0, 1, 2, 3, 4].map(() => [0, 0, 0, 0, 0]),
      k = d3[1][1] * K0[1][1],
      sk = (strona ? NAS.l1 : NAS.l) / 0.75 / (1 + k / (strona ? NAS.m1 : NAS.m));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] = d3[i][j] * sk;
    const G = g.E / 2 / (1 + g.nu),
      hm = g.h - (g.tg + g.td) / 2,
      b = g.Bs - g.ts,
      J = (4 * (b * hm) ** 2) / (b / g.tg + b / g.td + (2 * hm) / g.ts),
      x = max(0, d - g.td) / (g.h - g.tg - g.td);
    C[3][3] = ((strona ? NAS.t1 : NAS.t2) * pr ** NAS.p * (1 + x)) / (G * J);
    const Aw = (2 * g.ts + g.tm) * (g.h - g.tg - g.td),
      u = x * (strona ? 0.5 : 1) * 0.98;
    C[4][4] = (NAS.v * u) / (1 - u) / (G * Aw);
    return C;
  }
  const zero = () => [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  function dodaj(K, E, A, z, y, Iz = 0, Iy = 0) {
    const v = [1, z, y];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K[i][j] += E * A * v[i] * v[j];
    K[1][1] += E * Iz;
    K[2][2] += E * Iy;
  }
  function czesci() {
    const g = Ob.P.most,
      e = (g.B - g.Bs) / 2,
      hw = g.h - g.tg - g.td;
    return [
      [g.B * g.tg, g.h - g.tg / 2, g.B / 2, (g.B * g.tg ** 3) / 12, (g.tg * g.B ** 3) / 12],
      [g.Bs * g.td, g.td / 2, g.B / 2, 0, (g.td * g.Bs ** 3) / 12],
      ...[
        [g.ts, e + g.ts / 2],
        [g.tm, g.B / 2],
        [g.ts, g.B - e - g.ts / 2],
      ].map(([t, y]) => [t * hw, g.td + hw / 2, y, (t * hw ** 3) / 12, 0]),
    ];
  }
  function utrata(strona, a) {
    // sztywność włókien utraconych na wysokości a·h od spodu
    const g = Ob.P.most,
      e = (g.B - g.Bs) / 2,
      d = min(a * g.h, g.h - g.tg),
      K = zero(),
      zc = (() => {
        let A = 0,
          b = 0;
        for (const [q, z] of czesci()) {
          A += q;
          b += q * z;
        }
        return b / A;
      })();
    const y0 = strona > 0 ? g.B / 2 : e,
      y1 = strona < 0 ? g.B / 2 : g.B - e,
      b = y1 - y0,
      ds = min(d, g.td);
    dodaj(K, g.E, b * ds, ds / 2 - zc, (y0 + y1) / 2 - g.B / 2, (b * ds ** 3) / 12, (ds * b ** 3) / 12);
    if (d > g.td)
      for (const [t, y, s] of [
        [g.ts, e + g.ts / 2, -1],
        [g.tm, g.B / 2, 0],
        [g.ts, g.B - e - g.ts / 2, 1],
      ])
        if (!strona || s === strona)
          dodaj(K, g.E, t * (d - g.td), (d + g.td) / 2 - zc, y - g.B / 2, (t * (d - g.td) ** 3) / 12, 0);
    return K;
  }
  function inv3(m) {
    const [[a, b, c], [d, e, f], [g, h, i]] = m,
      D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    return [
      [(e * i - f * h) / D, (c * h - b * i) / D, (b * f - c * e) / D],
      [(f * g - d * i) / D, (a * i - c * g) / D, (c * d - a * f) / D],
      [(d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D],
    ];
  }
  function odejmij(K0, D) {
    const A = inv3(K0.map((r, i) => r.map((v, j) => v - D[i][j]))),
      B = inv3(K0);
    return A.map((r, i) => r.map((v, j) => v - B[i][j]));
  }

  // ───────── ubytek grubości: waga w(e)∈[0,1], głębokość d (ułamek grubości) ─────────
  function ubytek(M, waga, d) {
    const { nm, st, E, nu, m } = M,
      R = nowa(M);
    for (let e = 0; e < m.T.length; e++) {
      const w = waga(e);
      if (w < 1e-3) continue;
      const t = M.h[e],
        x = min(0.95, d * w),
        Dm = (E * t) / (1 - nu * nu),
        Db = (Dm * t * t) / 12,
        o = e * 6 * nm;
      const ef = (r) => (1 - r) / (1 - (1 - r) * 0.5),
        cm = -Dm * ef(1 - x) * M.A[e],
        cb = -Db * ef((1 - x) ** 3) * M.A[e];
      for (const [c, q] of [
        [cm, 0],
        [cb, 3],
      ])
        for (let i = 0; i < nm; i++) {
          const a = st[o + q * nm + i],
            b = st[o + (q + 1) * nm + i],
            g = st[o + (q + 2) * nm + i],
            u = c * (a + nu * b),
            v = c * (b + nu * a),
            z = ((c * (1 - nu)) / 2) * g;
          for (let j = 0; j <= i; j++)
            R.dK[i * nm + j] += u * st[o + q * nm + j] + v * st[o + (q + 1) * nm + j] + z * st[o + (q + 2) * nm + j];
        }
      const dm = (-M.rho * t * x * M.A[e]) / 3;
      for (const n of m.T[e]) masaPkt(M, R, n, dm);
    }
    return R;
  }
  function masaPkt(M, R, n, dm) {
    const { nm, Phi } = M;
    for (let c = 0; c < 3; c++)
      for (let i = 0; i < nm; i++) {
        const v = dm * Phi[i][n * 6 + c];
        for (let j = 0; j <= i; j++) R.dM[i * nm + j] += v * Phi[j][n * 6 + c];
      }
  }
  // osłabione podpory: k → k(1−q); podatność podpory rośnie o 1/(k(1−q)) − 1/k i działa na jej siłę kφ
  function podpory(M, fn) {
    const { nm, Phi } = M,
      S = [],
      C = [];
    for (const s of M.m.springs) {
      const q = fn(s);
      if (q)
        for (let c = 0; c < s.k.length; c++)
          if (s.k[c]) {
            const g = M.skala;
            S.push(Float64Array.from({ length: nm }, (_, i) => s.k[c] * Phi[i][s.node * 6 + c] * (g ? sqrt(g[i]) : 1)));
            C.push(q / (1 - q) / s.k[c]);
          }
    }
    return S.length ? szeregowo(M, S, diag(C)) : nowa(M);
  }
  const suma = (...L) => {
    const R = { dK: Float64Array.from(L[0].dK), dM: Float64Array.from(L[0].dM) };
    for (const q of L.slice(1))
      for (let i = 0; i < R.dK.length; i++) {
        R.dK[i] += q.dK[i];
        R.dM[i] += q.dM[i];
      }
    return R;
  };

  // widmo (Λ+ΔK, I+ΔM) → log(f/f0) posortowane; opcjonalnie wektory
  function widmo(M, R, wektory) {
    const { nm, lam } = M,
      L = new Float64Array(nm * nm),
      A = new Float64Array(nm * nm),
      G = new Float64Array(nm * nm);
    for (let i = 0; i < nm; i++)
      for (let j = 0; j <= i; j++) {
        A[i * nm + j] = A[j * nm + i] = R.dK[i * nm + j] + (i === j ? lam[i] : 0);
        L[i * nm + j] = R.dM[i * nm + j] + (i === j ? 1 : 0);
      }
    for (let i = 0; i < nm; i++)
      for (let j = 0; j <= i; j++) {
        let s = L[i * nm + j];
        for (let k = 0; k < j; k++) s -= L[i * nm + k] * L[j * nm + k];
        L[i * nm + j] = i === j ? sqrt(max(s, 1e-12)) : s / L[j * nm + j];
      }
    for (let c = 0; c < nm; c++)
      for (let i = 0; i < nm; i++) {
        let s = A[i * nm + c];
        for (let k = 0; k < i; k++) s -= L[i * nm + k] * G[k * nm + c];
        G[i * nm + c] = s / L[i * nm + i];
      }
    for (let r = 0; r < nm; r++)
      for (let i = 0; i < nm; i++) {
        let s = G[r * nm + i];
        for (let k = 0; k < i; k++) s -= L[i * nm + k] * A[r * nm + k];
        A[r * nm + i] = s / L[i * nm + i];
      }
    const e = Pw.eigSym(A, nm);
    if (!wektory) return e.d;
    const V = new Float64Array(nm * nm);
    for (let r = 0; r < nm; r++)
      for (let i = nm - 1; i >= 0; i--) {
        let s = e.V[r * nm + i];
        for (let k = i + 1; k < nm; k++) s -= L[k * nm + i] * V[r * nm + k];
        V[r * nm + i] = s / L[i * nm + i];
      }
    return { d: e.d, V };
  }
  const przes = (M, d, obs) => Float64Array.from(obs, (i) => 0.5 * log(d[i] / M.lam[i]));
  return {
    przygotuj,
    szeregowo,
    sily,
    pekniecie,
    ubytek,
    podpory,
    masaPkt,
    nowa,
    suma,
    widmo,
    przes,
    podatnosc,
    podatnoscPrzekroju,
    przekroj,
    NAS,
    gB,
    Ob,
    Pw,
  };
})();
if (typeof module !== 'undefined') module.exports = Model;
