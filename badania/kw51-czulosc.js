// Jak małą zmianę słychać na prawdziwym moście? Do zdrowych miesięcy (marzec–14 maja) dodajemy znaną zmianę tonów
// i sprawdzamy, w jakiej części dni jest alarm. Eksperyment dodatkowy, bez zapisanych progów.
const fs = require('fs');
const Monitor = require('../silnik/monitor.js');
const { wczytaj, godz } = require('./kw51.js');
const A = wczytaj('trening.json');
const B = wczytaj('reszta.json');
const kon = B.t.findIndex((t) => t >= godz(A.start, '2019-05-15'));
const C = {
  t: [...A.t, ...B.t.slice(0, kon)],
  T: [...A.T, ...B.T.slice(0, kon)],
  F: A.F.map((f, k) => [...f, ...B.F[k].slice(0, kon)]),
  start: A.start,
};
const marzec = godz(A.start, '2019-03-01');
const doo = godz(A.start, '2019-05-15');
const wyn = {};
for (const cechy of ['pelne', 'temperatura', 'brak']) {
  const M = Monitor.ucz(C, { doo: marzec, cechy });
  const R0 = M.R;
  const czesc = (przes) => {
    M.R = R0.map((r, k) => r.map((v) => v + przes[k]));
    const N = Monitor.nadzoruj(M, C, marzec, doo).filter((w) => w.S !== null);
    return N.filter((w) => w.alarm).length / N.length;
  };
  // najmniejsza zmiana dająca alarm w 90% dni (połowienie)
  const prog = (wzor) => {
    let lo = 0;
    let hi = 0.05;
    if (czesc(wzor.map((v) => v * hi)) < 0.9) return null;
    for (let i = 0; i < 12; i++) {
      const s = (lo + hi) / 2;
      if (czesc(wzor.map((v) => v * s)) >= 0.9) hi = s;
      else lo = s;
    }
    return hi;
  };
  const wszystkie = prog(A.F.map(() => -1));
  const jeden = A.F.map((_, k) => prog(A.F.map((_, j) => (j === k ? -1 : 0))));
  const s = jeden.filter((v) => v !== null).sort((a, b) => a - b);
  wyn[cechy] = { wszystkie, jeden };
  console.log(
    cechy.padEnd(12),
    'wszystkie tony razem:',
    wszystkie ? (wszystkie * 100).toFixed(2) + '%' : '>5%',
    '| jeden ton, mediana:',
    (s[s.length >> 1] * 100).toFixed(2) + '%',
    '| najczulszy',
    (s[0] * 100).toFixed(2) + '%',
    '| wykrywalne',
    s.length,
    'z 14',
  );
}
fs.writeFileSync(__dirname + '/../dane/kw51/czulosc.json', JSON.stringify(wyn));
