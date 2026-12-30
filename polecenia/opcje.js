/* Argumenty: słowa bez myślnika to pliki, reszta to --nazwa albo --nazwa wartość / --nazwa=wartość.
   Nieznana opcja kończy program błędem: literówka nie może po cichu zmienić wyniku. */
function opcje(argumenty, znane) {
  const pliki = [];
  const w = new Map();
  for (let i = 0; i < argumenty.length; i++) {
    const a = argumenty[i];
    if (!a.startsWith('--')) {
      pliki.push(a);
      continue;
    }
    const [nazwa, ...r] = a.slice(2).split('=');
    if (!(nazwa in znane)) throw Error(`Nie znam opcji --${nazwa}.`);
    if (znane[nazwa] === false) w.set(nazwa, true);
    else {
      const v = r.length ? r.join('=') : argumenty[++i];
      if (v === undefined) throw Error(`Opcja --${nazwa} potrzebuje wartości.`);
      w.set(nazwa, v);
    }
  }
  return {
    pliki,
    jest: (n) => w.has(n),
    tekst: (n, brak = null) => (w.has(n) ? w.get(n) : brak),
    liczba(n, brak = null) {
      if (!w.has(n)) return brak;
      const v = Number(String(w.get(n)).replace(',', '.'));
      if (!isFinite(v)) throw Error(`Opcja --${n} ma być liczbą, a jest: ${w.get(n)}`);
      return v;
    },
  };
}
module.exports = opcje;
