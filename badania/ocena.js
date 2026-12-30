// Ocena na zestawie: node ocena.js <obiekt> <kalibracja|test> [ile zdrowych]. Wypisuje i zapisuje dane/wynik-<obiekt>-<zestaw>.json
const fs = require('fs'),
  P = require('../silnik/pomiar.js'),
  Ot = require('../silnik/otoczenie.js'),
  W = require('../silnik/wnioski.js'),
  { log, sqrt, abs, max, min, hypot } = Math;
const jest = require.main === module,
  czyt = (f) => JSON.parse(fs.readFileSync(`${__dirname}/../dane/${f}.json`)),
  S = czyt('srodowisko');
function tablica(ob) {
  const T = czyt('hip-' + ob);
  const mu = new Float32Array(T.H.length * T.n);
  T.mu.forEach((r, i) => r && r.forEach((v, k) => (mu[i * T.n + k] = v / 1e7)));
  return { ...T, mu };
}
// jeden eksperyment: kampania odniesienia na zdrowym + bieżące sesje na obiekcie o przesunięciu log f = skutek (null = zdrowy)
function eksperyment(ob, skutek, ziarno, nowe) {
  const r = P.losowe(ziarno),
    p = Ot.PAR[ob],
    n = P.OBS[ob],
    ref = Array.from({ length: p.ref }, (_, i) => {
      const s = Ot.sesja(ob, r, S, n, { tydzien: i });
      return { y: s.d, T: s.T };
    }),
    R = W.odniesienie(ob, ref, p.szum);
  const ses = Array.from({ length: nowe || p.nowe }, () => {
    const s = Ot.sesja(ob, r, S, n);
    if (skutek) for (let i = 0; i < n; i++) s.d[i] += skutek[i];
    return { y: s.d, T: s.T };
  });
  return { R, pom: W.przesuniecie(R, ses) };
}
// komórki miejsca i odległość od prawdy (z uwzględnieniem symetrii mostu)
const MIEJSCE = {
  lopatka: {
    wsp: (u) => {
      const P0 = { H: 180, c0: 72, c1: 58 },
        c = (s) => P0.c0 + (P0.c1 - P0.c0) * s;
      return u.typ === 'pekniecie'
        ? [((u.brzeg * c(u.s)) / 2) * (1 - 0 * u.a), u.s * P0.H]
        : u.typ === 'ubytek'
          ? [(u.xi * c(u.s)) / 2, u.s * P0.H]
          : null;
    },
    jedn: 'mm',
    maks: 180,
  },
  most: {
    wsp: (u) => (u.typ === 'luz' ? [u.filar ? 44 : 14, 0] : [u.x, 0]),
    jedn: 'm',
    maks: 58,
    sym: (u) => [58 - u[0], u[1]],
  },
};
const klucz = (u) =>
  u.typ === 'pekniecie'
    ? `p${u.brzeg ?? ''}|${(u.s ?? u.x).toFixed(3)}`
    : u.typ === 'ubytek'
      ? `u${u.xi?.toFixed(2) ?? ''}|${(u.s ?? u.x).toFixed(3)}`
      : u.typ === 'luz'
        ? 'l' + (u.filar ?? '')
        : 'w';
function wielkosc(u) {
  return u.a ?? u.d ?? u.q ?? abs(u.kat ?? u.A);
}
function kwantyl(H, w, typ, q) {
  const L = [];
  H.forEach((h, i) => {
    if (h.typ === typ) L.push([wielkosc(h), w[i]]);
  });
  const m = new Map();
  for (const [v, x] of L) {
    const k = +v.toPrecision(6);
    m.set(k, (m.get(k) || 0) + x);
  }
  const V = [...m.entries()].sort((a, b) => a[0] - b[0]),
    s = V.reduce((a, b) => a + b[1], 0);
  if (V.length < 2) return V[0]?.[0];
  // rozkład kawałkami stały w log(wielkość) między środkami oczek
  let c = 0;
  for (let i = 0; i < V.length; i++) {
    const p = V[i][1] / s,
      lo = i ? sqrt(V[i - 1][0] * V[i][0]) : V[0][0] * sqrt(V[0][0] / V[1][0]),
      hi = i < V.length - 1 ? sqrt(V[i + 1][0] * V[i][0]) : V[i][0] * sqrt(V[i][0] / V[i - 1][0]);
    if (c + p >= q) return lo * (hi / lo) ** ((q - c) / p);
    c += p;
  }
  return V[V.length - 1][0];
}
// pozycja prawdziwej wielkości v w podanym rozkładzie (0…1)
function dystrybuanta(H, w, typ, v) {
  const m = new Map();
  H.forEach((h, i) => {
    if (h.typ === typ) {
      const k = +wielkosc(h).toPrecision(6);
      m.set(k, (m.get(k) || 0) + w[i]);
    }
  });
  return dystr(
    [...m.entries()].sort((a, b) => a[0] - b[0]),
    v,
  );
}
function dystr(V, v) {
  const s = V.reduce((a, b) => a + b[1], 0) || 1;
  let c = 0;
  for (let i = 0; i < V.length; i++) {
    const p = V[i][1] / s,
      lo = i ? sqrt(V[i - 1][0] * V[i][0]) : V[0][0] * sqrt(V[0][0] / V[1][0]),
      hi = i < V.length - 1 ? sqrt(V[i + 1][0] * V[i][0]) : V[i][0] * sqrt(V[i][0] / V[i - 1][0]);
    if (v <= lo) return c;
    if (v < hi) return c + (p * log(v / lo)) / log(hi / lo);
    c += p;
  }
  return 1;
}
// ile masy trzeba zebrać (od najlepszych komórek), żeby objąć prawdziwą
function potrzebna(masa, klucz) {
  // masa komórek lepszych od prawdziwej: obszar o poziomie q zawiera prawdę dokładnie wtedy, gdy q jest większe
  let c = 0;
  for (const [k, v] of [...masa.entries()].sort((a, b) => b[1] - a[1])) {
    if (k === klucz) return c;
    c += v;
  }
  return 1;
}
const PRZ = fs.existsSync(`${__dirname}/../dane/przedzialy.json`) ? czyt('przedzialy') : {}; // poziomy z kalibracji konforemnej
const poziom = (ob, typ, co) => PRZ[ob]?.[typ]?.[co] ?? 0.9;
module.exports = { dystr, potrzebna, poziom, tablica, eksperyment, MIEJSCE, klucz, wielkosc, kwantyl, S, czyt };
if (jest) {
  const KS = +process.env.SZUM || 1;
  if (KS !== 1) for (const k in Ot.PAR) Ot.PAR[k].szum *= KS; // SZUM=10 node ocena.js ...: pomiar 10 razy gorszy
  const [ob, zest, nz = 1000] = process.argv.slice(2),
    BL = czyt('blad')[ob],
    T = tablica(ob),
    D = czyt(`${ob}-${zest}`),
    n = T.n,
    t0 = Date.now(),
    G = zest === 'test3' ? 23e6 : zest === 'kalibracja2' ? 29e6 : zest === 'test2' ? 17e6 : zest === 'test' ? 9e6 : 1e6,
    wyn = [],
    zdr = [];
  for (let i = 0; i < +nz; i++) {
    const { pom } = eksperyment(ob, null, G + 5e5 + i),
      p = W.posterior(ob, T, pom, BL);
    zdr.push({ lB: p.lB, d2: p.d2, mx: max(...pom.y.map((v, k) => abs(v) / sqrt(pom.C[k * n + k]))) });
  }
  D.przypadki.forEach((c, i) => {
    const sk = Float64Array.from({ length: n }, (_, k) => log(c.chory.f[k] / c.zdrowy.f[k])),
      { pom } = eksperyment(ob, sk, G + i),
      p = W.posterior(ob, T, pom, BL),
      M = MIEJSCE[ob];
    const kom = new Map(),
      rep = new Map();
    T.H.forEach((h, j) => {
      if (h.typ !== c.u.typ) return;
      const k = klucz(h);
      kom.set(k, (kom.get(k) || 0) + p.w[j]);
      if (!rep.has(k)) rep.set(k, h);
    });
    const s = [...kom.values()].reduce((a, b) => a + b, 0) || 1;
    for (const k of kom.keys()) kom.set(k, kom.get(k) / s);
    const obs = W.obszar(kom, poziom(ob, c.u.typ, 'miejsce')),
      top = [...kom.entries()].sort((a, b) => b[1] - a[1])[0][0],
      x = M.wsp(c.u);
    let cb = -1,
      ch = null;
    T.H.forEach((h, j) => {
      if (h.typ !== c.u.typ) return;
      let a = 0,
        b = 0,
        d = 0;
      for (let k = 0; k < n; k++) {
        const m = T.mu[j * n + k],
          y = pom.y[k];
        a += m * m;
        b += y * y;
        d += m * y;
      }
      const q = d / sqrt(a * b);
      if (q > cb) {
        cb = q;
        ch = h;
      }
    });
    const dyst = (h) => {
        const a = M.wsp(h);
        return hypot(a[0] - x[0], a[1] - x[1]);
      },
      bl = x ? dyst(rep.get(top)) : null;
    let blS = bl;
    if (x && M.sym) {
      const a = M.sym(M.wsp(rep.get(top)));
      blS = min(bl, hypot(a[0] - x[0], a[1] - x[1]));
    }
    // czy prawda w obszarze 90%: najbliższa komórka siatki
    let nk = null,
      nd = 1e9;
    if (x)
      for (const [k, h] of rep) {
        const d = dyst(h) + (c.u.brzeg && h.brzeg !== c.u.brzeg ? 1e3 : 0);
        if (d < nd) {
          nd = d;
          nk = k;
        }
      }
    const pw = poziom(ob, c.u.typ, 'wielkosc'),
      Q = [(1 - pw) / 2, 0.5, (1 + pw) / 2].map((q) => kwantyl(T.H, p.w, c.u.typ, q)),
      wl = wielkosc(c.u),
      sM = nk ? potrzebna(kom, nk) : null,
      uW = abs(2 * dystrybuanta(T.H, p.w, c.u.typ, wl) - 1),
      rms = sqrt(sk.reduce((a, b) => a + b * b, 0) / n);
    const bM = x
      ? (() => {
          const a = dyst(ch);
          if (!M.sym) return a;
          const q = M.sym(M.wsp(ch));
          return min(a, hypot(q[0] - x[0], q[1] - x[1]));
        })()
      : null;
    wyn.push({
      i,
      u: c.u,
      bM,
      sM,
      uW,
      lB: p.lB,
      d2: p.d2,
      mx: max(...pom.y.map((v, k) => abs(v) / sqrt(pom.C[k * n + k]))),
      typ: p.typy,
      traf: Object.entries(p.typy).sort((a, b) => b[1] - a[1])[0][0] === c.u.typ,
      bl,
      blS,
      w90: nk ? obs.has(nk) : null,
      udz: obs.size / kom.size,
      Q,
      wl,
      wQ: wl >= Q[0] && wl <= Q[2],
      rms,
    });
  });
  const med = (L) => {
      const a = [...L].sort((x, y) => x - y);
      return a.length ? a[a.length >> 1] : NaN;
    },
    sr = (L) => L.reduce((a, b) => a + b, 0) / L.length,
    kw = (L, q) => {
      const a = [...L].sort((x, y) => x - y);
      return a[Math.floor(q * (a.length - 1))];
    };
  const PF = `${__dirname}/../dane/progi.json`,
    PR = fs.existsSync(PF) ? JSON.parse(fs.readFileSync(PF)) : {};
  if (zest === 'kalibracja') {
    PR[ob] = +max(
      log(20),
      kw(
        zdr.map((z) => z.lB),
        0.99,
      ),
    ).toFixed(3);
    fs.writeFileSync(PF, JSON.stringify(PR));
  }
  const PROG = { prog: PR[ob] },
    wykr = wyn.filter((w) => w.lB > PROG.prog);
  console.log(
    `\n${ob} ${zest}: ${wyn.length} uszkodzonych, ${zdr.length} zdrowych, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
  );
  console.log(
    ` próg ln B > ${PROG.prog}, fałszywe alarmy:`,
    ((100 * zdr.filter((z) => z.lB > PROG.prog).length) / zdr.length).toFixed(2) + '%',
    '| 99% zdrowych lB <',
    kw(
      zdr.map((z) => z.lB),
      0.99,
    ).toFixed(2),
    '| d2: średnia',
    sr(zdr.map((z) => z.d2)).toFixed(1),
    'oczek.',
    n,
  );
  const pr2 = kw(
      zdr.map((z) => z.d2),
      0.99,
    ),
    prm = kw(
      zdr.map((z) => z.mx),
      0.99,
    ),
    prB = kw(
      zdr.map((z) => z.lB),
      0.99,
    );
  console.log(
    ' wykryte przy 1% fałszywych alarmów: Bayes',
    wyn.filter((w) => w.lB > prB).length,
    ' Mahalanobis',
    wyn.filter((w) => w.d2 > pr2).length,
    ' próg na |Δf|',
    wyn.filter((w) => w.mx > prm).length,
    'z',
    wyn.length,
  );
  for (const t of [...new Set(wyn.map((w) => w.u.typ))]) {
    const L = wykr.filter((w) => w.u.typ === t),
      A = wyn.filter((w) => w.u.typ === t),
      Z = L.filter((w) => w.w90 !== null);
    console.log(
      `  ${t}: wykryte ${L.length}/${A.length}, typ trafiony ${L.filter((w) => w.traf).length}/${L.length}` +
        (Z.length
          ? `, miejsce w obszarze 90%: ${Z.filter((w) => w.w90).length}/${Z.length}, błąd mediana ${med(Z.map((w) => w.bl)).toFixed(1)} (z symetrią ${med(Z.map((w) => w.blS)).toFixed(1)}) ${MIEJSCE[ob].jedn} [MDLAC ${med(Z.map((w) => w.bM)).toFixed(1)}], obszar ${(100 * med(Z.map((w) => w.udz))).toFixed(0)}% obiektu`
          : '') +
        `, wielkość w przedziale 90%: ${L.filter((w) => w.wQ).length}/${L.length}`,
    );
  }
  fs.writeFileSync(
    `${__dirname}/../dane/wynik-${ob}-${zest}${KS !== 1 ? '-szum' + KS : ''}.json`,
    JSON.stringify({ ob, zest, wyn, zdr, pr2, prm, prB, prog: PROG.prog }),
  );
}
