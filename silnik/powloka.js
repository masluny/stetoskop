/* Stetoskop: solver WNIOSKUJĄCY. Cienkie powłoki z trójkątów:
   tarcza OPT Felippy (z obrotem w płaszczyźnie) + płyta DKT Batoza, 6 stopni swobody na węzeł.
   Macierze pasmowe po RCM, iteracja podprzestrzeni (radzi sobie z dokładnie podwójnymi modami tarczy).
   Nie wie nic o solverze prawdy z katalogu prawda/. */
const Powloka = (() => {
  const { PI, sqrt, abs, min, max, hypot } = Math;

  // ───────── gęsta symetryczna wartość własna (Householder + QL, kod z Bębna Kaca) ─────────
  function eigSym(A, n) {
    const V = Float64Array.from(A),
      d = new Float64Array(n),
      e = new Float64Array(n);
    for (let j = 0; j < n; j++) d[j] = V[(n - 1) * n + j];
    for (let i = n - 1; i > 0; i--) {
      let scale = 0,
        h = 0;
      for (let k = 0; k < i; k++) scale += abs(d[k]);
      if (scale === 0) {
        e[i] = d[i - 1];
        for (let j = 0; j < i; j++) {
          d[j] = V[(i - 1) * n + j];
          V[i * n + j] = 0;
          V[j * n + i] = 0;
        }
      } else {
        for (let k = 0; k < i; k++) {
          d[k] /= scale;
          h += d[k] * d[k];
        }
        let f = d[i - 1],
          g = sqrt(h);
        if (f > 0) g = -g;
        e[i] = scale * g;
        h -= f * g;
        d[i - 1] = f - g;
        for (let j = 0; j < i; j++) e[j] = 0;
        for (let j = 0; j < i; j++) {
          f = d[j];
          V[j * n + i] = f;
          g = e[j] + V[j * n + j] * f;
          for (let k = j + 1; k <= i - 1; k++) {
            const v = V[k * n + j];
            g += v * d[k];
            e[k] += v * f;
          }
          e[j] = g;
        }
        f = 0;
        for (let j = 0; j < i; j++) {
          e[j] /= h;
          f += e[j] * d[j];
        }
        const hh = f / (h + h);
        for (let j = 0; j < i; j++) e[j] -= hh * d[j];
        for (let j = 0; j < i; j++) {
          f = d[j];
          g = e[j];
          for (let k = j; k <= i - 1; k++) V[k * n + j] -= f * e[k] + g * d[k];
          d[j] = V[(i - 1) * n + j];
          V[i * n + j] = 0;
        }
      }
      d[i] = h;
    }
    for (let i = 0; i < n - 1; i++) {
      V[(n - 1) * n + i] = V[i * n + i];
      V[i * n + i] = 1;
      const h = d[i + 1];
      if (h !== 0) {
        for (let k = 0; k <= i; k++) d[k] = V[k * n + i + 1] / h;
        const acc = new Float64Array(i + 1);
        for (let k = 0; k <= i; k++) {
          const v = V[k * n + i + 1];
          if (v) for (let j = 0; j <= i; j++) acc[j] += v * V[k * n + j];
        }
        for (let k = 0; k <= i; k++) {
          const dk = d[k];
          for (let j = 0; j <= i; j++) V[k * n + j] -= acc[j] * dk;
        }
      }
      for (let k = 0; k <= i; k++) V[k * n + i + 1] = 0;
    }
    for (let j = 0; j < n; j++) {
      d[j] = V[(n - 1) * n + j];
      V[(n - 1) * n + j] = 0;
    }
    V[(n - 1) * n + n - 1] = 1;
    e[0] = 0;
    const Q = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Q[j * n + i] = V[i * n + j];
    for (let i = 1; i < n; i++) e[i - 1] = e[i];
    e[n - 1] = 0;
    let f = 0,
      tst1 = 0;
    for (let l = 0; l < n; l++) {
      tst1 = max(tst1, abs(d[l]) + abs(e[l]));
      let m = l;
      while (m < n) {
        if (abs(e[m]) <= 2.2e-16 * tst1) break;
        m++;
      }
      if (m > l) {
        do {
          let g = d[l],
            p = (d[l + 1] - g) / (2 * e[l]),
            r = hypot(p, 1);
          if (p < 0) r = -r;
          d[l] = e[l] / (p + r);
          d[l + 1] = e[l] * (p + r);
          const dl1 = d[l + 1];
          let h = g - d[l];
          for (let i = l + 2; i < n; i++) d[i] -= h;
          f += h;
          p = d[m];
          let c = 1,
            c2 = c,
            c3 = c,
            s = 0,
            s2 = 0;
          const el1 = e[l + 1];
          for (let i = m - 1; i >= l; i--) {
            c3 = c2;
            c2 = c;
            s2 = s;
            g = c * e[i];
            h = c * p;
            r = sqrt(p * p + e[i] * e[i]);
            e[i + 1] = s * r;
            s = e[i] / r;
            c = p / r;
            p = c * d[i] - s * g;
            d[i + 1] = h + s * (c * g + s * d[i]);
            const a = i * n,
              b = a + n;
            for (let k = 0; k < n; k++) {
              const q1 = Q[b + k],
                q0 = Q[a + k];
              Q[b + k] = s * q0 + c * q1;
              Q[a + k] = c * q0 - s * q1;
            }
          }
          p = (-s * s2 * c3 * el1 * e[l]) / dl1;
          e[l] = s * p;
          d[l] = c * p;
        } while (abs(e[l]) > 2.2e-16 * tst1);
      }
      d[l] += f;
      e[l] = 0;
    }
    const idx = [...d.keys()].sort((a, b) => d[a] - d[b]);
    const D = new Float64Array(n),
      W = new Float64Array(n * n);
    idx.forEach((k, i) => {
      D[i] = d[k];
      W.set(Q.subarray(k * n, k * n + n), i * n);
    });
    return { d: D, V: W }; // wiersz k macierzy V = wektor k
  }

  // ───────── element powłokowy ─────────
  // tarcza OPT (Felippa 2003), stopnie: u1 v1 θ1 u2 v2 θ2 u3 v3 θ3; Em: płaski stan naprężenia [3x3]
  function membraneOPT(x, y, Em, h, nu) {
    const x12 = x[0] - x[1],
      x23 = x[1] - x[2],
      x31 = x[2] - x[0],
      x21 = -x12,
      x32 = -x23,
      x13 = -x31;
    const y12 = y[0] - y[1],
      y23 = y[1] - y[2],
      y31 = y[2] - y[0],
      y21 = -y12,
      y32 = -y23,
      y13 = -y31;
    const A = (y21 * x13 - x21 * y13) / 2,
      A2 = 2 * A,
      A4 = 4 * A,
      V = A * h;
    const L21 = x21 * x21 + y21 * y21,
      L32 = x32 * x32 + y32 * y32,
      L13 = x13 * x13 + y13 * y13;
    const ab = 1.5,
      b0 = max((1 - 4 * nu * nu) / 2, 0.01),
      b1 = 1,
      b2 = 2,
      b3 = 1,
      b4 = 0,
      b5 = 1,
      b6 = -1,
      b7 = -1,
      b8 = -1,
      b9 = -2;
    const h2 = h / 2,
      L = [
        [h2 * y23, 0, h2 * x32],
        [0, h2 * x32, h2 * y23],
        [
          ((h2 * ab) / 6) * y23 * (y13 - y21),
          ((h2 * ab) / 6) * x32 * (x31 - x12),
          ((h2 * ab) / 3) * (x31 * y13 - x12 * y21),
        ],
        [h2 * y31, 0, h2 * x13],
        [0, h2 * x13, h2 * y31],
        [
          ((h2 * ab) / 6) * y31 * (y21 - y32),
          ((h2 * ab) / 6) * x13 * (x12 - x23),
          ((h2 * ab) / 3) * (x12 * y21 - x23 * y32),
        ],
        [h2 * y12, 0, h2 * x21],
        [0, h2 * x21, h2 * y12],
        [
          ((h2 * ab) / 6) * y12 * (y32 - y13),
          ((h2 * ab) / 6) * x21 * (x23 - x31),
          ((h2 * ab) / 3) * (x23 * y32 - x31 * y13),
        ],
      ];
    const K = new Float64Array(81);
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++) {
        let s = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += L[i][a] * Em[a][b] * L[j][b];
        K[i * 9 + j] = s / V;
      }
    const T = [
      [x32, y32, A4, x13, y13, 0, x21, y21, 0],
      [x32, y32, 0, x13, y13, A4, x21, y21, 0],
      [x32, y32, 0, x13, y13, 0, x21, y21, A4],
    ].map((r) => r.map((v) => v / A4));
    const c = A2 / 3;
    const Q = (p) => p.map((r, i) => r.map((v) => (c * v) / [L21, L32, L13][i]));
    const Q1 = Q([
        [b1, b2, b3],
        [b4, b5, b6],
        [b7, b8, b9],
      ]),
      Q2 = Q([
        [b9, b7, b8],
        [b3, b1, b2],
        [b6, b4, b5],
      ]),
      Q3 = Q([
        [b5, b6, b4],
        [b8, b9, b7],
        [b2, b3, b1],
      ]);
    const q = 1 / (4 * A * A),
      Te = [
        [q * y23 * y13 * L21, q * y31 * y21 * L32, q * y12 * y32 * L13],
        [q * x23 * x13 * L21, q * x31 * x21 * L32, q * x12 * x32 * L13],
        [q * (y23 * x31 + x32 * y13) * L21, q * (y31 * x12 + x13 * y21) * L32, q * (y12 * x23 + x21 * y32) * L13],
      ];
    const En = [0, 1, 2].map((i) =>
      [0, 1, 2].map((j) => {
        let s = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += Te[a][i] * Em[a][b] * Te[b][j];
        return s;
      }),
    );
    const Kq = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (const [P, R] of [
      [Q1, Q2],
      [Q2, Q3],
      [Q3, Q1],
    ]) {
      const S = P.map((r, i) => r.map((v, j) => (v + R[i][j]) / 2));
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          let s = 0;
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += S[a][i] * En[a][b] * S[b][j];
          Kq[i][j] += h * s;
        }
    }
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++) {
        let s = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += T[a][i] * Kq[a][b] * T[b][j];
        K[i * 9 + j] += 0.75 * b0 * A * s;
      }
    // odkształcenie średnie (część podstawowa): ε = Lᵀ u / V
    const B = [0, 1, 2].map((a) => L.map((r) => r[a] / V));
    return { K, B, A };
  }
  // płyta DKT, stopnie: w θx θy na węzeł (θx = ∂w/∂y, θy = −∂w/∂x)
  function bendB(x, y, xi, et) {
    const x23 = x[1] - x[2],
      x31 = x[2] - x[0],
      x12 = x[0] - x[1],
      y23 = y[1] - y[2],
      y31 = y[2] - y[0],
      y12 = y[0] - y[1];
    const l4 = x23 * x23 + y23 * y23,
      l5 = x31 * x31 + y31 * y31,
      l6 = x12 * x12 + y12 * y12;
    const P4 = (-6 * x23) / l4,
      P5 = (-6 * x31) / l5,
      P6 = (-6 * x12) / l6,
      t4 = (-6 * y23) / l4,
      t5 = (-6 * y31) / l5,
      t6 = (-6 * y12) / l6;
    const q4 = (3 * x23 * y23) / l4,
      q5 = (3 * x31 * y31) / l5,
      q6 = (3 * x12 * y12) / l6,
      r4 = (3 * y23 * y23) / l4,
      r5 = (3 * y31 * y31) / l5,
      r6 = (3 * y12 * y12) / l6;
    const a = 1 - 2 * xi,
      b = 1 - 2 * et;
    const Hxx = [
      P6 * a + (P5 - P6) * et,
      q6 * a - (q5 + q6) * et,
      -4 + 6 * (xi + et) + r6 * a - et * (r5 + r6),
      -P6 * a + et * (P4 + P6),
      q6 * a - et * (q6 - q4),
      -2 + 6 * xi + r6 * a + et * (r4 - r6),
      -et * (P5 + P4),
      et * (q4 - q5),
      -et * (r5 - r4),
    ];
    const Hyx = [
      t6 * a + et * (t5 - t6),
      1 + r6 * a - et * (r5 + r6),
      -q6 * a + et * (q5 + q6),
      -t6 * a + et * (t4 + t6),
      -1 + r6 * a + et * (r4 - r6),
      -q6 * a - et * (q4 - q6),
      -et * (t4 + t5),
      et * (r4 - r5),
      -et * (q4 - q5),
    ];
    const Hxe = [
      -P5 * b - xi * (P6 - P5),
      q5 * b - xi * (q5 + q6),
      -4 + 6 * (xi + et) + r5 * b - xi * (r5 + r6),
      xi * (P4 + P6),
      xi * (q4 - q6),
      -xi * (r6 - r4),
      P5 * b - xi * (P4 + P5),
      q5 * b + xi * (q4 - q5),
      -2 + 6 * et + r5 * b + xi * (r4 - r5),
    ];
    const Hye = [
      -t5 * b - xi * (t6 - t5),
      1 + r5 * b - xi * (r5 + r6),
      -q5 * b + xi * (q5 + q6),
      xi * (t4 + t6),
      xi * (r4 - r6),
      -xi * (q4 - q6),
      t5 * b - xi * (t4 + t5),
      -1 + r5 * b + xi * (r4 - r5),
      -q5 * b - xi * (q4 - q5),
    ];
    const A2 = x31 * y12 - x12 * y31,
      B = [new Float64Array(9), new Float64Array(9), new Float64Array(9)];
    for (let i = 0; i < 9; i++) {
      B[0][i] = (y31 * Hxx[i] + y12 * Hxe[i]) / A2;
      B[1][i] = (-x31 * Hyx[i] - x12 * Hye[i]) / A2;
      B[2][i] = (-x31 * Hxx[i] - x12 * Hxe[i] + y31 * Hyx[i] + y12 * Hye[i]) / A2;
    }
    return B;
  }
  // pełny trójkąt: P = 3 punkty [x,y,z], t = [t1,t2,t3] grubości w węzłach
  function shellTri(P, t, E, nu, rho) {
    const v = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
      cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nr = (a) => {
        const l = hypot(a[0], a[1], a[2]);
        return [a[0] / l, a[1] / l, a[2] / l];
      },
      dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const e1 = nr(v(P[1], P[0])),
      e3 = nr(cr(e1, v(P[2], P[0]))),
      e2 = cr(e3, e1);
    const x = [0, 1, 2].map((i) => dot(v(P[i], P[0]), e1)),
      y = [0, 1, 2].map((i) => dot(v(P[i], P[0]), e2));
    const h = (t[0] + t[1] + t[2]) / 3,
      c = E / (1 - nu * nu),
      Em = [
        [c, c * nu, 0],
        [c * nu, c, 0],
        [0, 0, (c * (1 - nu)) / 2],
      ];
    const m = membraneOPT(x, y, Em, h, nu),
      A = m.A,
      Kl = new Float64Array(324);
    const im = [0, 1, 5, 6, 7, 11, 12, 13, 17],
      ib = [2, 3, 4, 8, 9, 10, 14, 15, 16];
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) Kl[im[i] * 18 + im[j]] += m.K[i * 9 + j];
    for (const [xi, et] of [
      [0.5, 0],
      [0.5, 0.5],
      [0, 0.5],
    ]) {
      const B = bendB(x, y, xi, et),
        hg = (1 - xi - et) * t[0] + xi * t[1] + et * t[2],
        d = ((hg ** 3 / 12) * A) / 3;
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 9; j++) {
          let s = 0;
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (Em[a][b]) s += B[a][i] * Em[a][b] * B[b][j];
          Kl[ib[i] * 18 + ib[j]] += d * s;
        }
    }
    const R = [e1, e2, e3],
      K = new Float64Array(324),
      Bg = new Float64Array(6 * 18); // Bg: [ε 3; κ 3] w osiach lokalnych, stopnie globalne
    const tmp = new Float64Array(324);
    for (let i = 0; i < 18; i++)
      for (let b = 0; b < 6; b++)
        for (let c2 = 0; c2 < 3; c2++) {
          let s = 0;
          for (let a = 0; a < 3; a++) s += Kl[i * 18 + b * 3 + a] * R[a][c2];
          tmp[i * 18 + b * 3 + c2] = s;
        }
    for (let b = 0; b < 6; b++)
      for (let c2 = 0; c2 < 3; c2++)
        for (let j = 0; j < 18; j++) {
          let s = 0;
          for (let a = 0; a < 3; a++) s += R[a][c2] * tmp[(b * 3 + a) * 18 + j];
          K[(b * 3 + c2) * 18 + j] = s;
        }
    const Bc = bendB(x, y, 1 / 3, 1 / 3),
      Bl = new Float64Array(6 * 18);
    for (let a = 0; a < 3; a++)
      for (let i = 0; i < 9; i++) {
        Bl[a * 18 + im[i]] = m.B[a][i];
        Bl[(a + 3) * 18 + ib[i]] = Bc[a][i];
      }
    for (let a = 0; a < 6; a++)
      for (let b = 0; b < 6; b++)
        for (let c2 = 0; c2 < 3; c2++) {
          let s = 0;
          for (let k = 0; k < 3; k++) s += Bl[a * 18 + b * 3 + k] * R[k][c2];
          Bg[a * 18 + b * 3 + c2] = s;
        }
    return { K, B: Bg, A, h, R };
  }

  // ───────── numeracja RCM ─────────
  function rcm(n, tris) {
    const adj = Array.from({ length: n }, () => new Set());
    for (const t of tris) for (const a of t) for (const b of t) if (a !== b) adj[a].add(b);
    const bfs = (s) => {
      const lev = new Int32Array(n).fill(-1),
        q = [s];
      lev[s] = 0;
      for (let i = 0; i < q.length; i++)
        for (const b of [...adj[q[i]]].sort((p, r) => adj[p].size - adj[r].size))
          if (lev[b] < 0) {
            lev[b] = lev[q[i]] + 1;
            q.push(b);
          }
      return { q, lev };
    };
    let s = 0;
    for (let k = 0; k < 4; k++) {
      const { q } = bfs(s);
      s = q[q.length - 1];
    }
    const { q } = bfs(s);
    if (q.length < n) throw Error('siatka niespójna: ' + q.length + '/' + n);
    const pos = new Int32Array(n);
    q.reverse().forEach((v, i) => (pos[v] = i));
    return pos;
  }

  /* Model: { X: [[x,y,z]], T: [[a,b,c]], t: grubości w węzłach, E, nu, rho,
              springs: [{node, k:[kx,ky,kz,(krx,kry,krz)]}], masses: [{node, m}] , tT: grubości na trójkąt (zamiast t), rhoExtra: masa dodatkowa na m² na trójkąt } */
  function build(m) {
    const n = m.X.length,
      N = 6 * n,
      pos = rcm(n, m.T.concat(m.links || []));
    let bw = 0;
    for (const t of m.T) for (const a of t) for (const b of t) bw = max(bw, abs(pos[a] - pos[b]));
    for (const l of m.links || []) bw = max(bw, abs(pos[l[0]] - pos[l[1]]));
    bw = bw * 6 + 5;
    const w = bw + 1,
      K = new Float64Array(N * w);
    const add = (i, j, v) => {
      if (i >= j) K[i * w + (j - i + bw)] += v;
    };
    const el = [],
      M = []; // masa jako lista trójkątów (mnożenie M·v bez macierzy)
    for (let q = 0; q < m.T.length; q++) {
      const t = m.T[q],
        s = shellTri(
          t.map((i) => m.X[i]),
          m.tT ? m.tT[q] : t.map((i) => m.t[i]),
          m.E,
          m.nu,
          m.rho,
        );
      el.push(s);
      for (let a = 0; a < 3; a++)
        for (let c = 0; c < 6; c++)
          for (let b = 0; b < 3; b++)
            for (let d = 0; d < 6; d++) add(pos[t[a]] * 6 + c, pos[t[b]] * 6 + d, s.K[(a * 6 + c) * 18 + b * 6 + d]);
      const ex = m.rhoExtra ? m.rhoExtra[q] : 0;
      M.push({ p: t.map((i) => pos[i] * 6), m: (m.rho * s.h + ex) * s.A, r: (((m.rho * s.h ** 3) / 12) * s.A) / 3 });
    }
    for (const s of m.springs || [])
      for (let c = 0; c < s.k.length; c++) add(pos[s.node] * 6 + c, pos[s.node] * 6 + c, s.k[c]);
    return {
      n,
      N,
      bw,
      w,
      K,
      pos,
      el,
      M,
      masses: (m.masses || []).map((q) => ({ p: pos[q.node] * 6, m: q.m })),
      model: m,
    };
  }
  function mulM(S, v, out) {
    if (S.razyM) return S.razyM(v, out); // inny element niż powłoka (plaskownik.js)
    // masa: zgodna liniowa (1/2) + skupiona (1/2)
    out.fill(0);
    for (const e of S.M) {
      const [a, b, c] = e.p,
        k = e.m / 12;
      for (let i = 0; i < 3; i++) {
        const x = v[a + i],
          y = v[b + i],
          z = v[c + i],
          s = x + y + z;
        out[a + i] += k * (0.5 * (s + x) + 0.5 * 4 * x);
        out[b + i] += k * (0.5 * (s + y) + 0.5 * 4 * y);
        out[c + i] += k * (0.5 * (s + z) + 0.5 * 4 * z);
      }
      for (let i = 3; i < 6; i++) {
        out[a + i] += e.r * v[a + i];
        out[b + i] += e.r * v[b + i];
        out[c + i] += e.r * v[c + i];
      }
    }
    for (const q of S.masses) for (let i = 0; i < 3; i++) out[q.p + i] += q.m * v[q.p + i];
  }
  function factor(S, sig) {
    // K + sig·M = L Lᵀ, pasmo
    const { N, bw, w } = S,
      L = Float64Array.from(S.K);
    if (sig && S.dodajM) S.dodajM(L, sig);
    else if (sig) {
      for (const e of S.M)
        for (const p of e.p) {
          for (const q of e.p)
            if (q <= p)
              for (let i = 0; i < 3; i++) L[(p + i) * w + (q - p) + bw] += sig * e.m * (p === q ? 1 / 4 : 1 / 24);
          for (let i = 3; i < 6; i++) L[(p + i) * w + bw] += sig * e.r;
        }
      for (const q of S.masses) for (let i = 0; i < 3; i++) L[(q.p + i) * w + bw] += sig * q.m;
    }
    for (let i = 0; i < N; i++) {
      const ri = i * w,
        lo = max(0, i - bw);
      for (let j = lo; j <= i; j++) {
        const rj = j * w,
          k0 = max(lo, j - bw);
        let s = L[ri + j - i + bw];
        const a = ri - i + bw,
          b = rj - j + bw;
        for (let k = k0; k < j; k++) s -= L[a + k] * L[b + k];
        if (j < i) L[ri + j - i + bw] = s / L[rj + bw];
        else {
          if (s <= 0) throw Error('macierz nie jest dodatnio określona, wiersz ' + i);
          L[ri + bw] = sqrt(s);
        }
      }
    }
    return L;
  }
  function solve(S, L, x) {
    const { N, bw, w } = S;
    for (let i = 0; i < N; i++) {
      let s = x[i];
      const a = i * w - i + bw;
      for (let k = max(0, i - bw); k < i; k++) s -= L[a + k] * x[k];
      x[i] = s / L[i * w + bw];
    }
    for (let i = N - 1; i >= 0; i--) {
      const s = x[i] / L[i * w + bw];
      x[i] = s;
      const a = i * w - i + bw;
      for (let k = max(0, i - bw); k < i; k++) x[k] -= L[a + k] * s;
    }
  }
  // k najniższych modów; free: ciało swobodne (przesunięcie widma), fs: skala częstotliwości [Hz]
  // Wersja wzorcowa (iteracja podprzestrzeni): wolniejsza, używana w teście jako niezależne sprawdzenie Lanczosa.
  function modesWzorzec(S, k, { free = false, fs = 50, tol = 1e-12, maxIt = 60 } = {}) {
    const { N } = S,
      p = k + 12,
      sig = free ? (2 * PI * fs) ** 2 : 0,
      L = factor(S, sig);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    let X = Array.from({ length: p }, () => Float64Array.from({ length: N }, rnd));
    const MX = X.map(() => new Float64Array(N)),
      Mq = new Float64Array(N);
    let old = null,
      lam;
    for (let it = 0; it < maxIt; it++) {
      const Y = X.map((x, i) => {
        mulM(S, x, MX[i]);
        const y = Float64Array.from(MX[i]);
        solve(S, L, y);
        return y;
      });
      // rzut: (K+σM_L) y = M x ;  a = yᵀ M x, b = yᵀ M y
      const A = new Float64Array(p * p),
        B = new Float64Array(p * p);
      for (let i = 0; i < p; i++) {
        mulM(S, Y[i], Mq);
        for (let j = 0; j <= i; j++) {
          let a = 0,
            b = 0;
          const yj = Y[j],
            mx = MX[j],
            yi = Y[i];
          for (let q = 0; q < N; q++) {
            a += yi[q] * mx[q];
            b += Mq[q] * yj[q];
          }
          A[i * p + j] = A[j * p + i] = a;
          B[i * p + j] = B[j * p + i] = b;
        }
      }
      // uogólnione: B c = μ A c, μ=1/(λ+σ)
      const C = Float64Array.from(A); // Cholesky A
      for (let i = 0; i < p; i++)
        for (let j = 0; j <= i; j++) {
          let s = C[i * p + j];
          for (let q = 0; q < j; q++) s -= C[i * p + q] * C[j * p + q];
          C[i * p + j] = i === j ? sqrt(max(s, 1e-300)) : s / C[j * p + j];
        }
      const G = new Float64Array(p * p);
      for (let c = 0; c < p; c++)
        for (let i = 0; i < p; i++) {
          let s = B[i * p + c];
          for (let q = 0; q < i; q++) s -= C[i * p + q] * G[q * p + c];
          G[i * p + c] = s / C[i * p + i];
        }
      const H = new Float64Array(p * p);
      for (let r = 0; r < p; r++)
        for (let i = 0; i < p; i++) {
          let s = G[r * p + i];
          for (let q = 0; q < i; q++) s -= C[i * p + q] * H[r * p + q];
          H[r * p + i] = s / C[i * p + i];
        }
      const e = eigSym(H, p);
      lam = new Float64Array(p);
      const nX = [];
      for (let m = 0; m < p; m++) {
        const row = p - 1 - m,
          mu = e.d[row];
        lam[m] = 1 / mu - sig;
        const c = new Float64Array(p);
        for (let i = p - 1; i >= 0; i--) {
          let s = e.V[row * p + i];
          for (let q = i + 1; q < p; q++) s -= C[q * p + i] * c[q];
          c[i] = s / C[i * p + i];
        }
        const x = new Float64Array(N);
        for (let i = 0; i < p; i++) {
          const ci = c[i],
            yi = Y[i];
          for (let q = 0; q < N; q++) x[q] += ci * yi[q];
        }
        nX.push(x);
      }
      X = nX;
      let ch = 0;
      if (old) for (let i = 0; i < k; i++) ch = max(ch, abs(lam[i] - old[i]) / (abs(lam[i]) + sig + 1e-9));
      old = lam;
      if (it > 2 && ch < tol) break;
    }
    // normalizacja masowa i powrót do numeracji użytkownika
    const Phi = [],
      f = new Float64Array(k);
    for (let i = 0; i < k; i++) {
      mulM(S, X[i], Mq);
      let s = 0;
      for (let q = 0; q < N; q++) s += Mq[q] * X[i][q];
      s = 1 / sqrt(s);
      const v = new Float64Array(N);
      for (let a = 0; a < S.n; a++) for (let c = 0; c < 6; c++) v[a * 6 + c] = X[i][S.pos[a] * 6 + c] * s;
      Phi.push(v);
      f[i] = sqrt(max(lam[i], 0)) / 2 / PI;
    }
    return { lam: Float64Array.from(lam.subarray(0, k)), f, Phi };
  }
  /* k najniższych modów blokowym Lanczosem na operatorze (K+σM)⁻¹M w iloczynie skalarnym M.
     Blok 3 wektorów wystarcza na pary tonów o dokładnie tej samej częstotliwości. Pełna reortogonalizacja. */
  function modes(S, k, { free = false, fs = 50, tol = 1e-10, blok = 3 } = {}) {
    const { N } = S;
    const sig = free ? (2 * PI * fs) ** 2 : 0;
    const L = factor(S, sig);
    let ziarno = 7;
    const los = () => (ziarno = (ziarno * 16807) % 2147483647) / 2147483647 - 0.5;
    const ile = min(N, 3 * k + 60);
    const Q = [];
    const MQ = [];
    const H = Array.from({ length: ile + blok }, () => new Float64Array(ile + blok));
    // dokłada w do bazy po ortogonalizacji; zwraca normę reszty
    const doloz = (w) => {
      const Mw = new Float64Array(N);
      for (let obieg = 0; obieg < 2; obieg++) {
        for (let j = 0; j < Q.length; j++) {
          const q = Q[j];
          const mq = MQ[j];
          let c = 0;
          for (let i = 0; i < N; i++) c += w[i] * mq[i];
          for (let i = 0; i < N; i++) w[i] -= c * q[i];
        }
      }
      mulM(S, w, Mw);
      let n = 0;
      for (let i = 0; i < N; i++) n += w[i] * Mw[i];
      n = sqrt(max(n, 0));
      if (n < 1e-14) return 0;
      for (let i = 0; i < N; i++) {
        w[i] /= n;
        Mw[i] /= n;
      }
      Q.push(w);
      MQ.push(Mw);
      return n;
    };
    for (let b = 0; b < blok; b++) {
      const x = Float64Array.from({ length: N }, los);
      const y = new Float64Array(N);
      mulM(S, x, y);
      solve(S, L, y);
      doloz(y);
    }
    let e = null;
    let gotowe = 0;
    for (let j = 0; j < Q.length && j < ile; j++) {
      const w = Float64Array.from(MQ[j]);
      solve(S, L, w);
      for (let i = 0; i < Q.length; i++) {
        let c = 0;
        const mq = MQ[i];
        for (let q = 0; q < N; q++) c += w[q] * mq[q];
        H[i][j] = c;
      }
      const przed = Q.length;
      const n = doloz(w);
      if (n) H[przed][j] = n;
      gotowe = j + 1;
      // co kilka kroków: czy k największych wartości operatora już się ustaliło (reszta z nieużytych wierszy H)
      if (gotowe >= k + 2 * blok && (gotowe % 8 === 0 || gotowe === ile)) {
        const A = new Float64Array(gotowe * gotowe);
        for (let a = 0; a < gotowe; a++)
          for (let c = 0; c <= a; c++)
            A[a * gotowe + c] = A[c * gotowe + a] = (H[a][c] + H[c][a]) / (H[c][a] || a - c <= blok ? 2 : 1);
        e = eigSym(A, gotowe);
        let r = 0;
        for (let m = 0; m < k; m++) {
          const v = e.V.subarray((gotowe - 1 - m) * gotowe, (gotowe - m) * gotowe);
          let s = 0;
          for (let a = gotowe; a < Q.length; a++) {
            let q = 0;
            for (let c = max(0, gotowe - 2 * blok); c < gotowe; c++) q += H[a][c] * v[c];
            s += q * q;
          }
          r = max(r, sqrt(s) / e.d[gotowe - 1 - m]);
        }
        if (r < sqrt(tol)) break; // błąd wartości własnej ~ r²
      }
    }
    const lam = new Float64Array(k);
    const f = new Float64Array(k);
    const Phi = [];
    for (let m = 0; m < k; m++) {
      const wiersz = gotowe - 1 - m;
      lam[m] = 1 / e.d[wiersz] - sig;
      f[m] = sqrt(max(lam[m], 0)) / 2 / PI;
      const x = new Float64Array(N);
      for (let j = 0; j < gotowe; j++) {
        const c = e.V[wiersz * gotowe + j];
        const q = Q[j];
        for (let i = 0; i < N; i++) x[i] += c * q[i];
      }
      const v = new Float64Array(N),
        ss = S.ss || 6; // stopnie swobody na węzeł
      for (let a = 0; a < S.n; a++) for (let c = 0; c < ss; c++) v[a * ss + c] = x[S.pos[a] * ss + c];
      Phi.push(v);
    }
    return { lam, f, Phi, krokow: gotowe };
  }
  return { eigSym, shellTri, build, factor, solve, mulM, modes, modesWzorzec, membraneOPT, bendB };
})();
if (typeof module !== 'undefined') module.exports = Powloka;
