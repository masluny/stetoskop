// Poziomy obszaru i wielkości dla obcych modeli, żeby „90%” znaczyło 90% (kalibracja konforemna na częściach do strojenia)
const fs = require('fs');
const S = require('./obce.js');
const kw = (v) => {
  const s = [...v].sort((a, b) => a - b),
    i = Math.ceil(0.9 * (s.length + 1)) - 1;
  return +Math.min(0.9995, i >= s.length ? 1 : s[i] + 1e-4).toFixed(4);
};
const out = {};
const jest = (f) => fs.existsSync(`${S.K}/dane/${f}.json`);
for (const [nazwa, r] of Object.entries(S.RODZINY)) {
  if (!r.kal.every((c) => jest(`wynik-obce-${c}-kal`))) continue;
  const L = r.kal.flatMap((c) => S.czyt(`wynik-obce-${c}-kal`).wyn).filter((w) => w.wykryte);
  const Mg = r.kal.every((c) => jest(`wynik-magnes-${c}-kal-magnes`))
    ? r.kal.flatMap((c) => S.czyt(`wynik-magnes-${c}-kal-magnes`).wyn).filter((w) => w.wykryte)
    : [];
  for (const t of ['pekniecie', 'ubytek']) {
    const A = L.filter((w) => w.typ === t);
    if (!A.length) continue;
    const q = (out[t + r.p] = { miejsce: kw(A.map((w) => w.sM)), wielkosc: kw(A.map((w) => w.sQ)), n: A.length });
    // z ciężarkami: poziom po pierwszym i po drugim
    const B = Mg.filter((w) => w.typ === t);
    if (B.length) q.magnes = [1, 2].map((k) => kw(B.map((w) => w.m[k].sM)));
  }
  console.log(nazwa, r.kal.join(', '), L.length, 'wykrytych,', Mg.length, 'z ciężarkami');
}
fs.writeFileSync(S.K + '/dane/przedzialy-obcy.json', JSON.stringify(out, null, 1));
// te same liczby jako moduł: potrzebuje ich paczka i strona, a katalog dane/ do nich nie trafia
fs.writeFileSync(
  S.K + '/silnik/obcy-dane.js',
  `// Plik tworzy badania/kalibruj-obcy.js. Błąd modelu i poziomy przedziałów dla obcych modeli, z części do strojenia.\n// Klucze bez przyrostka: bryły, P: blachy, B: belki.\nconst ObcyDane = ${JSON.stringify({ prog: 3, blad: S.czyt('blad-obcy'), przedzialy: out }, null, 2)};\nif (typeof module !== 'undefined') module.exports = ObcyDane;\n`,
);
console.log(JSON.stringify(out));
