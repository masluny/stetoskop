/* Paszport zdrowej części: gdzie przykleić ciężarek. node magnes-punkty.js część [ile punktów]
   Zapisuje dane/magnes-<część>.json (metry, kilogramy) dla solvera prawdy. */
const fs = require('fs');
const S = require('./obce.js');
const W = require('../silnik/wnioski.js');
const Mg = require('../silnik/magnes.js');
const [cz, ile = '2'] = process.argv.slice(2);
const { M, T, fm } = S.wczytaj(cz);
const kg = M.E > 1e9 ? 1 : 1000;
const g = Mg.zalecana(M, kg);
const dane = { blad: S.czyt('blad-obcy'), prog: 3 };
const tony = Array.from({ length: S.ile }, (_, i) => i);
const t = { ...S.O.wybierz(T, tony), tony };
const f1 = Array(S.ile).fill(1);
const C = S.pomiar(f1, f1, 1).C;
const t0 = Date.now();
const p = Mg.paszport(M, T, t, dane, W, {
  m: g / 1000 / kg,
  ile: +ile,
  ustaw: Mg.USTAWIENIE / T.skala,
  C,
  Obcy: S.O,
  r: Mg.promien(g / 1000, T.skala),
});
console.log(
  cz,
  `masa części ${(M.masa * kg).toFixed(3)} kg, ciężarek ${g} g, prób ${p.prob}, pomyłki bez: ${(100 * p.bez).toFixed(0)}%, po kolejnych: ${p.z.map((v) => (100 * v).toFixed(0) + '%').join(' ')}, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
);
p.punkty.forEach((q) => console.log('  węzeł', q.nr, q.p.map((v) => (v * T.skala * 1000).toFixed(1)).join(' '), 'mm'));
fs.writeFileSync(
  `${S.K}/dane/magnes-${cz}.json`,
  JSON.stringify(
    {
      czesc: cz,
      kg: g / 1000,
      punkty: p.punkty.map((q) => ({ nr: q.nr, p: q.p.map((v) => v * T.skala) })),
      bez: p.bez,
      z: p.z,
    },
    null,
    1,
  ),
);
