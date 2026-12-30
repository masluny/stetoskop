/* Powierzchnia obcego modelu do narysowania: trójkąty zagęszczone tak, żeby dało się na nich płynnie pokazać prawdopodobieństwo,
   normalne wygładzone wszędzie poza ostrymi krawędziami, wierzchołki powiązane z węzłami (do pokazania drgań). */
const Podglad = (() => {
  const { sqrt, hypot, max, min, exp, abs } = Math;

  function siatka(B, odstep, najwiecej = 45000) {
    const X = B.model.X,
      tr = B.pow.tr,
      nT = tr.length / 3;
    // środek i skala: część mieści się w kuli o promieniu ok. 1,5
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const v of tr)
      for (let c = 0; c < 3; c++) {
        lo[c] = min(lo[c], X[3 * v + c]);
        hi[c] = max(hi[c], X[3 * v + c]);
      }
    const sr = [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2);
    const s = 3 / hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    const wek = (a, b) => [0, 1, 2].map((c) => X[3 * b + c] - X[3 * a + c]);
    const nf = new Float64Array(3 * nT);
    const przy = new Map();
    let pole = 0;
    for (let t = 0; t < nT; t++) {
      const [a, b, c] = tr.subarray(3 * t, 3 * t + 3);
      const u = wek(a, b),
        v = wek(a, c);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      pole += hypot(...n) / 2;
      nf.set(n, 3 * t); // długość = podwójne pole, czyli waga
      for (const w of [a, b, c]) {
        if (!przy.has(w)) przy.set(w, []);
        przy.get(w).push(t);
      }
    }
    const narozna = (w, t) => {
      const [x, y, z] = nf.subarray(3 * t, 3 * t + 3),
        l = hypot(x, y, z) || 1;
      let a = 0,
        b = 0,
        c = 0;
      for (const q of przy.get(w)) {
        const [i, j, k] = nf.subarray(3 * q, 3 * q + 3),
          m = hypot(i, j, k) || 1;
        if ((x * i + y * j + z * k) / l / m > 0.8) {
          a += i;
          b += j;
          c += k;
        }
      }
      const m = hypot(a, b, c) || 1;
      return [a / m, b / m, c / m];
    };
    // tyle podziałów, żeby krawędź była krótsza niż odstęp miejsc, ale rysunek się nie dławił
    const cel = max(0.55 * odstep, sqrt((2.3 * pole) / najwiecej));
    const P = [],
      N = [],
      W = [];
    for (let t = 0; t < nT; t++) {
      const w = tr.subarray(3 * t, 3 * t + 3);
      const kr = max(hypot(...wek(w[0], w[1])), hypot(...wek(w[1], w[2])), hypot(...wek(w[2], w[0])));
      const k = max(1, min(24, Math.ceil(kr / cel)));
      const n = [...w].map((v) => narozna(v, t));
      const pkt = (i, j) => [1 - (i + j) / k, i / k, j / k];
      const daj = (b) => {
        for (let c = 0; c < 3; c++) {
          P.push((b[0] * X[3 * w[0] + c] + b[1] * X[3 * w[1] + c] + b[2] * X[3 * w[2] + c] - sr[c]) * s);
          N.push(b[0] * n[0][c] + b[1] * n[1][c] + b[2] * n[2][c]);
        }
        W.push(w[0], b[0], w[1], b[1], w[2], b[2]);
      };
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k - i; j++) {
          daj(pkt(i, j));
          daj(pkt(i + 1, j));
          daj(pkt(i, j + 1));
          if (i + j < k - 1) {
            daj(pkt(i + 1, j));
            daj(pkt(i + 1, j + 1));
            daj(pkt(i, j + 1));
          }
        }
    }
    return {
      P: Float32Array.from(P),
      N: Float32Array.from(N),
      W: Float32Array.from(W),
      sr,
      s,
      dol: (lo[2] - sr[2]) * s,
    };
  }

  // prawdopodobieństwo z miejsc rozłożone na wierzchołki: 1 w najpewniejszym miejscu, 0 poza podanym obszarem
  function barwa(G, tab, masa, obszar) {
    const n = G.P.length / 3,
      H = new Float32Array(n);
    const r = 1.5 * tab.odstep * G.s,
      kom = new Map();
    const kl = (x, y, z) => Math.floor(x / r) + ',' + Math.floor(y / r) + ',' + Math.floor(z / r);
    const top = max(...obszar.map((i) => masa[i]));
    for (const i of obszar) {
      const m = tab.miejsca[i];
      const p = [0, 1, 2].map((c) => (m.p[c] - G.sr[c]) * G.s);
      const q = { p, n: m.n, v: 0.5 + 0.5 * sqrt(masa[i] / top) };
      const k = kl(...p);
      if (!kom.has(k)) kom.set(k, []);
      kom.get(k).push(q);
    }
    for (let i = 0; i < n; i++) {
      const [x, y, z] = G.P.subarray(3 * i, 3 * i + 3),
        [a, b, c] = G.N.subarray(3 * i, 3 * i + 3);
      let h = 0;
      for (let dx = -1; dx < 2; dx++)
        for (let dy = -1; dy < 2; dy++)
          for (let dz = -1; dz < 2; dz++)
            for (const q of kom.get(kl(x + dx * r, y + dy * r, z + dz * r)) || []) {
              if (q.n[0] * a + q.n[1] * b + q.n[2] * c < 0.2) continue; // nie przebija na drugą stronę cienkiej ścianki
              const d = hypot(x - q.p[0], y - q.p[1], z - q.p[2]) / r;
              if (d < 1) h = max(h, q.v * exp(-2.6 * d * d));
            }
      H[i] = h;
    }
    return H;
  }
  // przemieszczenia pierwszych tonów w wierzchołkach, przeskalowane do rysunku
  function drgania(B, G, ile = 8) {
    const { nm, U } = B,
      sk = B.kontrola.sztywne,
      n = G.P.length / 3;
    const W = [],
      f = [];
    for (let k = sk; k < min(nm, sk + ile); k++) {
      const u = new Float32Array(3 * n);
      let m = 0;
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) {
          let v = 0;
          for (let q = 0; q < 3; q++) v += G.W[6 * i + 2 * q + 1] * U[(G.W[6 * i + 2 * q] * 3 + c) * nm + k];
          u[3 * i + c] = v;
          m = max(m, abs(v));
        }
      for (let i = 0; i < u.length; i++) u[i] /= m || 1;
      W.push(u);
      f.push(B.f[k]);
    }
    return { W, f };
  }
  return { siatka, barwa, drgania };
})();
if (typeof module !== 'undefined') module.exports = Podglad;
