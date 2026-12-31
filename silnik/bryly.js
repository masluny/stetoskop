/* Elementy bryłowe obcych modeli: z postaci drgań policzonych gdzie indziej odtwarza naprężenia modalne, masę i energię.
   Przy okazji sprawdza plik: energia odkształcenia i kinetyczna muszą dać tę samą częstotliwość, którą podał solwer.
   Zły układ jednostek, pominięte elementy albo pomylone pliki wychodzą tu od razu. */
const Bryly = (() => {
  const Ci = typeof Cienkie !== 'undefined' ? Cienkie : require('./cienkie.js');
  const { PI, sqrt, abs, min, max, hypot, floor, ceil } = Math;

  // ───────── funkcje kształtu: jednomiany x^a y^b z^c (1−z)^d, współczynniki z warunku N_i(węzeł_j) = δ_ij ─────────
  const KR = {
    tet: [
      [0, 1],
      [1, 2],
      [0, 2],
      [0, 3],
      [1, 3],
      [2, 3],
    ],
    hex: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ],
    pri: [
      [0, 1],
      [1, 2],
      [2, 0],
      [3, 4],
      [4, 5],
      [5, 3],
      [0, 3],
      [1, 4],
      [2, 5],
    ],
    pir: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
    ],
  };
  const NAR = {
    tet: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    hex: [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
    pri: [
      [0, 0, -1],
      [1, 0, -1],
      [0, 1, -1],
      [0, 0, 1],
      [1, 0, 1],
      [0, 1, 1],
    ],
    pir: [
      [-1, -1, 0],
      [1, -1, 0],
      [1, 1, 0],
      [-1, 1, 0],
      [0, 0, 1],
    ],
  };
  // ściany: narożniki na zewnątrz (kolejność nieważna, zwrot ustala środek elementu)
  const SC = {
    tet: [
      [0, 2, 1],
      [0, 1, 3],
      [1, 2, 3],
      [2, 0, 3],
    ],
    hex: [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ],
    pri: [
      [0, 2, 1],
      [3, 4, 5],
      [0, 1, 4, 3],
      [1, 2, 5, 4],
      [2, 0, 3, 5],
    ],
    pir: [
      [0, 3, 2, 1],
      [0, 1, 4],
      [1, 2, 4],
      [2, 3, 4],
      [3, 0, 4],
    ],
  };
  const Q1 = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const BAZA = {
    tet4: Q1,
    tet10: [...Q1, [2, 0, 0], [0, 2, 0], [0, 0, 2], [1, 1, 0], [0, 1, 1], [1, 0, 1]],
    hex8: [...Q1, [1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1]],
    hex20: [
      ...Q1,
      [1, 1, 0],
      [0, 1, 1],
      [1, 0, 1],
      [1, 1, 1],
      [2, 0, 0],
      [0, 2, 0],
      [0, 0, 2],
      [2, 1, 0],
      [2, 0, 1],
      [1, 2, 0],
      [0, 2, 1],
      [1, 0, 2],
      [0, 1, 2],
      [2, 1, 1],
      [1, 2, 1],
      [1, 1, 2],
    ],
    pri6: [...Q1, [1, 0, 1], [0, 1, 1]],
    pri15: [
      ...Q1,
      [1, 0, 1],
      [0, 1, 1],
      [2, 0, 0],
      [1, 1, 0],
      [0, 2, 0],
      [2, 0, 1],
      [1, 1, 1],
      [0, 2, 1],
      [0, 0, 2],
      [1, 0, 2],
      [0, 1, 2],
    ],
    pir5: [...Q1, [1, 1, 0, -1]],
    pir13: [
      ...Q1,
      [2, 0, 0],
      [0, 2, 0],
      [0, 0, 2],
      [1, 1, 0],
      [0, 1, 1],
      [1, 0, 1],
      [1, 1, 1, -1],
      [2, 1, 0, -1],
      [1, 2, 0, -1],
    ],
  };
  const pot = (x, n) => (n === 0 ? 1 : n === 1 ? x : n === -1 ? 1 / x : n === 2 ? x * x : x ** n);
  function jednomian([a, b, c, d = 0], x, y, z) {
    const w = d ? max(1e-9, 1 - z) : 1;
    const X = pot(x, a),
      Y = pot(y, b),
      Z = pot(z, c),
      W = d ? pot(w, d) : 1;
    return [
      X * Y * Z * W,
      a ? a * pot(x, a - 1) * Y * Z * W : 0,
      b ? b * X * pot(y, b - 1) * Z * W : 0,
      (c ? c * pot(z, c - 1) * W : 0) * X * Y + (d ? X * Y * Z * -d * pot(w, d - 1) : 0),
    ];
  }
  function odwroc(A) {
    const n = A.length;
    const M = A.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      const d = M[i][i];
      for (let j = i; j < 2 * n; j++) M[i][j] /= d;
      for (let k = 0; k < n; k++)
        if (k !== i && M[k][i]) {
          const f = M[k][i];
          for (let j = i; j < 2 * n; j++) M[k][j] -= f * M[i][j];
        }
    }
    return M.map((r) => r.slice(n));
  }
  const TYPY = {};
  function typ(t) {
    if (TYPY[t]) return TYPY[t];
    const r = t.slice(0, 3);
    const n = +t.slice(3);
    const nn = NAR[r].length;
    const w = [
      ...NAR[r],
      ...(n > nn ? KR[r].map(([a, b]) => [0, 1, 2].map((i) => (NAR[r][a][i] + NAR[r][b][i]) / 2)) : []),
    ];
    const V = w.map((p) => BAZA[t].map((b) => jednomian(b, ...p)[0]));
    if (t === 'pir13' || t === 'pir5')
      w.forEach((p, i) => p[2] === 1 && (V[i] = BAZA[t].map(([a, b]) => (a || b ? 0 : 1)))); // granica w wierzchołku
    const C = odwroc(V); // C[jednomian][węzeł]
    const ksztalt = (p) => {
      const N = new Float64Array(n),
        D = new Float64Array(3 * n);
      BAZA[t].forEach((b, j) => {
        const [v, x, y, z] = jednomian(b, ...p);
        for (let i = 0; i < n; i++) {
          const c = C[j][i];
          N[i] += c * v;
          D[3 * i] += c * x;
          D[3 * i + 1] += c * y;
          D[3 * i + 2] += c * z;
        }
      });
      return { N, D };
    };
    // punkty Gaussa: [naprężenia i sztywność], [masa]
    const G = { K: punkty(r, n, false), M: punkty(r, n, true) };
    const fK = G.K.map((g) => ({ w: g[3], p: g, ...ksztalt(g) })),
      fM = G.M.map((g) => ({ w: g[3], ...ksztalt(g) }));
    // ekstrapolacja z punktów Gaussa do narożników (najmniejsze kwadraty w prostej bazie)
    const pros = {
      tet4: [[0, 0, 0]],
      tet10: Q1,
      hex8: BAZA.hex8,
      hex20: BAZA.hex8,
      pri6: BAZA.pri6,
      pri15: BAZA.pri6,
      pir5: [[0, 0, 0]],
      pir13: Q1,
    }[t];
    const P = G.K.map((g) => pros.map((b) => jednomian(b, ...g)[0]));
    const PtP = odwroc(
      pros.map((_, i) => pros.map((__, j) => P.reduce((s, q) => s + q[i] * q[j], 0) + (i === j ? 1e-12 : 0))),
    );
    const EX = NAR[r].map((p) => {
      const b = pros.map((q) => jednomian(q, ...p)[0]);
      return P.map((q) => b.reduce((s, v, i) => s + v * PtP[i].reduce((a, c, j) => a + c * q[j], 0), 0));
    });
    return (TYPY[t] = { t, r, n, nn, ksztalt, fK, fM, EX, kr: n > nn ? KR[r] : [], wezly: w });
  }
  const g2 = [
      [-1 / sqrt(3), 1],
      [1 / sqrt(3), 1],
    ],
    g3 = [
      [-sqrt(0.6), 5 / 9],
      [0, 8 / 9],
      [sqrt(0.6), 5 / 9],
    ],
    g4 = [0.3399810435848563, 0.8611363115940526].flatMap((x, i) =>
      [-1, 1].map((s) => [s * x, [0.6521451548625461, 0.3478548451374538][i]]),
    );
  function punkty(r, n, masa) {
    const O = [];
    if (r === 'hex') {
      const g = masa && n > 8 ? g3 : g2;
      for (const a of g) for (const b of g) for (const c of g) O.push([a[0], b[0], c[0], a[1] * b[1] * c[1]]);
    } else if (r === 'pri') {
      const T =
        masa && n > 6
          ? [
              [0.445948490915965, 0.223381589678011],
              [0.091576213509771, 0.109951743655322],
            ].flatMap(([a, w]) => [
              [a, a, w / 2],
              [1 - 2 * a, a, w / 2],
              [a, 1 - 2 * a, w / 2],
            ])
          : [
              [1 / 6, 1 / 6, 1 / 6],
              [2 / 3, 1 / 6, 1 / 6],
              [1 / 6, 2 / 3, 1 / 6],
            ];
      for (const a of T) for (const c of masa && n > 6 ? g3 : g2) O.push([a[0], a[1], c[0], a[2] * c[1]]);
    } else if (r === 'tet') {
      if (!masa && n === 4) return [[0.25, 0.25, 0.25, 1 / 6]];
      if (!masa || n === 4) {
        const a = 0.5854101966249685,
          b = 0.1381966011250105;
        return [
          [b, b, b],
          [a, b, b],
          [b, a, b],
          [b, b, a],
        ].map((p) => [...p, 1 / 24]);
      }
      // stopień 4 z zapasem: sześcian ściśnięty do czworościanu
      for (const [a, wa] of g4)
        for (const [b, wb] of g4)
          for (const [c, wc] of g4) {
            const u = (a + 1) / 2,
              v = (b + 1) / 2,
              w = (c + 1) / 2;
            O.push([u * (1 - v) * (1 - w), v * (1 - w), w, (wa * wb * wc * (1 - v) * (1 - w) ** 2) / 8]);
          }
    } else
      for (const [a, wa] of masa ? g3 : g2)
        for (const [b, wb] of masa ? g3 : g2)
          for (const [c, wc] of masa ? g4 : g2) {
            const w = (c + 1) / 2;
            O.push([a * (1 - w), b * (1 - w), w, (wa * wb * wc * (1 - w) ** 2) / 2]);
          }
    return O;
  }

  // współrzędne węzłów elementu; brakujący węzeł na krawędzi = średnia z jej końców
  function wezlyEl(T, w, X, out, nk = 1, skl = 3) {
    for (let i = 0; i < T.n; i++) {
      const v = w[i];
      if (v >= 0) for (let c = 0; c < skl * nk; c++) out[i * skl * nk + c] = X[v * skl * nk + c];
      else {
        const [a, b] = T.kr[i - T.nn];
        for (let c = 0; c < skl * nk; c++)
          out[i * skl * nk + c] = (X[w[a] * skl * nk + c] + X[w[b] * skl * nk + c]) / 2;
      }
    }
    return out;
  }
  const J3 = new Float64Array(9),
    JI = new Float64Array(9);
  function jakobian(D, x, n) {
    J3.fill(0);
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) J3[a * 3 + b] += D[3 * i + a] * x[3 * i + b];
    const [a, b, c, d, e, f, g, h, k] = J3;
    const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
    JI[0] = (e * k - f * h) / det;
    JI[1] = (c * h - b * k) / det;
    JI[2] = (b * f - c * e) / det;
    JI[3] = (f * g - d * k) / det;
    JI[4] = (a * k - c * g) / det;
    JI[5] = (c * d - a * f) / det;
    JI[6] = (d * h - e * g) / det;
    JI[7] = (b * g - a * h) / det;
    JI[8] = (a * e - b * d) / det;
    return det;
  }

  /* model z czytnika + drgania → baza modalna w jednostkach pliku.
     S[węzeł*6*nm + składowa*nm + mod]: naprężenia xx yy zz xy yz zx przy φ unormowanym do masy 1 */
  function przygotuj(model, drgania) {
    const nw = model.nr.length;
    const nm = drangeOk(drgania);
    const gdzie = new Map();
    model.nr.forEach((id, i) => gdzie.set(id, i));
    // przemieszczenia w kolejności węzłów modelu, mody obok siebie
    const U = new Float64Array(nw * 3 * nm);
    const cienkie = model.elementy.some((e) => Ci.powloka(e.typ) || Ci.belka(e.typ));
    if (cienkie && !(drgania[0].r && drgania[0].r.length))
      throw Error(
        'Model ma powłoki albo belki, a plik wyników nie ma obrotów węzłów. Zapisz wszystkie sześć stopni swobody.',
      );
    const Ob = cienkie || (model.masy && model.masy.length) ? new Float64Array(nw * 3 * nm) : null;
    drgania.forEach((t, k) => {
      let ile = 0;
      t.nr.forEach((id, i) => {
        const w = gdzie.get(id);
        if (w === undefined) return;
        ile++;
        for (let c = 0; c < 3; c++) U[(w * 3 + c) * nm + k] = t.u[3 * i + c];
        if (Ob && t.r) for (let c = 0; c < 3; c++) Ob[(w * 3 + c) * nm + k] = t.r[3 * i + c];
      });
      if (ile < nw * 0.5)
        throw Error(
          `Plik wyników nie pasuje do modelu: ma ${ile} z ${nw} węzłów siatki. Sprawdź, czy oba pliki są z tego samego liczenia.`,
        );
      if (ile < nw && k === 0) uzupelnij(model, U, nm, t, gdzie);
    });
    if (cienkie) Ci.poprawObroty(model, U, Ob, nm);
    const S = new Float64Array(nw * 6 * nm),
      waga = new Float64Array(nw);
    const en = new Float64Array(nm),
      mas = new Float64Array(nm),
      masR = new Float64Array(nm); // masa skupiona po równo w węzłach: tak domyślnie liczy Nastran
    let V = 0,
      masa = 0;
    const x = new Float64Array(60),
      u = new Float64Array(60 * nm);
    const napG = new Float64Array(8 * 6 * nm);
    let zle = 0;
    const Vel = new Float64Array(model.elementy.length);
    // siły w powłokach i belkach: [element: początek w Sc]
    let Sc = null,
      og = null,
      pole = 0,
      Vb = 0,
      masaD = 0;
    if (cienkie) {
      og = new Int32Array(model.elementy.length);
      let d = 0;
      model.elementy.forEach((el, i) => {
        og[i] = d;
        d += Ci.powloka(el.typ) ? Ci.OPIS[el.typ].G.length * 12 * nm : Ci.belka(el.typ) ? 6 * nm : 0;
      });
      Sc = new Float32Array(d);
    }
    const r = cienkie ? new Float64Array(24 * nm) : null;
    model.elementy.forEach((el, ie) => {
      const m = model.materialy[el.mat];
      if (cienkie && (Ci.powloka(el.typ) || Ci.belka(el.typ))) {
        if (!m || !(m.E > 0) || !(m.nu >= 0 && m.nu < 0.4999))
          throw Error(`Materiał ${el.mat}: brak poprawnego modułu Younga albo liczby Poissona.`);
        el.w.forEach((v, i) => {
          for (let c = 0; c < 3; c++) x[3 * i + c] = model.X[3 * v + c];
          for (let q = 0; q < 3 * nm; q++) {
            u[i * 3 * nm + q] = U[v * 3 * nm + q];
            r[i * 3 * nm + q] = Ob[v * 3 * nm + q];
          }
        });
        const s = new Float64Array(Ci.powloka(el.typ) ? 48 * nm : 6 * nm);
        const w = (Ci.powloka(el.typ) ? Ci.elPowloki : Ci.elBelki)(el, m, x, u, r, nm, en, mas, masR, s);
        Sc.set(s.subarray(0, (og[ie + 1] ?? Sc.length) - og[ie]), og[ie]);
        V += w.V;
        Vel[ie] = w.V;
        masa += w.V * m.rho;
        masaD += w.masa - w.V * m.rho;
        pole += w.pole || 0;
        return;
      }
      const T = typ(el.typ);
      if (!m || !(m.E > 0) || !(m.nu >= 0 && m.nu < 0.4999))
        throw Error(`Materiał ${el.mat}: brak poprawnego modułu Younga albo liczby Poissona.`);
      if (!(m.rho > 0)) throw Error(`Materiał ${el.mat} nie ma gęstości. Bez niej nie da się policzyć drgań.`);
      wezlyEl(T, el.w, model.X, x);
      wezlyEl(T, el.w, U, u, nm);
      const la = (m.E * m.nu) / (1 + m.nu) / (1 - 2 * m.nu),
        G = m.E / 2 / (1 + m.nu);
      const w8 = T.t === 'hex8' ? wewnetrzne(T, x, la, G) : null;
      let ve = 0;
      T.fK.forEach((g, ig) => {
        const det = jakobian(g.D, x, T.n);
        if (!(det > 0)) zle++;
        const dv = abs(det) * g.w;
        ve += dv;
        // gradient: H[a][b] = ∂u_a/∂x_b dla każdego modu
        const o = ig * 6 * nm;
        for (let k = 0; k < nm; k++) {
          let xx = 0,
            yy = 0,
            zz = 0,
            xy = 0,
            yz = 0,
            zx = 0;
          for (let i = 0; i < T.n; i++) {
            const d0 = g.D[3 * i],
              d1 = g.D[3 * i + 1],
              d2 = g.D[3 * i + 2];
            const dx = JI[0] * d0 + JI[1] * d1 + JI[2] * d2,
              dy = JI[3] * d0 + JI[4] * d1 + JI[5] * d2,
              dz = JI[6] * d0 + JI[7] * d1 + JI[8] * d2;
            const a = u[i * 3 * nm + k],
              b = u[(i * 3 + 1) * nm + k],
              c = u[(i * 3 + 2) * nm + k];
            xx += dx * a;
            yy += dy * b;
            zz += dz * c;
            xy += dy * a + dx * b;
            yz += dz * b + dy * c;
            zx += dx * c + dz * a;
          }
          if (w8) {
            const e = w8(ig, u, nm, k);
            xx += e[0];
            yy += e[1];
            zz += e[2];
            xy += e[3];
            yz += e[4];
            zx += e[5];
          }
          const tr = la * (xx + yy + zz);
          const s = [tr + 2 * G * xx, tr + 2 * G * yy, tr + 2 * G * zz, G * xy, G * yz, G * zx];
          for (let c = 0; c < 6; c++) napG[o + c * nm + k] = s[c];
          en[k] += dv * (s[0] * xx + s[1] * yy + s[2] * zz + s[3] * xy + s[4] * yz + s[5] * zx);
        }
      });
      for (const g of T.fM) {
        const dv = abs(jakobian(g.D, x, T.n)) * g.w * m.rho;
        for (let k = 0; k < nm; k++)
          for (let c = 0; c < 3; c++) {
            let s = 0;
            for (let i = 0; i < T.n; i++) s += g.N[i] * u[(i * 3 + c) * nm + k];
            mas[k] += dv * s * s;
          }
      }
      for (let k = 0; k < nm; k++) {
        let s = 0;
        for (let i = 0; i < T.n * 3; i++) s += u[i * nm + k] ** 2;
        masR[k] += (s * ve * m.rho) / T.n;
      }
      V += ve;
      Vb += ve;
      Vel[ie] = ve;
      masa += ve * m.rho;
      // naprężenia w węzłach: średnia z elementów ważona objętością
      const nar = [];
      for (let i = 0; i < T.nn; i++) {
        const q = new Float64Array(6 * nm);
        T.EX[i].forEach((c, ig) => {
          for (let j = 0; j < 6 * nm; j++) q[j] += c * napG[ig * 6 * nm + j];
        });
        nar.push(q);
      }
      for (let i = 0; i < T.n; i++) {
        const v = el.w[i];
        if (v < 0) continue;
        waga[v] += ve;
        const [a, b] = i < T.nn ? [i, i] : T.kr[i - T.nn];
        for (let j = 0; j < 6 * nm; j++) S[v * 6 * nm + j] += (ve * (nar[a][j] + nar[b][j])) / 2;
      }
    });
    for (const q of model.masy || []) {
      masaD += q.m;
      for (let k = 0; k < nm; k++) {
        const [a, b, c] = [0, 1, 2].map((i) => U[(q.w * 3 + i) * nm + k]),
          [d, e, f] = [0, 1, 2].map((i) => Ob[(q.w * 3 + i) * nm + k]);
        const v =
          q.m *
          ((a + e * q.x[2] - f * q.x[1]) ** 2 +
            (b + f * q.x[0] - d * q.x[2]) ** 2 +
            (c + d * q.x[1] - e * q.x[0]) ** 2);
        mas[k] += v;
        masR[k] += v;
      }
    }
    for (const q of model.sprezyny || [])
      for (let k = 0; k < nm; k++) {
        const [a, b] = q.kon.map((p) =>
          p ? [0, 1, 2].reduce((s, c) => s + p.d[c] * (p.c < 3 ? U : Ob || U)[(p.w * 3 + c) * nm + k], 0) : 0,
        );
        en[k] += q.k * (a - b) ** 2;
      }
    if (!(masa > 0))
      throw Error(`Materiał ${model.elementy[0].mat} nie ma gęstości. Bez niej nie da się policzyć drgań.`);
    if (zle > model.elementy.length * 0.02)
      throw Error(`Siatka ma ${zle} odwróconych elementów. Sprawdź kolejność węzłów.`);
    for (let i = 0; i < nw; i++) for (let j = 0; j < 6 * nm; j++) S[i * 6 * nm + j] /= waga[i] || 1;
    // normowanie do masy modalnej 1
    const f = drgania.map((t) => t.f);
    const kontrola = sprawdz(f, en, mas, masR);
    for (let k = 0; k < nm; k++) {
      const s = 1 / sqrt(mas[k]);
      for (let i = 0; i < nw * 3; i++) U[i * nm + k] *= s;
      for (let i = 0; i < nw * 6; i++) S[i * nm + k] *= s;
      if (Sc) for (let i = k; i < Sc.length; i += nm) Sc[i] *= s;
    }
    const lam = Float64Array.from(f, (v) => (2 * PI * v) ** 2);
    return {
      model,
      nm,
      f: Float64Array.from(f),
      lam,
      U,
      S,
      V,
      Vb,
      pole,
      cienkie: cienkie ? { nm, Sc, og } : null,
      masa: masa + masaD,
      Vel,
      kontrola,
      E: srednia(model, Vel, 'E'),
      nu: srednia(model, Vel, 'nu'),
      rho: masa / V,
    };
  }
  /* Zgodność pliku: częstotliwość z energii odtworzonych z kształtu drgań kontra częstotliwość z pliku.
     Mody z zerową częstotliwością (ruch swobodnej bryły) nie mają czego porównywać. */
  function sprawdz(f, en, mas, masR) {
    const top = max(...f);
    const jakie = f.map((v) => v > 1e-3 * top);
    const licz = (m) => f.map((v, k) => sqrt(max(0, en[k] / m[k])) / 2 / PI / v - 1);
    const odch = (r) => {
      const s = r
        .filter((_, k) => jakie[k])
        .map(abs)
        .sort((a, b) => a - b);
      return s.length ? s[s.length >> 1] : NaN;
    };
    const [a, b] = [licz(mas), licz(masR)];
    const skupiona = odch(b) < odch(a);
    const r = skupiona ? b : a;
    return {
      mody: f.map((v, k) => ({
        f: v,
        sztywny: !jakie[k],
        roznica: jakie[k] ? r[k] : 0,
        fSpojna: jakie[k] ? v * (1 + a[k]) : v,
      })),
      skupiona,
      mediana: odch(r),
      sztywne: jakie.filter((v) => !v).length,
    };
  }
  const srednia = (m, Vel, co) => {
    let a = 0,
      b = 0;
    m.elementy.forEach((e, i) => {
      a += Vel[i] * m.materialy[e.mat][co];
      b += Vel[i];
    });
    return a / b;
  };
  function drangeOk(d) {
    if (!d || !d.length) throw Error('Brak postaci drgań.');
    return d.length;
  }
  // niektóre solwery nie wypisują węzłów na środkach krawędzi: bierzemy średnią z końców
  function uzupelnij(model, U, nm, t, gdzie) {
    const jest = new Uint8Array(model.nr.length);
    t.nr.forEach((id) => gdzie.has(id) && (jest[gdzie.get(id)] = 1));
    let brak = 0;
    for (const el of model.elementy) {
      const T = Ci.powloka(el.typ) || Ci.belka(el.typ) ? { nn: 99 } : typ(el.typ);
      el.w.forEach((v, i) => {
        if (v < 0 || jest[v]) return;
        if (i < T.nn) brak++;
        else el.w[i] = -1;
      });
    }
    if (brak) throw Error(`Plik wyników nie ma przemieszczeń w ${brak} narożnikach elementów.`);
  }
  /* Kostka 8-węzłowa ze zwykłymi funkcjami jest dużo za sztywna na zginanie, a solwery dodają jej tryby wewnętrzne
     (niezgodne, Wilson–Taylor). Kondensujemy je tak samo, żeby odkształcenia pasowały do ich wyniku. */
  function wewnetrzne(T, x, la, G) {
    const n = 8;
    const J0 = typ('hex8').ksztalt([0, 0, 0]).D;
    const det0 = jakobian(J0, x, n);
    const I0 = Float64Array.from(JI);
    const Kaa = Array.from({ length: 9 }, () => new Float64Array(9)),
      Kau = Array.from({ length: 9 }, () => new Float64Array(24));
    const Ba = [],
      napr = (e) => {
        const t = la * (e[0] + e[1] + e[2]);
        return [t + 2 * G * e[0], t + 2 * G * e[1], t + 2 * G * e[2], G * e[3], G * e[4], G * e[5]];
      };
    const kol = (dx, dy, dz) => [
      [dx, 0, 0, dy, 0, dz],
      [0, dy, 0, dx, dz, 0],
      [0, 0, dz, 0, dy, dx],
    ];
    for (const g of T.fK) {
      const det = jakobian(g.D, x, n);
      const B = [];
      for (let q = 0; q < 3; q++) {
        const d = -2 * g.p[q] * (det0 / det);
        B.push(...kol(I0[q] * d, I0[3 + q] * d, I0[6 + q] * d));
      }
      Ba.push(B);
      const Bu = [];
      for (let i = 0; i < n; i++) {
        const [d0, d1, d2] = g.D.subarray(3 * i, 3 * i + 3);
        Bu.push(
          ...kol(
            JI[0] * d0 + JI[1] * d1 + JI[2] * d2,
            JI[3] * d0 + JI[4] * d1 + JI[5] * d2,
            JI[6] * d0 + JI[7] * d1 + JI[8] * d2,
          ),
        );
      }
      const dv = abs(det) * g.w;
      for (let a = 0; a < 9; a++) {
        const s = napr(B[a]);
        for (let b = 0; b < 9; b++) for (let c = 0; c < 6; c++) Kaa[a][b] += dv * s[c] * B[b][c];
        for (let b = 0; b < 24; b++) for (let c = 0; c < 6; c++) Kau[a][b] += dv * s[c] * Bu[b][c];
      }
    }
    const I = odwroc(Kaa.map((r) => [...r]));
    const W = I.map((r) => Float64Array.from({ length: 24 }, (_, j) => -r.reduce((s, v, q) => s + v * Kau[q][j], 0)));
    return (ig, u, nm, k) => {
      const e = [0, 0, 0, 0, 0, 0];
      for (let a = 0; a < 9; a++) {
        let al = 0;
        for (let j = 0; j < 24; j++) al += W[a][j] * u[j * nm + k];
        for (let c = 0; c < 6; c++) e[c] += Ba[ig][a][c] * al;
      }
      return e;
    };
  }

  // ───────── powierzchnia: trójkąty ze zwrotem na zewnątrz ─────────
  function powierzchnia(model) {
    const M = new Map();
    model.elementy.forEach((el, e) => {
      if (!NAR[el.typ.slice(0, 3)]) return; // powłoki i belki rysuje podglad.js
      const T = typ(el.typ);
      SC[T.r].forEach((s, k) => {
        const w = s.map((i) => el.w[i]);
        const kl = [...w].sort((a, b) => a - b).join();
        if (M.has(kl)) M.set(kl, null);
        else M.set(kl, [e, k, w]);
      });
    });
    const tr = [],
      kto = [];
    const X = model.X;
    for (const v of M.values()) {
      if (!v) continue;
      const [e, k, w] = v;
      const el = model.elementy[e],
        T = typ(el.typ);
      // środek elementu
      const c = [0, 1, 2].map((q) => el.w.slice(0, T.nn).reduce((s, i) => s + X[3 * i + q], 0) / T.nn);
      // ściana kwadratowa: dzielimy ją przez węzły na krawędziach, żeby oddać krzywizny
      const sr = w.map((_, i) => {
        if (!T.kr.length) return -1;
        const a = SC[T.r][k][i],
          b = SC[T.r][k][(i + 1) % w.length];
        return el.w[T.nn + T.kr.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a))];
      });
      let L;
      if (sr.every((v) => v >= 0)) {
        L = w.map((_, i) => [w[i], sr[i], sr[(i + w.length - 1) % w.length]]);
        if (w.length === 3) L.push([sr[0], sr[1], sr[2]]);
        else L.push([sr[0], sr[1], sr[2]], [sr[0], sr[2], sr[3]]);
      } else
        L =
          w.length === 3
            ? [w]
            : [
                [w[0], w[1], w[2]],
                [w[0], w[2], w[3]],
              ];
      for (const t of L) {
        const [A, B, C] = t.map((i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]]);
        const n = krzyz(roz(B, A), roz(C, A));
        const z = n[0] * (A[0] - c[0]) + n[1] * (A[1] - c[1]) + n[2] * (A[2] - c[2]);
        tr.push(...(z >= 0 ? t : [t[0], t[2], t[1]]));
        kto.push(e);
      }
    }
    return { tr: Int32Array.from(tr), kto: Int32Array.from(kto) };
  }
  const roz = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const krzyz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  // ───────── w którym elemencie leży punkt ─────────
  function szukacz(model) {
    const X = model.X,
      nE = model.elementy.length;
    const B = new Float64Array(6 * nE);
    const bryla = model.elementy.map((el) => !!NAR[el.typ.slice(0, 3)]);
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    let sr = 0;
    model.elementy.forEach((el, e) => {
      if (!bryla[e]) return;
      for (let c = 0; c < 3; c++) {
        let a = Infinity,
          b = -Infinity;
        for (const v of el.w)
          if (v >= 0) {
            a = min(a, X[3 * v + c]);
            b = max(b, X[3 * v + c]);
          }
        B[6 * e + c] = a;
        B[6 * e + 3 + c] = b;
        lo[c] = min(lo[c], a);
        hi[c] = max(hi[c], b);
        sr += (b - a) / 3 / nE;
      }
    });
    const kr = max(sr, hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 160);
    const N = [0, 1, 2].map((c) => max(1, ceil((hi[c] - lo[c]) / kr)));
    const kom = Array.from({ length: N[0] * N[1] * N[2] }, () => []);
    const eps = kr * 0.02;
    const ix = (v, c) => max(0, min(N[c] - 1, floor((v - lo[c]) / kr)));
    for (let e = 0; e < nE; e++)
      for (let i = bryla[e] ? ix(B[6 * e] - eps, 0) : Infinity; i <= ix(B[6 * e + 3] + eps, 0); i++)
        for (let j = ix(B[6 * e + 1] - eps, 1); j <= ix(B[6 * e + 4] + eps, 1); j++)
          for (let k = ix(B[6 * e + 2] - eps, 2); k <= ix(B[6 * e + 5] + eps, 2); k++)
            kom[(i * N[1] + j) * N[2] + k].push(e);
    const x = new Float64Array(60);
    const w = (T, p, tol) =>
      T.r === 'hex'
        ? max(abs(p[0]), abs(p[1]), abs(p[2])) <= 1 + tol
        : T.r === 'tet'
          ? min(p[0], p[1], p[2], 1 - p[0] - p[1] - p[2]) >= -tol
          : T.r === 'pri'
            ? min(p[0], p[1], 1 - p[0] - p[1]) >= -tol && abs(p[2]) <= 1 + tol
            : p[2] >= -tol && p[2] <= 1 + tol && max(abs(p[0]), abs(p[1])) <= 1 - p[2] + tol;
    function wElemencie(e, q, tol) {
      for (let c = 0; c < 3; c++) if (q[c] < B[6 * e + c] - eps || q[c] > B[6 * e + 3 + c] + eps) return null;
      const el = model.elementy[e],
        T = typ(el.typ);
      wezlyEl(T, el.w, X, x);
      const p = { hex: [0, 0, 0], tet: [0.25, 0.25, 0.25], pri: [1 / 3, 1 / 3, 0], pir: [0, 0, 0.25] }[T.r].slice();
      for (let it = 0; it < 12; it++) {
        const { N: Nk, D } = T.ksztalt(p);
        const r = [q[0], q[1], q[2]];
        for (let i = 0; i < T.n; i++) for (let c = 0; c < 3; c++) r[c] -= Nk[i] * x[3 * i + c];
        jakobian(D, x, T.n);
        let kr2 = 0;
        for (let c = 0; c < 3; c++) {
          const d = r[0] * JI[c] + r[1] * JI[3 + c] + r[2] * JI[6 + c];
          p[c] += d;
          kr2 = max(kr2, abs(d));
        }
        if (!(kr2 < 30)) return null;
        if (kr2 < 1e-7) return w(T, p, tol) ? { e, T, N: T.ksztalt(p).N } : null;
      }
      return null;
    }
    let ostatni = -1;
    return (q, tol = 1e-3) => {
      if (ostatni >= 0) {
        const r = wElemencie(ostatni, q, tol);
        if (r) return r;
      }
      for (let c = 0; c < 3; c++) if (q[c] < lo[c] - eps || q[c] > hi[c] + eps) return null;
      for (const e of kom[(ix(q[0], 0) * N[1] + ix(q[1], 1)) * N[2] + ix(q[2], 2)]) {
        if (e === ostatni) continue;
        const r = wElemencie(e, q, tol);
        if (r) {
          ostatni = e;
          return r;
        }
      }
      return null;
    };
  }
  // pole węzłowe (skl składowych × nm modów) w punkcie znalezionym przez szukacz
  function wPunkcie(M, P, r, skl, out) {
    const { e, T, N } = r,
      w = M.model.elementy[e].w,
      n = skl * M.nm;
    out.fill(0);
    for (let i = 0; i < T.n; i++) {
      const c = N[i];
      if (w[i] >= 0) for (let j = 0, o = w[i] * n; j < n; j++) out[j] += c * P[o + j];
      else for (const a of T.kr[i - T.nn]) for (let j = 0, o = w[a] * n; j < n; j++) out[j] += (c / 2) * P[o + j];
    }
    return out;
  }
  return { typ, przygotuj, powierzchnia, szukacz, wPunkcie, BAZA, NAR, KR, SC, krzyz, roz };
})();
if (typeof module !== 'undefined') module.exports = Bryly;
