// Uruchamia wszystkie testy równolegle (domyślnie 4 naraz). npm test | npm run test:szybkie
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const SZYBKIE = [
  ['powloka.js'],
  ['mody.js', 'lopatka'],
  ['mody.js', 'most'],
  ['monitor.js'],
  ['robotnik.js', 'lopatka'],
  ['robotnik.js', 'tarcza'],
  ['robotnik.js', 'most'],
  ['scena.js'],
  ['cli.js'],
  ['paczka.js'],
  ['pudelko.js'],
  ['pliki.js'],
  ['cienkie.js'],
  ['magnes.js'],
  ['nagrania.js'],
];
const WOLNE = [
  ['mody.js', 'tarcza'],
  ['temperatura.js', 'lopatka', '60'],
  ['temperatura.js', 'tarcza', '60'],
  ['temperatura.js', 'most', '150'],
  ['sluch.js', '10', 'zero'],
  ['sluch.js', '10', 'cieplo'],
  ['sluch.js', '10', 'szum'],
  ['sluch.js', '6', 'masa'],
];
const PYTHON = process.env.PYTHON || path.join(process.env.HOME || '', 'dev/ripple/.venv/bin/python');

const zadania = [...SZYBKIE, ...(process.argv[2] === 'szybkie' ? [] : WOLNE)].map((a) => ({
  nazwa: a.join(' '),
  cmd: process.execPath,
  arg: [path.join(__dirname, a[0]), ...a.slice(1)],
}));
if (process.argv[2] !== 'szybkie') {
  if (fs.existsSync(PYTHON))
    zadania.push({
      nazwa: 'prawda/test_bryla.py',
      cmd: PYTHON,
      arg: ['-B', path.join(__dirname, '../prawda/test_bryla.py')],
    });
  else console.log('pominięty: prawda/test_bryla.py (ustaw PYTHON na interpreter z numpy i scipy)');
}

zadania.push({ nazwa: 'czujnik.py', cmd: 'python3', arg: ['-B', path.join(__dirname, 'czujnik.py')] });

let bledy = 0;
const start = Date.now();
const uruchom = (z) =>
  new Promise((gotowe) => {
    const t = Date.now();
    let tekst = '';
    const p = spawn(z.cmd, z.arg);
    p.stdout.on('data', (d) => (tekst += d));
    p.stderr.on('data', (d) => (tekst += d));
    p.on('close', (kod) => {
      console.log(`${kod ? 'ŹLE ' : 'ok  '} ${z.nazwa}  ${((Date.now() - t) / 1000).toFixed(1)} s`);
      if (kod) {
        bledy++;
        console.log(
          tekst
            .split('\n')
            .filter((l) => /ŹLE|BŁ|Error|WYJ|assert/i.test(l))
            .slice(0, 8)
            .join('\n') || tekst.slice(-600),
        );
      }
      gotowe();
    });
  });
(async () => {
  const kolejka = [...zadania];
  await Promise.all(
    Array.from({ length: +process.env.NARAZ || 4 }, async () => {
      while (kolejka.length) await uruchom(kolejka.shift());
    }),
  );
  console.log(
    bledy
      ? `\n${bledy} z ${zadania.length} testów nie przeszło`
      : `\nwszystkie ${zadania.length} testów przeszło, ${((Date.now() - start) / 1000).toFixed(0)} s`,
  );
  process.exitCode = bledy ? 1 : 0;
})();
