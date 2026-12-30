// stetoskop monitor: czy tony z pliku CSV zmieniły się bardziej, niż tłumaczy to pogoda
const fs = require('fs');
const Csv = require('../silnik/csv.js');
const Monitor = require('../silnik/monitor.js');

module.exports = function monitor(op) {
  const plik = op.pliki[0];
  const granica = op.tekst('zdrowe-do');
  if (!plik || !granica)
    throw Error('Podaj plik CSV i --zdrowe-do.\nNp. stetoskop monitor pomiary.csv --zdrowe-do 2024-05-01');
  const dane = Csv.wczytaj(fs.readFileSync(plik, 'utf8'));
  const zdroweDo = Csv.czas(granica, false);
  if (zdroweDo === null) throw Error('Nie rozumiem daty: ' + granica);
  const r = Monitor.raport(dane, zdroweDo);
  if (op.jest('json')) {
    console.log(JSON.stringify({ ...r, nazwy: dane.nazwy }));
    return r.trwaly === null ? 0 : 2;
  }
  const data = (h) => (dane.daty ? new Date(h * 36e5).toISOString().slice(0, 10) : `dzień ${(h / 24).toFixed(1)}`);
  const po = r.nadzor.filter((w) => w.koniec > zdroweDo && w.S !== null);
  console.log(
    `Pomiary: ${dane.t.length}, tony: ${dane.F.length}, nauka do ${data(zdroweDo)}${dane.temperatura ? '' : ' (bez temperatury)'}`,
  );
  console.log(`Dni ocenione po nauce: ${po.length}, z alarmem: ${po.filter((w) => w.alarm).length}`);
  if (r.trwaly === null) {
    console.log('Bez trwałej zmiany.');
    return 0;
  }
  console.log(`Trwała zmiana wykryta ${data(r.trwaly - 1)}, zaczęła się około ${data(r.zmiana.dzien)}.`);
  r.zmiana.delta.forEach((d, k) => {
    if (d)
      console.log(`  ${dane.nazwy[k]}: ${d.d > 0 ? '+' : ''}${(d.d * 100).toFixed(2)}% ± ${(d.sd * 100).toFixed(2)}`);
  });
  return 2;
};
