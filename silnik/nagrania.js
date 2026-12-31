/* Nagrania stuknięć → tabela tonów (tony.csv). Każdy plik to jedna sesja: ten sam stan, kilka–kilkanaście stuknięć.
   Znane są tony z modelu, więc szukamy ich, a nie wszystkiego, co słychać: brzęczenie, sznurek i echo odpadają same. */
const Nagrania = (() => {
  const Sl = typeof Sluch !== 'undefined' ? Sluch : require('./sluch.js');
  const { log, abs, max, min, sqrt } = Math;

  /* Nazwa pliku mówi, co nagrano: „zdrowy 1 20,5C.wav”, „teraz_2_21C_w41+97.m4a” */
  function zNazwy(n) {
    const s = n
      .replace(/^.*[\\/]/, '')
      .replace(/\.\w+$/, '')
      .normalize('NFC');
    const st = /^(zdrow|heal|przed|ref)/i.test(s) ? 'zdrowy' : /^(teraz|now|po|bad|uszk)/i.test(s) ? 'teraz' : null;
    if (!st) throw Error(`Nazwa pliku „${n}” ma się zaczynać od „zdrowy” albo „teraz”, np. „zdrowy 1 20,5C.wav”.`);
    const t = /(-?\d+(?:[.,]\d+)?)\s*°?\s*C(?![a-z])/i.exec(s);
    const w = /(?:^|[\s_-])w(\d+(?:\+\d+)*)/i.exec(s);
    return { stan: st, T: t ? Number(t[1].replace(',', '.')) : null, ciezarek: w ? w[1] : '' };
  }

  // WAV: 8, 16, 24, 32 bity całkowite albo 32/64 zmiennoprzecinkowe; kanały uśrednione
  function wav(bufor) {
    const V = new DataView(bufor);
    const t = (o) => String.fromCharCode(...[0, 1, 2, 3].map((i) => V.getUint8(o + i)));
    if (V.byteLength < 44 || t(0) !== 'RIFF' || t(8) !== 'WAVE') return null;
    let p = 12,
      f = null;
    while (p + 8 <= V.byteLength) {
      const id = t(p),
        n = V.getUint32(p + 4, true);
      if (id === 'fmt ') {
        let kod = V.getUint16(p + 8, true);
        if (kod === 0xfffe && n >= 26) kod = V.getUint16(p + 32, true);
        f = { kod, kan: V.getUint16(p + 10, true), fs: V.getUint32(p + 12, true), bit: V.getUint16(p + 22, true) };
      } else if (id === 'data' && f) {
        const b = f.bit / 8,
          kr = b * f.kan,
          ile = Math.floor(min(n, V.byteLength - p - 8) / kr);
        const czyt = {
          '1,8': (o) => (V.getUint8(o) - 128) / 128,
          '1,16': (o) => V.getInt16(o, true) / 32768,
          '1,24': (o) => (V.getUint8(o) | (V.getUint8(o + 1) << 8) | (V.getInt8(o + 2) << 16)) / 8388608,
          '1,32': (o) => V.getInt32(o, true) / 2147483648,
          '3,32': (o) => V.getFloat32(o, true),
          '3,64': (o) => V.getFloat64(o, true),
        }[f.kod + ',' + f.bit];
        if (!czyt)
          throw Error(`WAV w nieobsługiwanym zapisie (kod ${f.kod}, ${f.bit} bitów). Zapisz go jako PCM 16-bitowy.`);
        const x = new Float64Array(ile);
        for (let i = 0; i < ile; i++) {
          let s = 0;
          for (let k = 0; k < f.kan; k++) s += czyt(p + 8 + i * kr + k * b);
          x[i] = s / f.kan;
        }
        return { x, fs: f.fs };
      }
      p += 8 + n + (n % 2);
    }
    throw Error('Uszkodzony plik WAV: brak danych dźwięku.');
  }

  /* Jedna sesja: które z oczekiwanych tonów słychać i jak dokładnie. oczek: tony modelu [Hz] */
  function sesja(x, fs, oczek) {
    const fmax = min(0.42 * fs, 1.15 * oczek[oczek.length - 1], 16000);
    // odcinek do analizy: co najmniej 0,8 s i kilkanaście okresów najniższego tonu
    const r = Sl.analizuj(x, fs, {
      ile: oczek.length + 4,
      fmin: 0.6 * oczek[0],
      fmax,
      dl: min(2, max(0.8, 15 / oczek[0])),
    });
    return { stuk: r.stuk.length, serie: r.seria.filter((g) => g.n >= max(2, 0.3 * r.listy.length)) };
  }

  /* Najlepsze przypisanie rosnących list: cel (tony oczekiwane) ↔ serie; każdy brak kosztuje, wspólna skala dowolna.
     sd: o ile ton może się różnić od oczekiwanego, dol: czy tony mogły spaść (po uszkodzeniu, z ciężarkiem) */
  function przypisz(cel, G, { sd, brak = 6, dol = 0 }) {
    const n = cel.length,
      m = G.length,
      gA = max(1e-12, ...G.map((g) => g.A));
    const koszt = (i, j, sk) => {
      let d = log(G[j].f / cel[i]) - sk;
      if (d < 0) d = min(0, d + dol); // spadek w granicach dol nic nie kosztuje
      return (d / sd) ** 2 + 0.25 * min(8, log(gA / G[j].A)) + (G[j].staly ? 0 : 1);
    };
    let sk = 0,
      p = null;
    for (let it = 0; it < 5; it++) {
      const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)),
        S = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
      for (let i = 1; i <= n; i++) D[i][0] = D[i - 1][0] + brak;
      for (let i = 1; i <= n; i++)
        for (let j = 1; j <= m; j++) {
          const a = D[i - 1][j - 1] + koszt(i - 1, j - 1, sk),
            b = D[i - 1][j] + brak,
            c = D[i][j - 1];
          D[i][j] = min(a, b, c);
          S[i][j] = a <= b && a <= c ? 0 : c <= b ? 2 : 1;
        }
      p = Array(n).fill(-1);
      for (let i = n, j = m; i > 0 && j > 0;) {
        if (S[i][j] === 0) p[--i] = --j;
        else if (S[i][j] === 2) j--;
        else i--;
      }
      const r = p
        .map((j, i) => (j < 0 ? null : log(G[j].f / cel[i])))
        .filter((v) => v !== null)
        .sort((a, b) => a - b);
      const ns = dol ? 0 : r.length ? r[r.length >> 1] : 0;
      if (abs(ns - sk) < 1e-6) break;
      sk = ns;
    }
    return p;
  }

  /* S: [{ stan, T, ciezarek, serie, nazwa }] → { csv, tony, uwagi }. oczek: tony modelu; zMasa(zestaw) → tony modelu z ciężarkami */
  function tabela(S, oczek, zMasa = null) {
    const uwagi = [];
    const Z = S.filter((s) => s.stan === 'zdrowy' && !s.ciezarek),
      O = S.filter((s) => s.stan === 'teraz' && !s.ciezarek);
    if (!Z.length) throw Error('Brak nagrań zdrowej części (nazwa zaczyna się od „zdrowy”).');
    const n = oczek.length;
    const kol = Array.from({ length: n }, () => []);
    // zdrowe: względem modelu, model może się mylić o ok. 2%
    const wiersz = (s, p) => p.map((j) => (j < 0 ? null : s.serie[j]));
    const W = new Map();
    for (const s of Z) W.set(s, wiersz(s, przypisz(oczek, s.serie, { sd: 0.02 })));
    // wzorzec: mediana tonu z sesji zdrowych; ton musi być słyszany w co najmniej połowie
    const wz = kol.map((_, i) => {
      const v = Z.map((s) => W.get(s)[i])
        .filter(Boolean)
        .map((g) => g.f)
        .sort((a, b) => a - b);
      return v.length >= max(1, Z.length / 2) ? v[v.length >> 1] : null;
    });
    // ton niestały między sesjami to nie ton części, tylko coś, co akurat brzmiało w pobliżu
    const rozrz = wz.map((v, i) => {
      if (!v) return null;
      const d = Z.map((s) => W.get(s)[i])
        .filter(Boolean)
        .map((g) => abs(log(g.f / v)))
        .sort((a, b) => a - b);
      return d.length > 1 ? d[Math.ceil(0.5 * (d.length - 1))] : null;
    });
    const typowy = Sl.med(rozrz.filter((v) => v !== null));
    rozrz.forEach((v, i) => v !== null && v > max(5 * typowy, 2.5e-4) && (wz[i] = null));
    // dwa tony modelu blisko siebie, a słychać jeden: nie wiadomo który, a po uszkodzeniu mogą się rozdzielić
    for (let i = 0; i + 1 < n; i++)
      if (log(oczek[i + 1] / oczek[i]) < 0.035 && !wz[i] !== !wz[i + 1]) {
        uwagi.push(
          `Tony ${i + 1} i ${i + 2} (ok. ${oczek[i].toFixed(0)} Hz) prawie się pokrywają i nie da się ich rozdzielić, więc ich nie używam.`,
        );
        wz[i] = wz[i + 1] = null;
      }
    let ok = wz.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (ok.length < 4)
      throw Error(
        `W nagraniach zdrowej części słychać tylko ${ok.length} z ${n} tonów modelu. Potrzeba co najmniej 4. Stukaj czymś twardym (śrubka, łyżeczka), a część powieś na sznurku albo połóż na gąbce.`,
      );
    // sesje, w których ton odbiega od wzorca o ponad 0,3%, to pomyłka, nie pomiar
    for (const s of Z)
      W.set(
        s,
        W.get(s).map((g, i) => (g && wz[i] && abs(log(g.f / wz[i])) < 3e-3 ? g : null)),
      );
    for (const s of [...O, ...S.filter((q) => q.ciezarek)]) {
      let cel = ok.map((i) => wz[i]);
      if (s.ciezarek && zMasa) {
        const m = zMasa(s.ciezarek.split('+').map(Number));
        cel = ok.map((i) => wz[i] * m[i]);
      }
      const p = przypisz(cel, s.serie, { sd: 0.004, dol: s.stan === 'teraz' ? 0.03 : 0, brak: 8 });
      const w = Array(n).fill(null);
      p.forEach((j, q) => j >= 0 && (w[ok[q]] = s.serie[j]));
      W.set(s, w);
    }
    if (O.length) {
      const gluche = ok.filter((i) => !O.some((s) => W.get(s)[i]));
      if (gluche.length)
        uwagi.push(
          `Po zmianie nie słychać tonów: ${gluche.map((i) => wz[i].toFixed(0)).join(', ')} Hz. Nie wchodzą do obliczeń.`,
        );
      ok = ok.filter((i) => !gluche.includes(i));
    }
    const lb = (v, k) => String(+v.toFixed(k)).replace('.', ',');
    const kolej = [
      ...Z,
      ...S.filter((s) => s.stan === 'zdrowy' && s.ciezarek),
      ...S.filter((s) => s.stan === 'teraz' && s.ciezarek),
      ...O,
    ];
    const maC = S.some((s) => s.ciezarek),
      maT = S.every((s) => s.T !== null);
    if (!maT)
      uwagi.push(
        'Nie wszystkie nazwy plików mają temperaturę (np. „20,5C”), więc jej nie uwzględniam. Różnica 10 °C zmienia tony stali o 0,25%.',
      );
    const csv = [
      ['stan', ...(maT ? ['temperatura'] : []), ...(maC ? ['ciezarek'] : []), ...ok.map((i) => `ton ${i + 1}`)].join(
        ';',
      ),
      ...kolej.map((s) =>
        [
          s.stan,
          ...(maT ? [lb(s.T, 1)] : []),
          ...(maC ? [s.ciezarek] : []),
          ...ok.map((i) => (W.get(s)[i] ? lb(W.get(s)[i].f, 3) : '')),
        ].join(';'),
      ),
    ].join('\n');
    // rozrzut między sesjami zdrowymi: tyle wynosi prawdziwy błąd pomiaru
    const od = ok.flatMap((i) => {
      const v = Z.map((s) => W.get(s)[i]).filter(Boolean).map((g) => log(g.f)); // prettier-ignore
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return v.length > 2 ? [sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))] : [];
    });
    return {
      csv,
      tony: ok.map((i) => ({ nr: i + 1, f: wz[i], model: oczek[i] })),
      rozrzut: od.length ? Sl.med(od) : null,
      uwagi,
    };
  }
  return { zNazwy, wav, sesja, przypisz, tabela };
})();
if (typeof module !== 'undefined') module.exports = Nagrania;
