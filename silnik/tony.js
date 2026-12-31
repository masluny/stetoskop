/* Zmierzone tony części: tabelka z laboratorium albo długi dziennik z czujnika → przesunięcie każdego tonu i jego niepewność.

   Laboratorium, po jednym wierszu na sesję:      stan;temperatura;ton1;ton2;...
                                                  zdrowy;20,1;812,41;1240,08;...
                                                  teraz;22,4;811,02;1239,77;...
   Wiersze zmierzone z przyklejonymi ciężarkami mają w kolumnie „ciezarek” numery węzłów, np. 2933 albo 2933+4175
   (dlaczego i po co: silnik/magnes.js).
   Dziennik (ten sam CSV co w monitorowaniu) wymaga podania, do kiedy część była zdrowa. */
const Tony = (() => {
  const Cs = typeof Csv !== 'undefined' ? Csv : require('./csv.js');
  const Mo = typeof Monitor !== 'undefined' ? Monitor : require('./monitor.js');
  const { log, exp, sqrt, max, min, abs } = Math;
  const ZDROWY = /^(zdrow|heal|ref|bazow|nowy|nowa|przed)/i;
  const TERAZ = /^(teraz|obecn|now|curr|bież|biez|po|bad)/i;
  /* Metale miękną z temperaturą: tony spadają o ok. 0,025% na stopień. Gdy sesji jest za mało, żeby to zmierzyć,
     bierzemy tę wartość z zapasem niepewności. */
  const NACH = -2.5e-4,
    NACH_SD = 1e-4;

  function laboratorium(tekst, blad) {
    const linie = tekst
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#'));
    const sep = [';', '\t', ','].map((s) => [linie[0].split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
    const N = linie[0].split(sep).map((s) => s.trim());
    const is = N.findIndex((n) => /^(stan|state|status)$/i.test(n)),
      it = N.findIndex((n) => /^(t|temp)/i.test(n) && !/^ton/i.test(n));
    const iw = N.findIndex((n) => /^(ci[eę]żar|ciezar|magnes|mass|weight)/i.test(n));
    const ik = N.map((_, i) => i).filter(
      (i) => i !== is && i !== it && i !== iw && !/^(czas|data|date|time|sesja|uwagi)/i.test(N[i]),
    );
    const S = linie.slice(1).map((l, nr) => {
      const p = l.split(sep).map((s) => s.trim());
      const stan = ZDROWY.test(p[is]) ? 0 : TERAZ.test(p[is]) ? 1 : null;
      if (stan === null)
        throw Error(`Wiersz ${nr + 2}: w kolumnie „${N[is]}” wpisz „zdrowy” albo „teraz”, a jest „${p[is]}”.`);
      const w =
        iw < 0 || /^(|0|-|brak|bez|none)$/i.test(p[iw] || '')
          ? []
          : p[iw]
              .split(/[+\s]+/)
              .filter(Boolean)
              .map(Number);
      if (w.some((v) => !(Number.isInteger(v) && v > 0)))
        throw Error(
          `Wiersz ${nr + 2}: w kolumnie „${N[iw]}” wpisz numer węzła z ciężarkiem albo kilka, np. 2933+4175, a jest „${p[iw]}”.`,
        );
      return { stan, w, T: it < 0 ? null : Cs.liczba(p[it]), f: ik.map((i) => Cs.liczba(p[i])) };
    });
    const Z = S.filter((s) => s.stan === 0 && !s.w.length),
      O = S.filter((s) => s.stan === 1 && !s.w.length);
    if (!Z.length || !O.length)
      throw Error(
        `Potrzebny jest co najmniej jeden wiersz „zdrowy” i jeden „teraz”${iw < 0 ? '' : ', oba bez ciężarka'}. Jest ${Z.length} i ${O.length}.`,
      );
    // ton liczy się, jeśli słychać go w obu stanach
    const kol = ik.map((_, k) => k).filter((k) => [Z, O].every((L) => L.some((s) => s.f[k] > 0)));
    const n = kol.length;
    if (n < 4) throw Error(`W obu stanach zmierzono tylko ${n} wspólne tony. Potrzeba co najmniej 4.`);
    const sr = (v) => v.reduce((a, b) => a + b, 0) / v.length;
    const maT = S.every((s) => s.T !== null);
    // temperatura: wspólne nachylenie z sesji zdrowych, połączone z wiedzą o metalach
    let nach = maT ? NACH : 0,
      nSd = maT ? NACH_SD : 0;
    if (maT && Z.length >= 4) {
      let a = 0,
        b = 0,
        e = 0,
        m = 0;
      const Ts = sr(Z.map((s) => s.T));
      const R = kol.map((k) => {
        const L = Z.filter((s) => s.f[k] > 0).map((s) => [s.T - Ts, log(s.f[k])]);
        const my = sr(L.map((q) => q[1])),
          mt = sr(L.map((q) => q[0]));
        for (const [t, y] of L) {
          a += (t - mt) ** 2;
          b += (t - mt) * (y - my);
        }
        return L.map(([t, y]) => [t - mt, y - my]);
      });
      if (a > 0) {
        const q = b / a;
        for (const L of R) for (const [t, y] of L) ((e += (y - q * t) ** 2), m++);
        const v = max(blad * blad, e / max(1, m - n - 1)) / a,
          w = 1 / v + 1 / NACH_SD ** 2;
        nach = (q / v + NACH / NACH_SD ** 2) / w;
        nSd = sqrt(1 / w);
      }
    }
    const T0 = maT ? sr(Z.map((s) => s.T)) : 0;
    const pop = (s, k) => log(s.f[k]) - (maT ? nach * (s.T - T0) : 0);
    // przesunięcie każdego tonu między dwiema grupami sesji i jego kowariancja
    const roznica = (Z, O) => {
      const T0 = maT ? sr(Z.map((s) => s.T)) : 0,
        T1 = maT ? sr(O.map((s) => s.T)) : 0;
      const f0 = [],
        y = new Float64Array(n),
        C = new Float64Array(n * n),
        rozrzut = [];
      kol.forEach((k, i) => {
        const a = Z.filter((s) => s.f[k] > 0).map((s) => pop(s, k)),
          b = O.filter((s) => s.f[k] > 0).map((s) => pop(s, k));
        if (!a.length || !b.length) {
          f0.push(NaN); // z ciężarkiem tego tonu nie było słychać
          rozrzut.push(null);
          return;
        }
        f0.push(exp(sr(a)));
        y[i] = sr(b) - sr(a);
        const st = a.length + b.length - 2;
        const v =
          st > 0 ? (a.reduce((s, q) => s + (q - sr(a)) ** 2, 0) + b.reduce((s, q) => s + (q - sr(b)) ** 2, 0)) / st : 0;
        rozrzut.push({ v, st, w: 1 / a.length + 1 / b.length });
      });
      // rozrzut jednego tonu z kilku sesji jest niepewny: ściągamy go do wspólnego
      const wsp = max(
        blad * blad,
        rozrzut.reduce((s, r) => s + (r ? r.v * r.st : 0), 0) /
          max(
            1,
            rozrzut.reduce((s, r) => s + (r ? r.st : 0), 0),
          ),
      );
      const zT = abs(T1 - T0) * nSd,
        zO = abs(T1 - T0) * abs(nach) * 0.08; // tony nie reagują na temperaturę idealnie tak samo
      rozrzut.forEach((r, i) => {
        if (!r) return void (C[i * n + i] = 1);
        const v = max(blad * blad, (r.v * r.st + wsp * 4) / (r.st + 4));
        for (let j = 0; j < n; j++) C[i * n + j] = (zT * zT + (0.25 * blad) ** 2) * 1;
        C[i * n + i] += v * r.w + zO * zO;
      });
      return { f0, y, C, dT: T1 - T0 };
    };
    const { f0, y, C, dT } = roznica(Z, O);
    const kolej = f0.map((_, i) => i).sort((a, b) => f0[a] - f0[b]);
    return ulozone(
      kolej,
      f0,
      y,
      C,
      kol.map((k) => N[ik[k]]),
      {
        zdrowych: Z.length,
        teraz: O.length,
        dT: maT ? dT : null,
        ...ciezarki(S, kolej, roznica),
        opis: `Pomiary: ${Z.length} sesji zdrowych, ${O.length} bieżących, ${n} tonów${maT ? `, różnica temperatur ${dT.toFixed(1).replace('.', ',')} °C odjęta` : ', bez temperatury'}.`,
        uwagi: maT
          ? []
          : ['Bez temperatury zmiana o 10 °C wygląda jak uszkodzenie wszystkich tonów naraz. Dopisz ją, jeśli możesz.'],
      },
    );
  }
  // zestawy ciężarków, od najmniejszego: te zmierzone w obu stanach i te, które czekają na pomiar „teraz”
  function ciezarki(S, kolej, roznica) {
    const G = new Map();
    for (const s of S) {
      if (!s.w.length) continue;
      const k = [...s.w].sort((a, b) => a - b).join('+');
      if (!G.has(k)) G.set(k, { wezly: s.w, 0: [], 1: [] });
      G.get(k)[s.stan].push(s);
    }
    const L = [...G.values()].sort((a, b) => a.wezly.length - b.wezly.length);
    const n = kolej.length;
    return {
      ciezarki: L.filter((g) => g[0].length && g[1].length).map((g) => {
        const r = roznica(g[0], g[1]);
        const C = new Float64Array(n * n);
        kolej.forEach((a, i) => kolej.forEach((b, j) => (C[i * n + j] = r.C[a * n + b])));
        return { wezly: g.wezly, f0: kolej.map((i) => r.f0[i]), y: Float64Array.from(kolej, (i) => r.y[i]), C };
      }),
      bezPary: L.filter((g) => !g[0].length || !g[1].length).map((g) => ({
        wezly: g.wezly,
        brak: g[0].length ? 'teraz' : 'zdrowy',
      })),
    };
  }
  function ulozone(kolej, f0, y, C, nazwy, reszta) {
    const n = kolej.length,
      K = new Float64Array(n * n);
    kolej.forEach((a, i) => kolej.forEach((b, j) => (K[i * n + j] = C[a * n + b])));
    return {
      n,
      f0: kolej.map((i) => f0[i]),
      y: Float64Array.from(kolej, (i) => y[i]),
      C: K,
      nazwy: kolej.map((i) => nazwy[i]),
      ...reszta,
    };
  }

  function dziennik(tekst, zdroweDo) {
    const d = Cs.wczytaj(tekst);
    const g = Cs.czas(zdroweDo, false);
    if (g === null) throw Error('Nie rozumiem daty: ' + zdroweDo);
    const r = Mo.raport(d, g);
    if (r.trwaly === null)
      return { bezZmiany: true, opis: 'Dziennik: tony nie zmieniły się trwale, więc nie ma czego szukać.', uwagi: [] };
    const D = r.zmiana.delta;
    const ok = D.map((v, i) => i).filter((i) => D[i] && D[i].sd > 0);
    if (ok.length < 4)
      throw Error(`Dziennik ma tylko ${ok.length} pewnie zmierzone tony. Do szukania miejsca potrzeba co najmniej 4.`);
    const n = ok.length;
    const C = new Float64Array(n * n);
    const w = min(...ok.map((i) => D[i].sd)) ** 2;
    ok.forEach((i, a) => {
      for (let b = 0; b < n; b++) C[a * n + b] = w / 2;
      C[a * n + a] += D[i].sd ** 2;
    });
    const f0 = ok.map((i) => r.f0[i]);
    return ulozone(
      ok.map((_, i) => i).sort((a, b) => f0[a] - f0[b]),
      f0,
      ok.map((i) => D[i].d),
      C,
      ok.map((i) => d.nazwy[i]),
      {
        opis: `Dziennik: ${d.t.length} pomiarów, ${n} tonów, trwała zmiana wykryta.`,
        uwagi: [],
      },
    );
  }

  function wczytaj(tekst, { blad = 2e-4, zdroweDo = null } = {}) {
    if (!(blad > 0 && blad < 0.05)) throw Error('Błąd pomiaru ma być większy od zera i mniejszy niż 5%.');
    if (zdroweDo) return dziennik(tekst, zdroweDo);
    const nag =
      tekst
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .find((l) => l.trim() && !l.startsWith('#')) || '';
    if (!/(^|[;,\t])\s*(stan|state|status)\s*([;,\t]|$)/i.test(nag))
      throw Error(
        'W pierwszym wierszu CSV brakuje kolumny „stan”. Wpisz w niej „zdrowy” albo „teraz”. Dla dziennika z czujnika podaj datę, do której część była zdrowa.',
      );
    return laboratorium(tekst, blad);
  }
  return { wczytaj };
})();
if (typeof module !== 'undefined') module.exports = Tony;
