// Poziomy obszaru i wielkości dla obcych modeli, żeby „90%” znaczyło 90% (kalibracja konforemna na wsporniku i płycie)
const fs = require('fs');
const S = require('./obce.js');
const L = ['wspornik', 'plyta'].flatMap((c) => S.czyt(`wynik-obce-${c}-kal`).wyn).filter((w) => w.wykryte);
const kw = (v) => {
  const s = [...v].sort((a, b) => a - b),
    i = Math.ceil(0.9 * (s.length + 1)) - 1;
  return +Math.min(0.9995, i >= s.length ? 1 : s[i] + 1e-4).toFixed(4);
};
const out = {};
for (const t of ['pekniecie', 'ubytek']) {
  const A = L.filter((w) => w.typ === t);
  out[t] = { miejsce: kw(A.map((w) => w.sM)), wielkosc: kw(A.map((w) => w.sQ)), n: A.length };
}
fs.writeFileSync(S.K + '/dane/przedzialy-obcy.json', JSON.stringify(out, null, 1));
// te same liczby jako moduł: potrzebuje ich paczka i strona, a katalog dane/ do nich nie trafia
fs.writeFileSync(
  S.K + '/silnik/obcy-dane.js',
  `// Plik tworzy badania/kalibruj-obcy.js. Błąd modelu i poziomy przedziałów dla obcych brył, ze wspornika i płyty.\nconst ObcyDane = ${JSON.stringify({ prog: 3, blad: S.czyt('blad-obcy'), przedzialy: out }, null, 2)};\nif (typeof module !== 'undefined') module.exports = ObcyDane;\n`,
);
console.log(JSON.stringify(out));
