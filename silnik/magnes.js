/* Ciężarki na cudzym modelu: dodatkowy pomiar, który odróżnia miejsca brzmiące tak samo.

   Uszkodzenie w miejscu i w jego lustrzanym odbiciu przesuwa tony jednakowo, ale inaczej zmienia kształty drgań.
   Ciężarek m w punkcie p obniża ton i o ok. ½·m·|φ_i(p)|², więc słyszy właśnie kształt. Porównujemy tę samą część
   z tym samym ciężarkiem w tym samym punkcie, gdy była zdrowa i teraz: błąd modelu i samego ciężarka się wtedy skraca.

   Ciężarka nie wolno zdjąć i przykleić od nowa: przesunięcie o 0,3 mm zmienia tony ok. 5 razy bardziej niż uszkodzenie,
   którego szukamy. Dlatego klei się je raz, na zdrowej części, mierzy ją po każdym kolejnym i zostawia. Przy badaniu
   mierzy się część z ciężarkami, a potem zdejmuje je w odwrotnej kolejności: każdy zestaw jest wtedy dokładnie taki sam. */
const Magnes = (() => {
  const Br = typeof Bryly !== 'undefined' ? Bryly : require('./bryly.js');
  const Md = typeof Model !== 'undefined' ? Model : require('./model.js');
  const Ci = typeof Cienkie !== 'undefined' ? Cienkie : require('./cienkie.js');
  const { sqrt, abs, min, max, hypot, log, exp } = Math;
  const UDZIAL = 0.015; // masa ciężarka jako część masy badanego przedmiotu
  const USTAWIENIE = 0.01e-3; // [m] o ile przyklejony ciężarek może się z czasem przesunąć (klej, wosk)
  const GRAMY = [0.5, 1, 2, 3, 5, 10, 15, 20, 30, 50, 100, 150, 200, 300, 500, 1000];

  // masa do kupienia, najbliższa zalecanej; kgNaJedn: ile kilogramów ma jednostka masy z pliku
  const zalecana = (B, kgNaJedn) => {
    const g = UDZIAL * B.masa * kgNaJedn * 1000;
    return GRAMY.reduce((a, b) => (abs(log(b / g)) < abs(log(a / g)) ? b : a));
  };

  /* Punkt pomiarowy: węzeł na powierzchni razem z tym, jak postacie drgań zmieniają się wokół niego */
  function punkt(B, w, n) {
    const { nm, U, model } = B,
      X = model.X;
    const p = [X[3 * w], X[3 * w + 1], X[3 * w + 2]];
    let e1 = Br.krzyz(n, abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const l = hypot(...e1);
    e1 = e1.map((v) => v / l);
    const e2 = Br.krzyz(n, e1);
    // pochodne wzdłuż powierzchni: prosta dopasowana do kilkunastu najbliższych węzłów
    const S = [];
    for (let i = 0; i < X.length / 3; i++) {
      const d = [X[3 * i] - p[0], X[3 * i + 1] - p[1], X[3 * i + 2] - p[2]];
      if (abs(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) > 0.35 * hypot(...d)) continue;
      S.push([hypot(...d), i, d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]]);
    }
    S.sort((a, b) => a[0] - b[0]);
    const L = S.slice(0, 14);
    let a = 0,
      b = 0,
      c = 0;
    for (const [, , x, y] of L) ((a += x * x), (b += x * y), (c += y * y));
    const det = a * c - b * b;
    const G = [new Float64Array(3 * nm), new Float64Array(3 * nm)];
    if (det > 1e-9 * a * c)
      for (const [, i, x, y] of L) {
        const u = (c * x - b * y) / det,
          v = (a * y - b * x) / det;
        for (let k = 0; k < 3 * nm; k++) {
          const q = U[i * 3 * nm + k] - U[w * 3 * nm + k];
          G[0][k] += u * q;
          G[1][k] += v * q;
        }
      }
    return { p, n, w, nr: model.nr[w], u: U.slice(w * 3 * nm, (w + 1) * 3 * nm), G };
  }

  // czy punkt x leży nie dalej niż tol od któregoś trójkąta
  function blisko(X, tr, x, tol) {
    const sk = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let t = 0; t < tr.length; t += 3) {
      const w = [0, 1, 2].map((i) => 3 * tr[t + i]);
      let poza = false;
      for (let c = 0; c < 3 && !poza; c++) {
        const [a, b, d] = w.map((i) => X[i + c]);
        poza = x[c] < min(a, b, d) - tol || x[c] > max(a, b, d) + tol;
      }
      if (poza) continue;
      const P = w.map((i) => [X[i] - x[0], X[i + 1] - x[1], X[i + 2] - x[2]]);
      // rzut na płaszczyznę, a gdy wypada poza trójkątem, najbliższy bok
      const e = [Br.roz(P[1], P[0]), Br.roz(P[2], P[1]), Br.roz(P[0], P[2])],
        n = Br.krzyz(e[0], e[1]),
        l = hypot(...n) || 1;
      if (e.every((k, i) => sk(Br.krzyz(k, n), P[i]) >= 0)) {
        if (abs(sk(P[0], n)) / l <= tol) return true;
        continue;
      }
      for (let i = 0; i < 3; i++) {
        const s = max(0, min(1, -sk(P[i], e[i]) / (sk(e[i], e[i]) || 1)));
        if (hypot(P[i][0] + s * e[i][0], P[i][1] + s * e[i][1], P[i][2] + s * e[i][2]) <= tol) return true;
      }
    }
    return false;
  }
  // promień ciężarka: stalowy walec o wysokości równej promieniowi, w jednostkach modelu
  const promien = (kg, wM) => (kg / 7600 / Math.PI) ** (1 / 3) / wM;
  /* Węzły, do których da się coś przykleić, równo rozłożone po powierzchni (kolejno najdalszy od wybranych).
     r: promień ciężarka; musi się zmieścić cały, więc odpadają miejsca tuż przy krawędzi */
  function kandydaci(B, tab, r = 0, ile = 36) {
    const X = B.model.X,
      M = tab.miejsca;
    const skory = [B.Vb > 0 && (B.pow || (B.pow = Br.powierzchnia(B.model))), B.blacha].filter(Boolean);
    const przy = (x, tol) => skory.some((s) => blisko(X, s.tr, x, tol));
    const miesci = (p, n) => {
      if (!r || !skory.length) return true;
      let e1 = Br.krzyz(n, abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const l = hypot(...e1);
      e1 = e1.map((v) => v / l);
      const e2 = Br.krzyz(n, e1);
      for (let q = 0; q < 8; q++) {
        const [a, b] = [r * Math.cos((q * Math.PI) / 4), r * Math.sin((q * Math.PI) / 4)];
        const x = [0, 1, 2].map((c) => p[c] + a * e1[c] + b * e2[c]);
        if (!przy(x, 0.3 * r)) return false; // denko wystaje poza krawędź
      }
      return true;
    };
    const d = new Float64Array(M.length).fill(Infinity),
      O = [];
    let i = M.reduce((a, m, k) => (m.p[0] < M[a].p[0] ? k : a), 0);
    const naro = narozniki(B);
    for (let k = 0; k < min(6 * ile, M.length) && O.length < ile; k++) {
      const m = M[i];
      let w = -1,
        bd = Infinity;
      for (const v of naro) {
        const l = hypot(X[3 * v] - m.p[0], X[3 * v + 1] - m.p[1], X[3 * v + 2] - m.p[2]);
        if (l < bd) [w, bd] = [v, l];
      }
      if (!O.some((q) => q.w === w) && miesci([X[3 * w], X[3 * w + 1], X[3 * w + 2]], m.n)) O.push(punkt(B, w, m.n));
      for (let j = 0; j < M.length; j++)
        d[j] = min(d[j], hypot(M[j].p[0] - m.p[0], M[j].p[1] - m.p[1], M[j].p[2] - m.p[2]));
      i = d.reduce((a, v, j) => (v > d[a] ? j : a), 0);
    }
    return O;
  }
  function narozniki(B) {
    if (B._naro) return B._naro;
    const S = new Set(),
      kr = new Set();
    for (const el of B.model.elementy) {
      const cienki = Ci.belka(el.typ) || Ci.powloka(el.typ);
      const nn = Ci.belka(el.typ) ? 2 : Ci.powloka(el.typ) ? Ci.OPIS[el.typ].nn : Br.typ(el.typ).nn;
      for (let i = 0; i < nn; i++) (cienki ? S : kr).add(el.w[i]);
    }
    if (kr.size) for (const v of (B.pow || (B.pow = Br.powierzchnia(B.model))).tr) if (kr.has(v)) S.add(v);
    return (B._naro = Int32Array.from(S));
  }
  // punkt podany przez użytkownika numerem węzła
  function zNumeru(B, tab, nr) {
    const w = B.model.nr.indexOf(nr);
    if (w < 0) throw Error(`Punkt z magnesem: w modelu nie ma węzła ${nr}.`);
    const X = B.model.X,
      p = [X[3 * w], X[3 * w + 1], X[3 * w + 2]];
    const m = tab.miejsca.reduce((a, b) =>
      hypot(b.p[0] - p[0], b.p[1] - p[1], b.p[2] - p[2]) < hypot(a.p[0] - p[0], a.p[1] - p[1], a.p[2] - p[2]) ? b : a,
    );
    if (!narozniki(B).includes(w))
      throw Error(`Punkt z magnesem: węzeł ${nr} leży wewnątrz części albo na środku krawędzi elementu.`);
    return punkt(B, w, m.n);
  }

  const macierz = (nm) => ({ dK: new Float64Array(nm * nm), dM: new Float64Array(nm * nm) });
  function dodajMase(R, nm, U, m) {
    for (const u of U)
      for (let c = 0; c < 3; c++)
        for (let i = 0; i < nm; i++) {
          const v = m * u[c * nm + i];
          for (let j = 0; j <= i; j++) R.dM[i * nm + j] += v * u[c * nm + j];
        }
    return R;
  }
  const kopia = (R) => ({ dK: Float64Array.from(R.dK), dM: Float64Array.from(R.dM) });
  // wartości własne części (zdrowej, gdy R=null) z ciężarkami m w przemieszczeniach U
  const zMasa = (bud, R, nm, U, m) => Md.widmo(bud.baza, dodajMase(R ? kopia(R) : macierz(nm), nm, U, m));

  // pełne macierze wybranych hipotez, miejsce po miejscu
  function macierze(bud, tab, hs, naRaz) {
    const W = new Map();
    hs.forEach((h, a) => {
      const im = tab.H[h] ? tab.H[h].m : -1;
      if (!W.has(im)) W.set(im, []);
      W.get(im).push([h, a]);
    });
    for (const [im, L] of W) {
      const O = im < 0 ? null : bud.wMiejscu(im);
      for (const [h, a] of L) naRaz(a, O ? O[h - tab.zakres[im][0]][1] : null, h);
    }
  }

  /* Zestaw ciężarków (jeden albo kilka naraz): tony zdrowej części i kowariancja od pełzania kleju.
     tony: numery tonów modelu, które zmierzono (z dopasowania) */
  function przygotuj(B, bud, tab, pkty, m, ustaw, tony) {
    const nm = B.nm,
      n = tony.length;
    const u = pkty.map((p) => p.u),
      w0 = zMasa(bud, null, nm, u, m);
    const P = new Float64Array(n * n);
    pkty.forEach((p, i0) => {
      for (const G of p.G) {
        const [a, b] = [1, -1].map((z) =>
          zMasa(
            bud,
            null,
            nm,
            u.map((v, i) => (i === i0 ? v.map((q, k) => q + z * ustaw * G[k]) : v)),
            m,
          ),
        );
        const g = tony.map((t) => 0.25 * log(a[tab.obs[t]] / b[tab.obs[t]]));
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P[i * n + j] += g[i] * g[j];
      }
    });
    return { pkty, u, m, w0, P, tony, f: tab.obs.map((o) => sqrt(w0[o] / B.lam[o])) };
  }
  /* zmiana tonów z ciężarkiem w każdym z punktów Qs dla wielu hipotez: [punkt][a*n + i].
     Najdroższe jest odtworzenie macierzy w miejscu, więc wszystkie punkty liczymy w jednym przejściu.
     Hipoteza „ogolna” przesuwa wszystkie tony jednakowo */
  function przewidz(B, bud, tab, Qs, hs, wspolna = () => 0) {
    const n = Qs[0].tony.length,
      nm = B.nm,
      O = Qs.map(() => new Float64Array(hs.length * n));
    macierze(bud, tab, hs, (a, R, h) =>
      Qs.forEach((Q, q) => {
        if (!R) return void O[q].fill(wspolna(h), a * n, a * n + n);
        const w = zMasa(bud, R, nm, Q.u, Q.m);
        for (let i = 0; i < n; i++)
          O[q][a * n + i] = 0.5 * log(max(1e-6, w[tab.obs[Q.tony[i]]] / Q.w0[tab.obs[Q.tony[i]]]));
      }),
    );
    return O;
  }
  // hipotezy, które po zwykłym pomiarze jeszcze się liczą, z przewidywaniami dla punktów z ciężarkiem
  /* Pary tonów bliższych sobie niż 3,5%: uszkodzenie i ciężarek potrafią je zbliżyć i pomieszać, a to zależy od dokładnego
     odstępu, którego model nie zna. Zmianie wpływu ciężarka na takie tony ufamy tylko z grubsza. */
  const bliskie = (B, tab, Q) => {
    const L = [],
      { tony } = Q;
    // blisko siebie mogą być dopiero z ciężarkiem, bo każdy ton spada o co innego
    const blisko = (lam, i, j) => abs(0.5 * log(lam[tab.obs[tony[i]]] / lam[tab.obs[tony[j]]])) < 0.035;
    for (let i = 0; i < tony.length; i++)
      for (let j = i + 1; j < tony.length; j++) if (blisko(B.lam, i, j) || blisko(Q.w0, i, j)) L.push([i, j]);
    return L;
  };
  const MIESZANIE = 0.3; // część różnicy przesunięć obu tonów, o którą może się pomylić przewidywanie
  const zakres = (B, tab, o, Qs, lim = 2500) => {
    const hs = istotne(o.w, lim, 0.9995);
    return { hs, Qs, pary: Qs.map((Q) => bliskie(B, tab, Q)), mu: przewidz(B, tab.bud, tab, Qs, hs, (h) => o.T.H[h].v) };
  };

  /* Łączna wiarygodność: pomiar bez ciężarka i z ciężarkiem w kilku punktach.
     o: wynik Obcy.ocen (wagi po zwykłym pomiarze); R: wynik zakres(); Z: [{Q, y, C}], Q z listy R.Qs; blad: błąd modelu.
     Zwraca nowe wagi. Hipotezy, które zwykły pomiar już wykluczył, zostają przy zerze. */
  function polacz(o, pom, R, Z, blad, Wn) {
    const { hs } = R,
      n = pom.n,
      N = n * (Z.length + 1);
    const mu = Z.map((z) => R.mu[R.Qs.indexOf(z.Q)]);
    const A = new Float64Array(N * N),
      r = new Float64Array(N),
      z = new Float64Array(N),
      m = new Float64Array(N),
      D = new Float64Array(N),
      mie = new Float64Array(N);
    const y = new Float64Array(N);
    y.set(pom.y);
    Z.forEach((q, k) => y.set(q.y, (k + 1) * n));
    const wiarygodnosc = (h, a) => {
      const H = o.T.H[h],
        e = blad[H.bl || H.typ],
        g = blad['magnes' + rodz(H)];
      let q = 0;
      for (let i = 0; i < n; i++) {
        m[i] = e.b * o.T.mu[h * n + i];
        q += m[i] ** 2;
        for (let k = 0; k < Z.length; k++) {
          D[(k + 1) * n + i] = g.b * (mu[k][a * n + i] - o.T.mu[h * n + i]);
          m[(k + 1) * n + i] = m[i] + D[(k + 1) * n + i];
        }
      }
      const r1 = e.r1 ** 2 + ((e.r3 || 0) ** 2 * q) / n;
      q = (q / n) * e.r2 ** 2;
      const d2 = [0, ...Z.map((_, k) => sr2(D, (k + 1) * n, n))];
      const wz = g.w1 ** 2 + r1 - e.r1 ** 2; // po dużym uszkodzeniu blachy zmianie wpływu ciężarka też nie można ufać
      mie.fill(0);
      Z.forEach((q2, k) => {
        for (const [i, j] of R.pary[R.Qs.indexOf(q2.Q)]) {
          const v = (MIESZANIE * (m[i] - m[j])) ** 2;
          mie[(k + 1) * n + i] += v;
          mie[(k + 1) * n + j] += v;
        }
      });
      for (let i = 0; i < N; i++) {
        const bi = (i / n) | 0,
          ti = i % n;
        r[i] = y[i] - m[i];
        for (let j = 0; j <= i; j++) {
          const bj = (j / n) | 0,
            tj = j % n;
          // błąd zwykłej zmiany tonu jest ten sam z ciężarkiem i bez; zmiana wpływu ciężarka ma swój
          let v = e.tau ** 2 * m[ti] * m[tj] + g.tau ** 2 * D[i] * D[j];
          if (ti === tj) v += r1 * m[ti] ** 2 + q;
          if (bi === bj) {
            v += bi ? Z[bi - 1].C[ti * n + tj] + Z[bi - 1].Q.P[ti * n + tj] : pom.C[ti * n + tj];
            if (i === j && bi) v += wz * D[i] ** 2 + g.w2 ** 2 * d2[bi] + mie[i];
          }
          A[i * N + j] = v;
        }
      }
      // waga po zwykłym pomiarze już zawiera wiarygodność pierwszego bloku i liczbę hipotez: podmieniamy ją na łączną
      const L1 = Wn.llg(Wn.chol(blok(A, N, n), n), n, r, z);
      return Wn.llg(Wn.chol(A, N), N, r, z) - L1 + log(o.w[h] + 1e-300);
    };
    const ll = hs.map(wiarygodnosc);
    const mx = ll.reduce((a, b) => max(a, b), -Infinity),
      w = new Float64Array(o.w.length);
    // reszty najlepszej hipotezy w pomiarach z ciężarkiem, już po uwzględnieniu zwykłego pomiaru: χ² o N−n stopniach
    const chi = (() => {
      wiarygodnosc(hs[ll.indexOf(mx)], ll.indexOf(mx));
      let s = 0;
      for (let i = n; i < N; i++) s += z[i] * z[i];
      return s;
    })();
    let s = 0;
    hs.forEach((h, a) => (s += w[h] = exp(ll[a] - mx)));
    hs.forEach((h) => (w[h] /= s));
    const typy = {};
    o.T.H.forEach((h, i) => (typy[h.typ] = (typy[h.typ] || 0) + w[i]));
    return { ...o, w, typy, chi, st: N - n };
  }
  const gdzie = (tab, H) => tab.miejsca[H.mc ?? H.m].p; // środek uszkodzenia
  const rodz = (H) => (H.bl ? H.bl.slice(-1) : ''); // przyrostek rodziny: P blacha, B belka
  const sr2 = (v, od, n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += v[od + i] ** 2;
    return s / n;
  };
  const blok = (A, N, n) => {
    const B = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) B[i * n + j] = A[i * N + j];
    return B;
  };
  function istotne(w, lim, q) {
    const o = [...w.keys()].filter((i) => w[i] > 1e-9).sort((a, b) => w[b] - w[a]);
    const R = [];
    let s = 0;
    for (const h of o) {
      R.push(h);
      s += w[h];
      if (s >= q || R.length >= lim) break;
    }
    return R;
  }

  /* Ile pomyłek zostanie po pomiarze w danych punktach. Dla pary „prawdziwe g, podejrzane h” w różnych miejscach
     szansa pomyłki jest ograniczona przez exp(−d²/8), gdzie d to różnica przewidywań w jednostkach błędu.
     mu[k]: przewidywania dla hs w punkcie k, Q[k] punkt, C szum pojedynczego pomiaru. */
  function mylace(tab, hs, w, H, delta, Q, C, prawda, blad, Wn) {
    const n = Q.tony.length,
      A = new Float64Array(n * n),
      r = new Float64Array(n),
      z = new Float64Array(n);
    const { tau, w1, w2 } = blad['magnes' + rodz(H[hs[prawda]])];
    const p = gdzie(tab, H[hs[prawda]]);
    const out = new Float64Array(hs.length);
    const s0 = sr2(delta, prawda * n, n);
    for (let g = 0; g < hs.length; g++) {
      const mg = H[hs[g]].m;
      if (mg < 0) continue;
      const q = gdzie(tab, H[hs[g]]);
      if (hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 2.5 * tab.odstep) continue;
      const sg = sr2(delta, g * n, n);
      for (let i = 0; i < n; i++) {
        const a = delta[g * n + i],
          b = delta[prawda * n + i];
        r[i] = a - b;
        for (let j = 0; j <= i; j++)
          A[i * n + j] =
            2 * C[i * n + j] + Q.P[i * n + j] + (tau ** 2 * (a * delta[g * n + j] + b * delta[prawda * n + j])) / 2;
        A[i * n + i] += (w1 ** 2 * (a * a + b * b)) / 2 + (w2 ** 2 * (s0 + sg)) / 2;
      }
      Wn.llg(Wn.chol(A, n), n, r, z);
      let d = 0;
      for (let i = 0; i < n; i++) d += z[i] * z[i];
      out[g] = d / 8;
    }
    return out; // −ln szansy pomyłki; 0 dla hipotez z tego samego miejsca
  }

  /* Paszport zdrowej części: w których węzłach warto ją zmierzyć z ciężarkiem, zanim cokolwiek się stanie.
     Losuje uszkodzenia, sprawdza, z czym by je pomylono, i wybiera punkty, które takich pomyłek zostawiają najmniej. */
  function paszport(B, tab, t, dane, Wn, { m, ile = 2, ustaw, C, Obcy, prob = 40, r = 0 }, postep = () => {}) {
    const bud = tab.bud,
      nm = B.nm,
      n = t.n;
    const K = kandydaci(B, tab, r).map((p) => przygotuj(B, bud, tab, [p], m, ustaw, t.tony));
    let z = 987654321;
    const los = () => ((z = (Math.imul(z, 1103515245) + 12345) >>> 0), (z >>> 8) / 16777216);
    const nor = () => sqrt(-2 * log(1 - los())) * Math.cos(6.283185307 * los());
    const Pr = []; // [masa pomyłek bez magnesu, dla każdego kandydata: tablica −ln szansy, wagi]
    for (let i = 0; i < prob * 4 && Pr.length < prob; i++) {
      const h = Math.floor(los() * tab.H.length),
        H = tab.H[h];
      const sila = sqrt(sr2(t.mu, h * n, n));
      if (!(sila > 3e-4 && sila < 1e-2)) continue; // średnie uszkodzenia: 0,03%…1% zmiany tonów
      const e = dane.blad[H.bl || H.typ],
        ws = 1 + 0.5 * e.tau * nor();
      const y = Float64Array.from({ length: n }, (_, k) => {
        const v = e.b * t.mu[h * n + k];
        return v * (ws + 0.5 * e.r1 * nor()) + sqrt(C[k * n + k]) * nor();
      });
      const o = Obcy.ocen(t, { y, C, n }, dane.blad, Wn);
      if (!(o.lB > dane.prog)) continue;
      const hs = istotne(o.w, 160, 0.97).filter((q) => o.T.H[q].m >= 0);
      let ip = hs.indexOf(h);
      if (ip < 0) ip = hs.push(h) - 1;
      const V = hs.map(() => null);
      macierze(bud, tab, hs, (a, R) => (V[a] = Md.widmo(bud.baza, R, true)));
      const wagi = hs.map((q) => o.w[q]);
      const E = K.map((Q) => {
        // przybliżenie pierwszego rzędu wystarcza do ustawienia kandydatów w kolejności
        const D = new Float64Array(hs.length * n);
        const lz = Q.tony.map((q) => masaModalna(Q.u[0], nm, null, tab.obs[q], m));
        hs.forEach((_, a) => {
          for (let i2 = 0; i2 < n; i2++)
            D[a * n + i2] = -0.5 * (masaModalna(Q.u[0], nm, V[a].V, tab.obs[Q.tony[i2]], m) - lz[i2]);
        });
        return mylace(tab, hs, wagi, o.T.H, D, Q, C, ip, dane.blad, Wn);
      });
      const p = gdzie(tab, H);
      const daleko = hs.map((q) => {
        const x = gdzie(tab, o.T.H[q]);
        return hypot(x[0] - p[0], x[1] - p[1], x[2] - p[2]) >= 2.5 * tab.odstep;
      });
      Pr.push({ wagi, E, daleko });
      postep(Pr.length / prob);
    }
    if (!Pr.length) return { punkty: [], bez: 0, z: 0 };
    const ocena = (S) =>
      Pr.reduce((s, q) => {
        let a = 0,
          b = 0;
        q.wagi.forEach((w, i) => {
          if (!q.daleko[i]) return void (b += w);
          let d = 0;
          for (const k of S) d += q.E[k][i];
          a += w * exp(-d);
        });
        return s + a / (a + b);
      }, 0) / Pr.length;
    const S = [];
    const bez = ocena([]);
    const kolejne = [];
    for (let k = 0; k < ile; k++) {
      let naj = null;
      K.forEach((_, i) => {
        if (S.includes(i)) return;
        const v = ocena([...S, i]);
        if (!naj || v < naj[0]) naj = [v, i];
      });
      if (!naj) break;
      S.push(naj[1]);
      kolejne.push(naj[0]);
    }
    return { punkty: S.map((i) => K[i].pkty[0]), bez, z: kolejne, prob: Pr.length };
  }
  /* To samo dla użytkownika: ile gramów, w których węzłach i jak wpisać pomiary. kg: kilogramy w jednostce masy z pliku */
  function plan(B, tab, dane, Wn, Obcy, { ile = 2, blad = 1e-4, tonow = 10, kg, wM }, postep) {
    const n = min(tonow, tab.n);
    const tony = Array.from({ length: n }, (_, i) => i);
    const C = new Float64Array(n * n);
    for (let i = 0; i < n; i++) C[i * n + i] = 0.5 * blad * blad; // po kilka sesji w każdym stanie
    const g = zalecana(B, kg);
    const p = paszport(
      B,
      tab,
      { ...Obcy.wybierz(tab, tony), tony },
      dane,
      Wn,
      { m: g / 1000 / kg, ile, ustaw: USTAWIENIE / wM, C, Obcy, r: promien(g / 1000, wM) },
      postep,
    );
    return { ...p, gramy: g };
  }
  function masaModalna(u, nm, V, r, m) {
    let s = 0;
    for (let c = 0; c < 3; c++) {
      let a = 0;
      if (!V) a = u[c * nm + r];
      else for (let k = 0; k < nm; k++) a += V[r * nm + k] * u[c * nm + k];
      s += a * a;
    }
    return log(1 + m * s);
  }

  return {
    bliskie,
    MIESZANIE,
    zalecana,
    promien,
    punkt,
    kandydaci,
    zNumeru,
    przygotuj,
    przewidz,
    zakres,
    polacz,
    paszport,
    plan,
    istotne,
    UDZIAL,
    USTAWIENIE,
  };
})();
if (typeof module !== 'undefined') module.exports = Magnes;
