/* stetoskop model: szukanie uszkodzenia w części policzonej w Ansysie, Nastranie albo CalculiX-ie.
   stetoskop model część.bdf część.op2 --pomiary tony.csv */
const fs = require('fs');
const path = require('path');
const Wczytaj = require('../silnik/wczytaj.js');
const Bryly = require('../silnik/bryly.js');
const Obcy = require('../silnik/obcy.js');
const Tony = require('../silnik/tony.js');
const Wnioski = require('../silnik/wnioski.js');
const BLAD = require('../silnik/obcy-dane.js');

const pl = (v, n) => v.toFixed(n).replace('.', ',');

module.exports = function model(op) {
  if (!op.pliki.length)
    throw Error(
      'Podaj plik modelu i plik wyników, np.\n  stetoskop model część.bdf część.op2 --pomiary tony.csv\nBez --pomiary program tylko sprawdzi pliki.',
    );
  const pliki = op.pliki.map((f) => {
    if (!fs.existsSync(f)) throw Error('Nie ma pliku ' + f);
    const b = fs.readFileSync(f);
    return {
      nazwa: path.basename(f),
      bufor: b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
      katalog: path.dirname(f),
    };
  });
  const dolacz = (n) => {
    // INCLUDE tylko z katalogu modelu
    const kat = path.resolve(pliki[0].katalog);
    const p = path.resolve(kat, n.replace(/\\/g, '/'));
    return p.startsWith(kat + path.sep) && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  };
  const w = Wczytaj.pliki(pliki, dolacz);
  const B = Bryly.przygotuj(w.model, w.drgania);
  const j = Wczytaj.jednostki(B);
  const opis = Wczytaj.opis(B, j);
  const json = op.jest('json');
  if (!json) opis.wiersze.forEach((l) => console.log(l));
  if (opis.blad && !op.jest('mimo-to'))
    throw Error(opis.blad + '\nJeśli wiesz, skąd się bierze ta różnica, dodaj --mimo-to.');
  if (!op.jest('pomiary')) {
    if (json) console.log(JSON.stringify(opis));
    else console.log('\nPliki są w porządku. Żeby szukać uszkodzenia, dodaj --pomiary tony.csv.');
    return 0;
  }
  const P = Tony.wczytaj(fs.readFileSync(op.tekst('pomiary'), 'utf8'), {
    blad: op.liczba('blad', 0.02) / 100,
    zdroweDo: op.tekst('zdrowe-do'),
  });
  const tab = Obcy.hipotezy(B);
  const r = Obcy.zbadaj(B, tab, P, BLAD, Wnioski, j);
  if (json) {
    console.log(JSON.stringify({ ...opis, ...r }));
    return r.uszkodzony ? 2 : 0;
  }
  console.log('');
  r.opis.forEach((l) => console.log(l));
  console.log('\nPrototyp badawczy. Nie służy do decyzji o bezpieczeństwie.');
  return r.uszkodzony ? 2 : 0;
};
