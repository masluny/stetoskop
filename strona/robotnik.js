/* Wątek obliczeniowy strony. Ten sam kod wnioskowania, który przeszedł testy w Node; dane prawdy z strona/dane (zestawy testowe). */
importScripts(
  '../silnik/parametry.js',
  '../silnik/powloka.js',
  '../silnik/obiekty.js',
  '../silnik/model.js',
  '../silnik/hipotezy.js',
  '../silnik/pomiar.js',
  '../silnik/otoczenie.js',
  '../silnik/wnioski.js',
  '../silnik/nastepny.js',
  '../silnik/tarcza.js',
  '../silnik/sluch.js',
  '../silnik/monitor.js',
  '../silnik/csv.js',
  '../silnik/nastran.js',
  '../silnik/ansys.js',
  '../silnik/calculix.js',
  '../silnik/cienkie.js',
  '../silnik/bryly.js',
  '../silnik/magnes.js',
  '../silnik/obcy.js',
  '../silnik/obcy-dane.js',
  '../silnik/tony.js',
  '../silnik/wczytaj.js',
  '../silnik/podglad.js',
  '../silnik/plaskownik.js',
  '../silnik/nagrania.js',
);
const { log, sqrt, abs, max, min, PI, floor, round } = Math,
  ST = {},
  KG = 0.02;
let WSP = null;
const plik = (f) =>
  fetch('dane/' + f + '.json').then((r) => {
    if (!r.ok) throw Error('Nie wczytano ' + f);
    return r.json();
  });
const wielk = (u) => u.a ?? u.d ?? u.q ?? abs(u.kat ?? u.A);

async function wczytaj(ob) {
  if (ST[ob]) return ST[ob];
  WSP = WSP || (await plik('wspolne'));
  const [T, D] = await Promise.all([plik('hip-' + ob), plik('przypadki-' + ob)]);
  if (ob === 'tarcza') {
    T.mu = T.mu.map((r) => r.map((v) => v / 1e8));
    T.mag.forEach((m) => (m.mu = m.mu.map((v) => v / 1e8)));
  } else {
    const mu = new Float32Array(T.H.length * T.n);
    T.mu.forEach((r, i) => r.forEach((v, k) => (mu[i * T.n + k] = v / 1e7)));
    T.mu = mu;
  }
  return (ST[ob] = { ob, T, D, n: T.n, BL: WSP.blad[ob], prog: WSP.progi[ob], PRZ: (WSP.przedzialy || {})[ob] || {} });
}
function model(S) {
  if (S.M) return S.M;
  const M = Pomiar.modele(S.ob);
  if (S.ob !== 'tarcza') {
    Pomiar.dostroj(M, S.T.f0, S.T.perm);
    S.wz = Pomiar.wezly(M, S.D.punkty);
  }
  return (S.M = M);
}

// drgania do animacji: przemieszczenia obserwowanych tonów w węzłach modelu
function drgania(S) {
  const M = model(S),
    m = M.m,
    ile = min(9, S.n),
    kol =
      S.ob === 'tarcza'
        ? S.T.grupy.map((g) => (g.im ?? g.i) + M.sk)
        : [...Array(M.nm).keys()]
            .slice(M.sk)
            .sort((a, b) => M.lam[a] - M.lam[b])
            .slice(0, ile),
    N = m.X.length,
    W = kol.map((k) => {
      const v = new Float32Array(N * 3);
      let mx = 0;
      for (let i = 0; i < N; i++)
        for (let c = 0; c < 3; c++) {
          v[i * 3 + c] = M.Phi[k][i * 6 + c];
          mx = max(mx, abs(v[i * 3 + c]));
        }
      for (let i = 0; i < v.length; i++) v[i] /= mx;
      return v;
    });
  const o = { W, f: kol.map((k) => M.f[k]) };
  if (S.ob === 'most') {
    const g = [];
    m.q.forEach((q, i) => {
      if (q === 'g') g.push([m.X[i][0], m.X[i][1], i]);
    });
    o.gx = m.gx;
    o.yt = m.yt;
    const im = new Map(g.map(([x, y, i]) => [round(x * 1e4) + '|' + round(y * 1e4), i]));
    o.idx = m.gx.map((x) => m.yt.map((y) => im.get(round(x * 1e4) + '|' + round(y * 1e4))));
  } else if (S.ob === 'tarcza') {
    o.nt = m.nt;
    o.m = m.m;
    o.prof = m.prof;
  } else {
    o.nx = m.nx;
    o.ns = m.ns;
  }
  return o;
}

// ───────── badanie ─────────
function badaj({ ob, nr, T, szum, ziarno }) {
  const S = ST[ob],
    c = nr == null ? S.D.przypadki[ziarno % S.D.przypadki.length] : S.D.przypadki.find((p) => p.nr === nr),
    st = nr == null ? 'zdrowy' : 'chory',
    p = Otoczenie.PAR[ob],
    sz0 = S.szum0 || (S.szum0 = p.szum),
    r = Pomiar.losowe(ziarno);
  p.szum = sz0 * szum;
  S.c = c;
  S.st = st;
  S.r = r;
  S.szum = szum;
  S.kroki = [];
  S.Tb = T;
  let sur, tem, res, sig;
  if (ob === 'tarcza') {
    const T0 = S.T,
      n = S.n,
      baz = Array.from({ length: n }, (_, i) => log(c.zdrowy.f[i] / T0.f0[i])),
      ref = Array.from({ length: p.ref }, () => {
        const s = Otoczenie.sesja(ob, r, {}, n);
        return { y: s.d.map((v, i) => v + baz[i]), T: s.T };
      }),
      TM = Tarcza.temperatura(ref, n),
      sr = TM.a;
    S.mierz = (pkt, stan, T1 = T) => {
      const f = pkt == null ? c[stan].f : Pomiar.zMasami(c[stan], S.D, [{ p: pkt, m: KG }], n),
        ses = Array.from({ length: p.nowe }, () => {
          const s = Otoczenie.sesja(ob, r, {}, n, { T: T1 });
          return { y: s.d.map((v, i) => v + log(f[i] / T0.f0[i])), T: s.T };
        });
      return {
        y: Float64Array.from(TM.popraw(ses)),
        w: TM.wsp(ses.reduce((s, q) => s + q.T, 0) / p.nowe, p.nowe),
        th: pkt == null ? null : S.D.punkty[pkt][0],
        p: pkt,
      };
    };
    S.baza = Tarcza.paszport(
      T0,
      sr,
      Tarcza.KATY.map((k) => S.mierz(k / 15, 'zdrowy', p.Tsr)),
    );
    S.par = {
      s: p.szum / sqrt(p.nowe),
      su: (abs(p.alfa) * p.czujnik * 1.1) / sqrt(p.nowe) + 1.5e-5,
      nref: p.ref / p.nowe,
      blad: S.BL,
    };
    S.pomiary = [S.mierz(null, st)];
    const y = S.pomiary[0].y,
      wid = T0.grupy.flatMap((g) => (g.d ? [g.i, g.i + 1] : [g.i]));
    S.wid = wid;
    res = wid.map((i) => y[i] - sr[i]);
    tem = wid.map((i) => TM.b[i] * (T - 20));
    sur = res.map((v, i) => v + tem[i]);
    sig = wid.map(() => S.par.s * 1.1 * sqrt(S.pomiary[0].w));
    S.post = Tarcza.posterior(T0, S.pomiary, S.baza, S.par);
  } else {
    const n = S.n,
      ref = Array.from({ length: p.ref }, (_, i) => {
        const s = Otoczenie.sesja(ob, r, WSP.srodowisko, n, { tydzien: i });
        return { y: s.d, T: s.T };
      }),
      R = Wnioski.odniesienie(ob, ref, p.szum),
      sk = Float64Array.from({ length: n }, (_, i) => log(c[st].f[i] / c.zdrowy.f[i])),
      ses = Array.from({ length: p.nowe }, () => {
        const s = Otoczenie.sesja(ob, r, WSP.srodowisko, n, { T });
        for (let i = 0; i < n; i++) s.d[i] += sk[i];
        return { y: s.d, T: s.T };
      });
    S.pom = Wnioski.przesuniecie(R, ses);
    S.poza = S.pom.poza > 1;
    const T0 = ob === 'most' ? 10 : 20,
      a = R.przewidz(T),
      b = R.przewidz(T0);
    res = [...S.pom.y];
    tem = res.map((_, i) => a[i] - b[i]);
    sur = res.map((v, i) => v + tem[i]);
    sig = res.map((_, i) => sqrt(S.pom.C[i * n + i]));
    S.post = Wnioski.posterior(ob, S.T, S.pom, S.BL);
    S.w = S.post.w;
    S.wid = res.map((_, i) => i);
  }
  p.szum = sz0;
  const f = S.wid.map((i) => c.zdrowy.f[i]);
  return {
    ...wynik(S),
    poza: !!S.poza,
    tony: S.wid.map((_, k) => ({ f: f[k], sur: sur[k], tem: tem[k], res: res[k], sig: sig[k] })),
  };
}
const pewnosc = (S) => {
  const lB = S.post.lB;
  return { lB, alarm: lB > S.prog, p: S.post.p };
};

// ───────── opis i malowanie ─────────
function przedzialy(v, q, kolo) {
  // najmniejszy zbiór komórek o masie q → lista przedziałów [od, do, masa]
  const n = v.length,
    s0 = v.reduce((a, b) => a + b, 0) || 1,
    O = Wnioski.obszar(
      v.map((x) => x / s0),
      q,
    ),
    R = [];
  let i0 = 0;
  if (kolo) while (i0 < n && O.has(i0)) i0++;
  if (i0 === n) return [[0, n - 1, 1]];
  for (let k = 0; k < n; k++) {
    const i = (i0 + k) % n;
    if (!O.has(i)) continue;
    const g = R[R.length - 1];
    if (g && (g[1] + 1) % n === i && (kolo || i > g[1])) {
      g[1] = i;
      g[2] += v[i] / s0;
    } else R.push([i, i, v[i] / s0]);
  }
  return R.sort((a, b) => b[2] - a[2]);
}
function kwantyle(H, w, typ, poziom = 0.9) {
  const m = new Map();
  H.forEach((h, i) => {
    if (h.typ === typ) {
      const k = wielk(h);
      m.set(k, (m.get(k) || 0) + w[i]);
    }
  });
  const V = [...m].sort((a, b) => a[0] - b[0]),
    s = V.reduce((a, b) => a + b[1], 0) || 1;
  return [(1 - poziom) / 2, 0.5, (1 + poziom) / 2].map((q) => {
    let c = 0;
    for (let i = 0; i < V.length; i++) {
      const p = V[i][1] / s,
        lo = i ? sqrt(V[i - 1][0] * V[i][0]) : V[0][0] ** 1.5 / sqrt(V[1][0]),
        hi = i < V.length - 1 ? sqrt(V[i + 1][0] * V[i][0]) : V[i][0] ** 1.5 / sqrt(V[i - 1][0]);
      if (c + p >= q) return lo * (hi / lo) ** ((q - c) / p);
      c += p;
    }
    return V[V.length - 1][0];
  });
}
const TW = 256,
  TH = 96;
function wynik(S) {
  const { ob, T } = S,
    H = T.H,
    P = S.post,
    w = ob === 'tarcza' ? P.wh : S.w,
    typy = {};
  H.forEach((h, i) => (typy[h.typ] = (typy[h.typ] || 0) + w[i]));
  const top = Object.entries(typy).sort((a, b) => b[1] - a[1])[0][0],
    Q = kwantyle(H, w, top, S.PRZ[top]?.wielkosc ?? 0.9),
    o = { ...pewnosc(S), typy, top, Q, kroki: S.kroki };
  const mapa = new Float32Array(TW * TH),
    dod = (x0, x1, y0, y1, v) => {
      for (let y = max(0, y0); y <= min(TH - 1, y1); y++)
        for (let x = max(0, x0); x <= min(TW - 1, x1); x++) mapa[y * TW + x] += v;
    };
  const filary = [0, 0];
  let zamek = 0,
    koniec = 0,
    calosc = 0;
  if (ob === 'lopatka') {
    // tekstura: x = wzdłuż pióra s, y = cięciwa ξ
    const L = Obiekty.P.lopatka,
      cs = (s) => L.c0 + (L.c1 - L.c0) * s,
      kr = [new Float64Array(45), new Float64Array(45)],
      ub = new Float64Array(18),
      xi = [0, 0];
    H.forEach((h, i) => {
      const v = w[i];
      if (v < 1e-6) return;
      if (h.typ === 'pekniecie') {
        kr[h.brzeg < 0 ? 0 : 1][round((h.s - 0.05) / 0.02)] += v;
        const d = (((2 * h.a) / cs(h.s)) * TH) / 2,
          y0 = h.brzeg < 0 ? 0 : floor(TH - d),
          y1 = h.brzeg < 0 ? floor(d) : TH - 1,
          x = round(h.s * TW);
        dod(x - 2, x + 2, y0, y1, v);
      } else if (h.typ === 'ubytek') {
        ub[round((h.s - 0.09) / (0.84 / 17))] += v;
        xi[0] += v * h.xi;
        xi[1] += v;
        const cx = h.s * TW,
          cy = ((h.xi + 1) / 2) * TH,
          rx = (h.R / L.H) * TW,
          ry = (h.R / cs(h.s)) * TH;
        for (let y = max(0, floor(cy - ry)); y <= min(TH - 1, cy + ry); y++)
          for (let x = max(0, floor(cx - rx)); x <= min(TW - 1, cx + rx); x++)
            if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) mapa[y * TW + x] += v;
      } else if (h.typ === 'luz') {
        zamek += v;
        dod(0, 9, h.strona > 0 ? TH / 2 : 0, h.strona < 0 ? TH / 2 : TH - 1, v);
      } else {
        koniec += v;
        dod(floor(h.s * TW) - 3, floor(h.s * TW) + 3, 0, TH - 1, v);
      }
    });
    if (top === 'pekniecie') {
      const b = kr[0].reduce((a, c) => a + c, 0) > kr[1].reduce((a, c) => a + c, 0) ? 0 : 1,
        z = kr[0].reduce((a, c) => a + c, 0) + kr[1].reduce((a, c) => a + c, 0);
      o.msc = {
        brzeg: b,
        pb: kr[b].reduce((a, c) => a + c, 0) / z,
        odc: przedzialy(kr[b], S.PRZ[top]?.miejsce ?? 0.9).map(([a, c, m]) => [
          (0.05 + 0.02 * a - 0.01) * 180,
          (0.05 + 0.02 * c + 0.01) * 180,
          m,
        ]),
      };
    }
    if (top === 'ubytek') {
      const st = 0.84 / 17;
      o.msc = {
        xi: xi[0] / xi[1],
        odc: przedzialy(ub, S.PRZ[top]?.miejsce ?? 0.9).map(([a, c, m]) => [
          (0.09 + st * (a - 0.5)) * 180,
          (0.09 + st * (c + 0.5)) * 180,
          m,
        ]),
      };
    }
  } else if (ob === 'tarcza') {
    // x = kąt, y = promień od dzwonu (0) do obrzeża (1)
    const g = Obiekty.P.tarcza,
      nt = Tarcza.NT,
      W = g.R1 - g.Rk;
    H.forEach((h, i) => {
      if (P.wh[i] < 1e-6) return;
      for (let t = 0; t < nt; t++) {
        const v = P.w[i * nt + t];
        if (v < 1e-7) continue;
        const cx = (t / nt) * TW;
        if (h.typ === 'pekniecie') {
          const y0 = floor(TH * (1 - h.a / W));
          for (let x = -2; x <= 2; x++)
            for (let y = max(0, y0); y < TH; y++) mapa[y * TW + ((round(cx) + x + TW) % TW)] += v;
        } else if (h.typ === 'ubytek') {
          const cy = ((h.r - g.Rk) / W) * TH,
            ry = (h.R / W) * TH,
            rx = (h.R / h.r / 2 / PI) * TW;
          for (let y = max(0, floor(cy - ry)); y <= min(TH - 1, cy + ry); y++)
            for (let x = floor(cx - rx); x <= cx + rx; x++)
              if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) mapa[y * TW + ((x + TW) % TW)] += v;
        } else for (let y = 0; y < TH; y++) mapa[y * TW + (round(cx) % TW)] += v * 0.6;
      }
    });
    if (top !== 'zwichrowanie') {
      const k = Tarcza.katTypu(T, P, top),
        mag = S.PRZ[top]?.magnesy,
        z = przedzialy(k, mag ? mag[max(0, min(2, S.pomiary.length - 2))] : 0.9, true);
      let sz = 0;
      z.forEach(([a, b]) => (sz += ((b - a + nt) % nt) + 1));
      o.msc = { kat: z.map(([a, b, m]) => [(a * 360) / nt, (b * 360) / nt, m]), wszedzie: sz > nt * 0.6 };
    }
    o.magnesy = S.pomiary.filter((q) => q.th != null).map((q) => q.th);
  } else {
    // x = wzdłuż mostu −2,7…60,7 m, y = w poprzek
    const X = (x) => ((x + 2.7) / 63.4) * TW,
      mx = new Float64Array(58);
    H.forEach((h, i) => {
      const v = w[i];
      if (v < 1e-6) return;
      const y0 = h.strona > 0 ? TH / 2 : 0,
        y1 = h.strona < 0 ? TH / 2 - 1 : TH - 1;
      if (h.typ === 'pekniecie') {
        mx[min(57, floor(h.x))] += v;
        dod(round(X(h.x)) - 2, round(X(h.x)) + 2, y0, y1, v);
      } else if (h.typ === 'ubytek') {
        mx[min(57, floor(h.x))] += v;
        dod(round(X(h.x - h.L / 2)), round(X(h.x + h.L / 2)), y0, y1, v);
      } else filary[h.filar] += v;
    });
    if (top !== 'luz') {
      const z = przedzialy(mx, S.PRZ[top]?.miejsce ?? 0.9);
      const zl = [];
      for (const [a, b, m] of z.sort((p, q) => p[0] - q[0])) {
        const q = zl[zl.length - 1];
        if (q && a - q[1] <= 2) {
          q[1] = b + 1;
          q[2] += m;
        } else zl.push([a, b + 1, m]);
      }
      o.msc = { odc: zl.sort((a, b) => b[2] - a[2]) };
    } else o.msc = { filary: filary.map((v) => v / (filary[0] + filary[1])) };
  }
  let mxv = max(1e-9, ...filary);
  for (const v of mapa) if (v > mxv) mxv = v;
  const kr = pewnosc(S).alarm ? 1 : 0.0;
  for (let i = 0; i < mapa.length; i++) mapa[i] = (mapa[i] / mxv) ** 0.6 * kr;
  o.mapa = mapa;
  o.filary = filary.map((v) => (v / mxv) ** 0.6 * kr);
  return o;
}

// ───────── następny pomiar ─────────
const kom = {
  most: (h) => (h.typ === 'luz' ? 'l' + h.filar : round(h.x / 2)),
  lopatka: (h) =>
    h.typ === 'pekniecie'
      ? 'p' + h.brzeg + round(h.s * 15)
      : h.typ === 'ubytek'
        ? 'u' + round(h.xi * 3) + '|' + round(h.s * 15)
        : h.typ,
};
function kandydaci({ ob }) {
  const S = ST[ob],
    r = Pomiar.losowe(5 + S.kroki.length);
  if (ob === 'tarcza') {
    const L = [...S.D.punkty.keys()].filter((j) => !S.pomiary.some((q) => q.p === j));
    return Tarcza.zysk(
      S.T,
      S.baza,
      S.par,
      S.post,
      L.map((j) => S.D.punkty[j][0]),
      r,
      30,
    )
      .map((q, i) => ({
        id: L[i],
        opis: `Magnes 20 g na obrzeżu pod kątem ${round((q.th * 180) / PI)}°`,
        bity: q.bity,
      }))
      .sort((a, b) => b.bity - a.bity)
      .slice(0, 3);
  }
  const M = model(S),
    hs = Nastepny.istotne(S.w, 130, 0.995);
  S.z = {};
  return Nastepny.KAND[ob]
    .map((k, i) => ({ k, i }))
    .filter((q) => !S.kroki.some((s) => s.id === q.i))
    .map(({ k, i }) => {
      const z = Nastepny.przewiduj(M, S.T, k, hs, S.wz);
      return {
        id: i,
        opis: k.opis,
        typ: k.typ,
        x: k.x,
        bity: Nastepny.zysk(S.T, S.w, hs, z, S.pom.C, S.BL, kom[ob], r, 50).bity,
      };
    })
    .sort((a, b) => b.bity - a.bity)
    .slice(0, 3);
}
function wykonaj({ ob, id }) {
  const S = ST[ob],
    c = S.c,
    n = S.n,
    r = S.r;
  let opis;
  if (ob === 'tarcza') {
    const p = Otoczenie.PAR.tarcza;
    p.szum = S.szum0 * S.szum;
    S.pomiary.push(S.mierz(id, S.st));
    p.szum = S.szum0;
    S.post = Tarcza.posterior(S.T, S.pomiary, S.baza, S.par);
    opis = `Magnes pod kątem ${round((S.D.punkty[id][0] * 180) / PI)}°`;
    S.kroki.push({ id, opis });
    return wynik(S);
  }
  const k = Nastepny.KAND[ob][id],
    M = model(S),
    hs = Nastepny.istotne(S.w, 700, 0.9999),
    z = Nastepny.przewiduj(M, S.T, k, hs, S.wz),
    y = new Float64Array(n),
    np = S.D.punkty.length;
  if (k.typ === 'masa') {
    const m = [{ p: k.p, m: k.kg }],
      a = Pomiar.zMasami(c[S.st], S.D, m, n),
      b = Pomiar.zMasami(c.zdrowy, S.D, m, n),
      L = Wnioski.chol(S.pom.C, n),
      g = Array.from({ length: n }, () => r.n());
    for (let q = 0; q < n; q++) {
      let s = 0;
      for (let j = 0; j <= q; j++) s += L[q * n + j] * g[j];
      y[q] = log(a[q] / b[q]) + s;
    }
  } else {
    const am = (st, i, p) => Pomiar.phi(c[st], i, p, 0, np, S.D.skl);
    for (let q = 0; q < n; q++)
      y[q] = z.ok[q]
        ? Nastepny.asym(am(S.st, q, k.p), am(S.st, q, k.q)) -
          Nastepny.asym(am('zdrowy', q, k.p), am('zdrowy', q, k.q)) +
          Nastepny.SZUM_KSZTALT * r.n()
        : 0;
  }
  S.w = Nastepny.aktualizuj(S.T, S.w, hs, z, y, S.pom.C, S.BL);
  S.kroki.push({ id, opis: k.opis, typ: k.typ, x: k.x });
  return wynik(S);
}

// ───────── najmniejsze słyszalne pęknięcie w każdym miejscu ─────────
function martwe({ ob }) {
  const S = ST[ob],
    T = S.T,
    n = S.n;
  if (ob === 'tarcza') {
    const s = Otoczenie.PAR.tarcza.szum / sqrt(3);
    let a = null;
    T.H.forEach((h, i) => {
      if (h.typ !== 'pekniecie' || a !== null) return;
      let q = 0;
      T.grupy.forEach((g, j) => {
        q += (T.mu[i][2 * j] ** 2 * (g.d ? 2 : 1) + (g.d ? T.mu[i][2 * j + 1] ** 2 : 0)) / s / s;
      });
      if (q > 25) a = h.a;
    });
    return { min: a, max: a, mapa: null };
  }
  const r = Pomiar.losowe(11),
    p = Otoczenie.PAR[ob],
    ref = Array.from({ length: p.ref }, (_, i) => {
      const s = Otoczenie.sesja(ob, r, WSP.srodowisko, n, { tydzien: i });
      return { y: s.d, T: s.T };
    }),
    R = Wnioski.odniesienie(ob, ref, p.szum),
    C = Wnioski.przesuniecie(
      R,
      Array.from({ length: p.nowe }, () => ({ y: new Float64Array(n), T: 15 })),
    ).C,
    L = Wnioski.chol(C, n),
    z = new Float64Array(n),
    e = S.BL.pekniecie,
    G = new Map();
  T.H.forEach((h, i) => {
    if (h.typ !== 'pekniecie') return;
    if (ob === 'most' && h.strona !== 0) return;
    const k = ob === 'most' ? h.x : h.brzeg + '|' + h.s,
      y = Float64Array.from({ length: n }, (_, q) => T.mu[i * n + q] * e.b);
    let d = 0;
    for (let a = 0; a < n; a++) {
      let s = y[a];
      for (let b = 0; b < a; b++) s -= L[a * n + b] * z[b];
      z[a] = s / L[a * n + a];
      d += z[a] * z[a];
    }
    if (!G.has(k)) G.set(k, []);
    G.get(k).push([h.a, d]);
  });
  const val = (L) => {
      L.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < L.length; i++)
        if (L[i][1] > 25) {
          if (!i) return L[0][0] * sqrt(25 / L[0][1]) ** 0.9;
          const [a0, d0] = L[i - 1],
            [a1, d1] = L[i];
          return a0 * (a1 / a0) ** (log(25 / d0) / log(d1 / d0));
        }
      return L[L.length - 1][0] * 1.5;
    },
    V = new Map([...G].map(([k, l]) => [k, val(l)])),
    all = [...V.values()],
    lo = min(...all),
    hi = max(...all),
    mapa = new Float32Array(TW * TH),
    sc = (v) => log(v / lo) / log(hi / lo);
  if (ob === 'lopatka') {
    const sG = Array.from({ length: 45 }, (_, i) => 0.05 + (0.88 * i) / 44),
      wart = [-1, 1].map((b) =>
        sG.map((s) => {
          let bk = null,
            bd = 9;
          for (const k of V.keys()) {
            const [kb, ks] = k.split('|').map(Number);
            if (kb === b && abs(ks - s) < bd) {
              bd = abs(ks - s);
              bk = k;
            }
          }
          return V.get(bk);
        }),
      );
    for (let x = 0; x < TW; x++) {
      const i = max(0, min(44, round((x / TW - 0.05) / 0.02)));
      for (let y = 0; y < TH; y++) {
        const u = y / (TH - 1),
          q = u < 0.5 ? sc(wart[0][i]) : sc(wart[1][i]),
          k = max(0, 1 - min(u, 1 - u) / 0.16);
        mapa[y * TW + x] = k > 0 ? q * 0.92 + 0.08 : 0;
      }
    }
  } else {
    const xs = [...V.keys()].sort((a, b) => a - b);
    for (let x = 0; x < TW; x++) {
      const m = (x / TW) * 63.4 - 2.7;
      if (m < 0 || m > 58) continue;
      let bk = xs[0];
      for (const k of xs) if (abs(k - m) < abs(bk - m)) bk = k;
      for (let y = 0; y < TH; y++) mapa[y * TW + x] = sc(V.get(bk)) * 0.92 + 0.08;
    }
  }
  return { min: lo, max: hi, mapa };
}
// ───────── monitoring ciągły: KW51 albo własne dane ─────────
let KW = null;
async function monitoring({ dane, zdroweDo }) {
  if (!dane) {
    if (!KW) {
      const d = await plik('kw51');
      KW = {
        start: d.start,
        zdroweDo: d.zdroweDo,
        t: d.T.map((_, i) => i),
        T: d.T.map((v) => (v === null ? null : v / 100)),
        F: d.F.map((f) => f.map((v) => (v === null ? null : v / 1e5))),
      };
    }
    return { ...Monitor.raport(KW, KW.zdroweDo), start: KW.start };
  }
  return Monitor.raport(dane, zdroweDo);
}
// po kolei: badanie nie może ruszyć, zanim skończy się wczytywanie obiektu
let kolejka = Promise.resolve();
// ───────── własny model ─────────
let WL = null;
// przykłady: nazwa → nazwy, pod którymi czytniki rozpoznają format
const PRZYKLADY = {
  korbowod: { pliki: ['korbowod.inp', 'korbowod.frd'] },
  kadlub: { pliki: ['kadlub.inp', 'kadlub.frd'], gramy: 10 },
};
async function wlasnyModel({ pliki, przyklad, plaskownik }, id) {
  let gramyPrzykladu = null;
  if (przyklad) {
    const jakie = PRZYKLADY[przyklad];
    gramyPrzykladu = jakie.gramy || null;
    const nazwy = ['model', 'drgania', 'tony'].map((k) => `${przyklad}-${k}.txt`);
    const B = await Promise.all(
      nazwy.map((n) =>
        fetch('dane/przyklad/' + n).then((r) => {
          if (!r.ok) throw Error('Nie wczytano przykładu.');
          return r.arrayBuffer();
        }),
      ),
    );
    pliki = jakie.pliki.map((nazwa, i) => ({ nazwa, bufor: B[i] }));
    przyklad = new TextDecoder().decode(B[2]);
  }
  WL = null;
  const w = plaskownik ? Plaskownik.zrob(plaskownik) : Wczytaj.pliki(pliki, null);
  const B = Bryly.przygotuj(w.model, w.drgania);
  const j = Wczytaj.jednostki(B);
  const opis = Wczytaj.opis(B, j);
  if (opis.blad) throw Error(opis.blad);
  // gęstość rysunku: ok. 9 podziałów na wymiar zastępczy części
  const G = Podglad.siatka(B, B.pole > 0 ? 0.035 * sqrt(B.pole) : 0.11 * Math.cbrt(B.V));
  WL = { B, j, G, opis, nr: id };
  const gramy = plaskownik || !przyklad ? null : gramyPrzykladu;
  const wymiary = [0, 1, 2].map((c) => {
    let a = Infinity,
      b = -Infinity;
    for (let i = c; i < w.model.X.length; i += 3) {
      a = min(a, w.model.X[i]);
      b = max(b, w.model.X[i]);
    }
    // blacha ma w pliku zerową grubość, a w rzeczywistości nie
    return max(b - a, ...(B.pole > 0 ? w.model.elementy.map((e) => e.h || 0) : [0]));
  });
  return {
    opis,
    pliki: w.pliki,
    wymiary: wymiary.map((v) => Wczytaj.dlug(v, j, 0)),
    G: { P: G.P, N: G.N, dol: G.dol },
    D: Podglad.drgania(B, G),
    csv: przyklad || null,
    gramy,
  };
}
const wlasnaTablica = (id, udzial = 1) => {
  if (!WL) throw Error('Najpierw wczytaj model.');
  if (!WL.tab) WL.tab = Obcy.hipotezy(WL.B, {}, (v) => postMessage({ id, postep: udzial * v }));
  return WL.tab;
};
// gdzie przykleić ciężarki na zdrowej części
function wlasnyPlan({ blad }, id) {
  const kg = Obcy.KILOGRAMY[(WL || {}).j?.dl];
  if (WL && !kg) throw Error('Nie znam jednostek tego modelu, więc nie dobiorę ciężarka.');
  const tab = wlasnaTablica(id, 0.5);
  const p = Magnes.plan(WL.B, tab, ObcyDane, Wnioski, Obcy, { kg, wM: WL.j.wM, blad }, (v) =>
    postMessage({ id, postep: 0.5 + 0.5 * v }),
  );
  const { G } = WL;
  return {
    gramy: p.gramy,
    punkty: p.punkty.map((q) => ({ wezel: q.nr, p: q.p, n: q.n, ekran: q.p.map((v, c) => (v - G.sr[c]) * G.s) })),
    bez: p.bez,
    z: p.z,
  };
}
// nagrania → tony.csv; dźwięk zdekodowała już strona
function wlasneNagrania({ sesje, gramy }, id) {
  if (!WL) throw Error('Najpierw wczytaj model.');
  const tony = WL.opis.tony.slice(0, 14);
  const S = sesje.map((s, i) => {
    const o = Nagrania.zNazwy(s.nazwa);
    const w = Nagrania.sesja(s.x, s.fs, tony);
    postMessage({ id, postep: (i + 1) / sesje.length });
    if (w.stuk < 3) throw Error(`${s.nazwa}: słychać tylko ${w.stuk} stuknięć. Nagraj 8–12, co ok. 2 sekundy.`);
    return { ...o, ...w };
  });
  let zMasa = null;
  if (S.some((s) => s.ciezarek)) {
    if (!(gramy > 0)) throw Error('W nazwach plików są ciężarki. Podaj ich masę w polu „Masa jednego”.');
    const tab = wlasnaTablica(id),
      nr = tony.map((_, i) => i),
      m = gramy / 1000 / Obcy.KILOGRAMY[WL.j.dl];
    zMasa = (w) => {
      const pkt = w.map((n) => Magnes.zNumeru(WL.B, tab, n));
      return Magnes.przygotuj(WL.B, tab.bud, tab, pkt, m, Magnes.USTAWIENIE / WL.j.wM, nr).f;
    };
  }
  return { ...Nagrania.tabela(S, tony, zMasa), stuk: S.map((s) => s.stuk) };
}
function wlasneBadanie({ csv, blad, zdroweDo, gramy }, id) {
  if (!WL) throw Error('Najpierw wczytaj model.');
  const P = Tony.wczytaj(csv, { blad, zdroweDo });
  const r = Obcy.zbadaj(WL.B, wlasnaTablica(id), P, ObcyDane, Wnioski, WL.j, { gramy });
  const { G, tab } = WL;
  if (r.masa) {
    r.H = Podglad.barwa(G, tab, r.masa, r.obszar);
    r.powierzchnia = r.obszar.length / tab.miejsca.length;
    r.plamy = r.plamy.map((s) => ({ ...s, ekran: s.p.map((v, c) => (v - G.sr[c]) * G.s) }));
    delete r.masa;
    delete r.obszar;
  }
  return r;
}

onmessage = (e) => {
  kolejka = kolejka.then(() => obsluz(e));
};
async function obsluz(e) {
  const { id, typ, dane } = e.data;
  try {
    let o;
    if (typ === 'wczytaj') {
      const S = await wczytaj(dane.ob);
      o = { f0: S.T.f0, przypadki: S.D.przypadki.map((p) => ({ nr: p.nr, u: p.u })), punkty: S.D.punkty };
    } else if (typ === 'drgania') o = drgania(ST[dane.ob]);
    else if (typ === 'badaj') o = badaj(dane);
    else if (typ === 'kandydaci') o = kandydaci(dane);
    else if (typ === 'wykonaj') o = wykonaj(dane);
    else if (typ === 'martwe') o = martwe(dane);
    else if (typ === 'monitoring') o = await monitoring(dane);
    else if (typ === 'wlasny-model') o = await wlasnyModel(dane, id);
    else if (typ === 'wlasne-badanie') o = wlasneBadanie(dane, id);
    else if (typ === 'wlasny-plan') o = wlasnyPlan(dane, id);
    else if (typ === 'wlasne-nagrania') o = wlasneNagrania(dane, id);
    else if (typ === 'sluch') {
      const r = Sluch.analizuj(dane.x, dane.fs);
      o = { ile: r.listy.length, seria: r.seria };
    } else if (typ === 'kubek') {
      const r = Pomiar.losowe(dane.ziarno);
      o = {
        a: Sluch.kubek(r, { ile: 9 }).x,
        b: Sluch.kubek(r, { ile: 9, masa: dane.masa, dT: 2, kat: 0.4 + r.u() }).x,
      };
    }
    postMessage({ id, o });
  } catch (err) {
    postMessage({ id, blad: String((err && err.stack) || err) });
  }
}
