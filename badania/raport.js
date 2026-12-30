// Wstawia wyniki do README.md (najnowszy test i KW51) oraz do docs/HISTORIA.md (wszystkie testy po kolei)
const fs = require('fs'),
  cz = (f) => JSON.parse(fs.readFileSync(__dirname + '/../dane/' + f + '.json')),
  pl = (v, d = 1) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d }),
  med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1],
  pr = (a, b) => `${pl((100 * a) / b, 0)}% (${a}/${b})`;
const { pod } = require('./pod.js'),
  N = { lopatka: 'Łopatka', tarcza: 'Tarcza', most: 'Most' },
  OB = Object.keys(N);
function kol(ob, z) {
  const w = cz(`wynik-${ob}-${z}`),
    L = w.wyn.filter((x) => x.lB > w.prog),
    P = w.wyn.filter((x) => x.u.typ === 'pekniecie'),
    pd = P.map((x) => [x.wl, x.lB > w.prog ? 1 : 0]);
  let ob90, blad;
  if (ob === 'tarcza') {
    const K = L.filter((x) => x.kat.length === 3),
      Q = K.filter((x) => x.u.typ === 'pekniecie');
    ob90 = pr(K.filter((x) => x.kat[1].w90).length, K.length);
    const stary = pl(med(Q.map((x) => x.kat[1].bl)), 0);
    const nowy = pl(med(Q.map((x) => x.kat[1].bl2)), 0);
    // od test3 warunek liczy kąt z dokładnością do strony przeciwnej (PROGI.md)
    blad =
      z === 'test3'
        ? `${nowy}° bez rozróżniania stron przeciwnych`
        : `${stary}° **nie spełnia**; ${nowy}° bez rozróżniania stron przeciwnych`;
  } else {
    const Z = L.filter((x) => x.w90 !== null);
    ob90 = pr(Z.filter((x) => x.w90).length, Z.length);
    const Q = L.filter((x) => x.u.typ === 'pekniecie');
    blad =
      ob === 'most' ? pl(med(Q.map((x) => x.blS))) + ' m bez rozróżniania końców' : pl(med(Q.map((x) => x.bl))) + ' mm';
  }
  let a90;
  if (ob === 'most') {
    const p = pod(pd);
    a90 = pl(100 * p.a90, 0) + '% wysokości';
  } else if (ob === 'lopatka') {
    const m = cz('wynik-lopatka-male');
    const p = pod([...pd, ...m.wyn.map((x) => [x.wl, x.lB > w.prog ? 1 : 0])]);
    a90 = pl(1000 * p.a90) + ' mm';
  } else
    a90 = pd.every((q) => q[1])
      ? `wykryte wszystkie ${pd.length} od ${pl(1000 * Math.min(...pd.map((q) => q[0])))} mm`
      : pl(1000 * pod(pd).a90) + ' mm';
  const pk = L.filter((x) => x.u.typ === 'pekniecie');
  return [
    pl((100 * w.zdr.filter((q) => q.lB > w.prog).length) / w.zdr.length, 2) + '%',
    a90,
    pr(L.filter((x) => x.traf).length, L.length),
    ob90,
    blad,
    `${pr(L.filter((x) => x.wQ).length, L.length)}; same pęknięcia ${pr(pk.filter((x) => x.wQ).length, pk.length)}`,
    `${w.wyn.filter((x) => x.lB > w.prB).length} / ${w.wyn.filter((x) => x.d2 > w.pr2).length} / ${w.wyn.filter((x) => x.mx > w.prm).length}`,
  ];
}
const W = [
  'Fałszywe alarmy (próg ≤ 2%)',
  'Pęknięcie wykrywane w 90% przypadków (≤ 3 mm, ≤ 10 mm, ≤ 35%)',
  'Typ trafiony (≥ 85%, ≥ 85%, ≥ 80%)',
  'Prawda w obszarze 90% (80–97%)',
  'Mediana błędu miejsca pęknięcia (≤ 5 mm, ≤ 15°, ≤ 2 m)',
  'Wielkość w przedziale 90% (80–97%)',
  'Wykryte ze 160 przy 1% fałszywych alarmów: Stetoskop / Mahalanobis / zwykły próg',
];
const tab = (z) => {
  const K = OB.map((o) => kol(o, z));
  return (
    `| | ${OB.map((o) => N[o]).join(' | ')} |\n|---|---|---|---|\n` +
    W.map((n, i) => `| ${n} | ${K.map((k) => k[i]).join(' | ')} |`).join('\n')
  );
};
const nx = (z) => {
  const L = [
      ...new Map([0, 40, 80, 120].flatMap((o) => cz(`cz-nastepny-most-${z}-${o}`)).map((x) => [x.i, x])).values(),
    ],
    b = L.filter((x) => x.u.typ !== 'luz');
  return `właściwy koniec mostu w ${L.filter((x) => x.s1 > 0.5).length} z ${L.length} przypadków (wcześniej: rzut monetą), pewnie, ale błędnie: ${L.filter((x) => x.s1 < 0.1).length}; mediana błędu miejsca ${pl(med(b.map((x) => x.b0)))} → ${pl(med(b.map((x) => x.b1)))} m`;
};
// pokrycie osobno dla rodzaju uszkodzenia (co najmniej 20 wykryć)
const pokrycie = (z) => {
  const T = {
    pekniecie: 'pęknięcie',
    ubytek: 'ubytek',
    luz: 'luz',
    wygiecie: 'wygięcie',
    zwichrowanie: 'zwichrowanie',
  };
  const w = [];
  for (const ob of OB) {
    const d = cz(`wynik-${ob}-${z}`);
    const L = d.wyn.filter((x) => x.lB > d.prog);
    for (const t of Object.keys(T)) {
      const A = L.filter((x) => x.u.typ === t);
      if (!A.length) continue;
      const malo = A.length < 20; // PROGI.md: warunek osobno dla rodzaju dopiero od 20 wykryć
      const M =
        ob === 'tarcza'
          ? A.filter((x) => x.kat.length === 3).map((x) => x.kat[1].w90)
          : A.filter((x) => x.w90 !== null).map((x) => x.w90);
      const ok = (a, b) => (b && a / b < 0.8 ? (malo ? ' **poniżej 80%**' : ' **nie spełnia**') : '');
      const m = M.filter(Boolean).length;
      const q = A.filter((x) => x.wQ).length;
      w.push(
        `| ${N[ob]}, ${T[t]}${malo ? ' (poniżej 20 wykryć, poza warunkiem)' : ''} | ${M.length ? pr(m, M.length) + ok(m, M.length) : 'nie dotyczy'} | ${pr(q, A.length)}${ok(q, A.length)} |`,
      );
    }
  }
  return '| Rodzaj | Prawda w obszarze 90% | Wielkość w przedziale 90% |\n|---|---|---|\n' + w.join('\n');
};
const K = cz('kw51/wynik'),
  C = cz('kw51/czulosc'),
  V = cz('kw51/wiadukt');
const kw = `### Prawdziwy most, prawdziwa pogoda (KW51)
Most kolejowy w Leuven, tony co godzinę od października 2018 do stycznia 2020. Nauka do końca lutego 2019, reszta otwarta raz, po zapisaniu progów.

| Warunek | Próg | Wynik |
|---|---|---|
| Fałszywe alarmy, marzec–14 maja | ≤ 5% dni | ${K.pelne.falszywe} z ${K.pelne.zdrowe} dni |
| Trwały alarm od startu remontu (15 maja) | ≤ 21 dni | ${K.pelne.pierwszy} dni |
| Alarm po remoncie | ≥ 95% dni | ${K.pelne.poAlarm} z ${K.pelne.po} dni |
| Początek zmiany | 15.05–15.06 | ${K.data} |

Remont wykryłyby też prostsze metody (po ${K.temperatura.pierwszy} i ${K.brak.pierwszy} dniach). Przewaga jest w małych zmianach: wspólne przesunięcie tonów słychać od ${pl(100 * C.pelne.wszystkie, 2)}%, z samą bieżącą temperaturą od ${pl(100 * C.temperatura.wszystkie, 2)}%, bez pogody od ${pl(100 * C.brak.wszystkie, 2)}%.

Wiadukt ze strony z szumem i pogodą wziętymi z KW51 zamiast symulowanych: fałszywe alarmy ${pl(100 * V.falszywe, 1)}%, wykryte ${V.wykryte} z ${V.ile} uszkodzeń, prawda w obszarze 90% w ${pr(V.w90, V.wykryte)}.`;
const X = cz('wynik-obce');
const u2 = ([a, b]) => pr(a, b);
const NC = { korbowod: 'Korbowód', dzwignia: 'Dźwignia', wal: 'Wał' };
const obce = `### Cudzy model (Nastran, CalculiX)
Trzy części, których program nie widział: korbowód, dźwignia i wał. Model dostał z MYSTRANA i CalculiX-a, a uszkodzenia policzył osobny solver dla sztuk odbiegających od rysunku o ok. 1%. Strojenie na dwóch innych częściach. Test otwarty raz.

| Warunek zapisany przed testem | Wynik | |
|---|---|---|
${X.warunki.map((w) => `| ${w.n} | ${w.s.replace(/(\d)\.(\d)/g, '$1,$2')} | ${w.ok ? 'spełniony' : '**nie spełniony**'} |`).join('\n')}

| Część | Wykryte | Rodzaj trafiony | Prawda w obszarze 90% |
|---|---|---|---|
${X.czesci.map((c) => `| ${NC[c.czesc]} | ${u2(c.wykryte)} | ${u2(c.rodzaj)} | ${u2(c.wObszarze)} |`).join('\n')}

Wykrywanie zależy od wielkości: pęknięcia mniejsze niż 6% wymiaru części (L) wykrywa w ${u2(X.progi[0].slice(2))}, większe niż 12% w ${u2(X.progi[3].slice(2))}. Pierwsze wskazane miejsce bywa odbiciem prawdziwego po drugiej stronie części, dlatego program podaje kilka.`;
const OSTATNI = 'test3';
const S = [3, 10]
    .map((k) => {
      const w = cz(`wynik-lopatka-${OSTATNI}-szum` + k);
      return `${k} razy gorszym: ${pl(1000 * pod(w.wyn.filter((x) => x.u.typ === 'pekniecie').map((x) => [x.wl, x.lB > w.prog ? 1 : 0])).a90)} mm`;
    })
    .join(', '),
  o = cz('wynik-lopatka-odmienna').wyn.filter((x) => x.u.typ === 'pekniecie');
const txt = `## Wyniki
Uszkodzenia policzone modelem bryłowym, nieużywanym do wnioskowania. Warunki i progi zapisane przed testem: \`PROGI.md\`. Wcześniejsze testy i poprawki: \`docs/HISTORIA.md\`.

### Najnowszy zamknięty test (${OSTATNI})
${tab(OSTATNI)}

Osobno dla każdego rodzaju:

${pokrycie(OSTATNI)}

Jeden dodatkowy pomiar wybrany przez program (most, prawda bryłowa): ${nx(OSTATNI)}.

Pęknięcie w łopatce wykrywane w 90% przypadków przy pomiarze ${S}. Łopatka odbiegająca od rysunku (grubość do ±4–5%, skręt ±2°): wykryte ${o.filter((x) => x.lB > 2.996).length} z ${o.length} pęknięć, mediana błędu ${pl(med(o.map((x) => x.bl)))} mm.

${obce}

${kw}

### Co nie wychodzi
- Kąt pęknięcia na tarczy: miejsca θ i θ+180° brzmią tak samo przy dowolnej liczbie magnesów, więc program zawsze podaje dwa.
- Samo wykrywanie w warunkach laboratoryjnych: prostsze metody są równie dobre. Przewagę model ma na moście i tam, gdzie pytamy „co i gdzie”.
- W samym wskazaniu miejsca klasyczne porównanie wzorców (Cawley i Adams, MDLAC) jest na łopatce tak samo dokładne.
- Rodzaj uszkodzenia w cudzym modelu: mały ubytek na korbowodzie program myli z pęknięciem w 8 z 20 przypadków.`;
const F = __dirname + '/../README.md',
  R = fs.readFileSync(F, 'utf8');
fs.writeFileSync(
  F,
  R.replace(/<!--w-->[\s\S]*<!--\/w-->/, () => '<!--w-->\n' + txt + '\n<!--/w-->'),
);
fs.writeFileSync(
  __dirname + '/../docs/HISTORIA.md',
  `# Historia testów

Każdy zestaw był otwierany raz. Po każdej zmianie metody powstawał nowy, z innych ziaren. Szczegóły i godziny: \`PROGI.md\`.

## test: pierwszy
${tab('test')}

Losował temperatury bliskie kampanii zdrowej i nie wykrył błędu: przy −15 °C zdrowa tarcza dawała 100% fałszywych alarmów, zdrowy most 62%.

## test2: po poprawce temperatury
${tab('test2')}

Pokazał, że przedziały dla pęknięć tarczy i ubytków łopatki są za wąskie, choć suma mieściła się w warunku:

${pokrycie('test2')}

## test3: po kalibracji konforemnej przedziałów
${tab('test3')}

${pokrycie('test3')}
`,
);
console.log(txt);
