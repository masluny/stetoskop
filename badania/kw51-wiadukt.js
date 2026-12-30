// Pogoda prawdziwa, uszkodzenie symulowane: wiadukt ze strony dostaje tygodniowe odchylenia tonów zmierzone na KW51.
const fs = require('fs');
const Monitor = require('../silnik/monitor.js');
const O = require('./ocena.js');
const W = require('../silnik/wnioski.js');
const P = require('../silnik/pomiar.js');
const { wczytaj, godz } = require('./kw51.js');
const A = wczytaj('trening.json');
const B = wczytaj('reszta.json');
const kon = B.t.findIndex((t) => t >= godz(A.start, '2019-05-15'));
const TONY = [2, 4, 5, 8, 9, 11, 12, 13]; // tony KW51 z najmniejszą liczbą braków
const t = [...A.t, ...B.t.slice(0, kon)];
const T = [...A.T, ...B.T.slice(0, kon)];
const F = TONY.map((k) => [...A.F[k], ...B.F[k].slice(0, kon)].map((v) => (v ? Math.log(v) : NaN)));
const sr = F.map((f) => Monitor.mediana(f.filter((v) => v === v)));
const tyg = Monitor.okna(
  { t },
  F.map((f, k) => f.map((v) => v - sr[k])),
  168,
  168,
).map((w) => {
  const x = T.slice(w.a, w.b).filter((v) => v !== null);
  return { y: Float64Array.from(w.sr), T: x.reduce((a, b) => a + b, 0) / x.length, n: Math.min(...w.n) };
});
const dobre = tyg.filter((w) => w.n >= 15);
const tab = O.tablica('most');
const BL = O.czyt('blad').most;
const prog = O.czyt('progi').most;
const D = O.czyt('most-test2');
const n = tab.n;
const r = P.losowe(4242);
function proba(skutek) {
  const I = dobre
    .map((_, i) => [r.u(), i])
    .sort((a, b) => a[0] - b[0])
    .map((q) => q[1]);
  const ref = W.odniesienie(
    'most',
    I.slice(1).map((i) => dobre[i]),
    3e-4,
  );
  const w = dobre[I[0]];
  return W.przesuniecie(ref, [{ y: w.y.map((v, i) => v + (skutek ? skutek[i] : 0)), T: w.T }]);
}
let fa = 0;
const NZ = 600;
for (let i = 0; i < NZ; i++) if (W.posterior('most', tab, proba(null), BL).lB > prog) fa++;
const wyn = D.przypadki.map((c) => {
  const p = W.posterior(
    'most',
    tab,
    proba(Array.from({ length: n }, (_, k) => Math.log(c.chory.f[k] / c.zdrowy.f[k]))),
    BL,
  );
  const kom = new Map();
  const rep = new Map();
  tab.H.forEach((h, j) => {
    if (h.typ !== c.u.typ) return;
    const k = O.klucz(h);
    kom.set(k, (kom.get(k) || 0) + p.w[j]);
    if (!rep.has(k)) rep.set(k, h);
  });
  const s = [...kom.values()].reduce((a, b) => a + b, 0) || 1;
  for (const k of kom.keys()) kom.set(k, kom.get(k) / s);
  const M = O.MIEJSCE.most;
  const x = M.wsp(c.u);
  const odl = (h) => Math.abs(M.wsp(h)[0] - x[0]);
  const top = rep.get([...kom].sort((a, b) => b[1] - a[1])[0][0]);
  const nk = [...rep].sort((a, b) => odl(a[1]) - odl(b[1]))[0][0];
  return {
    u: c.u,
    alarm: p.lB > prog,
    typ: Object.entries(p.typy).sort((a, b) => b[1] - a[1])[0][0] === c.u.typ,
    w90: W.obszar(kom, 0.9).has(nk),
    bl: Math.min(odl(top), Math.abs(58 - M.wsp(top)[0] - x[0])),
  };
});
const L = wyn.filter((w) => w.alarm);
const P1 = L.filter((w) => w.u.typ === 'pekniecie');
const med = (v) => v.sort((a, b) => a - b)[v.length >> 1];
const { pod } = require('./pod.js');
const p = pod(wyn.filter((w) => w.u.typ === 'pekniecie').map((w) => [w.u.a, w.alarm ? 1 : 0]));
const out = {
  tygodni: dobre.length,
  falszywe: fa / NZ,
  wykryte: L.length,
  ile: wyn.length,
  typ: L.filter((w) => w.typ).length,
  w90: L.filter((w) => w.w90).length,
  bl: med(P1.map((w) => w.bl)),
  a90: p.a90,
};
console.log(
  'tygodni',
  dobre.length,
  '| fałszywe alarmy',
  (100 * out.falszywe).toFixed(1) + '%',
  '| wykryte',
  L.length + '/' + wyn.length,
  '| typ',
  out.typ + '/' + L.length,
  '| w obszarze 90%',
  out.w90 + '/' + L.length,
  '| błąd miejsca pęknięcia',
  out.bl.toFixed(1),
  'm | a90',
  (100 * p.a90).toFixed(0) + '% wysokości',
);
fs.writeFileSync(__dirname + '/../dane/kw51/wiadukt.json', JSON.stringify(out));
