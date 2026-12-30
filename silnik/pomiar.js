/* Pomiar: wczytuje przypadki policzone solverem prawdy, dokłada masy próbne, temperaturę i szum.
   Dopasowuje tony zdrowego obiektu do modów modelu po kształcie (MAC), tak jak robi się to raz przy zdrowej konstrukcji. */
const Pomiar = (() => {
  const Md = typeof Model !== 'undefined' ? Model : require('./model.js'),
    { PI, sqrt, min, log, exp, hypot } = Math;
  // liczba obserwowanych tonów i liczba modów bazy modelu
  const OBS = { lopatka: 12, tarcza: 12, most: 8 },
    NM = { lopatka: 30, tarcza: 44, most: 30 };
  function modele(nazwa, opcje) {
    const M = Md.przygotuj(nazwa, NM[nazwa], opcje),
      sk = M.m.free ? 6 : 0;
    M.sk = sk;
    M.obs = Array.from({ length: OBS[nazwa] }, (_, i) => i + sk);
    return M;
  }
  // węzły modelu odpowiadające punktom odniesienia z danych
  function wezly(M, punkty) {
    const { m, nazwa } = M;
    return punkty.map((p) => {
      let b = 0,
        bd = 1e9;
      m.X.forEach((x, i) => {
        let d;
        if (nazwa === 'lopatka') d = hypot(m.q[i][0] - p[0], 2 * (m.q[i][1] - p[1]));
        else if (nazwa === 'tarcza') d = hypot(x[0] - p[1] * Math.cos(p[0]), x[1] - p[1] * Math.sin(p[0]), x[2]);
        else d = m.q[i] === 'g' ? hypot(x[0] - p[0], x[1] - p[1]) : 1e9;
        if (d < bd) {
          bd = d;
          b = i;
        }
      });
      return b;
    });
  }
  const phi = (c, k, p, d, np, skl) => (c.w[(k * np + p) * skl + d] / 3e4) * c.s[k];
  // MAC między modami prawdy (zdrowej) a modelem → permutacja modów modelu
  function dopasuj(M, D, c = D.przypadki[0].zdrowy) {
    const w = wezly(M, D.punkty),
      np = D.punkty.length,
      n = OBS[M.nazwa],
      K = min(n + 4, M.nm - M.sk),
      mac = [];
    for (let i = 0; i < n; i++) {
      const r = [];
      for (let k = 0; k < K; k++) {
        let a = 0,
          b = 0,
          s = 0;
        for (let p = 0; p < np; p++)
          for (let d = 0; d < D.skl; d++) {
            const u = phi(c, i, p, d, np, D.skl),
              v = M.Phi[k + M.sk][w[p] * 6 + (D.skl === 1 ? 2 : d)];
            a += u * u;
            b += v * v;
            s += u * v;
          }
        r.push(((s * s) / a / b) * exp(-((log(M.f[k + M.sk] / c.f[i]) / 0.15) ** 2)));
      }
      mac.push(r);
    }
    const perm = Array(n).fill(-1),
      used = new Set();
    for (let z = 0; z < n; z++) {
      let q = [-1, -1, -1];
      for (let i = 0; i < n; i++)
        if (perm[i] < 0) for (let k = 0; k < K; k++) if (!used.has(k) && mac[i][k] > q[0]) q = [mac[i][k], i, k];
      perm[q[1]] = q[2];
      used.add(q[2]);
    }
    return { perm, mac: perm.map((k, i) => mac[i][k]) };
  }
  /* Dostrojenie modelu do zdrowego pomiaru: zmierzone częstotliwości wchodzą na przekątną Λ,
     kształty i naprężenia modalne zostają z modelu (skalowane tak, by względna energia się nie zmieniła). */
  function dostroj(M, f0, perm) {
    const lam0 = M.lam0 || (M.lam0 = Float64Array.from(M.lam)),
      st0 = M.st0 || (M.st0 = Float64Array.from(M.st)),
      { nm, sk } = M;
    M.lam = Float64Array.from(lam0);
    const g = new Float64Array(nm).fill(1);
    perm.forEach((k, i) => {
      const l = (2 * PI * f0[i]) ** 2;
      g[k + sk] = l / lam0[k + sk];
    });
    const m = [...perm.keys()].reduce((s, i) => s + log(g[perm[i] + sk]), 0) / perm.length;
    for (let k = sk; k < nm; k++) {
      if (!perm.includes(k - sk)) g[k] = exp(m);
      M.lam[k] = lam0[k] * g[k];
    }
    M.st = Float64Array.from(st0);
    const nT = M.m.T.length;
    for (let e = 0; e < nT * 6; e++) for (let k = 0; k < nm; k++) M.st[e * nm + k] *= sqrt(g[k]);
    M._sec = null;
    M.skala = g;
    return M;
  }
  // częstotliwości z dołożonymi masami próbnymi: [{p: indeks punktu, m: kg, kier: [skladowe]}]
  function zMasami(c, D, masy, ile, wektory) {
    const n = c.f.length,
      np = D.punkty.length,
      A = new Float64Array(n * n),
      Pw = Md.Pw;
    if (!masy || !masy.length) return wektory ? null : Float64Array.from(c.f.slice(0, ile));
    const B = new Float64Array(n * n);
    for (let i = 0; i < n; i++) B[i * n + i] = 1;
    for (const q of masy)
      for (let d = 0; d < D.skl; d++)
        for (let i = 0; i < n; i++) {
          const v = q.m * phi(c, i, q.p, d, np, D.skl);
          for (let j = 0; j < n; j++) B[i * n + j] += v * phi(c, j, q.p, d, np, D.skl);
        }
    // λ⁻¹ postać: Λ^-1/2 B Λ^-1/2 ma wartości 1/λ
    const w = c.f.map((f) => 2 * PI * f);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i * n + j] = B[i * n + j] / w[i] / w[j];
    const e = Pw.eigSym(A, n),
      f = new Float64Array(ile);
    for (let i = 0; i < ile; i++) f[i] = 1 / sqrt(e.d[n - 1 - i]) / 2 / PI;
    return f;
  }
  // losowanie
  function losowe(z) {
    let s = z >>> 0 || 1;
    const u = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return { u, n: () => sqrt(-2 * log(1 - u())) * Math.cos(2 * PI * u()) };
  }
  return { OBS, NM, modele, wezly, dopasuj, dostroj, zMasami, losowe, phi };
})();
if (typeof module !== 'undefined') module.exports = Pomiar;
