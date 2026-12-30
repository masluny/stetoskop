/* Otoczenie: to, co przesuwa częstotliwości zdrowego obiektu. Używane tylko do SYMULOWANIA pomiarów
   (skutki podparcia, nawierzchni i gruntu pochodzą z solvera bryłowego: dane/srodowisko.json).
   Wnioskowanie nie zna tych wzorów: uczy się otoczenia z kampanii pomiarów zdrowego obiektu. */
const Otoczenie = (() => {
  const { log, exp, max, min, sin, PI } = Math;
  const PAR = {
    lopatka: { szum: 1.5e-4, czujnik: 0.5, alfa: -2.8e-4, Tsr: 20, Tsd: 6, zamek: 0.12, ref: 25, nowe: 3 },
    tarcza: { szum: 1.0e-4, czujnik: 0.5, alfa: -2.0e-4, Tsr: 20, Tsd: 8, ref: 15, nowe: 3 },
    most: { szum: 1.0e-3, czujnik: 0.7, alfa: -1.1e-3, grunt: 0.07, ruch: 6e-4, ref: 52, nowe: 1 },
  };
  // interpolacja skutku otoczenia po logarytmie poziomu (poziom 1 = brak zmiany)
  function skutek(S, q, i) {
    const p = [...S.poziom.map((v, k) => [log(v), S.dlog[k][i]]), [0, 0]].sort((a, b) => a[0] - b[0]),
      x = log(q);
    let k = 0;
    while (k < p.length - 2 && x > p[k + 1][0]) k++;
    const [a, b] = [p[k], p[k + 1]];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  // jedna sesja pomiarowa: przesunięcia log f wspólne z temperaturą, warunkami i szumem; faza = tydzień roku dla mostu
  function sesja(ob, r, S, n, o = {}) {
    const p = PAR[ob],
      d = new Float64Array(n);
    let T;
    if (ob === 'most') {
      const t = o.tydzien ?? r.u() * 52;
      T = 9.5 - 12.5 * Math.cos((2 * PI * (t - 3)) / 52) + 3.2 * r.n();
      if (o.T !== undefined) T = o.T;
      const mroz = min(1, max(0, -T / 6)),
        plyta = 1 + 0.32 * mroz,
        grunt = exp(p.grunt * r.n() + 0.22 * mroz),
        wsp = p.ruch * r.n();
      for (let i = 0; i < n; i++)
        d[i] = p.alfa * (T - 10) + skutek(S.most.plyta, plyta, i) + skutek(S.most.grunt, grunt, i) + wsp;
    } else {
      T = o.T !== undefined ? o.T : p.Tsr + p.Tsd * r.n();
      for (let i = 0; i < n; i++) d[i] = p.alfa * (1 + 0.04 * sin(7 * i + 1)) * (T - 20);
      if (ob === 'lopatka') {
        const z = exp(p.zamek * r.n());
        for (let i = 0; i < n; i++) d[i] += skutek(S.lopatka.zamek, z, i);
      }
    }
    for (let i = 0; i < n; i++) d[i] += p.szum * r.n();
    return { d, T: T + p.czujnik * r.n(), Tprawda: T };
  }
  return { PAR, sesja, skutek };
})();
if (typeof module !== 'undefined') module.exports = Otoczenie;
