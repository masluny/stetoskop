/* Drugi przykład na stronie: fragment kadłuba z CalculiX-a (powłoki S8R), pęknięta sztuka z solvera bryłowego i ciężarki.
   1. node badania/przyklad-blacha.js plan        → dane/magnes-kadlub8-przyklad.json (gdzie je przykleić według tego modelu)
   2. python prawda/generuj_nowe.py przyklad-magnes kadlub 12 61000 5 dane/magnes-kadlub8-przyklad.json
   3. node badania/przyklad-blacha.js [ziarno]    → lista sztuk albo zapis wybranej do strona/dane/przyklad/ */
const fs = require('fs');
const S = require('./obce.js');
const P = require('../silnik/pomiar.js');
const Mg = require('../silnik/magnes.js');
const Tony = require('../silnik/tony.js');
const W = require('../silnik/wnioski.js');
const DANE = require('../silnik/obcy-dane.js');
const Wcz = require('../silnik/wczytaj.js');
const PLAN = S.K + '/dane/magnes-kadlub8-przyklad.json';
const B = S.baza('kadlub-s8r'),
  j = Wcz.jednostki(B);
const T = S.O.hipotezy(B);
if (process.argv[2] === 'plan') {
  const p = Mg.plan(B, T, DANE, W, S.O, { kg: S.O.KILOGRAMY[j.dl], wM: j.wM, blad: 1e-4 });
  fs.writeFileSync(
    PLAN,
    JSON.stringify({ kg: p.gramy / 1000, punkty: p.punkty.map((q) => ({ nr: q.nr, p: q.p.map((v) => v * j.wM) })) }),
  );
  console.log(p.gramy, 'g', p.punkty.map((q) => q.nr + ': ' + q.p.map((v) => v.toFixed(3)).join(' ')).join(' | '), p.bez.toFixed(2), p.z.map((v) => v.toFixed(2)).join(' ')); // prettier-ignore
  process.exit();
}
const mg = JSON.parse(fs.readFileSync(PLAN, 'utf8'));
const przec = (v, k) => v.toFixed(k).replace('.', ',');
const csv = (c) => {
  const r = P.losowe(c.ziarno);
  const n = ['', String(mg.punkty[0].nr), mg.punkty.map((q) => q.nr).join('+')];
  const o = [
    `# Prawda: ${c.typ === 'pekniecie' ? `szczelina na wylot o długości ${przec(1000 * c.dlugosc, 0)} mm` : 'ubytek grubości'}, środek w x ${c.miejsce.map((v) => (v * 1000).toFixed(0)).join(', y ').replace(/, y ([^,]*)$/, ', z $1')} mm`, // prettier-ignore
    'stan;temperatura;ciezarek;' + Array.from({ length: 10 }, (_, i) => 'ton ' + (i + 1)).join(';'),
  ];
  const w = (s, k, f, Tm) =>
    o.push([s, przec(Tm, 1), n[k], ...f[k].slice(0, 10).map((v) => przec(v * (1 - 2.4e-4 * (Tm - 20) + 1e-4 * r.n()), 3))].join(';')); // prettier-ignore
  for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) w('zdrowy', k, c.zdrowy, 19.4 + 0.5 * i + 0.2 * k);
  for (let k = 2; k >= 0; k--) for (let i = 0; i < 2; i++) w('teraz', k, c.uszkodzony, 22.4 + 0.3 * i - 0.2 * k);
  return o.join('\n') + '\n';
};
const wyb = process.argv[2];
for (const c of S.czyt('obce-kadlub-przyklad-magnes')) {
  if (wyb && +wyb !== c.ziarno) continue;
  const t = csv(c);
  const bada = (tt) => S.O.zbadaj(B, T, Tony.wczytaj(tt, { blad: 1e-4 }), DANE, W, j, { gramy: 1000 * mg.kg });
  const bez = bada(t.split('\n').filter((l, i) => i < 2 || /^(zdrowy|teraz);[^;]*;;/.test(l)).join('\n')); // prettier-ignore
  const r = bada(t);
  const o = (w) => (w.uszkodzony && w.plamy.length ? `${w.rodzaj} ${w.plamy.slice(0, 3).map((p) => (1000 * S.odl(p.p, c.miejsce)).toFixed(0) + ' mm/' + p.masa.toFixed(2)).join(' ')}` : w.rodzaj || 'niewykryte'); // prettier-ignore
  console.log(
    c.ziarno,
    c.typ,
    c.dlugosc ? (1000 * c.dlugosc).toFixed(0) + ' mm' : '',
    '| bez:',
    o(bez),
    '| z ciężarkami:',
    o(r),
  );
  if (wyb) {
    console.log(r.opis.join('\n'));
    const k = S.K + '/strona/dane/przyklad/';
    fs.copyFileSync(S.K + '/dane/modele/kadlub-s8r.inp', k + 'kadlub-model.txt');
    fs.copyFileSync(S.K + '/dane/modele/kadlub-s8r.frd', k + 'kadlub-drgania.txt');
    fs.writeFileSync(k + 'kadlub-tony.txt', t);
  }
}
