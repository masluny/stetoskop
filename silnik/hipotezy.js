/* Przestrzeń hipotez: co mogło się stać, gdzie i jak mocno. Dla każdej hipotezy ΔK, ΔM w bazie modów. */
const Hipotezy = (() => {
  const Md = typeof Model !== 'undefined' ? Model : require('./model.js'),
    { max, min, abs, cos } = Math;
  const geo = (a, b, n) => Array.from({ length: n }, (_, i) => a * (b / a) ** (i / (n - 1))),
    lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  const gladki = (r2) => (r2 < 1 ? (1 - r2) ** 2 : 0);

  // ΔK, ΔM dla hipotezy; dla zmian geometrii (wygięcie, zwichrowanie) zwraca null: te liczy się pełną powłoką
  function zmiana(M, u) {
    const n = M.nazwa,
      m = M.m,
      P = Md.Ob.P[n];
    if (u.typ === 'pekniecie') return Md.pekniecie(M, u);
    if (u.typ === 'ubytek') {
      if (n === 'lopatka')
        return Md.ubytek(
          M,
          (e) => {
            const t = m.T[e],
              xi = (m.q[t[0]][0] + m.q[t[1]][0] + m.q[t[2]][0]) / 3,
              s = (m.q[t[0]][1] + m.q[t[1]][1] + m.q[t[2]][1]) / 3,
              c = P.c0 + (P.c1 - P.c0) * s;
            return gladki(((((xi - u.xi) * c) / 2) ** 2 + ((s - u.s) * P.H) ** 2) / u.R ** 2);
          },
          u.d,
        );
      if (n === 'tarcza')
        return Md.ubytek(
          M,
          (e) =>
            M.cen[e][2] < 1e-6
              ? gladki(((M.cen[e][0] - u.r * cos(u.th)) ** 2 + (M.cen[e][1] - u.r * Math.sin(u.th)) ** 2) / u.R ** 2)
              : 0,
          u.d,
        );
      const e0 = (P.B - P.Bs) / 2;
      return Md.ubytek(
        M,
        (e) => {
          const c = M.cen[e];
          if (abs(c[2] - P.td / 2) > 1e-6) return 0;
          if ((u.strona < 0 && c[1] > P.B / 2) || (u.strona > 0 && c[1] < P.B / 2)) return 0;
          return max(0, min(1, (u.L / 2 - abs(c[0] - u.x)) / 0.8 + 0.5));
        },
        u.d,
      );
    }
    if (u.typ === 'luz')
      return n === 'lopatka'
        ? Md.podpory(M, (s) => {
            const x = m.q[s.node][0];
            return u.strona === 0 || x * u.strona > 1e-9 ? u.q : abs(x) < 1e-9 ? u.q / 2 : 0;
          })
        : Md.podpory(M, (s) => (s.grupa === 'filar' + u.filar ? u.q : 0));
    return null;
  }
  // siatka hipotez; waga = prior w obrębie typu
  function siatka(n) {
    const H = [];
    if (n === 'lopatka') {
      for (const brzeg of [-1, 1])
        for (const s of lin(0.05, 0.93, 45))
          for (const a of geo(0.0012, 0.018, 14)) H.push({ typ: 'pekniecie', s, brzeg, a });
      for (const xi of lin(-0.8, 0.8, 9))
        for (const s of lin(0.09, 0.93, 18))
          for (const R of [0.011, 0.016, 0.021])
            for (const d of geo(0.04, 0.55, 8)) H.push({ typ: 'ubytek', xi, s, R, d });
      for (const strona of [-1, 0, 1]) for (const q of geo(0.04, 0.8, 12)) H.push({ typ: 'luz', q, strona });
      for (const s of lin(0.5, 0.9, 6))
        for (const z of [-1, 1]) for (const k of geo(0.6, 15, 7)) H.push({ typ: 'wygiecie', s, kat: z * k });
    } else if (n === 'tarcza') {
      for (const a of geo(0.0025, 0.031, 16)) H.push({ typ: 'pekniecie', th: 0, a });
      for (const r of lin(0.095, 0.132, 4))
        for (const R of [0.014, 0.02, 0.026])
          for (const d of geo(0.03, 0.45, 8)) H.push({ typ: 'ubytek', th: 0, r, R, d });
      for (const k of [0, 2, 3])
        for (const A of geo(0.00005, 0.0012, 6)) H.push({ typ: 'zwichrowanie', th: 0, n: k, A });
    } else {
      for (const strona of [-1, 0, 1])
        for (const x of lin(0.75, 57.25, 58))
          for (const a of geo(0.07, 0.68, 11)) H.push({ typ: 'pekniecie', x, strona, a });
      for (const strona of [-1, 0, 1])
        for (const x of lin(3, 55, 27))
          for (const L of [4, 7.5]) for (const d of geo(0.08, 0.65, 6)) H.push({ typ: 'ubytek', x, L, strona, d });
      for (const filar of [0, 1]) for (const q of geo(0.06, 0.9, 12)) H.push({ typ: 'luz', filar, q });
    }
    return H;
  }
  return { zmiana, siatka, geo, lin };
})();
if (typeof module !== 'undefined') module.exports = Hipotezy;
