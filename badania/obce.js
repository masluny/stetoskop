// Wspólne dla badań na obcych modelach: wczytanie modelu, tablica hipotez (z pamięcią podręczną), pomiar symulowany
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const N = require('../silnik/nastran.js');
const C = require('../silnik/calculix.js');
const B = require('../silnik/bryly.js');
const O = require('../silnik/obcy.js');
const P = require('../silnik/pomiar.js');
const K = path.join(__dirname, '..');
const { log, sqrt, PI, hypot, max } = Math;
const tekst = (f) => fs.readFileSync(f, 'utf8');
const bufor = (f) => {
  const q = fs.readFileSync(f);
  return q.buffer.slice(q.byteOffset, q.byteOffset + q.length);
};
// model, z którym program dostaje każdą część (raz Nastran, raz CalculiX)
const MODEL = {
  wspornik: 'wspornik-tet10',
  plyta: 'plyta-hex20',
  korbowod: 'korbowod-tet10',
  dzwignia: 'dzwignia-hex8',
  wal: 'wal-penta15',
};
function baza(nazwa) {
  const f = `${K}/dane/modele/${MODEL[nazwa] || nazwa}`;
  return fs.existsSync(f + '.bdf')
    ? B.przygotuj(N.bdf(tekst(f + '.bdf')), N.op2(bufor(f + '.op2')))
    : B.przygotuj(C.inp(tekst(f + '.inp')), C.frd(tekst(f + '.frd')));
}
const ile = 10; // tonów w pomiarze
function wczytaj(nazwa) {
  const M = baza(nazwa);
  const odcisk = crypto
    .createHash('sha1')
    .update(tekst(`${K}/silnik/obcy.js`).split('function dopasuj(')[0])
    .update(tekst(`${K}/silnik/bryly.js`))
    .update(tekst(`${K}/silnik/model.js`))
    .update(MODEL[nazwa] || nazwa)
    .digest('hex')
    .slice(0, 12);
  const kat = `${require('os').tmpdir()}/stetoskop-hipotezy`;
  const pl = `${kat}/${nazwa}-${odcisk}`;
  let T;
  if (fs.existsSync(pl + '.json')) {
    T = JSON.parse(tekst(pl + '.json'));
    T.mu = new Float32Array(bufor(pl + '.bin'));
  } else {
    T = O.hipotezy(M);
    fs.mkdirSync(kat, { recursive: true });
    fs.writeFileSync(pl + '.bin', Buffer.from(T.mu.buffer));
    fs.writeFileSync(pl + '.json', JSON.stringify({ ...T, mu: null }));
  }
  // jednostka długości modelu w metrach (modele Nastrana są w milimetrach)
  T.skala = M.E > 1e9 ? 1 : 1e-3;
  return { M, T, fm: O.tonyModelu(M, T) };
}
const wielkosc = (c) => (c.typ === 'pekniecie' ? sqrt((2 * c.A) / PI) : Math.cbrt((3 * c.V) / 2 / PI));
/* Pomiar w laboratorium: 5 sesji zdrowych, 3 bieżące, błąd jednego tonu 0,01%,
   do tego wspólne przesunięcie z niedokładnie odjętej temperatury 0,005%. */
const SZUM = +process.env.SZUM || 1e-4;
function pomiar(f0, f1, ziarno, n = ile) {
  const r = P.losowe(ziarno);
  const wsp = 5e-5 * r.n();
  const y = Float64Array.from(
    { length: n },
    (_, i) => log(f1[i] / f0[i]) + wsp + SZUM * (r.n() / sqrt(3) - r.n() / sqrt(5)),
  );
  const S = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) S[i * n + j] = 5e-5 ** 2 + (i === j ? SZUM ** 2 * (1 / 3 + 1 / 5) : 0);
  return { y, C: S, n };
}
const odl = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const czyt = (f) => JSON.parse(tekst(`${K}/dane/${f}.json`));
module.exports = { baza, wczytaj, pomiar, wielkosc, odl, czyt, ile, MODEL, SZUM, K, B, O, max };
