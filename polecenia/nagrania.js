/* stetoskop nagrania: stuknięcia nagrane telefonem albo mikrofonem → tony.csv dla polecenia model.
   stetoskop nagrania katalog/ --model plaskownik:300x30x5:stal --zapisz tony.csv */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const Nagrania = require('../silnik/nagrania.js');
const Obcy = require('../silnik/obcy.js');
const Magnes = require('../silnik/magnes.js');
const { wczytaj, sprawdz } = require('./model.js');
const DZWIEK = /\.(wav|m4a|mp3|aac|caf|aif|aiff|flac|ogg|mp4|mov)$/i;

function dzwiek(f) {
  const q = fs.readFileSync(f);
  const b = q.buffer.slice(q.byteOffset, q.byteOffset + q.length);
  const w = Nagrania.wav(b);
  if (w) return w;
  // nagrania z telefonu to zwykle M4A; macOS ma do nich gotowy konwerter, gdzie indziej ffmpeg
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-'));
  const cel = path.join(kat, 'a.wav');
  try {
    for (const [p, a] of [
      ['afconvert', ['-f', 'WAVE', '-d', 'LEF32', '-c', '1', f, cel]],
      ['ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-c:a', 'pcm_f32le', cel]],
    ]) {
      const r = spawnSync(p, a);
      if (r.status === 0 && fs.existsSync(cel)) {
        const z = fs.readFileSync(cel);
        return Nagrania.wav(z.buffer.slice(z.byteOffset, z.byteOffset + z.length));
      }
    }
  } finally {
    fs.rmSync(kat, { recursive: true, force: true });
  }
  throw Error(`Nie umiem odczytać ${path.basename(f)}. Zapisz go jako WAV albo zainstaluj ffmpeg.`);
}

module.exports = function nagrania(op) {
  if (!op.pliki.length || !op.jest('model'))
    throw Error(
      'Podaj katalog z nagraniami i model części, np.\n  stetoskop nagrania nagrania/ --model plaskownik:300x30x5:stal --zapisz tony.csv\n  stetoskop nagrania nagrania/ --model część.bdf,część.op2 --zapisz tony.csv\nNazwy plików: „zdrowy 1 20,5C.wav”, „teraz 1 21C.m4a”, z ciężarkami „zdrowy 6 20C w116+298.wav”.',
    );
  const pliki = op.pliki.flatMap((p) => {
    if (!fs.existsSync(p)) throw Error('Nie ma ' + p);
    return fs.statSync(p).isDirectory()
      ? fs
          .readdirSync(p)
          .filter((n) => DZWIEK.test(n) && !n.startsWith('.'))
          .sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }))
          .map((n) => path.join(p, n))
      : [p];
  });
  if (!pliki.length) throw Error('W katalogu nie ma nagrań (WAV, M4A, MP3…).');
  const opisy = pliki.map((f) => Nagrania.zNazwy(path.basename(f)));
  const { B, j, opis } = wczytaj(op.tekst('model').split(',').map((s) => s.trim())); // prettier-ignore
  sprawdz(opis, op);
  const tony = opis.tony.slice(0, op.liczba('tonow', 14));
  const S = pliki.map((f, i) => {
    const { x, fs: hz } = dzwiek(f);
    if (hz < 16000)
      throw Error(
        `${path.basename(f)}: częstotliwość próbkowania ${hz} Hz jest za niska. Potrzeba co najmniej 16 kHz.`,
      );
    const s = Nagrania.sesja(x, hz, tony);
    if (s.stuk < 3)
      throw Error(`${path.basename(f)}: słychać tylko ${s.stuk} stuknięć. Nagraj 8–12, co ok. 2 sekundy.`);
    console.error(`${path.basename(f)}: ${s.stuk} stuknięć, ${s.serie.length} stałych tonów`);
    return { ...opisy[i], ...s, nazwa: path.basename(f) };
  });
  // o ile ciężarki obniżają każdy ton: bez tego łatwo pomylić sąsiednie
  const gramy = op.liczba('ciezarek');
  let zMasa = null;
  if (S.some((s) => s.ciezarek)) {
    if (!(gramy > 0)) throw Error('W nazwach plików są ciężarki. Podaj ich masę, np. --ciezarek 5.');
    const tab = Obcy.hipotezy(B);
    const kg = Obcy.KILOGRAMY[j.dl];
    const nr = tony.map((_, i) => i);
    zMasa = (w) =>
      Magnes.przygotuj(
        B,
        tab.bud,
        tab,
        w.map((n) => Magnes.zNumeru(B, tab, n)),
        gramy / 1000 / kg,
        Magnes.USTAWIENIE / j.wM,
        nr,
      ).f;
  }
  const r = Nagrania.tabela(S, tony, zMasa);
  r.uwagi.forEach((u) => console.error('Uwaga: ' + u));
  console.error(
    `Tony użyte: ${r.tony.length} z ${tony.length}.` +
      (r.rozrzut ? ` Powtarzalność między sesjami: ${(100 * r.rozrzut).toFixed(3).replace('.', ',')}%.` : ''),
  );
  if (op.jest('zapisz')) {
    fs.writeFileSync(op.tekst('zapisz'), r.csv + '\n');
    console.error('Zapisano ' + op.tekst('zapisz'));
  } else console.log(r.csv);
  return 0;
};
