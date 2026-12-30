/* Ocena szukania uszkodzeń w obcym modelu. node ocena-obcy.js zestaw część [zdrowych] [zapisz]
   zestaw: kal (wspornik, plyta) albo test (korbowod, dzwignia, wal; otwierany raz, warunki w PROGI.md) */
const fs = require('fs');
const S = require('./obce.js');
const W = require('../silnik/wnioski.js');
const { log, exp, sqrt, max } = Math;
const [zest, cz, zdrowych = '1000'] = process.argv.slice(2);
const blad = S.czyt('blad-obcy');
const POZ = fs.existsSync(S.K + '/dane/przedzialy-obcy.json') ? S.czyt('przedzialy-obcy') : {};
const PROG = 3;
const t0 = Date.now();
const { M, T, fm } = S.wczytaj(cz);
const n = S.ile;
const ZIARNO = { kal: 31e6, test: 37e6 }[zest];

// szybkie ln B: macierze hipotez policzone raz, bo kowariancja pomiaru jest stała (ta sama matematyka co Wnioski.posterior)
function szybkie(tab, C) {
  const og = S.O.ocen(tab, { y: new Float64Array(n), C, n }, blad, W).T;
  const N = og.H.length,
    Li = new Float64Array((N * n * (n + 1)) / 2),
    st = new Float64Array(N),
    typy = {};
  og.H.forEach((h) => (typy[h.typ] = (typy[h.typ] || 0) + 1));
  const A = new Float64Array(n * n);
  const wpisz = (L, o, h, ile) => {
    let d = 0,
      p = o;
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) Li[p++] = L[i * n + j];
    for (let i = 0; i < n; i++) d -= log(L[i * n + i]);
    st[h] = d - log(ile * Object.keys(typy).length);
  };
  for (let h = 0; h < N; h++) {
    const e = blad[og.H[h].typ],
      m = Array.from({ length: n }, (_, i) => e.b * og.mu[h * n + i]);
    const q = (m.reduce((a, v) => a + v * v, 0) / n) * e.r2 ** 2;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) A[i * n + j] = C[i * n + j] + e.tau ** 2 * m[i] * m[j];
      A[i * n + i] += (e.r1 * m[i]) ** 2 + q;
    }
    wpisz(W.chol(A, n), (h * n * (n + 1)) / 2, h, typy[og.H[h].typ]);
  }
  const L0 = W.chol(C, n),
    z = new Float64Array(n);
  return (y) => {
    let mx = -Infinity;
    const ll = new Float64Array(N);
    for (let h = 0; h < N; h++) {
      const b = blad[og.H[h].typ].b;
      let p = (h * n * (n + 1)) / 2,
        q = 0;
      for (let i = 0; i < n; i++) {
        let s = y[i] - b * og.mu[h * n + i];
        for (let k = 0; k < i; k++) s -= Li[p + k] * z[k];
        p += i;
        z[i] = s / Li[p++];
        q += z[i] * z[i];
      }
      ll[h] = -0.5 * q + st[h];
      if (ll[h] > mx) mx = ll[h];
    }
    let s = 0;
    for (let h = 0; h < N; h++) s += exp(ll[h] - mx);
    return mx + log(s) - W.llg(L0, n, y, z);
  };
}
const P0 = S.czyt(`obce-${cz}-${zest}`);
const p0 = S.O.dopasuj(fm, P0[0].zdrowy.slice(0, n)).p;
const tab0 = S.O.wybierz(T, p0);
const f1 = Array(n).fill(1);
const lnB = szybkie(tab0, S.pomiar(f1, f1, 1).C);
const zdr = Array.from({ length: +zdrowych }, (_, i) => lnB(S.pomiar(f1, f1, ZIARNO + i).y));
{
  const q = S.pomiar(f1, f1, 5);
  const a = lnB(q.y),
    b = S.O.ocen(tab0, q, blad, W).lB;
  if (Math.abs(a - b) > 1e-6) throw Error('szybkie ln B się nie zgadza: ' + a + ' ' + b);
}
const wyn = P0.map((c, i) => {
  const d = S.O.dopasuj(fm, c.zdrowy.slice(0, n));
  const tab = d.p.every((v, k) => v === p0[k]) ? tab0 : S.O.wybierz(T, d.p);
  const o = S.O.ocen(tab, S.pomiar(c.zdrowy, c.uszkodzony, ZIARNO + 5e5 + i), blad, W);
  const Q = c.miejsce.map((v) => v / T.skala);
  const v = S.wielkosc(c) / T.skala;
  const r = { typ: c.typ, ziarno: c.ziarno, a: v / T.L, lB: o.lB, wykryte: o.lB > PROG, typy: o.typy };
  if (!r.wykryte) return r;
  r.naj = Object.keys(o.typy).reduce((a, b) => (o.typy[b] > o.typy[a] ? b : a));
  // miejsce i wielkość oceniamy przy prawdziwym rodzaju: osobno od tego, czy rodzaj zgadnięto
  const masa = S.O.wMiejscach(o, tab, c.typ);
  const prawdziwe = T.miejsca
    .map((m, k) => [S.odl(m.p, Q), k])
    .filter((q) => q[0] <= T.odstep * 1.05)
    .map((q) => q[1]);
  const mp = prawdziwe.length ? max(...prawdziwe.map((k) => masa[k])) : 0;
  r.sM = [...masa].reduce((s, q) => s + (q > mp ? q : 0), 0);
  const poz = POZ[c.typ] || { miejsce: 0.9, wielkosc: 0.9 };
  const pl = S.O.plamy(masa, tab, poz.miejsce);
  r.w90 = r.sM < poz.miejsce;
  r.obszar = pl.zbior.length / T.miejsca.length;
  r.plam = pl.plamy.length;
  const bl = pl.plamy.map((q) => S.odl(T.miejsca[q.srodek].p, Q) / T.L);
  r.bl1 = bl[0];
  r.bl3 = Math.min(...bl.slice(0, 3));
  // wielkość: poziom centralnego przedziału potrzebny do objęcia prawdy
  const L = o.T.H.map((h, k) => (h.typ === c.typ ? [h.a, o.w[k]] : null))
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0]);
  const s = L.reduce((a, b) => a + b[1], 0);
  let F = 0,
    G = 0;
  for (const [a, w] of L) {
    if (a < v / 1.2) F += w / s; // siatka wielkości co ok. 40%: prawda między węzłami należy do obu sąsiednich
    if (a < v * 1.2) G += w / s;
  }
  r.sQ = max(0, F > 0.5 ? 2 * F - 1 : G < 0.5 ? 1 - 2 * G : 0);
  r.wQ = r.sQ < poz.wielkosc;
  const [q1, q2, q3] = S.O.kwantyle(o, c.typ, [(1 - poz.wielkosc) / 2, 0.5, (1 + poz.wielkosc) / 2]);
  r.wielkosc = [q1 / T.L, q2 / T.L, q3 / T.L];
  return r;
});
const fa = zdr.filter((v) => v > PROG).length;
const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
const pr = (a, b) => `${a}/${b}` + (b ? ` ${((100 * a) / b).toFixed(0)}%` : '');
console.log(
  `${cz} (${S.MODEL[cz]}), zgodność pliku ${(100 * M.kontrola.mediana).toFixed(2)}%: fałszywe alarmy ${fa}/${zdr.length}, 99% zdrowych ln B < ${[...zdr].sort((a, b) => a - b)[Math.floor(0.99 * zdr.length)].toFixed(2)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
for (const t of ['pekniecie', 'ubytek']) {
  const A = wyn.filter((w) => w.typ === t),
    D = A.filter((w) => w.wykryte);
  console.log(
    ` ${t}: wykryte ${pr(D.length, A.length)} | rodzaj ${pr(D.filter((w) => w.naj === t).length, D.length)} | miejsce w obszarze ${pr(D.filter((w) => w.w90).length, D.length)}, obszar ${(100 * med(D.map((w) => w.obszar))).toFixed(1)}% powierzchni, plam ${med(D.map((w) => w.plam))}, błąd ${(100 * med(D.map((w) => w.bl1))).toFixed(0)}% L, z 3 plam ${(100 * med(D.map((w) => w.bl3))).toFixed(0)}% L | wielkość ${pr(D.filter((w) => w.wQ).length, D.length)}`,
  );
}
fs.writeFileSync(
  `${S.K}/dane/wynik-obce-${cz}-${zest}.json`,
  JSON.stringify({
    czesc: cz,
    model: S.MODEL[cz],
    zestaw: zest,
    prog: PROG,
    falszywe: fa,
    zdrowe: zdr.length,
    zgodnosc: M.kontrola.mediana,
    L: T.L * T.skala,
    odstep: T.odstep / T.L,
    wyn,
  }),
);
