// Pakuje dane dla strony do app/dane/: przypadki prawdy z zestawów TESTOWYCH, tablice hipotez i podsumowania wyników
const fs = require('fs'),
  D = __dirname + '/../dane/',
  A = __dirname + '/../strona/dane/';
fs.mkdirSync(A, { recursive: true });
const cz = (f) => JSON.parse(fs.readFileSync(D + f + '.json')),
  zap = (f, o) => {
    const s = JSON.stringify(o);
    fs.writeFileSync(A + f + '.json', s);
    console.log(f, (s.length / 1024).toFixed(0), 'KB');
  };
const ILE = { lopatka: 80, tarcza: 60, most: 80 };
for (const ob in ILE) {
  const d = cz(ob + '-test3'); // różnorodny wybór: po kolei z każdego typu, bez zaglądania w trafność
  const T = {};
  d.przypadki.forEach((c, i) => (T[c.u.typ] = T[c.u.typ] || []).push(i));
  const L = [],
    q = Object.values(T);
  for (let k = 0; L.length < ILE[ob] && k < 200; k++)
    for (const t of q) if (t[k] !== undefined && L.length < ILE[ob]) L.push(t[k]);
  const zao = (c) => ({ f: c.f.map((v) => +v.toPrecision(9)), s: c.s, w: c.w });
  zap('przypadki-' + ob, {
    punkty: d.punkty,
    skl: d.skl,
    przypadki: L.sort((a, b) => a - b).map((i) => ({
      nr: i,
      u: d.przypadki[i].u,
      zdrowy: zao(d.przypadki[i].zdrowy),
      chory: zao(d.przypadki[i].chory),
    })),
  });
  const h = cz('hip-' + ob);
  zap('hip-' + ob, h);
}
zap('wspolne', { blad: cz('blad'), progi: cz('progi'), przedzialy: cz('przedzialy'), srodowisko: cz('srodowisko') });
// podsumowanie wyników do wykresów
const med = (L) => {
    const a = [...L].sort((x, y) => x - y);
    return a.length ? a[a.length >> 1] : null;
  },
  S = {};
for (const ob of ['lopatka', 'tarcza', 'most']) {
  const w = cz(`wynik-${ob}-test3`),
    L = w.wyn.filter((x) => x.lB > w.prog),
    typy = {};
  for (const t of [...new Set(w.wyn.map((x) => x.u.typ))]) {
    const A1 = w.wyn.filter((x) => x.u.typ === t),
      B = A1.filter((x) => x.lB > w.prog);
    typy[t] = {
      ile: A1.length,
      wykryte: B.length,
      typ: B.filter((x) => x.traf).length,
      wQ: B.filter((x) => x.wQ).length,
    };
    if (ob === 'tarcza') {
      const K = B.filter((x) => x.kat.length === 3);
      if (K.length)
        typy[t].kat = [0, 1, 2].map((k) => ({
          bl: med(K.map((x) => x.kat[k].bl)),
          bl2: med(K.map((x) => x.kat[k].bl2)),
          w90: K.filter((x) => x.kat[k].w90).length,
          n: K.length,
          obszar: med(K.map((x) => x.kat[k].obszar)),
        }));
    } else {
      const Z = B.filter((x) => x.w90 !== null);
      typy[t].w90 = Z.filter((x) => x.w90).length;
      typy[t].n90 = Z.length;
      typy[t].bl = med(Z.map((x) => x.blS));
      typy[t].mdlac = med(Z.map((x) => x.bM));
      typy[t].obszar = med(Z.map((x) => x.udz));
    }
  }
  S[ob] = {
    prog: w.prog,
    falszywe: w.zdr.filter((z) => z.lB > w.prog).length,
    zdrowe: w.zdr.length,
    ile: w.wyn.length,
    bayes: w.wyn.filter((x) => x.lB > w.prB).length,
    maha: w.wyn.filter((x) => x.d2 > w.pr2).length,
    zwykly: w.wyn.filter((x) => x.mx > w.prm).length,
    typy,
    pek: w.wyn.filter((x) => x.u.typ === 'pekniecie').map((x) => [+x.wl.toPrecision(4), x.lB > w.prog ? 1 : 0]),
  };
}
S.lopatka.pek.push(
  ...cz('wynik-lopatka-male').wyn.map((x) => [+x.wl.toPrecision(4), x.lB > cz('progi').lopatka ? 1 : 0]),
);
const nx = [0, 40, 80, 120].flatMap((o) => cz('cz-nastepny-most-test3-' + o)),
  un = [...new Map(nx.map((x) => [x.i, x])).values()],
  bez = un.filter((x) => x.u.typ !== 'luz');
S.nastepny = {
  ile: un.length,
  dobra: un.filter((x) => x.s1 > 0.5).length,
  pewna: un.filter((x) => x.s1 > 0.95).length,
  zla: un.filter((x) => x.s1 < 0.1).length,
  b0: med(bez.map((x) => x.b0)),
  b1: med(bez.map((x) => x.b1)),
};
S.pod = cz('pod');
S.obce = cz('wynik-obce');
S.import2 = cz('wynik-import2');
const o = cz('wynik-lopatka-odmienna').wyn.filter((x) => x.u.typ === 'pekniecie');
S.odmienna = { ile: o.length, wykryte: o.filter((x) => x.lB > 2.996).length, bl: med(o.map((x) => x.bl)) };
S.belki = require('../badania/belka.js').rzeczywiste();
S.szum = {
  lopatka: {
    1: S.pod.lopatka.a90,
    ...Object.fromEntries(
      [3, 10].map((k) => {
        const w = cz('wynik-lopatka-test3-szum' + k);
        return [
          k,
          require('./pod.js').pod(
            w.wyn.filter((x) => x.u.typ === 'pekniecie').map((x) => [x.wl, x.lB > w.prog ? 1 : 0]),
          ).a90,
        ];
      }),
    ),
  },
};
{
  // KW51 dla strony: godziny po kolei, liczby całkowite (0,01 °C i 0,00001 Hz)
  const K = require('./kw51.js'),
    a = K.wczytaj('trening.json'),
    b = K.wczytaj('reszta.json'),
    t = [...a.t, ...b.t];
  if (t.some((v, i) => v !== i)) throw Error('KW51: godziny nie są po kolei');
  const c = (v, m) => v.map((x) => (x === null ? null : Math.round(x * m)));
  zap('kw51', {
    start: a.start,
    zdroweDo: K.godz(a.start, '2019-03-01'),
    zrodlo: 'K. Maes, G. Lombaert, 10.5281/zenodo.3745914, CC BY-NC-SA 4.0',
    T: c([...a.T, ...b.T], 100),
    F: a.F.map((f, k) => c([...f, ...b.F[k]], 1e5)),
  });
  S.kw51 = { wynik: cz('kw51/wynik'), czulosc: cz('kw51/czulosc'), wiadukt: cz('kw51/wiadukt') };
}
zap('wyniki', S);
zap('z24', { pomiary: cz('pomiary-rzeczywiste').z24, wynik: cz('wynik-z24') });
console.log(JSON.stringify(S.nastepny), JSON.stringify(S.odmienna));
