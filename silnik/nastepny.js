/* Następny pomiar: dla każdego kandydata liczy, o ile bitów średnio zmniejszy niepewność co do MIEJSCA uszkodzenia.
   Kandydaci: masa próbna w punkcie (magnes, ciężarówka) albo para czujników w miejscach lustrzanych. */
const Nastepny = (() => {
  const Md = typeof Model !== 'undefined' ? Model : require('./model.js'),
    H = typeof Hipotezy !== 'undefined' ? Hipotezy : require('./hipotezy.js'),
    P = typeof Pomiar !== 'undefined' ? Pomiar : require('./pomiar.js'),
    W = typeof Wnioski !== 'undefined' ? Wnioski : require('./wnioski.js');
  const { log, exp, abs, max, min } = Math,
    LN2 = Math.LN2;
  // indeksy p odnoszą się do listy punktów z danych prawdy
  const KAND = {
    lopatka: [
      [9, 'na końcu, przy krawędzi natarcia'],
      [10, 'na środku końcówki'],
      [11, 'na końcu, przy krawędzi spływu'],
      [6, 'na 3/4 wysokości, krawędź natarcia'],
      [8, 'na 3/4 wysokości, krawędź spływu'],
      [3, 'w połowie wysokości, krawędź natarcia'],
      [5, 'w połowie wysokości, krawędź spływu'],
    ].map(([p, o]) => ({ typ: 'masa', p, kg: 0.003, opis: 'Magnes 3 g ' + o })),
    most: [
      ...[
        [2, 3.5],
        [4, 7],
        [6, 10.5],
        [12, 21.5],
        [14, 25],
        [16, 29],
      ].map(([p, x]) => ({
        typ: 'masa',
        p,
        kg: 40000,
        opis: `Ciężarówka 40 t na ${String(x).replace('.', ',')} m, przy lewej krawędzi`,
        x,
      })),
      ...[
        [2, 30, 3.5],
        [6, 26, 10.5],
        [10, 22, 18],
      ].map(([p, q, x]) => ({
        typ: 'czujniki',
        p,
        q,
        opis: `Dwa czujniki: ${String(x).replace('.', ',')} m i lustrzanie ${String(58 - x).replace('.', ',')} m`,
        x,
      })),
    ],
  };
  const SZUM_KSZTALT = 0.01;
  const asym = (a, b) => (abs(a) - abs(b)) / (abs(a) + abs(b));
  // przewidywane wyniki kandydata k dla hipotez hs (indeksy tablicy T); zdrowy punkt odniesienia z masą jest w paszporcie obiektu
  function przewiduj(M, T, k, hs, wezly) {
    const n = T.n,
      nm = M.nm,
      sk = M.sk,
      out = new Float64Array(hs.length * n);
    if (k.typ === 'masa') {
      const Q = Md.nowa(M);
      Md.masaPkt(M, Q, wezly[k.p], k.kg);
      const w0 = Md.widmo(M, Q);
      hs.forEach((h, a) => {
        const Z = H.zmiana(M, T.H[h]);
        if (!Z) {
          for (let i = 0; i < n; i++) out[a * n + i] = T.mu[h * n + i];
          return;
        }
        const w = Md.widmo(M, Md.suma(Z, Q));
        for (let i = 0; i < n; i++) out[a * n + i] = 0.5 * log(w[i + sk] / w0[i + sk]);
      });
      return { mu: out, typ: 'masa' };
    }
    const kol = [...Array(nm).keys()].slice(sk).sort((a, b) => M.lam[a] - M.lam[b]),
      amp = (V, r, p) => {
        let s = 0;
        for (let q = 0; q < nm; q++) s += V[r * nm + q] * M.Phi[q][wezly[p] * 6 + 2];
        return s;
      };
    const zdr = kol.slice(0, n).map((q) => asym(M.Phi[q][wezly[k.p] * 6 + 2], M.Phi[q][wezly[k.q] * 6 + 2])),
      mx = kol.slice(0, n).map((q) => max(...wezly.map((w) => abs(M.Phi[q][w * 6 + 2])))),
      ok = kol
        .slice(0, n)
        .map((q, i) => min(abs(M.Phi[q][wezly[k.p] * 6 + 2]), abs(M.Phi[q][wezly[k.q] * 6 + 2])) > 0.25 * mx[i]);
    hs.forEach((h, a) => {
      const V = Md.widmo(M, H.zmiana(M, T.H[h]), true).V;
      for (let i = 0; i < n; i++) out[a * n + i] = ok[i] ? asym(amp(V, i + sk, k.p), amp(V, i + sk, k.q)) - zdr[i] : 0;
    });
    return { mu: out, typ: 'czujniki', ok };
  }
  // kowariancja przewidywania dla hipotezy: szum pomiaru + błąd modelu
  function kowar(C, n, m, o, e, typ, A) {
    let q = 0;
    for (let i = 0; i < n; i++) q += m[o + i] ** 2;
    q = (q / n) * (typ === 'czujniki' ? 0.15 : e.r2) ** 2;
    const t2 = (typ === 'czujniki' ? 0.2 : e.tau) ** 2,
      r = typ === 'czujniki' ? 0.45 : max(e.r1, 0.15);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++)
        A[i * n + j] = (C ? C[i * n + j] : i === j ? SZUM_KSZTALT ** 2 : 0) + t2 * m[o + i] * m[o + j];
      A[i * n + i] += (r * m[o + i]) ** 2 + q;
    }
    return A;
  }
  // aktualizacja wag po wyniku y kandydata
  function aktualizuj(T, w, hs, prz, y, C, blad) {
    const n = T.n,
      A = new Float64Array(n * n),
      z = new Float64Array(n),
      r = new Float64Array(n),
      l = hs.map((h, a) => {
        const e = blad[T.H[h].typ],
          b = prz.typ === 'masa' ? e.b : 1,
          m = prz.mu.subarray(a * n, a * n + n).map((v) => v * b);
        kowar(prz.typ === 'masa' ? C : null, n, m, 0, e, prz.typ, A);
        for (let i = 0; i < n; i++) r[i] = y[i] - m[i];
        return W.llg(W.chol(A, n), n, r, z) + log(w[h] + 1e-300);
      });
    const mx = Math.max(...l),
      nw = new Float64Array(w.length);
    let s = 0;
    hs.forEach((h, a) => (s += nw[h] = exp(l[a] - mx)));
    hs.forEach((h) => (nw[h] /= s));
    return nw;
  }
  // oczekiwany zysk informacji o komórce miejsca [bity]; komorka(h) → klucz
  function zysk(T, w, hs, prz, C, blad, komorka, los, ile = 160) {
    const n = T.n,
      N = hs.length,
      Ls = [],
      mu = new Float64Array(N * n),
      kom = hs.map((h) => komorka(T.H[h])),
      id = new Map();
    kom.forEach((k) => id.has(k) || id.set(k, id.size));
    const kid = kom.map((k) => id.get(k)),
      s0 = hs.reduce((s, h) => s + w[h], 0),
      p = hs.map((h) => w[h] / s0);
    hs.forEach((h, a) => {
      const e = blad[T.H[h].typ],
        b = prz.typ === 'masa' ? e.b : 1;
      for (let i = 0; i < n; i++) mu[a * n + i] = prz.mu[a * n + i] * b;
      Ls.push(W.chol(kowar(prz.typ === 'masa' ? C : null, n, mu, a * n, e, prz.typ, new Float64Array(n * n)), n));
    });
    const cum = [];
    let c = 0;
    for (const v of p) cum.push((c += v));
    const Hk = (q) => {
        let s = 0;
        for (const v of q) if (v > 1e-300) s -= v * log(v);
        return s;
      },
      pk = new Float64Array(id.size);
    p.forEach((v, a) => (pk[kid[a]] += v));
    const H0 = Hk(pk);
    let S = 0;
    const y = new Float64Array(n),
      g = new Float64Array(n),
      r = new Float64Array(n),
      z = new Float64Array(n);
    for (let t = 0; t < ile; t++) {
      const u = (t + los.u()) / ile;
      let a = cum.findIndex((v) => v >= u);
      if (a < 0) a = N - 1;
      for (let i = 0; i < n; i++) g[i] = los.n();
      for (let i = 0; i < n; i++) {
        let s = mu[a * n + i];
        for (let j = 0; j <= i; j++) s += Ls[a][i * n + j] * g[j];
        y[i] = s;
      }
      const l = new Float64Array(N);
      let mx = -Infinity;
      for (let b = 0; b < N; b++) {
        for (let i = 0; i < n; i++) r[i] = y[i] - mu[b * n + i];
        l[b] = W.llg(Ls[b], n, r, z) + log(p[b]);
        if (l[b] > mx) mx = l[b];
      }
      const q = new Float64Array(id.size);
      let s = 0;
      for (let b = 0; b < N; b++) {
        const v = exp(l[b] - mx);
        q[kid[b]] += v;
        s += v;
      }
      S += Hk(q.map((v) => v / s));
    }
    return { bity: max(0, (H0 - S / ile) / LN2), H0: H0 / LN2 };
  }
  // hipotezy, które jeszcze się liczą (do limitu)
  function istotne(w, lim = 350, q = 0.999) {
    const o = [...w.entries()].sort((a, b) => b[1] - a[1]),
      R = [];
    let s = 0;
    for (const [h, v] of o) {
      R.push(h);
      s += v;
      if (s >= q || R.length >= lim) break;
    }
    return R;
  }
  return { KAND, przewiduj, aktualizuj, zysk, istotne, asym, SZUM_KSZTALT };
})();
if (typeof module !== 'undefined') module.exports = Nastepny;
