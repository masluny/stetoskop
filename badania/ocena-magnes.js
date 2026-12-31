/* Ile daje pomiar z ciężarkiem na cudzym modelu. node ocena-magnes.js zestaw część [zapisz]
   zestaw: kal-magnes (wspornik, plyta) albo test-magnes i test-magnes2 (części testowe; każdy otwierany raz, warunki w PROGI.md) */
const fs = require('fs');
const S = require('./obce.js');
const W = require('../silnik/wnioski.js');
const Mg = require('../silnik/magnes.js');
const Po = require('../silnik/pomiar.js');
const { log, sqrt, abs, max, min } = Math;
const [zest, cz, zap] = process.argv.slice(2);
const pary = process.argv.includes('pary'); // tylko pary (przewidziana, prawdziwa) zmiana wpływu ciężarka
const blad = S.czyt('blad-obcy');
const POZ = S.czyt('przedzialy-obcy');
const { M, T, fm } = S.wczytaj(cz);
const n = S.ile,
  PROG = 3,
  ROD = S.rodzina(cz);
const mg = S.czyt('magnes-' + cz);
const kgj = M.E > 1e9 ? 1 : 1000;
const ZIARNO = { 'kal-magnes': 41e6, 'test-magnes': 47e6, 'test-magnes2': 53e6 }[zest];
const Qc = new Map();
const punkty = (p) => {
  const k = p.join();
  if (!Qc.has(k))
    Qc.set(
      k,
      // zestaw 1: pierwszy ciężarek, zestaw 2: oba
      mg.punkty.map((_, k) =>
        Mg.przygotuj(
          M,
          T.bud,
          T,
          mg.punkty.slice(0, k + 1).map((q) => Mg.zNumeru(M, T, q.nr)),
          mg.kg / kgj,
          Mg.USTAWIENIE / T.skala,
          p,
        ),
      ),
    );
  return Qc.get(k);
};
const najw = (o) => Object.keys(o.typy).reduce((a, b) => (o.typy[b] > o.typy[a] ? b : a));
function miara(o, tab, c, poz) {
  const masa = S.O.wMiejscach(o, tab, c.typ);
  const Q = c.miejsce.map((v) => v / T.skala);
  const pr = T.miejsca
    .map((m, k) => [S.odl(m.p, Q), k])
    .filter((q) => q[0] <= T.odstep * 1.05)
    .map((q) => q[1]);
  const mp = pr.length ? max(...pr.map((k) => masa[k])) : 0;
  const pl = S.O.plamy(masa, tab, poz);
  const bl = pl.plamy.map((q) => S.odl(T.miejsca[q.srodek].p, Q) / T.L);
  const sM = [...masa].reduce((s, q) => s + (q > mp ? q : 0), 0);
  return {
    w: sM < poz,
    sM,
    obszar: pl.zbior.length / T.miejsca.length,
    plam: pl.plamy.length,
    bl1: bl[0],
    bl3: min(...bl.slice(0, 3)),
    pewnosc: pl.plamy[0].masa / pl.plamy.reduce((a, q) => a + q.masa, 0),
  };
}
const wyn = [],
  PAR = [];
// przypadki dzielimy między procesy: KAWALEK=numer/ile
const { spawn } = require('child_process');
const NARAZ = pary ? 1 : 5;
const kaw = (process.env.KAWALEK || '').split('/').map(Number);
const PRZ = S.czyt(`obce-${cz}-${zest}`);
const pomocnicy = kaw.length < 2 && NARAZ > 1;
for (const [i, c] of PRZ.entries()) {
  if (pomocnicy) break;
  if (kaw.length > 1 && i % kaw[1] !== kaw[0]) continue;
  const pom = S.pomiar(c.zdrowy[0], c.uszkodzony[0], ZIARNO + i);
  const { d, t, o } = S.O.przypisz(T, fm, c.zdrowy[0].slice(0, n), pom, blad, W);
  const Qs = punkty(d.p);
  if (pary) {
    // hipoteza najbliższa prawdzie: jak dobrze model przewiduje zmianę wpływu ciężarka
    const Q0 = c.miejsce.map((v) => v / T.skala),
      v = S.wielkosc(c) / T.skala;
    const im = T.miejsca.map((m, k) => [S.odl(m.p, Q0), k]).sort((a, b) => a[0] - b[0])[0][1];
    let naj = null;
    const [i0, i1] = ROD.p ? [0, T.H.length] : T.zakres[im];
    for (let h = i0; h < i1; h++) {
      const H = T.H[h];
      if (H.typ !== c.typ) continue;
      const r = ROD.p ? S.odl(T.miejsca[H.mc ?? H.m].p, Q0) : 0;
      if (r > 1.4 * T.odstep) continue;
      const k =
        c.typ === 'pekniecie' ? 1 - abs(H.g[0] * c.normalna[0] + H.g[1] * c.normalna[1] + H.g[2] * c.normalna[2]) : 0;
      const q =
        abs(log(H.a / v)) +
        6 * k +
        (0.5 * r) / T.odstep +
        (ROD.p && c.typ === 'pekniecie' && !!H.brzeg !== !!c.brzeg ? 2 : 0);
      if (!naj || q < naj[0]) naj = [q, h];
    }
    Qs.forEach((Q, k) => {
      const mu = Mg.przewidz(M, T.bud, T, [Q], [naj[1]])[0];
      const f = (v / T.H[naj[1]].a) ** ROD.potega;
      PAR.push({
        typ: c.typ,
        D: Array.from(mu, (q, j) => f * (q - t.mu[naj[1] * n + j])),
        y: Array.from(
          { length: n },
          (_, j) => log(c.uszkodzony[k + 1][j] / c.zdrowy[k + 1][j]) - log(c.uszkodzony[0][j] / c.zdrowy[0][j]),
        ),
        P: Array.from(Q.P),
        pary: Mg.bliskie(M, T, Q),
        m0: Array.from({ length: n }, (_, j) => f * t.mu[naj[1] * n + j]),
        y0: Array.from({ length: n }, (_, j) => log(c.uszkodzony[0][j] / c.zdrowy[0][j])),
        r: Array.from({ length: n }, (_, j) => log(c.zdrowy[k + 1][j] / c.zdrowy[0][j]) - log(Q.f[d.p[j]])),
      });
    });
    continue;
  }
  const r = { typ: c.typ, a: S.wielkosc(c) / T.skala / T.L, lB: o.lB, wykryte: o.lB > PROG, ziarno: c.ziarno };
  wyn.push(r);
  if (!r.wykryte) continue;
  r.naj = [najw(o)];
  r.m = [miara(o, t, c, POZ[c.typ + ROD.p].miejsce)];
  const Z = Qs.map((Q, k) => ({ Q, ...S.pomiar(c.zdrowy[k + 1], c.uszkodzony[k + 1], ZIARNO + 1e5 * (k + 1) + i) }));
  const R = Mg.zakres(M, T, o, Qs);
  let uz = [];
  for (const q of Z) {
    uz.push(q);
    const o2 = Mg.polacz(o, pom, R, uz, blad, W);
    r.naj.push(najw(o2));
    r.m.push(miara(o2, t, c, (POZ[c.typ + ROD.p].magnes ?? [])[uz.length - 1] ?? POZ[c.typ + ROD.p].miejsce));
  }
}
if (pary) {
  fs.writeFileSync(`${require('os').tmpdir()}/pary-magnes-${cz}.json`, JSON.stringify(PAR));
  console.log(cz, PAR.length, 'par');
  process.exit();
}
if (kaw.length > 1) {
  process.stdout.write(JSON.stringify(wyn));
  process.exitCode = 0;
} else
  (pomocnicy
    ? Promise.all(
        Array.from(
          { length: NARAZ },
          (_, k) =>
            new Promise((g, zle) => {
              const p = spawn(process.execPath, process.argv.slice(1), {
                env: { ...process.env, KAWALEK: `${k}/${NARAZ}` },
              });
              let t = '';
              p.stdout.on('data', (d) => (t += d));
              p.stderr.on('data', (d) => process.stderr.write(d));
              p.on('close', (kod) => (kod ? zle(Error('kawałek ' + k)) : g(JSON.parse(t))));
            }),
        ),
      ).then((L) => L.flat().sort((a, b) => a.ziarno - b.ziarno))
    : Promise.resolve(wyn)
  ).then(raport);
function raport(wyn) {
  const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
  const D = wyn.filter((w) => w.wykryte);
  for (const ty of ['pekniecie', 'ubytek', null]) {
    const A = D.filter((w) => !ty || w.typ === ty);
    console.log(cz, ty || 'razem', A.length + '/' + wyn.filter((w) => !ty || w.typ === ty).length);
    for (let k = 0; k <= mg.punkty.length; k++)
      console.log(
        `   ${k} ciężarków: pierwsza plama w 25% L: ${A.filter((w) => w.m[k].bl1 < 0.25).length}, z trzech: ${A.filter((w) => w.m[k].bl3 < 0.25).length} | mediana błędu ${(100 * med(A.map((w) => w.m[k].bl1))).toFixed(0)}% L | obszar ${(100 * med(A.map((w) => w.m[k].obszar))).toFixed(1)}% | prawda w obszarze ${A.filter((w) => w.m[k].sM < ((k && (POZ[w.typ + ROD.p].magnes ?? [])[k - 1]) || POZ[w.typ + ROD.p].miejsce)).length} | rodzaj ${A.filter((w) => w.naj[k] === w.typ).length} | pewność ${(100 * med(A.map((w) => w.m[k].pewnosc))).toFixed(0)}%`,
      );
  }
  if (zap === 'zapisz')
    fs.writeFileSync(
      `${S.K}/dane/wynik-magnes-${cz}-${zest}.json`,
      JSON.stringify({ czesc: cz, zestaw: zest, kg: mg.kg, L: T.L * T.skala, wyn }),
    );
}
