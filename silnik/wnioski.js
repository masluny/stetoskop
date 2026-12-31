/* Wnioskowanie: z przesunięć częstotliwości na rozkład prawdopodobieństwa nad (typ, miejsce, wielkość).
   Odniesienie: regresja na temperaturze i kowariancja reszt nauczone na zdrowym obiekcie.
   Wiarygodność: szum + otoczenie + błąd modelu: skala b±τ wspólna dla tonów, r1 względny, r2 wspólny (dane/blad.json, tylko z kalibracji).
   r3 (blachy): błąd względny rosnący z wielkością zmiany, bo po dużym pęknięciu płat blachy drga inaczej niż cokolwiek w zdrowej części. */
const Wnioski = (() => {
  const Pw = typeof Powloka !== 'undefined' ? Powloka : require('./powloka.js'),
    { log, exp, sqrt, max, min, abs } = Math;
  function chol(A, n) {
    const L = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let s = A[i * n + j];
        for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
        L[i * n + j] = i === j ? sqrt(max(s, 1e-30)) : s / L[j * n + j];
      }
    return L;
  }
  function llg(L, n, r, z) {
    let q = 0,
      d = 0;
    for (let i = 0; i < n; i++) {
      let s = r[i];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * z[k];
      z[i] = s / L[i * n + i];
      q += z[i] * z[i];
      d += log(L[i * n + i]);
    }
    return -0.5 * q - d;
  }
  const baza = (ob, T) => (ob === 'most' ? [1, T, max(0, -T), max(0, -T - 6)] : [1, T]);

  // kampania zdrowa: [{y: log f, T}] → regresja + kowariancja reszt (czynniki + szum jednorodny)
  function odniesienie(ob, ses, szumMin) {
    const n = ses[0].y.length,
      m = ses.length,
      F = ses.map((s) => baza(ob, s.T)),
      p0 = F[0].length,
      uz = Array.from({ length: p0 }, (_, i) => i).filter((i) => i < 2 || F.filter((f) => f[i] > 0).length > 3),
      p = uz.length;
    const G = Array.from({ length: p }, (_, i) => [
      ...uz.map((j) => F.reduce((s, f) => s + f[uz[i]] * f[j], 0)),
      ...Array.from({ length: n }, (_, k) => ses.reduce((s, q, a) => s + F[a][uz[i]] * q.y[k], 0)),
      ...uz.map((_, j) => (i === j ? 1 : 0)),
    ]);
    for (let i = 0; i < p; i++) {
      let b = i;
      for (let k = i; k < p; k++) if (abs(G[k][i]) > abs(G[b][i])) b = k;
      [G[i], G[b]] = [G[b], G[i]];
      const d = G[i][i];
      G[i] = G[i].map((v) => v / d);
      for (let k = 0; k < p; k++)
        if (k !== i) {
          const f = G[k][i];
          G[k] = G[k].map((v, j) => v - f * G[i][j]);
        }
    }
    const B = G.map((r) => r.slice(p, p + n)),
      Gi = G.map((r) => r.slice(p + n)),
      S = new Float64Array(n * n);
    for (let a = 0; a < m; a++) {
      const e = ses[a].y.map((v, k) => v - uz.reduce((s, j, i) => s + B[i][k] * F[a][j], 0));
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) S[i * n + j] += (e[i] * e[j]) / (m - p);
    }
    // czynniki: wartości własne wyraźnie ponad resztę zostają, reszta → wspólny szum
    const e = Pw.eigSym(S, n),
      w = [...e.d].reverse(),
      q0 = n - 1;
    let q = 0;
    for (; q < q0; q++) {
      const res = w.slice(q + 1);
      if (w[q] < (3.2 * res.reduce((a, b) => a + b, 0)) / res.length) break;
    }
    const s2 = max(
        szumMin * szumMin,
        ((w.slice(q).reduce((a, b) => a + b, 0) / (n - q)) * (m - p)) / max(1, m - p - q),
      ),
      C = new Float64Array(n * n);
    for (let i = 0; i < n; i++) C[i * n + i] = s2;
    for (let f = 0; f < q; f++) {
      const v = e.V.subarray((n - 1 - f) * n, (n - f) * n),
        l = max(0, w[f] - s2);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C[i * n + j] += l * v[i] * v[j];
    }
    const przewidz = (T) => {
        const f = baza(ob, T);
        return Float64Array.from({ length: n }, (_, k) => uz.reduce((s, j, i) => s + B[i][k] * f[j], 0));
      },
      dzwignia = (T) => {
        const f = baza(ob, T);
        let h = 0;
        uz.forEach((a, i) => uz.forEach((b, j) => (h += f[a] * Gi[i][j] * f[b])));
        return h;
      };
    const TS = ses.map((s) => s.T),
      Tmin = min(...TS),
      Tmax = max(...TS);
    return { ob, n, m, q, C, s2, przewidz, dzwignia, B, uz, Tmin, Tmax, infl: 1 + (p + q) / max(4, m - p - 2) };
  }
  // bieżące sesje → wektor przesunięć i jego kowariancja
  function przesuniecie(R, ses) {
    const { n } = R,
      y = new Float64Array(n);
    let h = 0;
    for (const s of ses) {
      const b = R.przewidz(s.T);
      for (let i = 0; i < n; i++) y[i] += (s.y[i] - b[i]) / ses.length;
      h += R.dzwignia(s.T) / ses.length;
    }
    const k = (1 / ses.length + h) * R.infl,
      C = R.C.map((v) => v * k);
    // poza zakresem temperatur, w którym poznano zdrowy obiekt, regresji nie wolno ufać: niepewność rośnie z odległością
    const Ts = ses.reduce((s, q) => s + q.T, 0) / ses.length,
      dT = max(0, R.Tmin - Ts, Ts - R.Tmax);
    if (dT > 0) {
      const nach = Float64Array.from({ length: n }, (_, i) => {
        let s = 0;
        R.uz.forEach((j, r) => {
          if (j) s += abs(R.B[r][i]);
        });
        return s * dT * (R.ob === 'most' ? 0.8 : 0.15);
      });
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C[i * n + j] += nach[i] * nach[j] * (i === j ? 1.3 : 1);
    }
    return { y, C, n, poza: dT };
  }

  /* Tablica hipotez: { n, typy: [..], H: [{typ,...}], mu: Float32Array(H×n) } */
  function posterior(ob, tab, pom, blad, { prior = 0.5, wagi = null } = {}) {
    const { n } = tab,
      N = tab.H.length,
      { y, C } = pom,
      L0 = chol(C, n),
      z = new Float64Array(n),
      r = new Float64Array(n),
      A = new Float64Array(n * n),
      l0 = llg(L0, n, y, z),
      ll = new Float64Array(N);
    const typy = [...new Set(tab.H.map((h) => h.typ))],
      ile = {};
    tab.H.forEach((h) => (ile[h.typ] = (ile[h.typ] || 0) + 1));
    let mx = -Infinity;
    for (let h = 0; h < N; h++) {
      const e = blad[tab.H[h].bl || tab.H[h].typ],
        m = tab.mu,
        o = h * n;
      let q = 0;
      for (let i = 0; i < n; i++) q += (e.b * m[o + i]) ** 2;
      const r1 = e.r3 ? e.r1 ** 2 + (e.r3 ** 2 * q) / n : 0;
      q = (q / n) * e.r2 ** 2;
      const tb = (e.tau * e.b) ** 2;
      for (let i = 0; i < n; i++) {
        const v = m[o + i];
        r[i] = y[i] - e.b * v;
        for (let j = 0; j <= i; j++) A[i * n + j] = C[i * n + j] + tb * v * m[o + j];
        A[i * n + i] += (r1 ? r1 * (e.b * v) ** 2 : (e.r1 * e.b * v) ** 2) + q;
      }
      ll[h] = llg(chol(A, n), n, r, z) - log(ile[tab.H[h].typ] * typy.length) + (wagi ? log(wagi[tab.H[h].typ]) : 0);
      if (ll[h] > mx) mx = ll[h];
    }
    let s = 0;
    const w = new Float64Array(N);
    for (let h = 0; h < N; h++) s += w[h] = exp(ll[h] - mx);
    for (let h = 0; h < N; h++) w[h] /= s;
    const lB = mx + log(s) - l0,
      pt = {};
    tab.H.forEach((h, i) => (pt[h.typ] = (pt[h.typ] || 0) + w[i]));
    return {
      lB,
      p: 1 / (1 + ((1 - prior) / prior) * exp(-min(700, lB))),
      w,
      typy: pt,
      d2: -2 * (l0 - llg(L0, n, new Float64Array(n), z)),
    };
  }
  // najmniejszy zbiór komórek miejsca o łącznej masie q
  function obszar(masa, q = 0.9) {
    const o = [...masa.entries()].sort((a, b) => b[1] - a[1]),
      R = new Set();
    let s = 0;
    for (const [k, v] of o) {
      R.add(k);
      s += v;
      if (s >= q) break;
    }
    return R;
  }
  return { chol, llg, odniesienie, przesuniecie, posterior, obszar, baza };
})();
if (typeof module !== 'undefined') module.exports = Wnioski;
