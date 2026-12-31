/* Powłoki i belki z cudzych modeli: z przemieszczeń i obrotów węzłów odtwarza siły wewnętrzne, masę i energię,
   a potem prowadzi po nich pęknięcia. Wzory podatności szczelin te same co w silnik/model.js.

   Powłoka: N (siły w płaszczyźnie) i M (momenty) w punktach Gaussa, jako tensory w układzie globalnym:
     N = h·D·sym∇u,   M = h³/12·D·sym∇(θ × n),   n: normalna z kolejności węzłów elementu.
   Energii ścinania poprzecznego nie liczymy: w cienkiej powłoce to ułamek procenta, a z przemieszczeń innego
   elementu wychodziłaby jako różnica dwóch dużych liczb.
   Belka: N, moment w dwóch płaszczyznach i skręcanie, z trzeciego stopnia wielomianu między końcami. */
const Cienkie = (() => {
  const Pw = typeof Powloka !== 'undefined' ? Powloka : require('./powloka.js');
  const { PI, sqrt, abs, min, max, hypot, cos, sin } = Math;
  const kr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sk = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const jed = (a) => {
    const l = hypot(...a);
    return a.map((v) => v / l);
  };
  const powloka = (t) => t.startsWith('pow');
  const belka = (t) => t.startsWith('bel');

  // ───────── funkcje kształtu powłok: narożniki, potem środki krawędzi ─────────
  const g = 1 / sqrt(3);
  const G4 = [
    [-g, -g, 1],
    [g, -g, 1],
    [g, g, 1],
    [-g, g, 1],
  ];
  const G3 = [
    [1 / 6, 1 / 6, 1 / 6],
    [2 / 3, 1 / 6, 1 / 6],
    [1 / 6, 2 / 3, 1 / 6],
  ];
  const KSZT = {
    pow3: (x, y) => ({ N: [1 - x - y, x, y], D: [-1, -1, 1, 0, 0, 1] }),
    pow6: (x, y) => {
      const z = 1 - x - y;
      return {
        N: [z * (2 * z - 1), x * (2 * x - 1), y * (2 * y - 1), 4 * z * x, 4 * x * y, 4 * y * z],
        D: [1 - 4 * z, 1 - 4 * z, 4 * x - 1, 0, 0, 4 * y - 1, 4 * (z - x), -4 * x, 4 * y, 4 * x, -4 * y, 4 * (z - y)],
      };
    },
    pow4: (x, y) => {
      const N = [],
        D = [];
      for (const [a, b] of ROGI) {
        N.push(((1 + a * x) * (1 + b * y)) / 4);
        D.push((a * (1 + b * y)) / 4, (b * (1 + a * x)) / 4);
      }
      return { N, D };
    },
    pow8: (x, y) => {
      const N = [],
        D = [];
      for (const [a, b] of ROGI) {
        N.push(((1 + a * x) * (1 + b * y) * (a * x + b * y - 1)) / 4);
        D.push((a * (1 + b * y) * (2 * a * x + b * y)) / 4, (b * (1 + a * x) * (a * x + 2 * b * y)) / 4);
      }
      for (const [a, b] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ])
        if (a === 0) {
          N.push(((1 - x * x) * (1 + b * y)) / 2);
          D.push(-x * (1 + b * y), (b * (1 - x * x)) / 2);
        } else {
          N.push(((1 - y * y) * (1 + a * x)) / 2);
          D.push((a * (1 - y * y)) / 2, -y * (1 + a * x));
        }
      return { N, D };
    },
  };
  const ROGI = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const OPIS = {
    pow3: { n: 3, nn: 3, G: G3, wezly: [[0, 0], [1, 0], [0, 1]], tr: [[0, 1, 2]] }, // prettier-ignore
    pow6: { n: 6, nn: 3, G: G3, wezly: [[0, 0], [1, 0], [0, 1], [0.5, 0], [0.5, 0.5], [0, 0.5]], tr: [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]] }, // prettier-ignore
    pow4: { n: 4, nn: 4, G: G4, wezly: ROGI, tr: [[0, 1, 2], [0, 2, 3]] }, // prettier-ignore
    pow8: { n: 8, nn: 4, G: G4, wezly: [...ROGI, [0, -1], [1, 0], [0, 1], [-1, 0]], tr: [[0, 4, 7], [4, 1, 5], [5, 2, 6], [6, 3, 7], [4, 5, 7], [5, 6, 7]] }, // prettier-ignore
  };
  // wartość w dowolnym punkcie z punktów Gaussa: płaszczyzna w trójkącie, funkcja dwuliniowa w czworokącie
  const zGaussa = (t, x, y) => {
    if (OPIS[t].G === G4) return ROGI.map(([a, b]) => ((1 + (a * x) / g) * (1 + (b * y) / g)) / 4);
    return [5 / 3 - 2 * x - 2 * y, 2 * x - 1 / 3, 2 * y - 1 / 3];
  };

  /* Jeden element powłokowy: energia i masa modalna trafiają do en, mas, masR; siły do pamięci s (g × 12 × nm).
     u, r: przemieszczenia i obroty węzłów elementu [i*3*nm + c*nm + k] */
  function elPowloki(el, m, X, u, r, nm, en, mas, masR, s) {
    const T = OPIS[el.typ],
      h = el.h,
      Q = m.E / (1 - m.nu * m.nu),
      nu = m.nu,
      G = (1 - nu) / 2;
    const x = Array.from({ length: T.n }, (_, i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]]);
    const pkt = T.G.map(([a, b, w]) => {
      const { N, D } = KSZT[el.typ](a, b);
      const t1 = [0, 0, 0],
        t2 = [0, 0, 0];
      x.forEach((p, i) => {
        for (let c = 0; c < 3; c++) {
          t1[c] += D[2 * i] * p[c];
          t2[c] += D[2 * i + 1] * p[c];
        }
      });
      const n0 = kr(t1, t2),
        J = hypot(...n0),
        n = n0.map((v) => v / J),
        e1 = jed(t1),
        e2 = kr(n, e1);
      // pochodne po długości wzdłuż e1, e2
      const [a11, a12, a21, a22] = [sk(t1, e1), sk(t1, e2), sk(t2, e1), sk(t2, e2)],
        det = a11 * a22 - a12 * a21;
      const d1 = N.map((_, i) => (a22 * D[2 * i] - a12 * D[2 * i + 1]) / det),
        d2 = N.map((_, i) => (-a21 * D[2 * i] + a11 * D[2 * i + 1]) / det);
      return { N, d1, d2, n, e1, e2, dA: J * w, a, b, inv: [a22 / det, -a12 / det, -a21 / det, a11 / det] };
    });
    const we = el.typ === 'pow4' ? wewnetrzne(pkt, Q, nu) : null;
    const dkt = el.typ === 'pow3' ? skladDKT(x, pkt[0]) : null;
    const z0 = el.z0 || 0;
    if (z0) {
      // powłoka odsunięta od węzłów: przemieszczenie środka = u + θ × z0·n
      const n = pkt[0].n;
      for (let i = 0; i < T.n; i++)
        for (let k = 0; k < nm; k++) {
          const o = kr([r[i * 3 * nm + k], r[(i * 3 + 1) * nm + k], r[(i * 3 + 2) * nm + k]], n);
          for (let c = 0; c < 3; c++) u[(i * 3 + c) * nm + k] += z0 * o[c];
        }
    }
    const roA = m.rho * h + (el.nsm || 0),
      roI = (m.rho * h ** 3) / 12;
    let pole = 0;
    pkt.forEach((p, ig) => {
      pole += p.dA;
      const { e1, e2, n } = p;
      for (let k = 0; k < nm; k++) {
        const e = [0, 0, 0],
          kp = [0, 0, 0];
        // przemieszczenia i obroty w osiach punktu
        for (let i = 0; i < T.n; i++) {
          const U = [u[i * 3 * nm + k], u[(i * 3 + 1) * nm + k], u[(i * 3 + 2) * nm + k]];
          const a = sk(U, e1),
            b = sk(U, e2);
          e[0] += p.d1[i] * a;
          e[1] += p.d2[i] * b;
          e[2] += p.d2[i] * a + p.d1[i] * b;
          if (!dkt) {
            const B = kr([r[i * 3 * nm + k], r[(i * 3 + 1) * nm + k], r[(i * 3 + 2) * nm + k]], n);
            const c = sk(B, e1),
              d = sk(B, e2);
            kp[0] += p.d1[i] * c;
            kp[1] += p.d2[i] * d;
            kp[2] += p.d2[i] * c + p.d1[i] * d;
          }
        }
        if (we) {
          const q = we(ig, u, nm, k);
          e[0] += q[0];
          e[1] += q[1];
          e[2] += q[2];
        }
        if (dkt) dkt(ig, u, r, nm, k, kp);
        const N = [Q * h * (e[0] + nu * e[1]), Q * h * (e[1] + nu * e[0]), Q * h * G * e[2]],
          c = ((Q * h ** 3) / 12) * (el.bi ?? 1),
          M = [c * (kp[0] + nu * kp[1]), c * (kp[1] + nu * kp[0]), c * G * kp[2]];
        en[k] += p.dA * (N[0] * e[0] + N[1] * e[1] + N[2] * e[2] + M[0] * kp[0] + M[1] * kp[1] + M[2] * kp[2]);
        const o = ig * 12 * nm + k;
        [N, M].forEach((V, q) => {
          const w = (a, b) => V[0] * e1[a] * e1[b] + V[1] * e2[a] * e2[b] + V[2] * (e1[a] * e2[b] + e2[a] * e1[b]);
          s[o + 6 * q * nm] = w(0, 0);
          s[o + (6 * q + 1) * nm] = w(1, 1);
          s[o + (6 * q + 2) * nm] = w(2, 2);
          s[o + (6 * q + 3) * nm] = w(0, 1);
          s[o + (6 * q + 4) * nm] = w(1, 2);
          s[o + (6 * q + 5) * nm] = w(2, 0);
        });
      }
    });
    // masa: dokładniejsza kwadratura (3×3 albo 6 punktów) nie zmienia wyniku o więcej niż 1e-3, ale jest tania
    for (const [a, b, w] of T.G === G4 ? G9 : G6) {
      const { N, D } = KSZT[el.typ](a, b);
      const t1 = [0, 0, 0],
        t2 = [0, 0, 0];
      x.forEach((p, i) => {
        for (let c = 0; c < 3; c++) {
          t1[c] += D[2 * i] * p[c];
          t2[c] += D[2 * i + 1] * p[c];
        }
      });
      const n0 = kr(t1, t2),
        J = hypot(...n0),
        n = n0.map((v) => v / J);
      for (let k = 0; k < nm; k++) {
        const U = [0, 0, 0],
          R = [0, 0, 0];
        for (let i = 0; i < T.n; i++)
          for (let c = 0; c < 3; c++) {
            U[c] += N[i] * u[(i * 3 + c) * nm + k];
            R[c] += N[i] * r[(i * 3 + c) * nm + k];
          }
        const B = kr(R, n);
        mas[k] += w * J * (roA * sk(U, U) + roI * sk(B, B));
      }
    }
    for (let k = 0; k < nm; k++) {
      let q = 0;
      for (let i = 0; i < 3 * T.n; i++) q += u[i * nm + k] ** 2;
      masR[k] += (q * roA * pole) / T.n;
    }
    return { V: pole * h, masa: pole * roA, pole };
  }
  const G9 = [-sqrt(0.6), 0, sqrt(0.6)].flatMap((a, i) =>
    [-sqrt(0.6), 0, sqrt(0.6)].map((b, j) => [a, b, ([5, 8, 5][i] * [5, 8, 5][j]) / 81]),
  );
  const G6 = [
    [0.445948490915965, 0.223381589678011],
    [0.091576213509771, 0.109951743655322],
  ].flatMap(([a, w]) => [
    [a, a, w / 2],
    [1 - 2 * a, a, w / 2],
    [a, 1 - 2 * a, w / 2],
  ]);
  // tryby niezgodne czworokąta: bez nich zginanie w płaszczyźnie (środniki, żebra) wychodzi za sztywne
  function wewnetrzne(P, Q, nu) {
    const J0 = P.reduce((s, p) => s + p.dA, 0) / 4,
      G = (1 - nu) / 2;
    const sr = [0, 1, 2, 3].map((i) => P.reduce((s, p) => s + p.inv[i], 0) / 4);
    const Ba = P.map((p) => {
      const L = [];
      for (const [z, i, j] of [
        [p.a, 0, 2],
        [p.b, 1, 3],
      ]) {
        const c = (-2 * z * J0) / p.dA,
          dx = sr[i] * c,
          dy = sr[j] * c;
        L.push([dx, 0, dy], [0, dy, dx]);
      }
      return L;
    });
    const D = (e) => [Q * (e[0] + nu * e[1]), Q * (e[1] + nu * e[0]), Q * G * e[2]];
    const K = Array.from({ length: 4 }, () => Array(8).fill(0));
    const S = P.map((p, q) => Ba[q].map(D));
    P.forEach((p, q) => {
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) K[a][b] += p.dA * sk(S[q][a], Ba[q][b]);
    });
    K.forEach((r, i) => (r[4 + i] = 1));
    for (let i = 0; i < 4; i++) {
      const d = K[i][i];
      K[i] = K[i].map((v) => v / d);
      for (let k = 0; k < 4; k++)
        if (k !== i) {
          const f = K[k][i];
          K[k] = K[k].map((v, j) => v - f * K[i][j]);
        }
    }
    let pam = null;
    return (ig, u, nm, k) => {
      if (!pam || pam.k !== k || pam.u !== u) {
        const f = [0, 0, 0, 0];
        P.forEach((p, q) => {
          const e = [0, 0, 0];
          for (let i = 0; i < 4; i++) {
            const U = [u[i * 3 * nm + k], u[(i * 3 + 1) * nm + k], u[(i * 3 + 2) * nm + k]],
              a = sk(U, p.e1),
              b = sk(U, p.e2);
            e[0] += p.d1[i] * a;
            e[1] += p.d2[i] * b;
            e[2] += p.d2[i] * a + p.d1[i] * b;
          }
          for (let a = 0; a < 4; a++) f[a] += p.dA * sk(S[q][a], e);
        });
        pam = { k, u, al: [0, 1, 2, 3].map((a) => -f.reduce((s, v, b) => s + K[a][4 + b] * v, 0)) };
      }
      const e = [0, 0, 0];
      for (let a = 0; a < 4; a++) for (let c = 0; c < 3; c++) e[c] += Ba[ig][a][c] * pam.al[a];
      return e;
    };
  }
  // krzywizny trójkąta z elementu DKT: korzysta też z ugięcia, więc nie są stałe w elemencie
  function skladDKT(x, p) {
    const O = x[0],
      P = x.map((q) => [
        sk([q[0] - O[0], q[1] - O[1], q[2] - O[2]], p.e1),
        sk([q[0] - O[0], q[1] - O[1], q[2] - O[2]], p.e2),
      ]);
    const B = G3.map(([a, b]) =>
      Pw.bendB(
        P.map((q) => q[0]),
        P.map((q) => q[1]),
        a,
        b,
      ),
    );
    // bendB: w, θx = ∂w/∂y, θy = −∂w/∂x, krzywizny ∂²w; nasze κ to pochodne θ×n = −∇w
    return (ig, u, r, nm, k, kp) => {
      const v = [];
      for (let i = 0; i < 3; i++) {
        const U = [u[i * 3 * nm + k], u[(i * 3 + 1) * nm + k], u[(i * 3 + 2) * nm + k]],
          R = [r[i * 3 * nm + k], r[(i * 3 + 1) * nm + k], r[(i * 3 + 2) * nm + k]];
        v.push(sk(U, p.n), sk(R, p.e1), sk(R, p.e2));
      }
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let j = 0; j < 9; j++) s += B[ig][c][j] * v[j];
        kp[c] = s;
      }
    };
  }

  /* Obrót węzła wokół normalnej (drilling) w gładkiej powłoce prawie nic nie kosztuje, więc solwery zostawiają go byle jakim.
     Na zakrzywionej powierzchni rzutuje się on na zginanie sąsiednich elementów. Tam, gdzie wszystkie elementy przy węźle
     mają prawie tę samą normalną, zastępujemy go obrotem wynikającym z przemieszczeń: ½ rot u. */
  function poprawObroty(model, U, Ob, nm) {
    const nw = model.nr.length,
      X = model.X;
    // osie i pochodne w środku elementu
    const srodek = (el) => {
      const T = OPIS[el.typ],
        { D } = KSZT[el.typ](...(T.nn === 3 ? [1 / 3, 1 / 3] : [0, 0]));
      const t1 = [0, 0, 0],
        t2 = [0, 0, 0];
      el.w.forEach((v, i) => {
        for (let c = 0; c < 3; c++) {
          t1[c] += D[2 * i] * X[3 * v + c];
          t2[c] += D[2 * i + 1] * X[3 * v + c];
        }
      });
      const n = jed(kr(t1, t2)),
        e1 = jed(t1),
        e2 = kr(n, e1);
      const [a11, a21, a22] = [sk(t1, e1), sk(t2, e1), sk(t2, e2)]; // a12 = 0, bo e1 leży wzdłuż t1
      const d1 = T.wezly.map((_, i) => D[2 * i] / a11),
        d2 = T.wezly.map((_, i) => (a11 * D[2 * i + 1] - a21 * D[2 * i]) / (a11 * a22));
      return { n, e1, e2, d1, d2 };
    };
    const N = new Float64Array(3 * nw),
      W = new Float64Array(nw * nm),
      ile = new Int32Array(nw),
      ostry = new Uint8Array(nw);
    const przyN = (v, n) => N[3 * v] * n[0] + N[3 * v + 1] * n[1] + N[3 * v + 2] * n[2];
    const E = [];
    for (const el of model.elementy) {
      if (!powloka(el.typ)) {
        for (const v of el.w) if (v >= 0) ostry[v] = 1; // styk z belką albo bryłą: obrót coś tam znaczy
        continue;
      }
      const s = srodek(el);
      E.push([el, s]);
      for (const v of el.w) {
        const z = przyN(v, s.n) < 0 ? -1 : 1;
        for (let c = 0; c < 3; c++) N[3 * v + c] += z * s.n[c];
      }
    }
    for (let v = 0; v < nw; v++) {
      const l = hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]);
      if (l > 0) for (let c = 0; c < 3; c++) N[3 * v + c] /= l;
    }
    for (const [el, s] of E) {
      for (const v of el.w) if (abs(przyN(v, s.n)) < 0.94) ostry[v] = 1; // ponad 20°: zagięcie albo styk
      for (let k = 0; k < nm; k++) {
        let w = 0;
        el.w.forEach((v, i) => {
          const q = [U[v * 3 * nm + k], U[(v * 3 + 1) * nm + k], U[(v * 3 + 2) * nm + k]];
          w += (s.d1[i] * sk(q, s.e2) - s.d2[i] * sk(q, s.e1)) / 2;
        });
        for (const v of el.w) W[v * nm + k] += przyN(v, s.n) < 0 ? -w : w;
      }
      for (const v of el.w) ile[v]++;
    }
    for (let v = 0; v < nw; v++) {
      if (ostry[v] || !ile[v]) continue;
      for (let k = 0; k < nm; k++) {
        const d = W[v * nm + k] / ile[v] - [0, 1, 2].reduce((q, c) => q + Ob[(v * 3 + c) * nm + k] * N[3 * v + c], 0);
        for (let c = 0; c < 3; c++) Ob[(v * 3 + c) * nm + k] += d * N[3 * v + c];
      }
    }
  }

  // ───────── belki ─────────
  /* el: { typ:'bel2', w:[a,b], A, I1, I2, J, nsm, v: wektor orientacji, wa, wb: odsunięcia końców } */
  function osieBelki(el, xa, xb) {
    const d = [0, 1, 2].map((c) => xb[c] + (el.wb ? el.wb[c] : 0) - xa[c] - (el.wa ? el.wa[c] : 0));
    const L = hypot(...d),
      e1 = d.map((v) => v / L);
    let v = el.v;
    if (!v || hypot(...kr(e1, v)) < 1e-6 * hypot(...v)) v = abs(e1[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e3 = jed(kr(e1, v));
    return { L, e1, e2: kr(e3, e1), e3, a: [0, 1, 2].map((c) => xa[c] + (el.wa ? el.wa[c] : 0)) };
  }
  function elBelki(el, m, X, u, r, nm, en, mas, masR, s) {
    const O = osieBelki(el, X.subarray(0, 3), X.subarray(3, 6)),
      { L, e1, e2, e3 } = O,
      G = m.E / 2 / (1 + m.nu),
      ro = m.rho * el.A + (el.nsm || 0);
    for (let k = 0; k < nm; k++) {
      const U = [],
        R = [];
      for (let i = 0; i < 2; i++) {
        const a = [u[i * 3 * nm + k], u[(i * 3 + 1) * nm + k], u[(i * 3 + 2) * nm + k]],
          t = [r[i * 3 * nm + k], r[(i * 3 + 1) * nm + k], r[(i * 3 + 2) * nm + k]];
        const w = i ? el.wb : el.wa;
        if (w) {
          const o = kr(t, w);
          for (let c = 0; c < 3; c++) a[c] += o[c];
        }
        U.push(a);
        R.push(t);
      }
      const q = (V, e) => [sk(V[0], e), sk(V[1], e)];
      const ux = q(U, e1),
        v = q(U, e2),
        w = q(U, e3),
        tx = q(R, e1),
        ty = q(R, e2),
        tz = q(R, e3);
      const N = (m.E * el.A * (ux[1] - ux[0])) / L,
        Tt = (G * el.J * (tx[1] - tx[0])) / L;
      // zginanie w płaszczyźnie 1 (e1, e2): v, nachylenie θz; w płaszczyźnie 2 (e1, e3): w, nachylenie −θy
      // z odkształceniem od ścinania (Timoszenko): F = 12EI/(k·G·A·L²)
      const kon = (y, f, EI, F) => {
        const d = (6 * (y[1] - y[0])) / L / L,
          c = EI / (1 + F);
        return [c * (d - ((4 + F) * f[0] + (2 - F) * f[1]) / L), c * (-d + ((2 - F) * f[0] + (4 + F) * f[1]) / L)];
      };
      const F = [el.I1, el.I2].map((I, i) =>
        el.ks && el.ks[i] > 0 ? (12 * m.E * I) / (el.ks[i] * G * el.A * L * L) : 0,
      );
      const M1 = kon(v, tz, m.E * el.I1, F[0]),
        M2 = kon(
          w,
          ty.map((z) => -z),
          m.E * el.I2,
          F[1],
        );
      en[k] += (N * N * L) / (m.E * el.A);
      if (el.J > 0) en[k] += (Tt * Tt * L) / (G * el.J);
      for (const [M, I, f] of [
        [M1, el.I1, F[0]],
        [M2, el.I2, F[1]],
      ])
        if (I > 0) en[k] += (L * (M[0] ** 2 + M[0] * M[1] + M[1] ** 2 + (f * (M[1] - M[0]) ** 2) / 4)) / 3 / (m.E * I);
      [N, Tt, M1[0], M1[1], M2[0], M2[1]].forEach((z, c) => (s[c * nm + k] = z));
      // masa rozłożona: wielomian trzeciego stopnia w poprzek, liniowo wzdłuż
      const h3 = (y, f) =>
        (L / 420) *
        (156 * (y[0] ** 2 + y[1] ** 2) + 108 * y[0] * y[1] + 4 * L * L * (f[0] ** 2 + f[1] ** 2) - 6 * L * L * f[0] * f[1] +
          44 * L * (y[0] * f[0] - y[1] * f[1]) + 26 * L * (y[1] * f[0] - y[0] * f[1])); // prettier-ignore
      mas[k] +=
        ro *
        ((L * (ux[0] ** 2 + ux[0] * ux[1] + ux[1] ** 2)) / 3 +
          h3(v, tz) +
          h3(
            w,
            ty.map((z) => -z),
          ));
      const Ip = (m.rho * (el.I1 + el.I2) * L * (tx[0] ** 2 + tx[0] * tx[1] + tx[1] ** 2)) / 3;
      mas[k] += Ip;
      masR[k] += (ro * L * (sk(U[0], U[0]) + sk(U[1], U[1]))) / 2;
    }
    return { V: el.A * L, masa: ro * L, L };
  }

  // ───────── powierzchnia środkowa: trójkąty, sąsiedzi, marsz wzdłuż szczeliny ─────────
  function siatka(model) {
    const X = model.X,
      tr = [],
      kto = [],
      nat = [];
    model.elementy.forEach((el, e) => {
      if (!powloka(el.typ)) return;
      const T = OPIS[el.typ];
      for (const t of T.tr) {
        tr.push(...t.map((i) => el.w[i]));
        kto.push(e);
        nat.push(t.map((i) => T.wezly[i]));
      }
    });
    const nT = kto.length,
      kraw = new Map(),
      nor = [];
    const w = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
    for (let t = 0; t < nT; t++) {
      const [A, B, C] = [0, 1, 2].map((i) => w(tr[3 * t + i]));
      nor.push(jed(kr([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]])));
      for (let i = 0; i < 3; i++) {
        const [a, b] = [tr[3 * t + i], tr[3 * t + ((i + 1) % 3)]],
          kl = a < b ? a + '_' + b : b + '_' + a;
        if (!kraw.has(kl)) kraw.set(kl, []);
        kraw.get(kl).push(t);
      }
    }
    return { X, tr: Int32Array.from(tr), kto: Int32Array.from(kto), nat, nor, kraw };
  }
  /* Miejsca tuż przy brzegach blachy i okien, co d. Pęknięcia w blachach zwykle zaczynają się od krawędzi,
     a losowe miejsca rozsiane po całej powierzchni trafiają tam za rzadko. e1: wzdłuż brzegu */
  function miejscaBrzegu(S, d) {
    const M = [],
      { X, tr, kraw, nor } = S;
    for (const [kl, L] of kraw) {
      if (L.length !== 1) continue;
      const t = L[0],
        [a, b] = kl.split('_').map(Number),
        c = [0, 1, 2].map((i) => tr[3 * t + i]).find((v) => v !== a && v !== b);
      const w = (i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
      const [A, B, C] = [w(a), w(b), w(c)];
      const l = hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      // liczba miejsc na odcinku wynika z jego położenia, a nie z losowania: suma po brzegu wychodzi równa długości / d
      const n = Math.floor(l / d + (Math.abs(Math.sin(12.9898 * (a + 1) + 78.233 * (b + 1)) * 43758.5453) % 1));
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n;
        const p = [0, 1, 2].map((q) => A[q] + s * (B[q] - A[q]) + 1e-3 * (C[q] - A[q] - s * (B[q] - A[q])));
        M.push({ p, n: nor[t], t, e1: jed([0, 1, 2].map((q) => B[q] - A[q])) });
      }
    }
    return M;
  }
  const ZAGIECIE = cos((40 * PI) / 180);
  /* Marsz po prostej na rozwinięciu powierzchni. Zwraca kawałki [trójkąt, od, do, punkt początkowy, kierunek, w bok, znak normalnej]
     i powód zatrzymania: 'dal' (przeszedł dl), 'brzeg' (koniec blachy), 'zagiecie' (ostry kąt albo styk ze ścianką w poprzek) */
  function marsz(S, t, p, d, n, dl) {
    const { X, tr, kraw, nor } = S;
    let s = 0;
    const O = [];
    p = [...p];
    let skad = -1;
    for (let krok = 0; krok < 4000; krok++) {
      const W = [0, 1, 2].map((i) => {
        const v = tr[3 * t + i];
        return [X[3 * v], X[3 * v + 1], X[3 * v + 2]];
      });
      let naj = Infinity,
        ie = -1;
      const N = nor[t];
      for (let i = 0; i < 3; i++) {
        const [A, B] = [W[i], W[(i + 1) % 3]];
        const zew = kr([B[0] - A[0], B[1] - A[1], B[2] - A[2]], N); // na zewnątrz trójkąta
        const v = sk(d, zew);
        if (v <= 1e-12 * hypot(...zew)) continue;
        const kl = klucz(tr[3 * t + i], tr[3 * t + ((i + 1) % 3)]);
        if (kl === skad) continue;
        const q = max(0, sk([A[0] - p[0], A[1] - p[1], A[2] - p[2]], zew) / v);
        if (q < naj) [naj, ie] = [q, i];
      }
      if (ie < 0) return { O, s, koniec: 'zagiecie' };
      const bok = kr(n, d),
        zn = sk(n, N) > 0 ? 1 : -1;
      const l = min(naj, dl - s);
      if (l > 0) O.push({ t, od: s, do: s + l, p: [...p], d, bok, zn });
      s += l;
      if (s >= dl - 1e-12 * dl) return { O, s: dl, koniec: 'dal' };
      p = p.map((v, c) => v + l * d[c]);
      const a = tr[3 * t + ie],
        b = tr[3 * t + ((ie + 1) % 3)];
      const kl = klucz(a, b);
      const inne = kraw.get(kl).filter((q) => q !== t);
      if (!inne.length) return { O, s, koniec: 'brzeg' };
      const k = jed([0, 1, 2].map((c) => X[3 * b + c] - X[3 * a + c]));
      const m1 = jed([0, 1, 2].map((c) => d[c] - sk(d, k) * k[c]));
      let wyb = null;
      for (const q of inne) {
        // w głąb sąsiada, prostopadle do wspólnej krawędzi
        const v = [0, 1, 2].map((i) => tr[3 * q + i]).find((i) => i !== a && i !== b);
        const z = [0, 1, 2].map((c) => X[3 * v + c] - X[3 * a + c]);
        const m2 = jed([0, 1, 2].map((c) => z[c] - sk(z, k) * k[c]));
        const kat = sk(m1, m2);
        if (!wyb || kat > wyb[0]) wyb = [kat, q, m2];
      }
      if (wyb[0] < ZAGIECIE) return { O, s, koniec: 'zagiecie' };
      const dk = sk(d, k),
        dm = sk(d, m1),
        bk = sk(bok, k),
        bm = sk(bok, m1);
      d = jed([0, 1, 2].map((c) => dk * k[c] + dm * wyb[2][c]));
      const b2 = [0, 1, 2].map((c) => bk * k[c] + bm * wyb[2][c]);
      n = jed(kr(d, b2));
      t = wyb[1];
      skad = kl;
    }
    return { O, s, koniec: 'zagiecie' };
  }
  const klucz = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  // siły w punkcie trójkąta t: 12 × nm (N i M globalnie)
  function silyWPunkcie(B, S, t, p, out) {
    const { nm, Sc, og } = B.cienkie,
      e = S.kto[t],
      { X, tr } = S;
    const W = [0, 1, 2].map((i) => [0, 1, 2].map((c) => X[3 * tr[3 * t + i] + c]));
    const a = [0, 1, 2].map((c) => W[1][c] - W[0][c]),
      b = [0, 1, 2].map((c) => W[2][c] - W[0][c]),
      q = [0, 1, 2].map((c) => p[c] - W[0][c]);
    const aa = sk(a, a),
      ab = sk(a, b),
      bb = sk(b, b),
      qa = sk(q, a),
      qb = sk(q, b),
      det = aa * bb - ab * ab;
    const u = (bb * qa - ab * qb) / det,
      v = (aa * qb - ab * qa) / det,
      N = S.nat[t];
    const x = N[0][0] * (1 - u - v) + N[1][0] * u + N[2][0] * v,
      y = N[0][1] * (1 - u - v) + N[1][1] * u + N[2][1] * v;
    const c = zGaussa(B.model.elementy[e].typ, x, y);
    out.fill(0);
    c.forEach((w, i) => {
      const o = og[e] + i * 12 * nm;
      for (let j = 0; j < 12 * nm; j++) out[j] += w * Sc[o + j];
    });
    return out;
  }
  // składowe na linii: [N_bb, N_bd, M_bb, M_bd, N_dd, M_dd] × mody; bok = normalna szczeliny
  function naLinii(F, nm, d, b, zn, out) {
    const w = (o, a, c) => {
      const [x, y, z, xy, yz, zx] = [0, 1, 2, 3, 4, 5].map((i) => F[(o + i) * nm + w.k]);
      return (
        x * a[0] * c[0] + y * a[1] * c[1] + z * a[2] * c[2] +
        xy * (a[0] * c[1] + a[1] * c[0]) + yz * (a[1] * c[2] + a[2] * c[1]) + zx * (a[2] * c[0] + a[0] * c[2])
      ); // prettier-ignore
    };
    for (let k = 0; k < nm; k++) {
      w.k = k;
      out[k] = w(0, b, b);
      out[nm + k] = w(0, b, d);
      out[2 * nm + k] = zn * w(6, b, b);
      out[3 * nm + k] = zn * w(6, b, d);
      out[4 * nm + k] = w(0, d, d);
      out[5 * nm + k] = zn * w(6, d, d);
    }
    return out;
  }

  // ───────── hipotezy dla powłok ─────────
  const KATY = 6;
  const UBYLO = 0.5; // ubytek: połowa grubości na kole o promieniu a
  const ESH = 0.66; // ile sztywności otoczenia czuje koło wycięte w płycie (Eshelby, płaski stan naprężenia)
  function wPowloce(B, S, Md, baza, m, im, am) {
    const { nm } = B,
      el = B.model.elementy[S.kto[m.t]],
      mt = B.model.materialy[el.mat];
    const F = new Float64Array(12 * nm),
      L = new Float64Array(6 * nm),
      O = [],
      n = m.n,
      aMax = am[am.length - 1];
    const e1 = m.e1 || jed(kr(n, abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])),
      e2 = kr(n, e1);
    const R = [];
    for (let q = 0; q < 2 * KATY; q++) {
      const f = (PI * q) / KATY,
        d = [0, 1, 2].map((c) => cos(f) * e1[c] + sin(f) * e2[c]);
      const r = marsz(S, m.t, m.p, d, n, aMax);
      // próbki co ułamek zasięgu, gęściej przy środku
      const P = [];
      const g2 = Array.from({ length: 13 }, (_, i) => aMax * (i / 12) ** 1.6);
      for (let i = 0; i < 12; i++) {
        const s0 = g2[i],
          s1 = min(g2[i + 1], r.s);
        if (s1 <= s0) break;
        const s = (s0 + s1) / 2;
        const k = r.O.find((z) => z.do >= s) || r.O[r.O.length - 1];
        const p = k.p.map((v, c) => v + (s - k.od) * k.d[c]);
        silyWPunkcie(B, S, k.t, p, F);
        naLinii(F, nm, k.d, k.bok, k.zn, L);
        P.push({ s0, s1, h: B.model.elementy[S.kto[k.t]].h, L: Float64Array.from(L), p, t: k.t });
      }
      R.push({ ...r, P, d });
    }
    // szczelina na wylot: ramię w jedną i w drugą stronę
    for (let q = m.e1 ? 1 : 0; q < KATY; q++) {
      // na brzegu bez szczeliny biegnącej wzdłuż niego
      const [x, y] = [R[q], R[q + KATY]];
      const g0 = kr(n, x.d);
      let pop = 0;
      am.forEach((a) => {
        const l1 = min(a, x.s),
          l2 = min(a, y.s),
          l = l1 + l2;
        const b1 = l1 < a && x.koniec === 'brzeg',
          b2 = l2 < a && y.koniec === 'brzeg';
        if (b1 && b2) return; // przecięte na wskroś: to już inny obiekt
        if (l < 1.02 * pop) return; // dłuższa się nie mieści
        pop = l;
        const Sr = [0, 1, 2, 3].map(() => new Float64Array(nm));
        let W = 0,
          h = 0;
        const brzeg = b1 || b2;
        // odchylenie od środka otwarcia: dla szczeliny z brzegu najszersza jest na brzegu
        const sr = b1 ? l1 : b2 ? -l2 : (l1 - l2) / 2,
          pol = brzeg ? l : l / 2;
        for (const [r, z, dl] of [
          [x, 1, l1],
          [y, -1, l2],
        ])
          for (const p of r.P) {
            const s1 = min(p.s1, dl);
            if (s1 <= p.s0) break;
            const u = (z * (p.s0 + s1)) / 2 - sr,
              w = (s1 - p.s0) * sqrt(max(0, 1 - (u / pol) ** 2));
            W += w;
            h += w * p.h;
            // w przeciwnym ramieniu kierunek i bok są odwrócone razem, więc znaki składowych się nie zmieniają
            for (let c = 0; c < 4; c++) for (let k = 0; k < nm; k++) Sr[c][k] += w * p.L[c * nm + k];
          }
        if (!(W > 0)) return;
        h /= W;
        for (const v of Sr) for (let k = 0; k < nm; k++) v[k] /= W;
        const C = Md.podatnosc(l, h, mt.E, mt.nu, brzeg);
        /* Skręcanie w poprzek szczeliny, która nigdzie nie wychodzi na brzeg: jednorodny moment skręcający spełnia warunki
           brzegowe szczeliny w płycie Kirchhoffa, więc ulga bierze się tylko z pasa o szerokości 0,63·h wzdłuż jej brzegów
           (jak w skręcaniu cienkiego paska: J = b·h³/3·(1 − 0,63·h/b)). Rośnie z długością, a nie z jej kwadratem. */
        if (!brzeg) C[3] = (12 * ((2 * PI * pol * pol) / mt.E) * (1 / (1 + pol / (0.4 * (1 + mt.nu) * h)))) / h ** 3;
        // środek szczeliny: dla pęknięcia od krawędzi leży w głębi blachy, a nie w miejscu, z którego je prowadzimy
        const s0 = abs(l1 - l2) / 2,
          ram = l1 > l2 ? x : y,
          kaw = ram.O.find((z) => z.do >= s0) || ram.O[ram.O.length - 1];
        const srodek = kaw ? kaw.p.map((v, c) => v + (s0 - kaw.od) * kaw.d[c]) : m.p;
        O.push([
          { typ: 'pekniecie', bl: 'pekniecieP', m: im, g: g0, a: l, brzeg, srodek },
          Md.szeregowo(
            baza,
            Sr,
            C.map((v, i) => C.map((_, j) => (i === j ? v : 0))),
          ),
        ]);
      });
    }
    // ubytek: koło o promieniu a, z którego zniknęła połowa grubości
    const uB = new Float64Array(3 * nm);
    (m.e1 ? [] : am).forEach((a) => {
      const Sr = Array.from({ length: 6 }, () => new Float64Array(nm)),
        u = new Float64Array(3 * nm);
      let A = 0,
        h = 0;
      R.forEach((r, q) => {
        const f = (PI * q) / KATY,
          c = cos(f),
          s = sin(f);
        for (const p of r.P) {
          const s1 = min(p.s1, a);
          if (s1 <= p.s0) break;
          const dA = ((PI / KATY) * (s1 * s1 - p.s0 * p.s0)) / 2;
          A += dA;
          h += dA * p.h;
          // z osi promienia (d, b) do wspólnych osi (e1, e2)
          for (let k = 0; k < nm; k++)
            for (const [o, bb, bd, dd] of [
              [0, 0, 1, 4],
              [3, 2, 3, 5],
            ]) {
              const [B2, T2, D2] = [p.L[bb * nm + k], p.L[bd * nm + k], p.L[dd * nm + k]];
              Sr[o][k] += dA * (D2 * c * c + B2 * s * s - 2 * T2 * c * s);
              Sr[o + 1][k] += dA * (D2 * s * s + B2 * c * c + 2 * T2 * c * s);
              Sr[o + 2][k] += dA * ((D2 - B2) * c * s + T2 * (c * c - s * s));
            }
          przem(B, S, p.t, p.p, uB);
          for (let k = 0; k < 3 * nm; k++) u[k] += dA * uB[k];
        }
      });
      if (!(A > 0)) return;
      h /= A;
      for (const v of Sr) for (let k = 0; k < nm; k++) v[k] /= A;
      const strata = (w) => w / (1 - ESH * w); // ułamek sztywności, który znika, razem z ulgą dla otoczenia
      const cN = (strata(UBYLO) / h) * A,
        cM = ((12 * strata(1 - (1 - UBYLO) ** 3)) / h ** 3) * A;
      const Q = [
        [1 / mt.E, -mt.nu / mt.E, 0],
        [-mt.nu / mt.E, 1 / mt.E, 0],
        [0, 0, (2 * (1 + mt.nu)) / mt.E],
      ];
      const C = Array.from({ length: 6 }, (_, i) =>
        Array.from({ length: 6 }, (_2, j) =>
          ((i / 3) | 0) === ((j / 3) | 0) ? Q[i % 3][j % 3] * (i < 3 ? cN : cM) : 0,
        ),
      );
      const Z = Md.szeregowo(baza, Sr, C);
      const mu = (mt.rho * h * UBYLO) / A;
      for (let c = 0; c < 3; c++)
        for (let i = 0; i < nm; i++)
          for (let j = 0; j <= i; j++) Z.dM[i * nm + j] -= mu * u[c * nm + i] * u[c * nm + j];
      O.push([{ typ: 'ubytek', bl: 'ubytekP', m: im, a, V: A * h * UBYLO }, Z]);
    });
    return O;
  }
  function przem(B, S, t, p, out) {
    const { nm, U } = B,
      { X, tr } = S;
    const w = [0, 1, 2].map((i) => tr[3 * t + i]),
      W = w.map((i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]]);
    const a = [0, 1, 2].map((c) => W[1][c] - W[0][c]),
      b = [0, 1, 2].map((c) => W[2][c] - W[0][c]),
      q = [0, 1, 2].map((c) => p[c] - W[0][c]);
    const aa = sk(a, a),
      ab = sk(a, b),
      bb = sk(b, b),
      qa = sk(q, a),
      qb = sk(q, b),
      det = aa * bb - ab * ab,
      u = (bb * qa - ab * qb) / det,
      v = (aa * qb - ab * qa) / det;
    out.fill(0);
    [1 - u - v, u, v].forEach((c, i) => {
      for (let k = 0; k < 3 * nm; k++) out[k] += c * U[w[i] * 3 * nm + k];
    });
    return out;
  }

  // ───────── hipotezy dla belek ─────────
  /* Pęknięcie od jednego z czterech boków, głębokość a = ξ·h. Prostokąt o tych samych A, I1 i I2 zastępuje prawdziwy przekrój:
     plik mówi, jak sztywny jest przekrój, ale nie, jak wygląda. Tada, Paris, Irwin: F1 rozciąganie, F2 zginanie. */
  const F1 = (x) => 1.122 - 0.231 * x + 10.55 * x * x - 21.72 * x ** 3 + 30.39 * x ** 4;
  const F2 = (x) => 1.122 - 1.4 * x + 7.33 * x * x - 13.08 * x ** 3 + 14 * x ** 4;
  const calka = (f, b, n = 40) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += (f(((i + 0.5) / n) * b) * b) / n;
    return s;
  };
  function podatnoscBelki(el, mt, bok, xi) {
    const pl1 = bok < 2,
      zn = bok % 2 ? 1 : -1;
    const [Ia, Ib] = pl1 ? [el.I1, el.I2] : [el.I2, el.I1];
    const h = sqrt((12 * Ia) / el.A),
      b = sqrt((12 * Ib) / el.A);
    const E = mt.E / (1 - mt.nu ** 2);
    const I11 = calka((x) => x * F1(x) ** 2, xi),
      I12 = calka((x) => x * F1(x) * F2(x), xi),
      I22 = calka((x) => x * F2(x) ** 2, xi);
    const sk2 = el.A / (b * h); // prostokąt ma mieć tę samą sztywność na rozciąganie co przekrój
    const cN = (2 * PI * I11) / (E * b) / sk2,
      cNM = (12 * PI * I12) / (E * b * h) / sk2,
      cM = (72 * PI * I22) / (E * b * h * h) / sk2,
      cB = (24 * PI * I11) / (E * b ** 3) / sk2;
    const C = [
      [cN, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const [i, j] = pl1 ? [1, 2] : [2, 1];
    C[0][i] = C[i][0] = zn * cNM;
    C[i][i] = cM;
    C[j][j] = cB;
    return { C, h };
  }
  const KSI = [0.08, 0.12, 0.17, 0.23, 0.3, 0.38, 0.47, 0.57];
  function wBelce(B, Md, baza, m, im) {
    const { nm } = B,
      el = B.model.elementy[m.e],
      mt = B.model.materialy[el.mat],
      { Sc, og } = B.cienkie,
      o = og[m.e];
    const S = [0, 1, 2].map(() => new Float64Array(nm));
    for (let k = 0; k < nm; k++) {
      S[0][k] = Sc[o + k];
      S[1][k] = (1 - m.s) * Sc[o + 2 * nm + k] + m.s * Sc[o + 3 * nm + k];
      S[2][k] = (1 - m.s) * Sc[o + 4 * nm + k] + m.s * Sc[o + 5 * nm + k];
    }
    const O = [];
    for (let bok = 0; bok < 4; bok++)
      for (const xi of KSI) {
        const { C, h } = podatnoscBelki(el, mt, bok, xi);
        const g = m.osie[bok < 2 ? 1 : 2].map((v) => (bok % 2 ? v : -v));
        O.push([{ typ: 'pekniecie', bl: 'pekniecieB', m: im, bok, g, a: xi * h, xi }, Md.szeregowo(baza, S, C)]);
      }
    return O;
  }
  // miejsca wzdłuż belek: co d, ale co najmniej jedno na element
  function miejscaBelek(B, ile = 240) {
    const { X } = B.model,
      E = [];
    let L = 0;
    B.model.elementy.forEach((el, e) => {
      if (!belka(el.typ) || !(el.I1 > 0 && el.I2 > 0)) return;
      const O = osieBelki(el, X.subarray(3 * el.w[0], 3 * el.w[0] + 3), X.subarray(3 * el.w[1], 3 * el.w[1] + 3));
      E.push([e, O]);
      L += O.L;
    });
    const d = L / ile,
      M = [];
    for (const [e, O] of E) {
      const n = max(1, Math.round(O.L / d));
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n;
        M.push({
          p: O.a.map((v, c) => v + s * O.L * O.e1[c]),
          n: O.e2,
          e,
          s,
          osie: [O.e1, O.e2, O.e3],
          d: max(d, O.L / n),
        });
      }
    }
    return { M, L };
  }
  return {
    powloka,
    belka,
    OPIS,
    elPowloki,
    elBelki,
    poprawObroty,
    siatka,
    miejscaBrzegu,
    marsz,
    wPowloce,
    wBelce,
    miejscaBelek,
    osieBelki,
    podatnoscBelki,
    UBYLO,
  };
})();
if (typeof module !== 'undefined') module.exports = Cienkie;
