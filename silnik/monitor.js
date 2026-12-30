/* Monitoring ciągły: uczy się na okresie zdrowym, ile tony zależą od pogody, a potem codziennie pyta,
   czy zostało coś, czego pogoda nie tłumaczy. Nie potrzebuje modelu konstrukcji, tylko tonów i temperatury.

   Dane: { t: godziny, T: temperatura (null = brak), F: [ton][pomiar] w Hz (null = brak) }
   1. regresja odporna log f na temperaturę bieżącą i opóźnioną (stal i beton stygną wolniej niż powietrze),
   2. średnia reszt w oknie; jej kowariancja między tonami i zależność od liczby pomiarów poznane w treningu,
   3. próg z walidacji krzyżowej na ciągłych blokach treningu, więc z danych, których regresja nie widziała,
   4. data zmiany: rozkład prawdopodobieństwa po dniach, w których mogła się zacząć. */
const Monitor = (() => {
  const Pw = typeof Powloka !== 'undefined' ? Powloka : require('./powloka.js');
  const { log, exp, sqrt, abs, max, min, floor } = Math;
  const jest = (v) => v !== null && v !== undefined && isFinite(v);

  function mediana(v) {
    const s = Float64Array.from(v).sort();
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
  }

  // Układ równań symetrycznych A x = b dla wielu prawych stron (Gauss z wyborem elementu)
  function rozwiaz(A, B) {
    const n = A.length;
    const M = A.map((w, i) => [...w, ...B[i]]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      for (let k = 0; k < n; k++) {
        if (k === i || !M[k][i]) continue;
        const f = M[k][i] / M[i][i];
        for (let j = i; j < M[i].length; j++) M[k][j] -= f * M[i][j];
      }
    }
    return M.map((w, i) => w.slice(n).map((v) => v / w[i]));
  }

  // ───────── cechy pogody ─────────
  const STALE = [3, 12, 48]; // stałe czasowe wygładzania temperatury [h]
  /* Lód: grunt, tłuczeń i nawierzchnia zamarzają dopiero po dłuższym mrozie i odmarzają z opóźnieniem.
     Stan w stopniodniach: rośnie przy T<0, maleje przy T>0; usztywnienie nasyca się, gdy warstwa jest cała zamarznięta. */
  const NIEZNANY_LOD = 0.02; // możliwa zmiana log f przy pełnym zamarznięciu, jeśli jeszcze go nie widziano
  const LOD = { topnienie: 4, max: 6, wolna: 12, skala: 1.5 };
  function pogoda(t, T, lod = LOD) {
    const n = t.length;
    const krok = n > 1 ? mediana(Array.from({ length: n - 1 }, (_, i) => t[i + 1] - t[i])) : 1;
    const stale = STALE.filter((s) => s > krok * 1.5);
    const start = T.find(jest) ?? 0;
    const stan = stale.map(() => start);
    let ostatnia = start;
    let zimno = start;
    let I = 0;
    const X = [];
    for (let i = 0; i < n; i++) {
      if (jest(T[i])) ostatnia = T[i];
      const dt = i ? max(0, t[i] - t[i - 1]) : 0;
      stale.forEach((s, k) => (stan[k] += (ostatnia - stan[k]) * (1 - exp(-dt / s))));
      zimno += (ostatnia - zimno) * (1 - exp(-dt / lod.wolna));
      I = max(0, min(lod.max, I + (dt / 24) * (zimno < 0 ? -zimno : -lod.topnienie * zimno)));
      X.push([ostatnia, ...stan, 1 - exp(-I / lod.skala)]);
    }
    return { X, wolna: stale.length ? stale.length : 0 };
  }

  /* Ziarnistość odczytu: analizator zaokrągla tony, więc powtarzają się te same wartości. Rozrzut nie może wyjść
     mniejszy niż błąd zaokrąglenia, bo wtedy najmniejszy skok o jedną działkę wyglądałby jak zmiana konstrukcji. */
  function ziarno(y, wiersze) {
    const u = [...new Set(wiersze.map((i) => y[i]))].sort((a, b) => a - b);
    if (u.length > wiersze.length / 5) return 0;
    if (u.length < 2) return 2e-3; // ton stoi w miejscu: działka nieznana, zakładamy ostrożnie 0,2%
    return mediana(u.slice(1).map((v, i) => v - u[i]));
  }

  // ───────── regresja odporna jednego tonu ─────────
  function regresja(X, y, wiersze) {
    const p = X[0].length + 1;
    let uzyte = wiersze;
    const najmniejszy = max(1e-6, 0.5 * ziarno(y, wiersze));
    let wynik = null;
    for (let obieg = 0; obieg < 10; obieg++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0));
      const b = Array.from({ length: p }, () => [0]);
      for (const i of uzyte) {
        const x = [1, ...X[i]];
        for (let a = 0; a < p; a++) {
          b[a][0] += x[a] * y[i];
          for (let c = 0; c < p; c++) A[a][c] += x[a] * x[c];
        }
      }
      // lekka regularyzacja: skorelowane temperatury nie mogą się nawzajem znosić ogromnymi współczynnikami
      const kara = 2e-3 * uzyte.length;
      for (let a = 1; a < p; a++) A[a][a] += kara * (1 + A[a][a] / uzyte.length) * 0.5;
      const wsp = rozwiaz(A, b).map((w) => w[0]);
      const reszta = (i) => y[i] - wsp.reduce((s, w, a) => s + w * (a ? X[i][a - 1] : 1), 0);
      const sd = max(najmniejszy, 1.4826 * mediana(wiersze.map((i) => abs(reszta(i)))));
      const nowe = wiersze.filter((i) => abs(reszta(i)) < 3.5 * sd);
      wynik = { wsp, sd };
      if (nowe.length === uzyte.length) break;
      uzyte = nowe;
    }
    return wynik;
  }

  // ───────── uczenie ─────────
  function dopasujRegresje(dane, P, wiersze) {
    return dane.F.map((f) => {
      const ok = wiersze.filter((i) => jest(f[i]) && f[i] > 0);
      if (ok.length < 60 && ok.length < wiersze.length * 0.5) return null;
      if (ok.length < 12) return null;
      return regresja(
        P.X,
        f.map((v) => (jest(v) && v > 0 ? log(v) : NaN)),
        ok,
      );
    });
  }

  const sdReg = (reg) => reg.map((r) => (r ? r.sd : null));

  function reszty(dane, P, reg) {
    return dane.F.map((f, k) => {
      if (!reg[k]) return f.map(() => NaN);
      const { wsp } = reg[k];
      return f.map((v, i) =>
        jest(v) && v > 0 ? log(v) - wsp.reduce((s, w, a) => s + w * (a ? P.X[i][a - 1] : 1), 0) : NaN,
      );
    });
  }

  /* Średnie reszt w kolejnych oknach o długości `dl` godzin, co `co` godzin (koniec okna).
     Gdy podano sd, pojedyncze złe odczyty (np. pomylony ton) są przycinane do 6·sd od mediany okna.
     Od mediany, nie od zera: inaczej prawdziwa duża zmiana też byłaby przycięta. */
  function okna(dane, R, dl, co, od = dane.t[0], doo = dane.t[dane.t.length - 1] + 1e-6, sd = null) {
    const W = [];
    let a = 0;
    let b = 0;
    for (let koniec = od + dl; koniec <= doo + co * 0.999; koniec += co) {
      while (a < dane.t.length && dane.t[a] < koniec - dl) a++;
      b = max(a, b);
      while (b < dane.t.length && dane.t[b] < koniec) b++;
      const s = R.map((r, k) => {
        const v = [];
        for (let i = a; i < b; i++) if (r[i] === r[i]) v.push(r[i]);
        if (!v.length) return [NaN, 0];
        const g = sd && sd[k] && v.length > 2 ? 6 * sd[k] : Infinity;
        const m = g < Infinity ? mediana(v) : 0;
        return [v.reduce((q, x) => q + max(m - g, min(m + g, x)), 0) / v.length, v.length];
      });
      W.push({ koniec, a, b, sr: s.map((q) => q[0]), n: s.map((q) => q[1]) });
    }
    return W;
  }

  /* Rozrzut średniej okna: Var = s²·((1−ρ)/n + ρ). ρ mówi, jaka część odchyleń nie uśrednia się w oknie.
     Korelacje między tonami z par okien, ściągnięte do zera, gdy okien jest mało. */
  function rozrzut(W, reg) {
    const m = reg.length;
    const s = new Float64Array(m);
    const rho = new Float64Array(m);
    for (let k = 0; k < m; k++) {
      if (!reg[k]) continue;
      s[k] = reg[k].sd;
      const L = W.filter((w) => w.n[k] >= 3);
      if (L.length < 6) {
        rho[k] = 0.2;
        continue;
      }
      const v = (1.4826 * mediana(L.map((w) => abs(w.sr[k])))) ** 2;
      const vs = L.reduce((q, w) => q + w.sr[k] ** 2, 0) / L.length;
      const sr1 = L.reduce((q, w) => q + 1 / w.n[k], 0) / L.length;
      rho[k] = max(0.002, min(0.9, ((0.5 * v + 0.5 * vs) / (s[k] * s[k]) - sr1) / (1 - sr1)));
    }
    const sd = (w, k) => s[k] * sqrt((1 - rho[k]) / max(1, w.n[k]) + rho[k]);
    const C = Array.from({ length: m }, () => new Float64Array(m));
    for (let i = 0; i < m; i++) {
      C[i][i] = 1;
      for (let j = 0; j < i; j++) {
        let q = 0;
        let n = 0;
        for (const w of W) {
          if (w.n[i] < 3 || w.n[j] < 3) continue;
          q += max(-3, min(3, w.sr[i] / sd(w, i))) * max(-3, min(3, w.sr[j] / sd(w, j)));
          n++;
        }
        C[i][j] = C[j][i] = n > 5 ? ((q / n) * n) / (n + 25) : 0;
      }
    }
    return { s, rho, C, sd };
  }

  // odległość okna od "bez zmian": średni kwadrat na ton po wybieleniu, z niepewnością regresji poza zakresem pogody
  function wynikOkna(M, w, P) {
    const uz = [];
    for (let k = 0; k < M.reg.length; k++) if (M.reg[k] && w.n[k] >= M.minN) uz.push(k);
    if (uz.length < 2) return null;
    let Tw = 0;
    let lod = 0;
    let n = 0;
    for (let i = w.a; i < w.b; i++) {
      Tw += P.X[i][P.wolna];
      lod += P.X[i][P.X[i].length - 1];
      n++;
    }
    Tw /= n;
    lod /= n;
    const poza = max(0, Tw - M.Tmax, M.Tmin - Tw);
    // mróz głębszy niż kiedykolwiek w okresie zdrowym: nie wiadomo, jak bardzo usztywni konstrukcję
    const pozaLod = max(0, lod - M.lodMax);
    const sd = uz.map((k) => {
      const nach = M.reg[k].wsp.slice(1, -1).reduce((a, b) => a + b, 0);
      return sqrt(
        M.roz.sd(w, k) ** 2 + (0.5 * abs(nach) * poza) ** 2 + (NIEZNANY_LOD * pozaLod) ** 2 + M.bladReg[k] ** 2,
      );
    });
    const m = uz.length;
    const A = new Float64Array(m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) A[i * m + j] = M.roz.C[uz[i]][uz[j]];
    const e = Pw.eigSym(A, m);
    const z = uz.map((k, i) => w.sr[k] / sd[i]);
    let Q = 0;
    for (let q = 0; q < m; q++) {
      let r = 0;
      for (let i = 0; i < m; i++) r += e.V[q * m + i] * z[i];
      Q += (r * r) / max(0.15, e.d[q]);
    }
    return { S: Q / m, Q, m, uz, z, sd, poza, pozaLod, lod, T: Tw };
  }

  function ucz(dane, { od = -Infinity, doo = Infinity, okno, co, bloki = 6, cechy = 'pelne' } = {}) {
    // rzadkie pomiary (np. raz dziennie) wymagają dłuższego okna
    const krok = mediana(dane.t.slice(1).map((t, i) => t - dane.t[i]));
    okno = okno ?? max(168, Math.ceil((5 * krok) / 24) * 24);
    co = co ?? max(24, Math.ceil(krok / 24) * 24);
    const P = pogoda(dane.t, dane.T);
    // metody bazowe do porównań: 'temperatura' = tylko bieżąca, 'brak' = bez pogody
    if (cechy !== 'pelne') P.X = P.X.map((x) => x.map((v, k) => (cechy === 'temperatura' && k === 0 ? v : 0)));
    const tren = [];
    dane.t.forEach((t, i) => t >= od && t < doo && tren.push(i));
    if (tren.length < 40) throw Error('Za mało pomiarów w okresie zdrowym (potrzeba co najmniej 40)');
    const wycinek = (I) => ({
      t: I.map((i) => dane.t[i]),
      T: I.map((i) => dane.T[i]),
      F: dane.F.map((f) => I.map((i) => f[i])),
    });
    const zbuduj = (I) => {
      const reg = dopasujRegresje(dane, P, I);
      const R = reszty(dane, P, reg);
      const Tw = I.map((i) => P.X[i][P.wolna]).sort((a, b) => a - b);
      const D = wycinek(I);
      const W = okna(
        D,
        R.map((r) => I.map((i) => r[i])),
        okno,
        okno / 2,
        undefined,
        undefined,
        sdReg(reg),
      );
      return {
        reg,
        R,
        Tmin: Tw[floor(Tw.length * 0.005)],
        Tmax: Tw[floor(Tw.length * 0.995)],
        lodMax: max(...I.map((i) => P.X[i][P.X[i].length - 1])),
        roz: rozrzut(W, reg),
        minN: 3,
        bladReg: reg.map(() => 0),
      };
    };
    // walidacja krzyżowa: każdy ciągły blok oceniany modelem, który go nie widział
    const poza = [];
    const bledy = dane.F.map(() => []);
    const dl = tren.length / bloki;
    for (let b = 0; b < bloki; b++) {
      const wew = tren.slice(floor(b * dl), floor((b + 1) * dl));
      const M = zbuduj(tren.filter((_, i) => i < floor(b * dl) || i >= floor((b + 1) * dl)));
      const D = wycinek(wew);
      for (const w of okna(
        D,
        M.R.map((r) => wew.map((i) => r[i])),
        okno,
        co,
        undefined,
        undefined,
        sdReg(M.reg),
      )) {
        const g = { ...w, a: wew[w.a] ?? wew[0], b: (wew[w.b - 1] ?? wew[wew.length - 1]) + 1 };
        const s = wynikOkna(M, g, P);
        if (!s) continue;
        poza.push({ koniec: w.koniec, S: s.S });
        if (s.pozaLod < 0.2) s.uz.forEach((k) => bledy[k].push(w.sr[k] ** 2 - M.roz.sd(w, k) ** 2));
      }
    }
    const M = zbuduj(tren);
    // błąd samej regresji: o ile średnie z niewidzianych bloków odbiegają bardziej, niż mówi rozrzut
    M.bladReg = bledy.map((L) => (L.length ? sqrt(max(0, L.reduce((a, b) => a + b, 0) / L.length)) : 0));
    const ocena = [];
    for (let b = 0; b < bloki; b++) {
      const wew = tren.slice(floor(b * dl), floor((b + 1) * dl));
      const K = zbuduj(tren.filter((_, i) => i < floor(b * dl) || i >= floor((b + 1) * dl)));
      K.bladReg = M.bladReg;
      const D = wycinek(wew);
      for (const w of okna(
        D,
        K.R.map((r) => wew.map((i) => r[i])),
        okno,
        co,
        undefined,
        undefined,
        sdReg(K.reg),
      )) {
        const s = wynikOkna(K, { ...w, a: wew[w.a] ?? wew[0], b: (wew[w.b - 1] ?? wew[wew.length - 1]) + 1 }, P);
        if (s) ocena.push(s.S);
      }
    }
    ocena.sort((a, b) => a - b);
    // bez zmian wynik ma średnio ok. 1, więc próg nigdy nie schodzi niżej niż 2,5 (np. gdy tony w nauce stoją w miejscu)
    M.prog = max(2.5, 1.25 * (ocena[ocena.length - 1] || 3));
    M.ocena = ocena;
    M.krok = krok;
    M.okno = okno;
    M.co = co;
    M.P = P;
    M.tren = [dane.t[tren[0]], dane.t[tren[tren.length - 1]]];
    return M;
  }

  // ───────── nadzór: wynik dla każdego dnia ─────────
  function nadzoruj(M, dane, od, doo) {
    return okna(dane, M.R, M.okno, M.co, od - M.okno + M.co, doo, sdReg(M.reg))
      .map((w) => {
        const s = wynikOkna(M, w, M.P);
        return s
          ? {
              koniec: w.koniec,
              S: s.S,
              alarm: s.S > M.prog,
              poza: s.poza,
              T: s.T,
              zmiana: M.reg.map((_, k) => (s.uz.includes(k) ? w.sr[k] : null)),
              sd: M.reg.map((_, k) => (s.uz.includes(k) ? s.sd[s.uz.indexOf(k)] : null)),
            }
          : { koniec: w.koniec, S: null, alarm: false };
      })
      .filter((w) => w.koniec > od);
  }

  /* Początek zmiany: średnie dobowe r_d ~ N(δ·h(d−τ), Σ), gdzie h rośnie od 0 do 1 w ciągu L dni (L=0 to skok).
     Nieznane δ całkujemy po szerokim rozkładzie, L po kilku wartościach. Zwraca rozkład po dniu τ. */
  const NARASTANIE = [0, 5, 12, 25, 45]; // dni
  function poczatekZmiany(M, dane, od, doo) {
    const dzien = max(24, M.co);
    const minD = min(3, floor(dzien / M.krok));
    const D = okna(dane, M.R, dzien, dzien, od, doo, sdReg(M.reg));
    const n = D.length;
    const ll = new Float64Array(n);
    const LL = NARASTANIE.map(() => new Float64Array(n));
    for (let k = 0; k < M.reg.length; k++) {
      if (!M.reg[k]) continue;
      const szer = (12 * M.reg[k].sd) ** 2;
      const x = D.map((w) => w.sr[k]);
      const w = D.map((q) =>
        q.n[k] >= minD
          ? 1 / (M.roz.s[k] ** 2 * ((1 - M.roz.rho[k]) / q.n[k] + max(M.roz.rho[k], 0.04)) + M.bladReg[k] ** 2)
          : 0,
      );
      NARASTANIE.forEach((L, l) => {
        for (let tau = 0; tau < n; tau++) {
          let hh = 0;
          let hx = 0;
          for (let d = tau; d < n; d++) {
            if (!w[d]) continue;
            const h = L ? min(1, ((d - tau + 1) * dzien) / 24 / L) : 1;
            hh += h * h * w[d];
            hx += h * x[d] * w[d];
          }
          LL[l][tau] += 0.5 * ((hx * hx * szer) / (1 + hh * szer)) - 0.5 * log(1 + hh * szer);
        }
      });
    }
    // kolejne dni i tony nie są w pełni niezależne, a prawdziwy przebieg nie jest idealną rampą: spłaszczamy rozkład
    const PLASKO = 12;
    const naj = max(...LL.map((v) => max(...v)));
    let suma = 0;
    for (let tau = 0; tau < n; tau++) {
      for (const v of LL) ll[tau] += exp((v[tau] - naj) / PLASKO);
      suma += ll[tau];
    }
    const p = Array.from(ll, (v) => v / suma);
    return { dni: D.map((w) => w.koniec - dzien), p, ktory: p.indexOf(max(...p)) };
  }

  // średnie przesunięcie tonów w przedziale czasu, z błędem
  function srednia(M, dane, od, doo) {
    const D = okna(dane, M.R, M.co, M.co, od, doo, sdReg(M.reg));
    return M.reg.map((r, k) => {
      if (!r) return null;
      const v = D.filter((w) => w.n[k]).map((w) => w.sr[k]);
      if (v.length < 3) return null;
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      const s2 = v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1);
      return { d: m, sd: sqrt((s2 / v.length) * 2 + M.bladReg[k] ** 2) };
    });
  }

  /* Wszystko naraz dla strony i wiersza poleceń: dzienne przebiegi (surowy i bez pogody), wynik nadzoru, data i wielkość zmiany. */
  function raport(dane, zdroweDo, opcje = {}) {
    const M = ucz(dane, { ...opcje, doo: zdroweDo });
    const koniec = dane.t[dane.t.length - 1] + 1e-6;
    const start = floor(dane.t[0] / 24) * 24;
    const sr = dane.F.map((f, k) => {
      const v = f.filter((x, i) => jest(x) && x > 0 && dane.t[i] < zdroweDo);
      return v.length ? log(mediana(v)) : NaN;
    });
    const surowe = dane.F.map((f, k) => f.map((x) => (jest(x) && x > 0 ? log(x) - sr[k] : NaN)));
    const D = okna(dane, surowe, M.co, M.co, start, koniec);
    const R = okna(dane, M.R, M.co, M.co, start, koniec, sdReg(M.reg));
    const czyste = (w) => w.sr.map((v, k) => (w.n[k] ? +v.toFixed(6) : null));
    const nadzor = nadzoruj(M, dane, dane.t[0] + M.okno, koniec);
    const poUczeniu = nadzor.filter((w) => w.koniec > zdroweDo && w.S !== null);
    let trwaly = null;
    poUczeniu.forEach((w, i) => {
      if (trwaly === null && w.alarm && [1, 2].every((j) => poUczeniu[i + j] && poUczeniu[i + j].alarm))
        trwaly = w.koniec;
    });
    const Tdnia = D.map((w) => {
      let s = 0;
      let n = 0;
      for (let i = w.a; i < w.b; i++) {
        if (jest(dane.T[i])) {
          s += dane.T[i];
          n++;
        }
      }
      return n ? +(s / n).toFixed(2) : null;
    });
    const out = {
      dni: D.map((w) => w.koniec - M.co),
      co: M.co,
      T: Tdnia,
      surowe: D.map(czyste),
      reszty: R.map(czyste),
      nadzor: nadzor.map((w) => ({ koniec: w.koniec, S: w.S, alarm: w.alarm, poza: w.poza || 0 })),
      prog: M.prog,
      okno: M.okno,
      zdroweDo,
      trwaly,
      f0: sr.map(exp),
      uzyte: M.reg.map(Boolean),
      sd: M.reg.map((r) => (r ? r.sd : null)),
      zmiana: null,
    };
    if (trwaly !== null) {
      // początek szukany w danych do 40 dni po alarmie: późniejsze, kolejne zmiany nie mogą go przesuwać
      const z = poczatekZmiany(M, dane, max(zdroweDo, trwaly - 90 * 24), min(koniec, trwaly + 40 * 24));
      const naj = z.p.map((p, i) => [i, p]).sort((a, b) => b[1] - a[1]);
      const zb = [];
      let s = 0;
      for (const [i, p] of naj) {
        zb.push(i);
        s += p;
        if (s > 0.9) break;
      }
      const dz = (i) => z.dni[min(z.dni.length - 1, i)];
      out.zmiana = {
        dzien: dz(z.ktory),
        od: dz(min(...zb)),
        doo: dz(max(...zb)),
        delta: srednia(M, dane, max(min(trwaly, koniec - 48), koniec - 60 * 24), koniec), // tuż po alarmie: ostatnie dwie doby
      };
    }
    return out;
  }

  return { raport, ucz, nadzoruj, poczatekZmiany, srednia, okna, reszty, pogoda, LOD, mediana, jest, rozwiaz };
})();
if (typeof module !== 'undefined') module.exports = Monitor;
