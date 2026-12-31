#!/usr/bin/env node
// Stetoskop w wierszu poleceń. Kod wyjścia: 0 = bez zmian, 2 = wykryto zmianę, 1 = błąd.
const opcje = require('./polecenia/opcje.js');

const POMOC = `Stetoskop ${require('./package.json').version}: uszkodzenia konstrukcji ze zmian częstotliwości drgań

  stetoskop otwórz [--port 8793] [--bez-przegladarki]
      Strona na tym komputerze, działa bez internetu.

  stetoskop monitor <plik.csv> --zdrowe-do <data> [--json]
      Czy tony zmieniły się bardziej, niż tłumaczy to pogoda.
      CSV: czas, temperatura (opcjonalna), co najmniej dwie kolumny z tonami w Hz.
      Przykład wiersza: 2024-05-15 13:00;12,5;3,214;5,402

  stetoskop model <model> <wyniki> [--pomiary tony.csv] [--ciezarek <gramy>] [--blad 0,02] [--zdrowe-do <data>]
                  [--paszport] [--mimo-to] [--json]
      Uszkodzenie w Twojej części policzonej w innym programie. Pary plików:
      Nastran BDF + OP2 albo F06, Ansys CDB + RST, CalculiX INP + FRD. Bryły, blachy i (z Nastrana) belki.
      Bez plików: plaskownik:300x30x5:stal, czyli wymiary w mm i materiał.
      tony.csv: stan;temperatura;ton1;ton2;... z wierszami „zdrowy” i „teraz”. --blad to błąd pomiaru w %.
      --paszport mówi, gdzie na zdrowej części przykleić ciężarki, żeby później rozróżnić miejsca, które brzmią tak samo.

  stetoskop nagrania <katalog> --model <model> [--zapisz tony.csv] [--ciezarek <gramy>] [--tonow 14]
      Nagrania stuknięć (WAV, M4A) na tony.csv. Nazwy: „zdrowy 1 20,5C.wav”, „teraz 1 21C.m4a”.
      Model tak jak wyżej, dwa pliki po przecinku. Cała próba krok po kroku: docs/PROBA.md

  stetoskop pudełko przygotuj | start [--konfig pudelko.json]
      Czujnik na Raspberry Pi: mierzy co godzinę, uczy się pogody, wysyła alarm. Opis: pudelko/CZYTAJ.md
  stetoskop pudełko próba [--dni 120] [--uszkodzenie 80] [--wielkosc 0,6]
      To samo bez sprzętu, na udawanym moście.

Kod wyjścia: 0 bez zmian, 2 wykryto zmianę, 1 błąd.
Prototyp badawczy. Nie służy do decyzji o bezpieczeństwie konstrukcji.`;

// nazwa polecenia → [plik, dozwolone opcje: true = z wartością, false = sam przełącznik]
const POLECENIA = {
  otwórz: ['otworz', { port: true, 'bez-przegladarki': false }],
  monitor: ['monitor', { 'zdrowe-do': true, json: false }],
  model: [
    'model',
    { pomiary: true, ciezarek: true, blad: true, 'zdrowe-do': true, paszport: false, 'mimo-to': false, json: false },
  ],
  nagrania: ['nagrania', { model: true, zapisz: true, ciezarek: true, tonow: true, 'mimo-to': false }],
  pudełko: ['pudelko', { konfig: true, katalog: true, dni: true, uszkodzenie: true, wielkosc: true, ziarno: true }],
};
const INNE_NAZWY = { otworz: 'otwórz', open: 'otwórz', pudelko: 'pudełko' };

(async () => {
  const [slowo, ...reszta] = process.argv.slice(2);
  if (!slowo || ['pomoc', 'help', '--help', '-h'].includes(slowo)) return console.log(POMOC);
  if (slowo === '--version' || slowo === '-v') return console.log(require('./package.json').version);
  const nazwa = slowo.normalize('NFC');
  const p = POLECENIA[INNE_NAZWY[nazwa] || nazwa];
  if (!p) throw Error(`Nie znam polecenia „${slowo}”.\n\n${POMOC}`);
  if (reszta.includes('--help') || reszta.includes('-h')) return console.log(POMOC);
  const kod = await require(`./polecenia/${p[0]}.js`)(opcje(reszta, p[1]));
  if (kod !== null) process.exitCode = kod;
})().catch((e) => {
  console.error(process.env.STETOSKOP_DEBUG ? e.stack : e.message);
  process.exitCode = 1;
});
