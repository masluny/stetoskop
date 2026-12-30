// Przykład na stronie: korbowód z CalculiX-a i tony jednej pękniętej sztuki z zamkniętego testu. node badania/przyklad-strony.js [ziarno]
const fs = require('fs');
const S = require('./obce.js');
const P = require('../silnik/pomiar.js');
const Tony = require('../silnik/tony.js');
const W = require('../silnik/wnioski.js');
const DANE = require('../silnik/obcy-dane.js');
const Wcz = require('../silnik/wczytaj.js');
const { M, T } = S.wczytaj('korbowod-hex20');
const L = S.czyt('obce-korbowod-test').filter(
  (c) => c.typ === 'pekniecie' && S.wielkosc(c) / T.skala / T.L > 0.09 && S.wielkosc(c) / T.skala / T.L < 0.14,
);
const csv = (c) => {
  const r = P.losowe(c.ziarno);
  const o = [
    '# Prawda: pęknięcie o głębokości ' +
      (S.wielkosc(c) * 1000).toFixed(1).replace('.', ',') +
      ' mm, środek w x ' +
      c.miejsce
        .map((v) => (v * 1000).toFixed(0))
        .join(', y ')
        .replace(/, y ([^,]*)$/, ', z $1') +
      ' mm',
    'stan;temperatura;' + Array.from({ length: 10 }, (_, i) => 'ton ' + (i + 1)).join(';'),
  ];
  const w = (s, f, Tm) =>
    o.push(
      [s, Tm.toFixed(1), ...f.slice(0, 10).map((v) => (v * (1 - 2.4e-4 * (Tm - 20) + 1e-4 * r.n())).toFixed(2))]
        .join(';')
        .replace(/\./g, ','),
    );
  for (let i = 0; i < 5; i++) w('zdrowy', c.zdrowy, 19.2 + 0.7 * i);
  for (let i = 0; i < 3; i++) w('teraz', c.uszkodzony, 22.8 + 0.4 * i);
  return o.join('\n') + '\n';
};
const wyb = process.argv[2];
for (const c of L) {
  if (wyb && +wyb !== c.ziarno) continue;
  const t = csv(c);
  const r = S.O.zbadaj(M, T, Tony.wczytaj(t, { blad: 1e-4 }), DANE, W, Wcz.jednostki(M));
  const Q = c.miejsce.map((v) => v / T.skala);
  console.log(
    c.ziarno,
    'a/L',
    (S.wielkosc(c) / T.skala / T.L).toFixed(3),
    r.uszkodzony
      ? `${r.rodzaj} ${r.plamy
          .map((p) => ((100 * S.odl(p.p, Q)) / T.L).toFixed(0) + '%L/' + p.masa.toFixed(2))
          .slice(0, 3)
          .join(' ')}`
      : 'niewykryte',
  );
  if (wyb) {
    console.log(r.opis.join('\n'));
    const k = S.K + '/strona/dane/przyklad/';
    fs.copyFileSync(S.K + '/dane/modele/korbowod-hex20.inp', k + 'korbowod-model.txt');
    fs.copyFileSync(S.K + '/dane/modele/korbowod-hex20.frd', k + 'korbowod-drgania.txt');
    fs.writeFileSync(k + 'korbowod-tony.txt', t);
  }
}
