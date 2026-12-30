/* Kalibracja konforemna przedziałów na zestawie kalibracja2 (nigdy na testowym).
   Dla każdego wykrytego przypadku mierzymy, jak szeroki zbiór trzeba było podać, żeby objął prawdę.
   Poziom = kwantyl ⌈0,9(n+1)⌉ tych liczb: przy wymiennych przypadkach obejmuje prawdę w co najmniej 90%. */
const fs = require('fs');
const out = {};
const kwantyl = (L) => {
  const s = [...L].sort((a, b) => a - b);
  const i = Math.ceil(0.9 * (s.length + 1)) - 1;
  return i >= s.length ? 0.9999 : Math.min(0.9999, s[i] + 1e-4);
};
for (const ob of ['lopatka', 'tarcza', 'most']) {
  const w = JSON.parse(fs.readFileSync(`${__dirname}/../dane/wynik-${ob}-kalibracja2.json`));
  const L = w.wyn.filter((x) => x.lB > w.prog);
  out[ob] = {};
  for (const typ of new Set(L.map((x) => x.u.typ))) {
    const A = L.filter((x) => x.u.typ === typ);
    const m =
      ob === 'tarcza'
        ? A.filter((x) => x.kat.length === 3).map((x) => x.kat[1].sM)
        : A.map((x) => x.sM).filter((v) => v !== null);
    // tarcza: poziom zależy od tego, ile magnesów już przyłożono
    const magnesy =
      ob === 'tarcza' && m.length
        ? [0, 1, 2].map((k) => +kwantyl(A.filter((x) => x.kat.length === 3).map((x) => x.kat[k].sM)).toFixed(4))
        : undefined;
    out[ob][typ] = {
      miejsce: m.length ? +kwantyl(m).toFixed(4) : null,
      wielkosc: +kwantyl(A.map((x) => x.uW)).toFixed(4),
      n: A.length,
      magnesy,
    };
  }
  console.log(ob, JSON.stringify(out[ob]));
}
fs.writeFileSync(__dirname + '/../dane/przedzialy.json', JSON.stringify(out, null, 1));
