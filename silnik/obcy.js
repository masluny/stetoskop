/* Szukanie uszkodzeń w części, której Stetoskop nie zna: wystarczy siatka i postacie drgań z obcego solwera.
   Bryły są tutaj, a pęknięcia w blachach i belkach w cienkie.js; model może mieć wszystkie trzy rodzaje naraz.

   Pęknięcie o polu A i długości czoła P otwiera się pod naprężeniem normalnym σ o objętość C·σ, gdzie
     C = 3,395 (1−ν²)/E · A²/P · 1,2          (Budiansky i O'Connell 1976; 1,2 to wpływ swobodnej powierzchni).
   Dla pęknięcia kołowego, przelotowego i krawędziowego daje to znane wzory ścisłe. Kształt pęknięcia wynika z samej bryły:
   półkole o promieniu a przycięte ściankami, więc pęknięcie w cienkiej ściance samo staje się przelotowe.
   Ubytek: mały wżer o objętości V, podatność z rozwiązania Eshelby'ego dla kuli, minus masa. */
const Obcy = (() => {
  const Br = typeof Bryly !== 'undefined' ? Bryly : require('./bryly.js');
  const Md = typeof Model !== 'undefined' ? Model : require('./model.js');
  const Ci = typeof Cienkie !== 'undefined' ? Cienkie : require('./cienkie.js');
  const Mg = typeof Magnes !== 'undefined' ? Magnes : require('./magnes.js');
  const { PI, sqrt, abs, min, max, hypot, log, exp, cos, sin } = Math;
  const KATY = 6; // ustawienia płaszczyzny pęknięcia w danym miejscu
  const PROMIENIE = 15; // promienie w półkolu
  const KROKI = 7; // punkty próbkowania na promieniu

  /* Miejsca na powierzchni: losowanie z odrzucaniem (odstępy ≥ d), zawsze to samo dla tego samego modelu */
  function miejsca(model, pow, ile = 600) {
    const X = model.X,
      nT = pow.tr.length / 3;
    const pole = new Float64Array(nT),
      nor = [];
    let S = 0;
    for (let t = 0; t < nT; t++) {
      const [A, B, C] = [0, 1, 2].map((i) => {
        const v = pow.tr[3 * t + i];
        return [X[3 * v], X[3 * v + 1], X[3 * v + 2]];
      });
      const n = Br.krzyz(Br.roz(B, A), Br.roz(C, A)),
        l = hypot(...n);
      pole[t] = l / 2;
      S += l / 2;
      nor.push(n.map((v) => v / (l || 1)));
    }
    const d = 0.8 * sqrt(S / ile);
    let z = 12345;
    const los = () => ((z = (Math.imul(z, 1103515245) + 12345) >>> 0), (z >>> 8) / 16777216);
    const kum = [];
    pole.reduce((s, v, i) => (kum[i] = s + v), 0);
    const kom = new Map();
    const kl = (p) => p.map((v) => Math.floor(v / d));
    const M = [];
    for (let i = 0; i < ile * 30; i++) {
      const u = los() * S;
      let a = 0,
        b = nT - 1;
      while (a < b) {
        const s = (a + b) >> 1;
        if (kum[s] < u) a = s + 1;
        else b = s;
      }
      let r1 = los(),
        r2 = los();
      if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
      const v = [0, 1, 2].map((q) => pow.tr[3 * a + q]);
      const p = [0, 1, 2].map(
        (c) => X[3 * v[0] + c] + r1 * (X[3 * v[1] + c] - X[3 * v[0] + c]) + r2 * (X[3 * v[2] + c] - X[3 * v[0] + c]),
      );
      const k = kl(p);
      let blisko = false;
      for (let x = -1; x < 2 && !blisko; x++)
        for (let y = -1; y < 2 && !blisko; y++)
          for (let w = -1; w < 2 && !blisko; w++)
            for (const q of kom.get([k[0] + x, k[1] + y, k[2] + w].join()) || [])
              if (
                hypot(q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]) < d &&
                q.n[0] * nor[a][0] + q.n[1] * nor[a][1] + q.n[2] * nor[a][2] > 0.3
              ) {
                blisko = true;
                break;
              }
      if (blisko) continue;
      const m = { p, n: nor[a], t: a };
      M.push(m);
      const s = k.join();
      if (!kom.has(s)) kom.set(s, []);
      kom.get(s).push(m);
    }
    return { M, odstep: d, S };
  }

  // sztywności i podatności sześcioskładowe
  function eshelby(E, nu) {
    const K = E / 3 / (1 - 2 * nu),
      G = E / 2 / (1 + nu);
    const Ak = (3 * (1 - nu)) / 2 / (1 - 2 * nu),
      Ag = (15 * (1 - nu)) / (7 - 5 * nu);
    const C = Array.from({ length: 6 }, () => Array(6).fill(0));
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) C[i][j] = Ak / K / 9 + (Ag / 2 / G) * ((i === j ? 1 : 0) - 1 / 3);
    for (let i = 3; i < 6; i++) C[i][i] = Ag / G;
    return C;
  }

  /* Miejsca i przepis na hipotezy w jednym z nich: budowa(B).wMiejscu(im) → [[opis, {dK, dM}], …].
     Osobno od tablicy, bo dobór magnesu wraca do wybranych miejsc i potrzebuje pełnych macierzy. */
  function budowa(B, opcje = {}) {
    if (!B.cienkie) return zBryl(B, opcje);
    const { model, nm } = B;
    const baza = { nm, lam: B.lam, m: { free: false }, sk: B.kontrola.sztywne };
    const C = []; // [miejsca, przepis]
    let L = 0,
      odstep = 0;
    if (B.Vb > 0) {
      const b = zBryl(B, opcje);
      C.push([b.miejsca.map((m) => ({ ...m, rodz: 'bryla', d: b.odstep })), b.wMiejscu]);
      L = b.L;
      odstep = b.odstep;
    }
    if (B.pole > 0) {
      const S = B.blacha || (B.blacha = Ci.siatka(model));
      const mj = miejsca(model, S, opcje.miejsc || 600);
      const Lp = sqrt(B.pole);
      // połowa długości szczeliny i promień ubytku: 1%…15% boku kwadratu o tym samym polu
      const am = Array.from({ length: 9 }, (_, i) => Lp * 0.01 * 15 ** (i / 8));
      const M = [...mj.M, ...Ci.miejscaBrzegu(S, mj.odstep)].map((m) => ({ ...m, rodz: 'blacha', d: mj.odstep }));
      C.push([M, (im, i) => Ci.wPowloce(B, S, Md, baza, M[i], im, am)]);
      L = max(L, Lp);
      odstep = max(odstep, mj.odstep);
    }
    const mb = Ci.miejscaBelek(B);
    if (mb.M.length) {
      const M = mb.M.map((m) => ({ ...m, rodz: 'belka' }));
      C.push([M, (im, i) => Ci.wBelce(B, Md, baza, M[i], im)]);
      L = L || mb.L;
      odstep = max(odstep, ...M.map((m) => m.d));
    }
    if (!C.length) throw Error('Model ma same pręty bez zginania. Nie ma w nim czego szukać.');
    const M = C.flatMap((c) => c[0]);
    const wMiejscu = (im) => {
      let i = im;
      for (const [m, f] of C) {
        if (i < m.length) return f(im, i).map(([h, R]) => [{ ...h, m: im }, R]);
        i -= m.length;
      }
    };
    return { baza, miejsca: M, odstep, L, wMiejscu };
  }
  function zBryl(B, opcje) {
    const { nm, model, E, nu } = B;
    const pow = B.pow || (B.pow = Br.powierzchnia(model));
    const mj = miejsca(model, pow, opcje.miejsc || 600);
    const L = Math.cbrt(B.Vb);
    const nA = opcje.rozmiarow || 9;
    const am = Array.from({ length: nA }, (_, i) => L * 0.02 * 15 ** (i / (nA - 1))); // 2% … 30% wymiaru zastępczego
    const aMax = am[nA - 1];
    const szukaj = Br.szukacz(model);
    const sztywne = B.kontrola.sztywne;
    const baza = { nm, lam: B.lam, m: { free: false }, sk: sztywne };
    const Pes = eshelby(E, nu);
    const sBuf = new Float64Array(6 * nm);
    // promienie próbkowania wspólne dla wszystkich rozmiarów: gęściej przy powierzchni
    const rr = Array.from({ length: KROKI }, (_, i) => aMax * ((i + 0.5) / KROKI) ** 1.7);
    const gr = Array.from({ length: KROKI + 1 }, (_, i) => aMax * (i / KROKI) ** 1.7);
    const stC = 3.395 * 1.2 * ((1 - nu * nu) / E);
    const wMiejscu = (im) => {
      const O = [];
      const m = mj.M[im],
        n = m.n;
      const pom = abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      let e1 = Br.krzyz(n, pom);
      const l1 = hypot(...e1);
      e1 = e1.map((v) => v / l1);
      const e2 = Br.krzyz(n, e1);
      // ubytek: średnie naprężenie i przesunięcie w połówce kuli, zbierane ze wszystkich promieni
      const ub = am.map(() => ({ V: 0, S: new Float64Array(6 * nm), u: new Float64Array(3 * nm) }));
      const uBuf = new Float64Array(3 * nm);
      for (let q = 0; q < KATY; q++) {
        const psi = (PI * q) / KATY;
        const t = [0, 1, 2].map((c) => cos(psi) * e1[c] + sin(psi) * e2[c]); // ślad pęknięcia na powierzchni
        const g = Br.krzyz(t, n); // normalna do pęknięcia
        const R = [];
        for (let j = 0; j < PROMIENIE; j++) {
          const th = (PI * (j + 0.5)) / PROMIENIE;
          const d = [0, 1, 2].map((c) => cos(th) * t[c] - sin(th) * n[c]);
          const pr = { d: aMax, s: [], u: [] };
          for (let i = 0; i < KROKI; i++) {
            const r = rr[i];
            const p = [0, 1, 2].map((c) => m.p[c] + r * d[c] - 1e-4 * L * n[c]);
            const w = szukaj(p);
            if (!w) {
              pr.d = i ? (rr[i - 1] + r) / 2 : 0; // tu kończy się materiał
              // dokładniej, gdzie: połowienie między ostatnim punktem w środku a pierwszym na zewnątrz
              let a = i ? rr[i - 1] : 0,
                b = r;
              for (let z = 0; z < 5; z++) {
                const s = (a + b) / 2;
                if (szukaj([0, 1, 2].map((c) => m.p[c] + s * d[c] - 1e-4 * L * n[c]))) a = s;
                else b = s;
              }
              pr.d = (a + b) / 2;
              break;
            }
            Br.wPunkcie(B, B.S, w, 6, sBuf);
            // siły na płaszczyźnie pęknięcia: normalna i dwie styczne
            const s = new Float64Array(3 * nm);
            for (let k = 0; k < nm; k++) {
              const [xx, yy, zz, xy, yz, zx] = [0, 1, 2, 3, 4, 5].map((c) => sBuf[c * nm + k]);
              const T = [
                xx * g[0] + xy * g[1] + zx * g[2],
                xy * g[0] + yy * g[1] + yz * g[2],
                zx * g[0] + yz * g[1] + zz * g[2],
              ];
              s[k] = T[0] * g[0] + T[1] * g[1] + T[2] * g[2];
              s[nm + k] = T[0] * t[0] + T[1] * t[1] + T[2] * t[2];
              s[2 * nm + k] = T[0] * n[0] + T[1] * n[1] + T[2] * n[2];
            }
            pr.s.push(s);
            Br.wPunkcie(B, B.U, w, 3, uBuf);
            const katB = PI / PROMIENIE / KATY; // udział promienia w półkuli (oś = normalna do powierzchni)
            am.forEach((a, ia) => {
              const r0 = gr[i],
                r1 = min(gr[i + 1], a);
              if (r1 <= r0) return;
              const dV = (katB * PI * abs(cos(th)) * (r1 ** 3 - r0 ** 3)) / 3;
              const z = ub[ia];
              z.V += dV;
              for (let k = 0; k < 6 * nm; k++) z.S[k] += dV * sBuf[k];
              for (let k = 0; k < 3 * nm; k++) z.u[k] += dV * uBuf[k];
            });
          }
          R.push(pr);
        }
        am.forEach((a) => {
          let A = 0,
            P = 0,
            W = 0;
          const S = [0, 1, 2].map(() => new Float64Array(nm));
          const dt = PI / PROMIENIE;
          for (const pr of R) {
            const kon = min(a, pr.d);
            A += (kon * kon * dt) / 2;
            if (pr.d >= a) P += a * dt;
            pr.s.forEach((s, i) => {
              const r0 = gr[i],
                r1 = min(gr[i + 1], kon);
              if (r1 <= r0) return;
              const rs = (r0 + r1) / 2;
              const w = ((dt * (r1 * r1 - r0 * r0)) / 2) * sqrt(max(0, 1 - (rs / a) ** 2));
              W += w;
              for (let c = 0; c < 3; c++) for (let k = 0; k < nm; k++) S[c][k] += w * s[c * nm + k];
            });
          }
          if (!(W > 0) || !(P > 0.12 * a)) return; // prawie całkiem przecięte: to już inny obiekt
          for (const v of S) for (let k = 0; k < nm; k++) v[k] /= W;
          const C = (stC * A * A) / P,
            Ct = (C * 2) / (2 - nu);
          O.push([
            { typ: 'pekniecie', m: im, g, a: sqrt((2 * A) / PI), pole: A },
            Md.szeregowo(baza, S, [
              [C, 0, 0],
              [0, Ct, 0],
              [0, 0, Ct],
            ]),
          ]);
        });
      }
      am.forEach((a, ia) => {
        const z = ub[ia];
        const V = (2 / 3) * PI * a ** 3;
        if (!(z.V > 0)) return;
        // przy krawędzi i w cienkiej ściance materiału jest mniej niż w pełnej półkuli
        const wyp = min(1, z.V / pelna(am[ia], gr, aMax));
        const v = V * wyp;
        const S = [0, 1, 2, 3, 4, 5].map((c) => z.S.slice(c * nm, (c + 1) * nm).map((q) => q / z.V));
        const R = Md.szeregowo(
          baza,
          S,
          Pes.map((r) => r.map((q) => q * v)),
        );
        for (let c = 0; c < 3; c++)
          for (let i = 0; i < nm; i++)
            for (let j = 0; j <= i; j++)
              R.dM[i * nm + j] -= (B.rho * v * z.u[c * nm + i] * z.u[c * nm + j]) / z.V / z.V;
        O.push([{ typ: 'ubytek', m: im, a, V: v }, R]);
      });
      return O;
    };
    return { baza, miejsca: mj.M, odstep: mj.odstep, rozmiary: am, L, wMiejscu };
  }

  /* baza modalna z Bryly.przygotuj → tablica hipotez.
     postep(ułamek) wywoływane co jakiś czas; opcje: ile miejsc, ile rozmiarów */
  function hipotezy(B, opcje = {}, postep = () => {}) {
    const bud = budowa(B, opcje),
      { baza } = bud,
      nm = B.nm,
      sztywne = baza.sk;
    const H = [],
      dK = [],
      poz = [];
    bud.miejsca.forEach((_, im) => {
      const ile0 = H.length;
      for (const [h, R] of bud.wMiejscu(im)) {
        H.push(h);
        dK.push(R);
      }
      poz.push([ile0, H.length]);
      if (im % 20 === 0) postep((0.6 * im) / bud.miejsca.length);
    });
    // miejsce uszkodzenia to miejsce jego środka: w blasze może nim być inny punkt niż ten, od którego zaczyna się szczelina
    for (const h of H) {
      if (!h.srodek) continue;
      const [x, y, z] = h.srodek;
      let bd = Infinity;
      bud.miejsca.forEach((q, i) => {
        if (q.rodz !== 'blacha') return;
        const d = (q.p[0] - x) ** 2 + (q.p[1] - y) ** 2 + (q.p[2] - z) ** 2;
        if (d < bd) [bd, h.mc] = [d, i];
      });
      delete h.srodek;
    }
    // przesunięcia tonów: pełne zagadnienie własne w bazie modalnej
    const obs = Array.from({ length: nm - sztywne }, (_, i) => i + sztywne);
    const n = obs.length;
    const mu = new Float32Array(H.length * n);
    H.forEach((_, h) => {
      const d = Md.widmo(baza, dK[h]);
      for (let i = 0; i < n; i++) mu[h * n + i] = 0.5 * log(max(1e-6, d[obs[i]] / B.lam[obs[i]]));
      dK[h] = null;
      if (h % 2000 === 0) postep(0.6 + (0.4 * h) / H.length);
    });
    return {
      H,
      mu,
      n,
      miejsca: bud.miejsca,
      odstep: bud.odstep,
      rozmiary: bud.rozmiary,
      obs,
      L: bud.L,
      zakres: poz,
      bud,
    };
  }
  const pelna = (a, gr, aMax) => {
    // ta sama kwadratura dla pełnej półkuli, żeby stosunek wypełnienia nie zależał od gęstości promieni
    let s = 0;
    for (let q = 0; q < KATY; q++)
      for (let j = 0; j < PROMIENIE; j++) {
        const th = (PI * (j + 0.5)) / PROMIENIE;
        s += (PI / PROMIENIE / KATY) * PI * abs(cos(th)) * (a ** 3 / 3);
      }
    return s;
  };

  /* Zmierzone tony zdrowej części ↔ mody modelu. Kolejność się nie zmienia, ale pomiar może pominąć ton,
     którego nie było słychać. Programowanie dynamiczne: najmniejsza suma kwadratów różnic log f po odjęciu wspólnej skali. */
  function dopasuj(fm, f0, sd = 0.02) {
    const n = f0.length,
      m = fm.length;
    if (n > m)
      throw Error(`Tonów w pomiarze jest ${n}, a model ma tylko ${m}. Policz w solwerze więcej postaci drgań.`);
    const licz = (sk) => {
      const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)),
        S = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
      for (let j = 0; j <= m; j++) D[0][j] = 4 * j;
      for (let i = 1; i <= n; i++)
        for (let j = i; j <= m; j++) {
          const a = D[i - 1][j - 1] + ((log(f0[i - 1] / fm[j - 1]) - sk) / sd) ** 2;
          const b = D[i][j - 1] + 4; // pominięty ton modelu: rzadkość, więc kosztuje
          D[i][j] = min(a, b);
          S[i][j] = a <= b ? 1 : 0;
        }
      let jb = n;
      for (let j = n; j <= m; j++) if (D[n][j] < D[n][jb]) jb = j;
      const p = Array(n);
      for (let i = n, j = jb; i > 0; j--) if (S[i][j]) p[--i] = j - 1;
      return [p, D[n][jb]];
    };
    let sk = 0,
      p,
      k;
    for (let it = 0; it < 6; it++) {
      [p, k] = licz(sk);
      const r = p.map((j, i) => log(f0[i] / fm[j])).sort((a, b) => a - b);
      sk = r[r.length >> 1];
    }
    const roznice = p.map((j, i) => log(f0[i] / fm[j]) - sk);
    // para tonów bliższych sobie niż rozjazd modelu z pomiarem: nie wiadomo, który jest który
    const niepewne = p.map((j, i) =>
      [j - 1, j + 1].some(
        (q) => q >= 0 && q < m && !p.includes(q) && abs(log(f0[i] / fm[q]) - sk) < abs(roznice[i]) + 0.004,
      ),
    );
    return { p, skala: sk, roznice, niepewne };
  }
  /* Tony modelu do porównania z pomiarem: z energii przy masie rozłożonej, a nie skupionej w węzłach.
     Masa skupiona (domyślna w Nastranie) zaniża wyższe tony o kilka procent i myliłaby ich kolejność. */
  const tonyModelu = (B, tab) => tab.obs.map((i) => (B.kontrola.skupiona ? B.kontrola.mody[i].fSpojna : B.f[i]));
  // tablica ograniczona do tonów, które zmierzono
  function wybierz(tab, p) {
    const n = p.length;
    const mu = new Float32Array(tab.H.length * n);
    for (let h = 0; h < tab.H.length; h++) for (let i = 0; i < n; i++) mu[h * n + i] = tab.mu[h * tab.n + p[i]];
    return { ...tab, mu, n };
  }

  // hipoteza „wszystkie tony przesunęły się tak samo”: temperatura, inny materiał, zmiana sztywności całej części
  function ogolna(n) {
    const H = [],
      M = [];
    for (const z of [-1, 1])
      for (let i = 0; i < 12; i++) {
        const v = z * 2e-4 * 100 ** (i / 11);
        H.push({ typ: 'ogolna', m: -1, v });
        for (let k = 0; k < n; k++) M.push(v);
      }
    return { H, mu: M };
  }

  /* Rozkład po hipotezach + streszczenie: rodzaj, plamy na powierzchni, wielkość.
     blad: błąd modelu z kalibracji { pekniecie: {b,tau,r1,r2}, ... , prog, miejsce, wielkosc } */
  function ocen(tab, pom, blad, W) {
    const og = ogolna(tab.n);
    const T = { n: tab.n, H: [...tab.H, ...og.H], mu: new Float32Array(tab.mu.length + og.mu.length) };
    T.mu.set(tab.mu);
    T.mu.set(og.mu, tab.mu.length);
    const p = W.posterior('obcy', T, pom, blad);
    return { ...p, T };
  }
  /* Które tony modelu zmierzono. Dwa sąsiednie tony bliższe sobie niż błąd wymiarów sztuki (np. skrętny i zginający
     w płaszczyźnie) mogą w prawdziwej części leżeć w odwrotnej kolejności. Sprawdzamy wtedy oba przypisania: liczy się
     i zgodność ze zdrową częścią, i to, czy przesunięcia dają się wytłumaczyć uszkodzeniem.
     fm: tony modelu, f0: zmierzone; pom: przesunięcia. Zwraca dopasowanie, tablicę i rozkład dla najlepszego przypisania */
  const BLISKO = 0.035, // tak blisko siebie leżą tony, które mogą się zamienić
    ROZJAZD = 0.012; // typowy błąd pojedynczego tonu modelu
  function przypisz(tab, fm, f0, pom, blad, W) {
    const d = dopasuj(fm, f0),
      n = d.p.length;
    const pary = [];
    for (let i = 0; i + 1 < n; i++) {
      const r = abs(log(fm[d.p[i + 1]] / fm[d.p[i]]));
      if (r < BLISKO) pary.push([r, i]);
    }
    pary.sort((a, b) => a[0] - b[0]);
    const uz = pary.slice(0, 3).map((q) => q[1]);
    const W2 = [];
    for (let m = 0; m < 1 << uz.length; m++) {
      const p = [...d.p];
      const zam = uz.filter((_, k) => (m >> k) & 1);
      if (zam.some((i) => zam.includes(i + 1))) continue; // zamiana zachodzących na siebie par to już inna kolejność
      for (const i of zam) [p[i], p[i + 1]] = [p[i + 1], p[i]];
      const kara = p.reduce((s, j, i) => s + ((log(f0[i] / fm[j]) - d.skala) / ROZJAZD) ** 2, 0) / 2;
      const t = { ...wybierz(tab, p), tony: p };
      W2.push({ p, zam, t, o: ocen(t, pom, blad, W), kara });
    }
    const k0 = min(...W2.map((q) => q.kara));
    const sumexp = (L) => {
      const m = max(...L);
      return m + log(L.reduce((s, v) => s + exp(v - m), 0));
    };
    W2.sort((a, b) => b.o.lB - b.kara - (a.o.lB - a.kara));
    const [a, b] = W2;
    // dowód na uszkodzenie: średnia po przypisaniach, a nie najlepsze z nich, żeby zamiany nie dokładały fałszywych alarmów
    const lB = sumexp(W2.map((q) => q.o.lB - (q.kara - k0))) - sumexp(W2.map((q) => -(q.kara - k0)));
    const wynik = { ...d, p: a.p, roznice: a.p.map((j, i) => log(f0[i] / fm[j]) - d.skala) };
    // zamienione tony są pewne tylko wtedy, gdy drugie przypisanie jest wyraźnie gorsze
    wynik.niepewne = d.niepewne.map((v, i) => v || (!!b && b.o.lB - b.kara > a.o.lB - a.kara - 3 && a.p[i] !== b.p[i]));
    return { d: wynik, t: a.t, o: { ...a.o, lB }, zamiany: a.zam };
  }
  // masa prawdopodobieństwa w miejscach dla danego rodzaju
  function wMiejscach(o, tab, typ) {
    const m = new Float64Array(tab.miejsca.length);
    o.T.H.forEach((h, i) => h.typ === typ && h.m >= 0 && (m[h.mc ?? h.m] += o.w[i]));
    const s = m.reduce((a, b) => a + b, 0) || 1;
    return m.map((v) => v / s);
  }
  // plamy: sąsiednie miejsca z obszaru o masie q, od najbardziej prawdopodobnej
  function plamy(masa, tab, q) {
    const O = [...masa.keys()].sort((a, b) => masa[b] - masa[a]);
    const Z = [];
    let s = 0;
    for (const i of O) {
      Z.push(i);
      s += masa[i];
      if (s >= q) break;
    }
    const wolne = new Set(Z),
      P = [];
    for (const i of Z) {
      if (!wolne.has(i)) continue;
      const pl = [],
        stos = [i];
      wolne.delete(i);
      while (stos.length) {
        const a = stos.pop();
        pl.push(a);
        for (const b of [...wolne]) {
          const [x, y] = [tab.miejsca[a].p, tab.miejsca[b].p];
          const d = 2.1 * (tab.miejsca[a].d ? max(tab.miejsca[a].d, tab.miejsca[b].d) : tab.odstep);
          if (hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < d) {
            wolne.delete(b);
            stos.push(b);
          }
        }
      }
      const m = pl.reduce((s2, k) => s2 + masa[k], 0);
      const naj = pl.reduce((a, b) => (masa[b] > masa[a] ? b : a));
      P.push({ masa: m, miejsca: pl, srodek: naj });
    }
    return { plamy: P.sort((a, b) => b.masa - a.masa), zbior: Z };
  }
  function kwantyle(o, typ, q) {
    const L = o.T.H.map((h, i) => (h.typ === typ ? [h.a, o.w[i]] : null))
      .filter(Boolean)
      .sort((a, b) => a[0] - b[0]);
    const s = L.reduce((a, b) => a + b[1], 0);
    return q.map((v) => {
      let c = 0;
      for (const [a, w] of L) if ((c += w) >= v * s) return a;
      return L[L.length - 1][0];
    });
  }
  // kwantyl 99,9% rozkładu χ² (Wilson–Hilferty)
  const chi2 = (n) => n * (1 - 2 / (9 * n) + 3.09 * sqrt(2 / (9 * n))) ** 3;
  const NAZWY = { pekniecie: 'pęknięcie', ubytek: 'ubytek materiału', ogolna: 'zmiana całej części' };

  const KILOGRAMY = { m: 1, mm: 1000, cala: 175.127 }; // ile kilogramów ma jednostka masy przy danej jednostce długości
  /* Pomiary z ciężarkami → nowe wagi hipotez. Zwraca null i dopisuje uwagę, jeśli pomiar do niczego nie pasuje */
  function zCiezarkami(B, tab, P, d, o, dane, W, j, gramy, uwagi) {
    const nazwa = (w) => (w.length > 1 ? 'węzłach ' : 'węźle ') + w.join(' i ');
    for (const b of P.bezPary || [])
      uwagi.push(
        b.brak === 'teraz'
          ? `Zdrową część zmierzono z ciężarkami w ${nazwa(b.wezly)}, a badanej nie. Bez tej pary pomiar się nie liczy.`
          : `Badaną część zmierzono z ciężarkami w ${nazwa(b.wezly)}, ale zdrowej nie. Bez tej pary pomiar się nie liczy.`,
      );
    if (!P.ciezarki || !P.ciezarki.length) return null;
    if (!(gramy > 0)) throw Error('W pomiarach są ciężarki. Podaj, ile gramów waży jeden.');
    const kg = KILOGRAMY[j.dl];
    if (!kg)
      throw Error(
        'Nie znam jednostek tego modelu, więc nie wiem, ile waży ciężarek w jednostkach pliku. Pomiń wiersze z ciężarkami.',
      );
    const m = gramy / 1000 / kg;
    const Qs = P.ciezarki.map((c) => {
      const Q = Mg.przygotuj(
        B,
        tab.bud,
        tab,
        c.wezly.map((w) => Mg.zNumeru(B, tab, w)),
        m,
        Mg.USTAWIENIE / j.wM,
        d.p,
      );
      // czy ciężarek na zdrowej części zadziałał tak, jak przewiduje model
      let a = 0,
        b = 0;
      c.f0.forEach((f, i) => {
        if (!(f > 0)) return;
        const pm = log(Q.f[d.p[i]]),
          zm = log(f / P.f0[i]);
        a += (pm - zm) ** 2;
        b += pm * pm;
      });
      if (sqrt(a) > 0.5 * sqrt(b) + 0.002)
        throw Error(
          `Ciężarki w ${nazwa(c.wezly)} zmieniły tony zdrowej części inaczej, niż przewiduje model. Sprawdź masę (${String(gramy).replace('.', ',')} g) i numery węzłów.`,
        );
      return Q;
    });
    const R = Mg.zakres(B, tab, o, Qs);
    const n = Mg.polacz(
      o,
      P,
      R,
      P.ciezarki.map((c, i) => ({ Q: Qs[i], y: c.y, C: c.C })),
      dane.blad,
      W,
    );
    if (n.chi > 1.5 * chi2(n.st)) {
      uwagi.push(
        'Pomiar z ciężarkami nie pasuje do żadnego uszkodzenia, więc go pominąłem. Najczęstsza przyczyna: ciężarek odpadł albo był przyklejony od nowa. Musi siedzieć od pomiaru zdrowej części.',
      );
      return null;
    }
    return { o: n, ile: P.ciezarki.length };
  }

  /* Pełne badanie: pomiar P (z tony.js) → co się stało, gdzie, jak duże.
     dane: { blad, przedzialy, prog } z kalibracji; W = Wnioski; j = jednostki (z wczytaj.js); gramy: masa jednego ciężarka */
  function zbadaj(B, tab, P, dane, W, j, { gramy = null } = {}) {
    if (P.bezZmiany) return { uszkodzony: false, opis: [P.opis], uwagi: P.uwagi };
    const wyb = przypisz(tab, tonyModelu(B, tab), P.f0, P, dane.blad, W);
    const { d, t } = wyb;
    const uwagi = [...P.uwagi];
    const roz = sqrt(d.roznice.reduce((s, v) => s + v * v, 0) / P.n);
    const zle = d.niepewne.map((v, i) => (v ? P.nazwy[i] : null)).filter(Boolean);
    if (zle.length)
      uwagi.push(
        `Nie jest pewne, którym tonom modelu odpowiadają: ${zle.join(', ')}. Model i część różnią się bardziej niż te tony między sobą.`,
      );
    if (roz > 0.04)
      throw Error(
        `Tony zdrowej części nie pasują do modelu (średnia różnica ${pr(roz, 1)}). Sprawdź, czy to ta sama część, tak samo podparta.`,
      );
    if (roz > 0.02) uwagi.push(`Model odbiega od zdrowej części o ${pr(roz, 1)}. Wynik będzie mniej pewny.`);
    let { o } = wyb;
    const uszkodzony = o.lB > dane.prog;
    const out = {
      uszkodzony,
      lnB: o.lB,
      tony: P.f0.map((f, i) => ({
        nazwa: P.nazwy[i],
        f0: f,
        zmiana: exp(P.y[i]) - 1,
        sd: sqrt(P.C[i * P.n + i]),
        model: d.p[i] + 1,
      })),
      uwagi,
      plamy: [],
    };
    const cm = (v) =>
      j.wM
        ? `${(v * j.wM * 1000).toFixed(1).replace('.', ',')} mm`
        : `${(+v.toPrecision(3)).toString().replace('.', ',')}`;
    out.opis = [P.opis];
    if (!uszkodzony) {
      const najm = max(...out.tony.map((q) => abs(q.zmiana)));
      out.opis.push(`Bez uszkodzenia: największa zmiana tonu ${pr(najm, 3)} mieści się w błędzie pomiaru.`);
      uwagi.forEach((u) => out.opis.push('Uwaga: ' + u));
      return out;
    }
    // ciężarki zawężają miejsce; o tym, czy część jest uszkodzona, decyduje zwykły pomiar
    const zwykly = o;
    const cz = zCiezarkami(B, tab, P, d, o, dane, W, j, gramy, uwagi);
    if (cz) o = cz.o;
    // czy w ogóle jakakolwiek hipoteza tłumaczy pomiar
    const h = o.w.reduce((a, v, i) => (v > o.w[a] ? i : a), 0);
    const e = dane.blad[o.T.H[h].bl || o.T.H[h].typ],
      n = P.n;
    const m = Array.from({ length: n }, (_, i) => e.b * o.T.mu[h * n + i]);
    const m2 = m.reduce((a, v) => a + v * v, 0) / n,
      q = m2 * e.r2 ** 2,
      r1 = e.r1 ** 2 + (e.r3 || 0) ** 2 * m2;
    const A = new Float64Array(n * n);
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++)
        A[a * n + b] = P.C[a * n + b] + e.tau ** 2 * m[a] * m[b] + (a === b ? r1 * m[a] ** 2 + q : 0);
    const z = new Float64Array(n);
    W.llg(
      W.chol(A, n),
      n,
      Float64Array.from(P.y, (v, i) => v - m[i]),
      z,
    );
    out.niepasuje = z.reduce((s, v) => s + v * v, 0) > chi2(n);
    out.rodzaje = Object.fromEntries(Object.entries(o.typy).map(([k, v]) => [k, v]));
    const naj = Object.keys(o.typy).reduce((a, b) => (o.typy[b] > o.typy[a] ? b : a));
    out.rodzaj = naj;
    out.opis.push(`Część się zmieniła. Najpewniej to ${NAZWY[naj]} (${pr(o.typy[naj], 0)}).`);
    if (out.niepasuje) {
      uwagi.push(
        'Żadne pojedyncze pęknięcie ani ubytek nie tłumaczy dobrze tych zmian. Możliwe: poluzowane mocowanie, kilka uszkodzeń naraz albo pomylony ton.',
      );
    }
    if (naj !== 'ogolna') {
      const masa = wMiejscach(o, t, naj);
      const top = o.T.H.reduce((a, q, i) => (q.typ === naj && (a < 0 || o.w[i] > o.w[a]) ? i : a), -1);
      const klucz = o.T.H[top].bl || naj, // rodzina: bryła, blacha (P) albo belka (B)
        rodz = klucz === naj ? 'bryla' : klucz.slice(-1) === 'P' ? 'blacha' : 'belka';
      const poz = dane.przedzialy[klucz];
      out.rodzina = rodz;
      const poziom = (k) => (k && poz.magnes ? poz.magnes[min(k, poz.magnes.length) - 1] : poz.miejsce);
      const pl = plamy(masa, t, poziom(cz ? cz.ile : 0));
      const czego = rodz === 'belka' ? 'długości prętów' : 'powierzchni';
      out.czego = czego;
      if (cz) {
        const przed = plamy(wMiejscach(zwykly, t, naj), t, poz.miejsce).zbior.length / t.miejsca.length;
        out.ciezarki = { ile: cz.ile, przed, po: pl.zbior.length / t.miejsca.length };
      }
      out.masa = Array.from(masa);
      out.obszar = pl.zbior;
      const X = B.model.X;
      out.plamy = pl.plamy.slice(0, 5).map((s) => {
        const p = t.miejsca[s.srodek].p;
        let b = 0,
          bd = Infinity;
        for (let i = 0; i < X.length / 3; i++) {
          const r = hypot(X[3 * i] - p[0], X[3 * i + 1] - p[1], X[3 * i + 2] - p[2]);
          if (r < bd) [b, bd] = [i, r];
        }
        return {
          p,
          n: t.miejsca[s.srodek].n,
          rodz: t.miejsca[s.srodek].rodz,
          masa: s.masa,
          wezel: B.model.nr[b],
          miejsc: s.miejsca.length,
        };
      });
      const [a0, s, c0] = kwantyle(o, naj, [(1 - poz.wielkosc) / 2, 0.5, (1 + poz.wielkosc) / 2]);
      /* Hipotezy mają wielkości co ok. 40%, więc prawda leżąca między dwiema sąsiednimi należy do obu. Tak samo liczyły
         przedział kalibracja i zamknięte testy (badania/ocena-obcy.js). */
      const [a, c] = [a0 / 1.2, c0 * 1.2];
      out.wielkosc = { od: a, srodek: s, doo: c };
      const poles = (r) => (PI * r * r) / 2,
        obj = (r) => (2 / 3) * PI * r ** 3;
      const zak = `${cm(a).replace(/ mm$/, '')}–${cm(c)}, najpewniej ${cm(s)}`;
      out.wielkoscOpis = {
        bryla: {
          pekniecie: `Jak półokrągłe pęknięcie o głębokości ${zak}.`,
          ubytek: `Ubytek jak połówka kuli o promieniu ${zak}.`,
        },
        blacha: {
          pekniecie: `Długość szczeliny na wylot: ${zak}.`,
          ubytek: `Jakby połowa grubości zniknęła na kole o promieniu ${zak}.`,
        },
        belka: { pekniecie: `Głębokość pęknięcia od boku pręta: ${zak}.` },
      }[rodz][naj];
      out.opis.push(out.wielkoscOpis);
      if (rodz === 'bryla') out.pole = naj === 'pekniecie' ? poles(s) : obj(s);
      out.opis.push(`Gdzie (współrzędne z pliku modelu):`);
      const suma = pl.plamy.reduce((x, y) => x + y.masa, 0);
      out.plamy
        .slice(0, 3)
        .forEach((s2, i) =>
          out.opis.push(
            `  ${i + 1}. x ${liczba(s2.p[0])}  y ${liczba(s2.p[1])}  z ${liczba(s2.p[2])}, węzeł ${s2.wezel}, szansa ${pr(s2.masa / suma, 0)}`,
          ),
        );
      if (pl.plamy.length > 3)
        out.opis.push(
          `  i jeszcze ${pl.plamy.length - 3} mniej prawdopodobnych miejsc. Do obejrzenia: ${pr(pl.zbior.length / t.miejsca.length, 1)} ${czego}.`,
        );
      else out.opis.push(`  Do obejrzenia: ${pr(pl.zbior.length / t.miejsca.length, 1)} ${czego}.`);
      if (out.ciezarki) out.opis.push(`  Bez ciężarków byłoby to ${pr(out.ciezarki.przed, 1)}.`);
      else if (pl.plamy.length > 1 && pl.plamy[0].masa / suma < 0.8 && !P.ciezarki?.length)
        uwagi.push(
          'Te miejsca brzmią prawie tak samo. Rozróżniłyby je ciężarki przyklejone, zanim część się uszkodziła. Zaplanuj je dla następnej sztuki, póki jest zdrowa.',
        );
    } else
      out.opis.push(
        'Wszystkie tony przesunęły się prawie tak samo. Zwykle to temperatura albo inny materiał, a nie pęknięcie.',
      );
    uwagi.forEach((u) => out.opis.push('Uwaga: ' + u));
    return out;
  }
  const pr = (v, k) =>
    (v > 0.995 && v < 1 && k === 0
      ? '>99'
      : v < 0.01 && v > 0 && k === 0
        ? '<1'
        : (100 * v).toFixed(k).replace('.', ',')) + '%';
  const liczba = (v) => String(+v.toPrecision(4)).replace('.', ',').replace('-', '−');
  return {
    KILOGRAMY,
    przypisz,
    zbadaj,
    miejsca,
    budowa,
    hipotezy,
    dopasuj,
    tonyModelu,
    wybierz,
    ocen,
    wMiejscach,
    plamy,
    kwantyle,
    eshelby,
  };
})();
if (typeof module !== 'undefined') module.exports = Obcy;
