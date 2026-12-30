// Czy wskazany pomiar naprawdę rozstrzyga miejsce? node ocena-nastepny.js <most|lopatka> <zestaw> <od> <ile>
const fs = require('fs'),
  P = require('../silnik/pomiar.js'),
  O = require('./ocena.js'),
  W = require('../silnik/wnioski.js'),
  Ot = require('../silnik/otoczenie.js'),
  Ns = require('../silnik/nastepny.js'),
  { log, abs, hypot } = Math;
const [ob, zest, od = 0, ile = 20] = process.argv.slice(2),
  T = O.tablica(ob),
  D = O.czyt(`${ob}-${zest}`),
  BL = O.czyt('blad')[ob],
  PR = O.czyt('progi')[ob],
  n = T.n,
  G = zest === 'test3' ? 23e6 : zest === 'test2' ? 17e6 : zest === 'test' ? 9e6 : 1e6;
const M = P.modele(ob);
P.dostroj(M, T.f0, T.perm);
const wz = P.wezly(M, D.punkty),
  KA = Ns.KAND[ob],
  par = Ot.PAR[ob],
  MJ = O.MIEJSCE[ob],
  out = [],
  kom = (h) =>
    ob === 'most'
      ? h.typ === 'luz'
        ? 'l' + h.filar
        : Math.round(h.x / 2)
      : h.typ === 'luz' || h.typ === 'wygiecie'
        ? h.typ
        : Math.round(MJ.wsp(h)[0] / 12) + '|' + Math.round(MJ.wsp(h)[1] / 12);
const masa = (w, f) => {
  const m = new Map();
  w.forEach((v, h) => {
    if (v > 1e-12) {
      const k = f(T.H[h]);
      m.set(k, (m.get(k) || 0) + v);
    }
  });
  return m;
};
const amp = (c, i, p) => P.phi(c, i, p, 0, D.punkty.length, D.skl);
let nr = 0;
for (let i = +od; i < D.przypadki.length && nr < +ile; i++) {
  const c = D.przypadki[i],
    u = c.u,
    x = MJ.wsp(u);
  if (!x) continue;
  if (ob === 'most' && u.typ !== 'luz' && abs(u.x - 29) < 3) continue;
  const sk = Float64Array.from({ length: n }, (_, k) => log(c.chory.f[k] / c.zdrowy.f[k])),
    { R, pom } = O.eksperyment(ob, sk, G + i),
    p = W.posterior(ob, T, pom, BL);
  if (p.lB < PR) continue;
  nr++;
  const los = P.losowe(77 + i),
    hs = Ns.istotne(p.w, 160, 0.995),
    oc = KA.map((k) => {
      const z = Ns.przewiduj(M, T, k, hs, wz);
      return { k, z, e: Ns.zysk(T, p.w, hs, z, pom.C, BL, kom, los, 60) };
    }).sort((a, b) => b.e.bity - a.e.bity),
    best = oc[0],
    y = new Float64Array(n);
  if (best.k.typ === 'masa') {
    const m = [{ p: best.k.p, m: best.k.kg }],
      a = P.zMasami(c.chory, D, m, n),
      b = P.zMasami(c.zdrowy, D, m, n),
      L = W.chol(pom.C, n),
      g = Array.from({ length: n }, () => los.n());
    for (let q = 0; q < n; q++) {
      let s = 0;
      for (let j = 0; j <= q; j++) s += L[q * n + j] * g[j];
      y[q] = log(a[q] / b[q]) + s;
    }
  } else
    for (let q = 0; q < n; q++)
      y[q] = best.z.ok[q]
        ? Ns.asym(amp(c.chory, q, best.k.p), amp(c.chory, q, best.k.q)) -
          Ns.asym(amp(c.zdrowy, q, best.k.p), amp(c.zdrowy, q, best.k.q)) +
          Ns.SZUM_KSZTALT * los.n()
        : 0;
  const hs2 = Ns.istotne(p.w, 700, 0.9999),
    z2 = Ns.przewiduj(M, T, best.k, hs2, wz),
    w2 = Ns.aktualizuj(T, p.w, hs2, z2, y, pom.C, BL);
  const strona = (w) => {
      let s = 0,
        t = 0;
      w.forEach((v, h) => {
        const q = T.H[h],
          X = q.typ === 'luz' ? (q.filar ? 44 : 14) : q.x;
        t += v;
        if (X > 29 === x[0] > 29) s += v;
      });
      return s / t;
    },
    bl = (w) => {
      const m = masa(w, kom),
        k = [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
      let b = 0;
      w.forEach((v, h) => {
        if (kom(T.H[h]) === k && v > (w[b] || 0) * (kom(T.H[b]) === k ? 1 : 0)) b = h;
      });
      const q = MJ.wsp(T.H[b]);
      return q ? hypot(q[0] - x[0], q[1] - x[1]) : 99;
    },
    H = (w) => {
      let s = 0;
      for (const v of masa(w, kom).values()) s -= v * Math.log2(v + 1e-300);
      return s;
    };
  out.push({
    i,
    u,
    k: best.k.opis,
    bity: best.e.bity,
    pH: H(p.w),
    poH: H(w2),
    s0: ob === 'most' ? strona(p.w) : null,
    s1: ob === 'most' ? strona(w2) : null,
    b0: bl(p.w),
    b1: bl(w2),
  });
}
fs.writeFileSync(`${__dirname}/../dane/cz-nastepny-${ob}-${zest}-${od}.json`, JSON.stringify(out));
for (const o of out)
  console.log(
    JSON.stringify(o.u).slice(0, 90).padEnd(92),
    o.k.slice(0, 44).padEnd(45),
    'bity',
    o.bity.toFixed(2),
    'H',
    o.pH.toFixed(1) + '→' + o.poH.toFixed(1),
    o.s0 !== null ? 'strona ' + o.s0.toFixed(2) + '→' + o.s1.toFixed(3) : '',
    'błąd',
    o.b0.toFixed(1) + '→' + o.b1.toFixed(1),
  );
