// KW51: prawdziwy most kolejowy, 15,5 miesiąca. node kw51.js trening | node kw51.js test (otwiera okres testowy)
const fs = require('fs');
const Monitor = require('../silnik/monitor.js');
const D = __dirname + '/../dane/kw51/';
const wczytaj = (n) => {
  const d = JSON.parse(fs.readFileSync(D + n));
  // godzina, w której kształt drgań nie pasuje do tonu, to pomyłka śledzenia, nie zmiana mostu
  const F = d.f.map((f, k) => f.map((v, i) => (v !== null && (d.mac[k][i] === null || d.mac[k][i] > 0.8) ? v : null)));
  return { t: d.godzina, T: d.T, F, start: d.start };
};
const data = (start, h) => new Date(new Date(start + 'Z').getTime() + h * 36e5).toISOString().slice(0, 10);
const godz = (start, s) => (new Date(s + 'T00:00:00Z') - new Date(start + 'Z')) / 36e5;
module.exports = { wczytaj, data, godz };

if (require.main === module) {
  const tryb = process.argv[2];
  const A = wczytaj('trening.json');
  const opis = (M) => {
    const q = (p) => M.ocena[Math.floor(p * (M.ocena.length - 1))].toFixed(2);
    console.log('  walidacja na treningu: 50%', q(0.5), '95%', q(0.95), 'max', q(1), '→ próg', M.prog.toFixed(2));
  };
  if (tryb === 'trening') {
    for (const cechy of ['pelne', 'temperatura', 'brak']) {
      console.log(cechy);
      opis(Monitor.ucz(A, { cechy }));
    }
  }
  if (tryb === 'test') {
    const B = wczytaj('reszta.json');
    const C = { t: [...A.t, ...B.t], T: [...A.T, ...B.T], F: A.F.map((f, k) => [...f, ...B.F[k]]), start: A.start };
    const g = (s) => godz(C.start, s);
    const [marzec, remont, koniec, ost] = ['2019-03-01', '2019-05-15', '2019-09-27', '2020-01-16'].map(g);
    const wynik = {};
    for (const cechy of ['pelne', 'temperatura', 'brak']) {
      const M = Monitor.ucz(C, { doo: marzec, cechy });
      const N = Monitor.nadzoruj(M, C, marzec, ost);
      const cz = (a, b) => N.filter((w) => w.koniec > a && w.koniec <= b && w.S !== null);
      const zdr = cz(marzec, remont);
      const po = cz(koniec + 168, ost);
      let pierwszy = null;
      N.forEach((w, i) => {
        if (pierwszy === null && w.koniec > remont && [0, 1, 2].every((j) => N[i + j] && N[i + j].alarm))
          pierwszy = w.koniec;
      });
      console.log('\n' + cechy);
      opis(M);
      console.log(
        '  zdrowy most, marzec–14 maja: alarm w',
        zdr.filter((w) => w.alarm).length,
        'z',
        zdr.length,
        'dni',
        zdr
          .filter((w) => w.alarm)
          .map((w) => data(C.start, w.koniec - 1))
          .join(' '),
      );
      console.log(
        '  pierwszy trwały alarm:',
        pierwszy
          ? data(C.start, pierwszy - 1) + ' (' + ((pierwszy - remont) / 24).toFixed(0) + ' dni od startu remontu)'
          : 'brak',
      );
      console.log('  po remoncie: alarm w', po.filter((w) => w.alarm).length, 'z', po.length, 'dni');
      wynik[cechy] = {
        prog: M.prog,
        zdrowe: zdr.length,
        falszywe: zdr.filter((w) => w.alarm).length,
        pierwszy: pierwszy && (pierwszy - remont) / 24,
        po: po.length,
        poAlarm: po.filter((w) => w.alarm).length,
      };
      if (cechy === 'pelne') {
        const R = Monitor.raport(C, marzec);
        wynik.data = data(C.start, R.zmiana.dzien);
        wynik.data90 = [R.zmiana.od, R.zmiana.doo].map((h) => data(C.start, h));
        console.log('  początek zmiany (dane do 40 dni po alarmie):', wynik.data, '; 90%:', wynik.data90.join(' … '));
        wynik.delta = Monitor.srednia(M, C, koniec + 168, ost);
        console.log(
          '  zmiana tonów po remoncie %:',
          wynik.delta.map((d) => (d ? (d.d * 100).toFixed(2) + '±' + (d.sd * 100).toFixed(2) : '-')).join('  '),
        );
      }
    }
    fs.writeFileSync(D + 'wynik.json', JSON.stringify(wynik, null, 1));
  }
}
