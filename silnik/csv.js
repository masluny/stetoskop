/* Odczyt pomiarów z CSV: czas, temperatura (opcjonalna) i kolumny z częstotliwościami.
   Rozumie przecinek, średnik i tabulator, przecinek dziesiętny, daty ISO i polskie, puste komórki. */
const Csv = (() => {
  const { abs } = Math;

  function komorki(linia, sep) {
    const out = [];
    let s = '';
    let cyt = false;
    for (let i = 0; i < linia.length; i++) {
      const c = linia[i];
      if (c === '"') {
        if (cyt && linia[i + 1] === '"') {
          s += '"';
          i++;
        } else cyt = !cyt;
      } else if (c === sep && !cyt) {
        out.push(s);
        s = '';
      } else s += c;
    }
    out.push(s);
    return out.map((v) => v.trim());
  }

  function liczba(v) {
    if (v === '' || v === undefined || /^(nan|na|null|brak|-+)$/i.test(v)) return null;
    let s = v.replace(/[\s\u00a0]/g, '');
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
    const x = Number(s);
    return isFinite(x) ? x : null;
  }

  // czas w godzinach od epoki; same liczby to godziny (albo dni, gdy mówi tak nagłówek)
  function czas(v, dni) {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(v);
    if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 36e5;
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(v);
    if (m) return Date.UTC(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 36e5;
    const x = liczba(v);
    return x === null ? null : dni ? x * 24 : x;
  }

  function wczytaj(tekst) {
    const linie = tekst
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith('#'));
    if (linie.length < 3) throw Error('Plik jest pusty albo ma za mało wierszy.');
    const sep = [';', '\t', ','].map((s) => [linie[0].split(s).length, s]).sort((a, b) => b[0] - a[0])[0];
    if (sep[0] < 3)
      throw Error(
        'Potrzebne są co najmniej trzy kolumny: czas i dwa tony. Rozdziel je przecinkiem, średnikiem albo tabulatorem.',
      );
    const nag = komorki(linie[0], sep[1]);
    if (nag.slice(1).every((n) => liczba(n) !== null)) throw Error('Brakuje wiersza z nazwami kolumn.');
    const wiersze = linie.slice(1).map((l) => komorki(l, sep[1]));
    const iczas = Math.max(
      0,
      nag.findIndex((n) => /^(czas|data|date|time|timestamp|godzina|dzie|day)/i.test(n)),
    );
    const dni = /dni|dzie|day/i.test(nag[iczas]) && !/data|date/i.test(nag[iczas]);
    const itemp = nag.findIndex(
      (n, i) => i !== iczas && /^(t|temp.*|t_.*|temperatura.*|temperature.*)$/i.test(n.replace(/\s*[[(].*$/, '')),
    );
    const itony = nag
      .map((_, i) => i)
      .filter((i) => i !== iczas && i !== itemp && wiersze.some((w) => liczba(w[i]) > 0));
    if (itony.length < 2) throw Error('Nie znalazłem co najmniej dwóch kolumn z częstotliwościami.');
    const R = wiersze
      .map((w) => [
        czas(w[iczas], dni),
        itemp < 0 ? null : liczba(w[itemp]),
        itony.map((i) => {
          const v = liczba(w[i]);
          return v > 0 ? v : null;
        }),
      ])
      .filter((w) => w[0] !== null);
    if (R.length < wiersze.length * 0.5) throw Error('Nie rozumiem kolumny czasu. Użyj zapisu 2024-05-15 13:00.');
    R.sort((a, b) => a[0] - b[0]);
    const u = R.filter((w, i) => !i || w[0] - R[i - 1][0] > 1e-6); // ten sam czas dwa razy: zostaje pierwszy
    return {
      t: u.map((w) => w[0]),
      T: u.map((w) => w[1]),
      F: itony.map((_, k) => u.map((w) => w[2][k])),
      nazwy: itony.map((i) => nag[i]),
      temperatura: itemp >= 0,
      daty: abs(u[0][0]) > 24 * 365 * 5,
      pominiete: wiersze.length - u.length,
    };
  }
  return { wczytaj, liczba, czas };
})();
if (typeof module !== 'undefined') module.exports = Csv;
