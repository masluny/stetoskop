// Zbiera wyniki zamkniętego testu importu i sprawdza warunki z PROGI.md. Zapisuje dane/wynik-obce.json
const fs = require('fs');
const S = require('./obce.js');
const C = ['korbowod', 'dzwignia', 'wal'];
const R = C.map((c) => S.czyt(`wynik-obce-${c}-test`));
const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
const W = R.flatMap((r) => r.wyn.map((w) => ({ ...w, czesc: r.czesc })));
const D = W.filter((w) => w.wykryte);
const uz = (t) => D.filter((w) => w.typ === t);
const ile = (L, f) => [L.filter(f).length, L.length];
const ul = ([a, b]) => a / b;
const out = {
  czesci: R.map((r) => ({
    czesc: r.czesc,
    model: r.model,
    zgodnosc: r.zgodnosc,
    L: r.L,
    falszywe: r.falszywe,
    zdrowe: r.zdrowe,
    wykryte: ile(r.wyn, (w) => w.wykryte),
    wObszarze: ile(
      r.wyn.filter((w) => w.wykryte),
      (w) => w.w90,
    ),
    rodzaj: ile(
      r.wyn.filter((w) => w.wykryte),
      (w) => w.naj === w.typ,
    ),
  })),
  falszywe: [R.reduce((s, r) => s + r.falszywe, 0), R.reduce((s, r) => s + r.zdrowe, 0)],
  duzePekniecia: ile(
    W.filter((w) => w.typ === 'pekniecie' && w.a >= 0.12),
    (w) => w.wykryte,
  ),
  wykryte: {
    pekniecie: ile(
      W.filter((w) => w.typ === 'pekniecie'),
      (w) => w.wykryte,
    ),
    ubytek: ile(
      W.filter((w) => w.typ === 'ubytek'),
      (w) => w.wykryte,
    ),
  },
  rodzaj: ile(D, (w) => w.naj === w.typ),
  miejsce: { pekniecie: ile(uz('pekniecie'), (w) => w.w90), ubytek: ile(uz('ubytek'), (w) => w.w90) },
  wielkosc: { pekniecie: ile(uz('pekniecie'), (w) => w.wQ), ubytek: ile(uz('ubytek'), (w) => w.wQ) },
  obszar: med(D.map((w) => w.obszar)),
  blad1: med(D.map((w) => w.bl1)),
  blad3: med(D.map((w) => w.bl3)),
};
const w80 = (q) => ul(q) >= 0.8 && ul(q) <= 0.97;
const p = ([a, b]) => `${a}/${b} (${((100 * a) / b).toFixed(1)}%)`;
const WAR = [
  [
    'zgodność pliku ≤ 3% dla każdej części',
    R.every((r) => r.zgodnosc <= 0.03),
    R.map((r) => (100 * r.zgodnosc).toFixed(2) + '%').join(' '),
  ],
  ['fałszywe alarmy ≤ 2%', ul(out.falszywe) <= 0.02, p(out.falszywe)],
  ['pęknięcia ≥ 0,12 L wykryte ≥ 90%', ul(out.duzePekniecia) >= 0.9, p(out.duzePekniecia)],
  ['rodzaj ≥ 80%', ul(out.rodzaj) >= 0.8, p(out.rodzaj)],
  ['miejsce pęknięć 80–97%', w80(out.miejsce.pekniecie), p(out.miejsce.pekniecie)],
  ['miejsce ubytków 80–97%', w80(out.miejsce.ubytek), p(out.miejsce.ubytek)],
  ['obszar: mediana ≤ 10% powierzchni', out.obszar <= 0.1, (100 * out.obszar).toFixed(1) + '%'],
  [
    'najbliższa z trzech plam: mediana ≤ 25% L',
    out.blad3 <= 0.25,
    (100 * out.blad3).toFixed(1) + '% (pierwsza plama: ' + (100 * out.blad1).toFixed(1) + '%)',
  ],
  ['wielkość pęknięć 80–97%', w80(out.wielkosc.pekniecie), p(out.wielkosc.pekniecie)],
  ['wielkość ubytków 80–97%', w80(out.wielkosc.ubytek), p(out.wielkosc.ubytek)],
];
WAR.forEach(([n, ok, s]) => console.log((ok ? 'tak ' : 'NIE ') + n + ': ' + s));
out.warunki = WAR.map(([n, ok, s]) => ({ n, ok, s }));
const P = W.filter((w) => w.typ === 'pekniecie').sort((a, b) => a.a - b.a);
out.progi = [
  [0, 0.06],
  [0.06, 0.09],
  [0.09, 0.12],
  [0.12, 1],
].map(([a, b]) => [
  a,
  b,
  ...ile(
    P.filter((w) => w.a >= a && w.a < b),
    (w) => w.wykryte,
  ),
]);
console.log('wykrywanie wg promienia/L:', out.progi.map((q) => `${q[0]}–${q[1]}: ${q[2]}/${q[3]}`).join('  '));
fs.writeFileSync(S.K + '/dane/wynik-obce.json', JSON.stringify(out, null, 1));
