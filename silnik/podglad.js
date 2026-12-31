/* Powierzchnia obcego modelu do narysowania: trójkąty zagęszczone tak, żeby dało się na nich płynnie pokazać prawdopodobieństwo,
   normalne wygładzone wszędzie poza ostrymi krawędziami, wierzchołki powiązane z węzłami (do pokazania drgań).
   Blacha i belka to w pliku sama powierzchnia albo linia, więc dostają grubość: wierzchołek = węzeł + odsunięcie. */
const Podglad = (() => {
  const Ci = typeof Cienkie !== 'undefined' ? Cienkie : require('./cienkie.js');
  const Br = typeof Bryly !== 'undefined' ? Bryly : require('./bryly.js');
  const { sqrt, hypot, max, min, exp, abs } = Math;

  // trójkąty całego modelu: węzły i odsunięcia [9 na trójkąt], null gdy są same bryły
  function skora(B) {
    const M = B.model;
    const pow = B.pow || (B.pow = Br.powierzchnia(M));
    if (!B.cienkie) return { tr: pow.tr, od: null };
    const tr = [...pow.tr],
      od = Array(3 * tr.length).fill(0);
    const daj = (w, o) => {
      tr.push(...w);
      for (const v of o) od.push(...v);
    };
    if (B.pole > 0) {
      const S = B.blacha || (B.blacha = Ci.siatka(M));
      for (let t = 0; t < S.kto.length; t++) {
        const el = M.elementy[S.kto[t]],
          [a, b, c] = S.tr.subarray(3 * t, 3 * t + 3);
        const [g, d] = [0.5, -0.5].map((z) => S.nor[t].map((v) => v * (z * el.h + (el.z0 || 0))));
        daj([a, b, c], [g, g, g]);
        daj([a, c, b], [d, d, d]);
        for (let i = 0; i < 3; i++) {
          // brzeg blachy: pasek o szerokości równej grubości
          const [p, q] = [S.tr[3 * t + i], S.tr[3 * t + ((i + 1) % 3)]];
          if (S.kraw.get(p < q ? p + '_' + q : q + '_' + p).length > 1) continue;
          daj([p, q, q], [d, d, g]);
          daj([p, q, p], [d, g, g]);
        }
      }
    }
    for (const el of M.elementy) {
      if (!Ci.belka(el.typ)) continue;
      const w = [...el.w].map((v) => M.X.subarray(3 * v, 3 * v + 3));
      const O = Ci.osieBelki(el, w[0], w[1]);
      const h1 = el.I1 > 0 ? sqrt((12 * el.I1) / el.A) : sqrt(el.A),
        h2 = el.I2 > 0 ? sqrt((12 * el.I2) / el.A) : sqrt(el.A);
      const rog = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([a, b]) => O.e2.map((v, c) => (a * h1 * v) / 2 + (b * h2 * O.e3[c]) / 2));
      const dod = (k, i) => rog[i].map((v, c) => v + ((k ? el.wb : el.wa) || [0, 0, 0])[c]);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        daj([el.w[0], el.w[0], el.w[1]], [dod(0, i), dod(0, j), dod(1, j)]);
        daj([el.w[0], el.w[1], el.w[1]], [dod(0, i), dod(1, j), dod(1, i)]);
      }
      for (const k of [0, 1]) {
        const z = k ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const q of [0, 3])
          daj(
            [el.w[k], el.w[k], el.w[k]],
            [0, 1, 2].map((i) => dod(k, z[q + i])),
          );
      }
    }
    return { tr: Int32Array.from(tr), od: Float64Array.from(od) };
  }
  function siatka(B, odstep, najwiecej = 45000) {
    const { tr, od } = skora(B),
      nT = tr.length / 3,
      X0 = B.model.X;
    // współrzędna c wierzchołka i (kolejność jak w tr)
    const wsp = od ? (i, c) => X0[3 * tr[i] + c] + od[3 * i + c] : (i, c) => X0[3 * tr[i] + c];
    // środek i skala: część mieści się w kuli o promieniu ok. 1,5
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tr.length; i++)
      for (let c = 0; c < 3; c++) {
        const v = wsp(i, c);
        lo[c] = min(lo[c], v);
        hi[c] = max(hi[c], v);
      }
    const sr = [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2);
    const s = 3 / hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    const wek = (a, b) => [0, 1, 2].map((c) => wsp(b, c) - wsp(a, c));
    const nf = new Float64Array(3 * nT);
    const przy = new Map();
    let pole = 0;
    for (let t = 0; t < nT; t++) {
      const [a, b, c] = tr.subarray(3 * t, 3 * t + 3);
      const u = wek(3 * t, 3 * t + 1),
        v = wek(3 * t, 3 * t + 2);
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
      const i0 = 3 * t;
      const kr = max(hypot(...wek(i0, i0 + 1)), hypot(...wek(i0 + 1, i0 + 2)), hypot(...wek(i0 + 2, i0)));
      const k = max(1, min(24, Math.ceil(kr / cel)));
      const n = [...w].map((v) => narozna(v, t));
      const pkt = (i, j) => [1 - (i + j) / k, i / k, j / k];
      const daj = (b) => {
        for (let c = 0; c < 3; c++) {
          P.push((b[0] * wsp(i0, c) + b[1] * wsp(i0 + 1, c) + b[2] * wsp(i0 + 2, c) - sr[c]) * s);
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
      const q = { p, n: m.n, rodz: m.rodz, v: 0.5 + 0.5 * sqrt(masa[i] / top) };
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
              // nie przebija na drugą stronę cienkiej ścianki; blacha jest uszkodzona na wylot, więc barwi się z obu stron
              const zg = q.n[0] * a + q.n[1] * b + q.n[2] * c;
              if (q.rodz === 'blacha' ? abs(zg) < 0.2 : q.rodz !== 'belka' && zg < 0.2) continue;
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
