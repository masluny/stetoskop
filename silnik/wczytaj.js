/* Rozpoznaje, co użytkownik podał (para plików: model i wyniki), i mówi po ludzku, czy da się z tym pracować. */
const Wczytaj = (() => {
  const wez = (n, plik) => (typeof require !== 'undefined' ? require(plik) : null);
  const N = typeof Nastran !== 'undefined' ? Nastran : wez('Nastran', './nastran.js'),
    C = typeof Calculix !== 'undefined' ? Calculix : wez('Calculix', './calculix.js'),
    A = typeof Ansys !== 'undefined' ? Ansys : wez('Ansys', './ansys.js');
  const pl = (v, n) => v.toFixed(n).replace('.', ',');
  const cyfry = (v, n = 3) => String(+v.toPrecision(n)).replace('.', ',');

  const napis = (b) => new TextDecoder('utf-8').decode(b);
  const RODZAJE = {
    bdf: 'nastran',
    dat: 'nastran',
    nas: 'nastran',
    fem: 'nastran',
    f06: 'f06',
    op2: 'op2',
    inp: 'calculix',
    frd: 'frd',
    cdb: 'ansys',
    rst: 'rst',
  };
  // rozszerzenie bywa mylące (.dat i .inp mają różne programy), więc zaglądamy też do środka
  function rodzaj(p) {
    const r = RODZAJE[(/\.(\w+)$/.exec(p.nazwa) || [])[1]?.toLowerCase()];
    if (r === 'op2' || r === 'rst' || r === 'f06' || r === 'frd') return r;
    const t = napis(p.bufor.slice(0, 20000));
    if (/^\s*(NBLOCK|\/COM|\/PREP7)/im.test(t)) return 'ansys';
    if (/^\s*\*(NODE|HEADING|ELEMENT|INCLUDE)/im.test(t)) return 'calculix';
    if (/^\s*(GRID|CEND|BEGIN\s*BULK|SOL\s+\d+|INCLUDE)\b/im.test(t)) return 'nastran';
    return r;
  }
  const CO = {
    nastran: 'model Nastrana',
    ansys: 'model Ansysa',
    calculix: 'model CalculiX-a',
    f06: 'wyniki Nastrana (F06)',
    op2: 'wyniki Nastrana (OP2)',
    frd: 'wyniki CalculiX-a (FRD)',
    rst: 'wyniki Ansysa (RST)',
  };
  const PARY = { nastran: ['op2', 'f06'], ansys: ['rst'], calculix: ['frd'] };

  function pliki(P, dolacz) {
    const R = P.map((p) => ({ ...p, r: rodzaj(p) }));
    const zly = R.find((p) => !p.r);
    if (zly)
      throw Error(
        `Nie wiem, co to za plik: ${zly.nazwa}. Czytam pary BDF + OP2 albo F06 (Nastran), CDB + RST (Ansys), INP + FRD (CalculiX).`,
      );
    const m = R.filter((p) => PARY[p.r]),
      w = R.filter((p) => !PARY[p.r]);
    if (m.length !== 1)
      throw Error(
        m.length
          ? 'Podaj tylko jeden plik modelu.'
          : `Brakuje pliku modelu. Jest tylko: ${w.map((p) => CO[p.r]).join(', ')}.`,
      );
    const jak = PARY[m[0].r];
    const wyn = jak.map((r) => w.find((p) => p.r === r)).find(Boolean);
    if (!wyn)
      throw Error(
        w.length
          ? `Plik ${w[0].nazwa} (${CO[w[0].r]}) nie pasuje do pliku ${m[0].nazwa} (${CO[m[0].r]}).`
          : `Brakuje pliku wyników z postaciami drgań. Do pliku ${m[0].nazwa} pasuje: ${jak.map((r) => '.' + r).join(' albo ')}.`,
      );
    const t = napis(m[0].bufor);
    if (m[0].r === 'nastran') {
      const model = N.bdf(t, dolacz);
      return {
        model,
        drgania: N.obroc(model, wyn.r === 'op2' ? N.op2(wyn.bufor) : N.f06(napis(wyn.bufor))),
        pliki: [m[0].nazwa, wyn.nazwa],
      };
    }
    if (m[0].r === 'ansys') return { model: A.cdb(t), drgania: A.rst(wyn.bufor), pliki: [m[0].nazwa, wyn.nazwa] };
    const model = C.inp(t, dolacz),
      f = napis(wyn.bufor);
    return { model, drgania: C.zloz(model, C.frd(f), f), pliki: [m[0].nazwa, wyn.nazwa] };
  }

  /* Plik nie mówi, w jakich jest jednostkach. Zdradza to moduł Younga razem z gęstością:
     stal ma 2·10¹¹ Pa i 7850 kg/m³, 2·10⁵ MPa i 7,85·10⁻⁹ t/mm³ albo 3·10⁷ psi. */
  function jednostki(B) {
    if (B.E > 5e8) return { dl: 'm', wM: 1, pewne: true };
    if (B.E > 1e6) return { dl: 'cala', wM: 0.0254, pewne: B.rho < 1e-2 };
    if (B.E > 500) return { dl: 'mm', wM: 1e-3, pewne: B.rho < 1e-6 };
    return { dl: 'jednostek pliku', wM: null, pewne: false };
  }
  // długość do pokazania: zawsze w mm, jeśli znamy jednostkę
  const dlug = (v, j, n = 1) => (j.wM ? `${pl(v * j.wM * 1000, n)} mm` : `${cyfry(v)} ${j.dl}`);

  function opis(B, j) {
    const m = B.model;
    const typy = {};
    m.elementy.forEach((e) => (typy[e.typ] = (typy[e.typ] || 0) + 1));
    const NAZWY = {
      tet: 'czworościany',
      hex: 'kostki',
      pri: 'graniastosłupy',
      pir: 'ostrosłupy',
      pow: 'powłoki',
      bel: 'belki',
    };
    const k = B.kontrola;
    const W = [];
    const sprezyste = k.mody.filter((q) => !q.sztywny);
    W.push(
      `Model: ${m.format}, ${m.nr.length} węzłów, ${Object.entries(typy)
        .map(([t, n]) => `${NAZWY[t.slice(0, 3)]} ${t.slice(3)}-węzłowe: ${n}`)
        .join(', ')}`,
    );
    if (j.wM)
      W.push(
        `Masa ${cyfry(B.masa * (j.dl === 'mm' ? 1000 : j.dl === 'cala' ? 175.127 : 1))} kg, objętość ${cyfry(B.V * j.wM ** 3 * 1e6)} cm³${m.format === 'Płaskownik' ? '' : `, jednostka długości w pliku: ${j.dl === 'cala' ? 'cal' : j.dl}`}`,
      );
    W.push(
      `Drgania: ${sprezyste.length} tonów od ${cyfry(sprezyste[0]?.f ?? 0, 4)} do ${cyfry(sprezyste[sprezyste.length - 1]?.f ?? 0, 4)} Hz, ${k.sztywne === 6 ? 'część swobodna' : k.sztywne ? `ruchów bez odkształcenia: ${k.sztywne}` : 'część zamocowana'}`,
    );
    W.push(
      `Zgodność plików: ${pl(100 * k.mediana, 2)}% (częstotliwości z energii odkształceń kontra częstotliwości z pliku)`,
    );
    const uw = [...m.uwagi];
    if (Object.keys(m.pominiete).length)
      uw.push(
        'Pominięte elementy, których nie umiem policzyć: ' +
          Object.entries(m.pominiete)
            .map(([n, i]) => `${n} (${i})`)
            .join(', ') +
          '.',
      );
    if (B.cienkie && B.pole > 0 && m.elementy.some((e) => e.h && B.pole > 0 && e.h > 0.1 * Math.sqrt(B.pole)))
      uw.push('Blacha jest gruba w porównaniu z rozmiarem części. Dokładniejszy będzie model z brył.');
    if (typy.tet4)
      uw.push('Czworościany 4-węzłowe są mało dokładne przy zginaniu. Lepsza będzie siatka z 10-węzłowych.');
    if (sprezyste.length < 12)
      uw.push(`Policz co najmniej 15 tonów. Przy ${sprezyste.length} wynik będzie mniej dokładny.`);
    let blad = null;
    if (sprezyste.length < 4)
      blad = `W pliku są tylko ${sprezyste.length} tony z odkształceniem. Potrzeba co najmniej 4, a najlepiej 15–25.`;
    else if (k.mediana > 0.1)
      blad = `Pliki do siebie nie pasują: częstotliwości różnią się o ${pl(100 * k.mediana, 0)}%. Zwykle to wyniki z innego materiału albo innej siatki, pominięte elementy, sprężyste podpory albo niespójne jednostki gęstości.`;
    else if (k.mediana > 0.03)
      uw.push(
        'Zgodność jest słaba. Możliwe przyczyny: rzadka siatka, pominięte elementy, sprężyste podpory. Traktuj wynik ostrożnie.',
      );
    uw.forEach((u) => W.push('Uwaga: ' + u));
    return {
      wiersze: W,
      uwagi: uw,
      blad,
      tony: sprezyste.map((q) => q.f),
      zgodnosc: k.mediana,
      format: m.format,
      wezlow: m.nr.length,
    };
  }
  return { pliki, rodzaj, jednostki, opis, dlug, pl, cyfry };
})();
if (typeof module !== 'undefined') module.exports = Wczytaj;
