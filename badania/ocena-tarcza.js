// Ocena tarczy: node ocena-tarcza.js <kalibracja|test> <od> <ile> [zdrowe] ; dopasowanie błędu: node ocena-tarcza.js blad
const Oc = require('./ocena.js'),
  fs = require('fs'),
  P = require('../silnik/pomiar.js'),
  Ot = require('../silnik/otoczenie.js'),
  Tz = require('../silnik/tarcza.js'),
  { log, exp, sqrt, abs, max, min, hypot, PI, cos, sin } = Math;
const czyt = (f) => JSON.parse(fs.readFileSync(`${__dirname}/../dane/${f}.json`));
function tablica() {
  const T = czyt('hip-tarcza');
  T.mu = T.mu.map((r) => r.map((v) => v / 1e8));
  T.mag.forEach((m) => (m.mu = m.mu.map((v) => v / 1e8)));
  return T;
}
const wl = (u) => u.a ?? u.d ?? u.A,
  KG = 0.02; // magnes 20 g
/* Doświadczenie: tarcza c (z własną niedoskonałością odlewu), kampania zdrowa, potem sesje na uszkodzonej z magnesami pod kątami punktów pkt */
function swiat(T, c, D, ziarno, stan = 'chory', T0) {
  const r = P.losowe(ziarno),
    p = Ot.PAR.tarcza,
    n = T.n,
    f0 = T.f0,
    lz = Array.from({ length: n }, (_, i) => log(c.zdrowy.f[i] / f0[i])); // odniesienie: te same sesje na zdrowej
  const S = {},
    ref = Array.from({ length: p.ref }, () => {
      const s = Ot.sesja('tarcza', r, S, n);
      return { y: s.d.map((v, i) => v + lz[i]), T: s.T };
    }),
    TM = Tz.temperatura(ref, n),
    sr = TM.a;
  const mierz = (pkt, st = stan) => {
    const f = pkt == null ? c[st].f : P.zMasami(c[st], D, [{ p: pkt, m: KG }], n),
      ses = Array.from({ length: p.nowe }, () => {
        const s = Ot.sesja('tarcza', r, S, n, T0 === undefined ? {} : { T: T0 });
        return { y: s.d.map((v, i) => v + log(f[i] / f0[i])), T: s.T };
      }),
      y = Float64Array.from(TM.popraw(ses)),
      w = TM.wsp(ses.reduce((s, q) => s + q.T, 0) / p.nowe, p.nowe);
    return { y, w, th: pkt == null ? null : D.punkty[pkt][0], p: pkt };
  };
  const baza = Tz.paszport(
    T,
    sr,
    Tz.KATY.map((k) => mierz(k / 15, 'zdrowy')),
  );
  return { baza, mierz, r };
}
const PAR = (blad) => ({
  s: Ot.PAR.tarcza.szum / sqrt(Ot.PAR.tarcza.nowe),
  su: (abs(Ot.PAR.tarcza.alfa) * Ot.PAR.tarcza.czujnik * 1.1) / sqrt(Ot.PAR.tarcza.nowe) + 1.5e-5,
  nref: Ot.PAR.tarcza.ref / Ot.PAR.tarcza.nowe,
  blad,
});
module.exports = { tablica, swiat, PAR, wl, KG, czyt };
if (require.main === module) {
  const T = tablica(),
    G = T.grupy;
  if (process.argv[2] === 'blad') {
    // skala i rozrzut modelu z zestawu kalibracyjnego: średnie i |podział| zmian przy znanym uszkodzeniu
    const D = czyt('tarcza-kalibracja'),
      out = {};
    for (const t of ['pekniecie', 'ubytek', 'zwichrowanie']) {
      const pary = [];
      for (const c of D.przypadki.filter((c) => c.u.typ === t)) {
        const u = c.u,
          L = T.H.map((h, i) => [h, i])
            .filter(
              ([h]) =>
                h.typ === t &&
                (t !== 'ubytek' || (abs(h.r - u.r) < 0.0063 && abs(h.R - u.R) < 0.0035)) &&
                (t !== 'zwichrowanie' || h.n === u.n),
            )
            .sort((a, b) => wl(a[0]) - wl(b[0])),
          v = wl(u);
        let k = 0;
        while (k < L.length - 2 && wl(L[k + 1][0]) < v) k++;
        if (L.length < 2) continue;
        const [a, b] = [L[k], L[k + 1]],
          x = max(0, min(1, log(v / wl(a[0])) / log(wl(b[0]) / wl(a[0]))));
        const lf = (f) => Array.from({ length: T.n }, (_, i) => log(f[i] / T.f0[i])),
          pas = (q) =>
            Tz.paszport(
              T,
              lf(q.f),
              Tz.KATY.map((k) => ({ th: (k * PI) / 180, y: lf(P.zMasami(q, D, [{ p: k / 15, m: KG }], T.n)) })),
            ),
          gz = pas(c.zdrowy),
          gy = pas(c.chory),
          m = [],
          o = [],
          sk = [];
        G.forEach((g, j) => {
          const M0 = T.mu[a[1]][2 * j] * (1 - x) + T.mu[b[1]][2 * j] * x,
            S0 = T.mu[a[1]][2 * j + 1] * (1 - x) + T.mu[b[1]][2 * j + 1] * x;
          m.push(M0);
          o.push(gy.m[j] - gz.m[j]);
          sk.push(abs(M0));
          if (g.d) {
            const f = 2 * g.n * u.th;
            m.push(S0);
            o.push((gy.eps[j][0] - gz.eps[j][0]) * cos(f) + (gy.eps[j][1] - gz.eps[j][1]) * sin(f));
            sk.push(hypot(S0, 0.7 * M0));
          }
        });
        pary.push([m, o, sk, wl(c.u)]);
      }
      // skala zależna od wielkości: log(prawda/model) = log b + γ·log(wielkość/w0), rozrzut τ
      const w0 = { pekniecie: 0.01, ubytek: 0.12, zwichrowanie: 3e-4 }[t],
        X = pary.map((p) => log(p[3] / w0)),
        Y = pary.map(([m, o]) =>
          log(max(0.2, m.reduce((s, v, i) => s + v * o[i], 0) / m.reduce((s, v) => s + v * v, 0))),
        ),
        W8 = pary.map(([m]) => 1 / (0.1 + (6e-5 / hypot(...m)) ** 2)),
        sw = W8.reduce((a, b) => a + b, 0),
        mx = X.reduce((s, x, i) => s + W8[i] * x, 0) / sw,
        my = Y.reduce((s, y, i) => s + W8[i] * y, 0) / sw,
        gam =
          t === 'pekniecie'
            ? X.reduce((s, x, i) => s + W8[i] * (x - mx) * (Y[i] - my), 0) /
              X.reduce((s, x, i) => s + W8[i] * (x - mx) ** 2, 0)
            : 0,
        lb = my - gam * mx,
        tau = max(
          0.05,
          sqrt(Y.reduce((s, y, i) => s + W8[i] * (y - lb - gam * X[i]) ** 2, 0) / sw) * (1 + 1 / pary.length),
        );
      pary.forEach((p, i) => {
        const k = exp(lb + gam * X[i]);
        p[0] = p[0].map((v) => v * k);
        p[2] = p[2].map((v) => v * k);
      });
      let best = [1e9];
      for (const b of [1])
        for (const r1 of [0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5])
          for (const r2 of [0.01, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3]) {
            let s = 0;
            for (const [m, o, w] of pary) {
              const sk = b * sqrt(m.reduce((q, v) => q + v * v, 0) / m.length);
              m.forEach((v, j) => {
                const V = (r1 * b * w[j]) ** 2 + (r2 * sk) ** 2 + 2.5e-5 ** 2,
                  e = o[j] - b * v;
                s += (0.5 * e * e) / V + 0.5 * log(V);
              });
            }
            if (s < best[0]) best = [s, b, r1, r2];
          }
      out[t] = {
        b: +exp(lb).toFixed(3),
        gam: +gam.toFixed(3),
        w0,
        tau: +tau.toFixed(3),
        r1: +(best[2] * (1 + 1 / pary.length)).toFixed(3),
        r2: +(best[3] * (1 + 1 / pary.length)).toFixed(3),
        n: pary.length,
      };
    }
    const F = __dirname + '/../dane/blad.json',
      A = JSON.parse(fs.readFileSync(F));
    A.tarcza = out;
    fs.writeFileSync(F, JSON.stringify(A, null, 1));
    console.log(JSON.stringify(out));
    return;
  }
  const [zest, od = 0, ile = 20, nz = 0] = process.argv.slice(2),
    D = czyt('tarcza-' + zest),
    par = PAR(czyt('blad').tarcza),
    wyn = [],
    zdr = [],
    Gz =
      zest === 'test3' ? 23e6 : zest === 'kalibracja2' ? 29e6 : zest === 'test2' ? 17e6 : zest === 'test' ? 9e6 : 1e6,
    t0 = Date.now();
  for (let i = 0; i < +nz; i++) {
    const c = D.przypadki[(i + +od) % D.przypadki.length],
      w = swiat(T, c, D, Gz + 5e5 + +od * 1000 + i, 'zdrowy'),
      y = [w.mierz(null)],
      p = Tz.posterior(T, y, w.baza, par),
      g = Tz.grupy(T, y[0].y);
    let mx = 0,
      d2 = 0;
    G.forEach((q, j) => {
      const a = (g.m[j] - w.baza.m[j]) / hypot(par.s, par.su),
        b = q.d ? ((g.h[j] - w.baza.h[j]) / par.s) * 1.41 : 0;
      mx = max(mx, abs(a), abs(b));
      d2 += a * a + b * b;
    });
    zdr.push({ lB: p.lB, mx, d2 });
  }
  for (let i = +od; i < min(D.przypadki.length, +od + +ile); i++) {
    const c = D.przypadki[i],
      u = c.u,
      w = swiat(T, c, D, Gz + i),
      y = [w.mierz(null)];
    let p = Tz.posterior(T, y, w.baza, par);
    const p0 = p,
      g = Tz.grupy(T, y[0].y);
    let mx = 0,
      d2 = 0;
    G.forEach((q, j) => {
      const a = (g.m[j] - w.baza.m[j]) / hypot(par.s, par.su),
        b = q.d ? ((g.h[j] - w.baza.h[j]) / par.s) * 1.41 : 0;
      mx = max(mx, abs(a), abs(b));
      d2 += a * a + b * b;
    });
    const kat = [];
    if (u.typ !== 'zwichrowanie' && p.lB > 3)
      for (let k = 0; k < 3; k++) {
        const kand = [...D.punkty.keys()].filter((j) => !y.some((v) => v.p === j)),
          z = Tz.zysk(
            T,
            w.baza,
            par,
            p,
            kand.map((j) => D.punkty[j][0]),
            w.r,
          )
            .map((q, j) => ({ ...q, p: kand[j] }))
            .sort((a, b) => b.bity - a.bity);
        y.push(w.mierz(z[0].p));
        p = Tz.posterior(T, y, w.baza, par);
        const q = Tz.katTypu(T, p, u.typ),
          top = q.indexOf(Math.max(...q)),
          rz = (v) => abs(((v + 540) % 360) - 180),
          bl = rz((top * 360) / Tz.NT - (u.th * 180) / PI),
          bl2 = min(bl, 180 - bl),
          ob = [...q.entries()].sort((a, b) => b[1] - a[1]);
        let s = 0,
          R = new Set();
        for (const [t, v] of ob) {
          R.add(t);
          s += v;
          if (s >= (Oc.poziom('tarcza', u.typ, 'magnesy')[k] ?? 0.9)) break;
        }
        const nt = Math.round((u.th / 2 / PI) * Tz.NT) % Tz.NT;
        kat.push({
          mag: Math.round((z[0].th * 180) / PI),
          bity: z[0].bity,
          bl,
          bl2,
          w90: R.has(nt),
          sM: Oc.potrzebna(new Map(q.entries()), nt),
          obszar: (R.size * 360) / Tz.NT,
        });
      }
    const pw = Oc.poziom('tarcza', u.typ, 'wielkosc'),
      Lw = new Map();
    T.H.forEach((h, j) => {
      if (h.typ === u.typ) Lw.set(wl(h), (Lw.get(wl(h)) || 0) + p.wh[j]);
    });
    const uW = abs(
      2 *
        Oc.dystr(
          [...Lw.entries()].sort((a, b) => a[0] - b[0]),
          wl(u),
        ) -
        1,
    );
    const Q = [(1 - pw) / 2, 0.5, (1 + pw) / 2].map((q) => {
      const L = new Map();
      T.H.forEach((h, j) => {
        if (h.typ === u.typ) {
          const k = wl(h);
          L.set(k, (L.get(k) || 0) + p.wh[j]);
        }
      });
      const V = [...L.entries()].sort((a, b) => a[0] - b[0]),
        s = V.reduce((a, b) => a + b[1], 0);
      let cc = 0;
      for (let k = 0; k < V.length; k++) {
        const m = V[k][1] / s,
          lo = k ? sqrt(V[k - 1][0] * V[k][0]) : V[0][0] ** 1.5 / sqrt(V[1][0]),
          hi = k < V.length - 1 ? sqrt(V[k + 1][0] * V[k][0]) : V[k][0] ** 1.5 / sqrt(V[k - 1][0]);
        if (cc + m >= q) return lo * (hi / lo) ** ((q - cc) / m);
        cc += m;
      }
      return V[V.length - 1][0];
    });
    wyn.push({
      i,
      u,
      uW,
      lB: p0.lB,
      mx,
      d2,
      typ: p0.typy,
      traf: Object.entries(p0.typy).sort((a, b) => b[1] - a[1])[0][0] === u.typ,
      trafK: Object.entries(p.typy).sort((a, b) => b[1] - a[1])[0][0] === u.typ,
      kat,
      Q,
      wl: wl(u),
      wQ: wl(u) >= Q[0] && wl(u) <= Q[2],
    });
  }
  fs.writeFileSync(`${__dirname}/../dane/cz-tarcza-${zest}-${od}.json`, JSON.stringify({ wyn, zdr }));
  console.log(od, wyn.length, zdr.length, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
}
