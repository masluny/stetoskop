// stetoskop pudełko: przygotuj | start | próba
const fs = require('fs');
const path = require('path');

const { DOMYSLNE, Pudelko } = require('../pudelko/rdzen.js');

function przygotuj(op) {
  const f = op.tekst('konfig', 'pudelko.json');
  if (fs.existsSync(f)) throw Error(`Plik ${f} już istnieje. Popraw go ręcznie albo podaj inną nazwę w --konfig.`);
  fs.writeFileSync(f, JSON.stringify(DOMYSLNE, null, 2) + '\n');
  console.log(`Zapisałem ${f}. Ustaw nazwę, katalog i adres alarmu, potem:\n  stetoskop pudełko start --konfig ${f}`);
  return 0;
}
function konfiguracja(op) {
  const f = op.tekst('konfig', 'pudelko.json');
  if (!fs.existsSync(f)) throw Error(`Nie ma pliku ${f}. Utworzy go: stetoskop pudełko przygotuj`);
  let k;
  try {
    k = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    throw Error(`Plik ${f} nie jest poprawnym JSON-em: ${e.message}`);
  }
  k.katalog = path.resolve(path.dirname(f), k.katalog || DOMYSLNE.katalog);
  return k;
}
async function start(op) {
  const { usluga } = require('../pudelko/usluga.js');
  const u = await usluga(konfiguracja(op), {
    log: (t) => console.log(`${new Date().toISOString().slice(0, 19)} ${t}`),
  });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => u.zamknij().then(() => process.exit(0)));
  return null;
}
/* Próba bez sprzętu: udawany most, 120 dni po 4 pomiary dziennie, po 80. dniu trzy tony spadają.
   Liczy się dokładnie ten sam kod, co na prawdziwym pudełku, tylko zegar jest udawany. */
async function proba(op) {
  const { zapis, MOST } = require('../pudelko/symulator.js');
  const P = require('../silnik/pomiar.js');
  const os = require('os');
  const kat = op.tekst('katalog') || fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-proba-'));
  if (fs.existsSync(path.join(kat, 'stan.json'))) throw Error(`W katalogu ${kat} są już dane. Podaj pusty.`);
  const dni = op.liczba('dni', 120),
    kiedy = op.liczba('uszkodzenie', 80),
    ile = op.liczba('wielkosc', 0.6) / 100;
  const n = 16384;
  const p = new Pudelko(
    { nazwa: 'Udawany most', katalog: kat, probek: n, co_minut: 360, nauka_dni: 50, rozpoznanie: 12 },
    { log: (t) => console.log('  ' + t) },
  );
  const r = P.losowe(op.liczba('ziarno', 7));
  const t0 = Date.UTC(2026, 2, 1);
  const zmiana = MOST.f.map((_, i) => (i < 3 ? -ile : i === 4 ? -ile / 2 : 0));
  console.log(
    `Udawany most, ${dni} dni po 4 pomiary. ${kiedy < dni ? `W dniu ${kiedy}. trzy tony spadają o ${(ile * 100).toFixed(1).replace('.', ',')}%.` : 'Bez uszkodzenia.'}`,
  );
  for (let i = 0; i < dni * 4; i++) {
    const d = i / 4;
    const T = 8 + 9 * Math.sin((d - 30) / 58) + 4 * Math.sin(2 * Math.PI * d) + 2 * r.n();
    const ruch = 1.4 + 0.8 * Math.sin(2 * Math.PI * d + 1) + 0.3 * r.u();
    const { K, fs: hz } = zapis(op.liczba('ziarno', 7) * 1e5 + i, n, 125, {
      T,
      ruch,
      zmiana: d >= kiedy ? zmiana : null,
      zegar: 0.011 - 1e-4 * T,
    });
    await p.przyjmij({ K, fs: hz, T: T + 0.3 * r.n(), ms: t0 + d * 864e5 });
  }
  console.log(`Dziennik: ${p.csv}`);
  if (!p.stan.alarm) {
    console.log('Koniec próby: bez alarmu.');
    return 0;
  }
  console.log(
    `Koniec próby: alarm w dniu ${((p.stan.alarm.od - t0) / 864e5).toFixed(0)}, początek zmiany oszacowany na dzień ${((p.stan.ocena.zmiana.dzien - t0) / 864e5).toFixed(0)}.`,
  );
  return 2;
}
module.exports = async function pudelko(op) {
  const co = (op.pliki[0] || '').normalize('NFC');
  if (co === 'przygotuj') return przygotuj(op);
  if (co === 'start') return start(op);
  if (co === 'próba' || co === 'proba') return proba(op);
  throw Error('Podaj, co zrobić: stetoskop pudełko przygotuj | start | próba');
};
