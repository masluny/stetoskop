/* stetoskop model: szukanie uszkodzenia w części policzonej w Ansysie, Nastranie albo CalculiX-ie.
   stetoskop model część.bdf część.op2 --pomiary tony.csv */
const fs = require('fs');
const path = require('path');
const Wczytaj = require('../silnik/wczytaj.js');
const Bryly = require('../silnik/bryly.js');
const Obcy = require('../silnik/obcy.js');
const Magnes = require('../silnik/magnes.js');
const Tony = require('../silnik/tony.js');
const Wnioski = require('../silnik/wnioski.js');
const Plaskownik = require('../silnik/plaskownik.js');
const BLAD = require('../silnik/obcy-dane.js');

const bufor = (f) => {
  if (!fs.existsSync(f)) throw Error('Nie ma pliku ' + f);
  const b = fs.readFileSync(f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const PLASKOWNIK = /^p[lł]askownik:/i;
// para plików albo „plaskownik:300x30x5:stal” → model z drganiami, jednostki i opis zgodności
function wczytaj(podane) {
  if (!podane.length)
    throw Error(
      'Podaj plik modelu i plik wyników, np.\n  stetoskop model część.bdf część.op2 --pomiary tony.csv\nalbo płaskownik z wymiarów w mm:\n  stetoskop model plaskownik:300x30x5:stal --pomiary tony.csv\nBez --pomiary program tylko sprawdzi pliki.',
    );
  let w;
  if (PLASKOWNIK.test(podane[0].normalize('NFC'))) {
    if (podane.length > 1) throw Error('Płaskownik nie potrzebuje plików, wystarczą wymiary.');
    w = Plaskownik.zrob(podane[0].normalize('NFC').replace(PLASKOWNIK, ''));
  } else {
    const pliki = podane.map((f) => ({ nazwa: path.basename(f), bufor: bufor(f), katalog: path.dirname(f) }));
    const dolacz = (n) => {
      // INCLUDE tylko z katalogu modelu
      const kat = path.resolve(pliki[0].katalog);
      const p = path.resolve(kat, n.replace(/\\/g, '/'));
      return p.startsWith(kat + path.sep) && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    };
    w = Wczytaj.pliki(pliki, dolacz);
  }
  const B = Bryly.przygotuj(w.model, w.drgania);
  const j = Wczytaj.jednostki(B);
  return { B, j, opis: Wczytaj.opis(B, j), nazwa: w.pliki[0] };
}
const sprawdz = (opis, op) => {
  if (opis.blad && !op.jest('mimo-to'))
    throw Error(opis.blad + '\nJeśli wiesz, skąd się bierze ta różnica, dodaj --mimo-to.');
};

// gdzie przykleić ciężarki na zdrowej części, zanim cokolwiek się stanie
function paszport(B, j, op, json) {
  const kg = Obcy.KILOGRAMY[j.dl];
  if (!kg) throw Error('Nie znam jednostek tego modelu, więc nie dobiorę ciężarka.');
  const tab = Obcy.hipotezy(B);
  const blad = op.liczba('blad', 0.02) / 100;
  const p = Magnes.plan(B, tab, BLAD, Wnioski, Obcy, { kg, wM: j.wM, blad });
  const r = {
    gramy: p.gramy,
    promien_mm: 1000 * Magnes.promien(p.gramy / 1000, 1),
    punkty: p.punkty.map((q) => ({ wezel: q.nr, wspolrzedne: q.p })),
    pomylki: [p.bez, ...(p.z || [])],
  };
  if (json) return void console.log(JSON.stringify(r));
  if (!r.punkty.length)
    return void console.log('\nCiężarki nic tu nie dadzą: typowych uszkodzeń tej części i tak nie słychać.');
  const pr = (v) => Math.round(100 * v) + '%';
  const xyz = (q) => q.wspolrzedne.map((v, i) => 'xyz'[i] + ' ' + Wczytaj.cyfry(v, 4)).join('  ');
  const ost = r.punkty.length > 1;
  console.log(`
Paszport zdrowej części. Rób go, zanim cokolwiek się stanie:
  1. Zmierz tony zdrowej części, najlepiej w kilku sesjach.
  2. Przyklej na mocny klej ciężarek ${Wczytaj.cyfry(r.gramy)} g środkiem w węźle ${r.punkty[0].wezel}: ${xyz(r.punkty[0])}.
     Zmierz znowu. W kolumnie „ciezarek” wpisz ${r.punkty[0].wezel}.${
       ost
         ? `
  3. Nie zdejmuj go. Przyklej drugi taki sam w węźle ${r.punkty[1].wezel}: ${xyz(r.punkty[1])}.
     Zmierz znowu. W kolumnie „ciezarek” wpisz ${r.punkty.map((q) => q.wezel).join('+')}.`
         : ''
     }
  ${ost ? 4 : 3}. Zostaw ${ost ? 'oba ciężarki' : 'ciężarek'} na części. Zdjęty i przyklejony od nowa już się nie nadaje.
Przy badaniu zmierz część z ${ost ? 'oboma, zdejmij drugi i zmierz, zdejmij pierwszy i zmierz' : 'ciężarkiem, zdejmij go i zmierz'}. Potem podaj --ciezarek ${Wczytaj.cyfry(r.gramy)}.
Po co: część uszkodzeń brzmi tak samo w kilku miejscach. Ostrożnie licząc, szansa, że program wskaże złe,
spada z ${pr(r.pomylki[0])} do ${pr(r.pomylki[1])}${ost ? `, a z dwoma do ${pr(r.pomylki[2])}` : ''} (średnio, dla średnich uszkodzeń).

stan;temperatura;ciezarek;ton 1;ton 2;…
zdrowy;20,0;;…
zdrowy;20,0;${r.punkty[0].wezel};…${ost ? `\nzdrowy;20,0;${r.punkty.map((q) => q.wezel).join('+')};…` : ''}`);
}

function model(op) {
  const json = op.jest('json');
  const { B, j, opis } = wczytaj(op.pliki);
  if (!json) opis.wiersze.forEach((l) => console.log(l));
  sprawdz(opis, op);
  if (op.jest('paszport')) {
    if (op.jest('pomiary')) throw Error('--paszport planuje pomiary zdrowej części, więc nie łączy się z --pomiary.');
    paszport(B, j, op, json);
    return 0;
  }
  if (!op.jest('pomiary')) {
    if (json) console.log(JSON.stringify(opis));
    else
      console.log(
        '\nPliki są w porządku. Żeby szukać uszkodzenia, dodaj --pomiary tony.csv. Gdzie przykleić ciężarki na zdrowej części, powie --paszport.',
      );
    return 0;
  }
  const f = op.tekst('pomiary');
  if (!fs.existsSync(f)) throw Error('Nie ma pliku ' + f);
  const P = Tony.wczytaj(fs.readFileSync(f, 'utf8'), {
    blad: op.liczba('blad', 0.02) / 100,
    zdroweDo: op.tekst('zdrowe-do'),
  });
  const tab = Obcy.hipotezy(B);
  const r = Obcy.zbadaj(B, tab, P, BLAD, Wnioski, j, { gramy: op.liczba('ciezarek') });
  if (json) {
    console.log(JSON.stringify({ ...opis, ...r }));
    return r.uszkodzony ? 2 : 0;
  }
  console.log('');
  r.opis.forEach((l) => console.log(l));
  console.log('\nPrototyp badawczy. Nie służy do decyzji o bezpieczeństwie.');
  return r.uszkodzony ? 2 : 0;
}
module.exports = model;
module.exports.wczytaj = wczytaj;
module.exports.sprawdz = sprawdz;
