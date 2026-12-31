/* Ciężarki: wzór na masę punktową, dobór miejsc, tabela pomiarów i całe badanie na prawdziwych tonach naciętego płaskownika
   (policzonych solverem bryłowym): z ciężarkami program ma wskazać właściwe z czterech symetrycznych miejsc. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const B = require('../silnik/bryly.js');
const O = require('../silnik/obcy.js');
const Mg = require('../silnik/magnes.js');
const Pl = require('../silnik/plaskownik.js');
const T = require('../silnik/tony.js');
const W = require('../silnik/wczytaj.js');
const Wn = require('../silnik/wnioski.js');
const P = require('../silnik/pomiar.js');
const DANE = require('../silnik/obcy-dane.js');
const K = path.join(__dirname, '..');
const { abs, hypot, max } = Math;
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const blad = (n, f, w) => {
  let e = null;
  try {
    f();
  } catch (q) {
    e = q.message;
  }
  ok(n, e !== null && w.test(e), e && e.slice(0, 140));
};
const z = Pl.zrob('300x30x5:stal');
const M = B.przygotuj(z.model, z.drgania),
  j = W.jednostki(M);
const tab = O.hipotezy(M);
const prawda = JSON.parse(fs.readFileSync(path.join(K, 'dane/plaskownik-prawda.json'), 'utf8'));
const c = prawda[3]; // nacięcie z ciężarkami
const tony10 = Array.from({ length: 10 }, (_, i) => i);

// ───────── fizyka ciężarka ─────────
{
  // tony zdrowej sztuki z ciężarkami: przewidywanie kontra solver bryłowy (inna siatka, ciężarek z denkiem, nie punkt)
  const pkt = c.wezly.map((w) => Mg.zNumeru(M, tab, w));
  const m = c.kg / 1000;
  for (const k of [1, 2]) {
    const Q = Mg.przygotuj(M, tab.bud, tab, pkt.slice(0, k), m, 0.01, tony10);
    // tony 4 i 5 leżą w tej sztuce w odwrotnej kolejności niż na rysunku, więc ich tu nie porównujemy
    const r = tony10.filter((i) => i !== 3 && i !== 4).map((i) => abs(Math.log(Q.f[i]) - Math.log(c.zdrowy[k][i] / c.zdrowy[0][i]))); // prettier-ignore
    ok(
      `${k} ciężarek(i) 5 g: spadek tonów jak w solverze bryłowym`,
      max(...r) < 1.5e-3,
      'największa różnica ' + max(...r).toExponential(1),
    );
  }
  // bardzo mała masa: zmiana to −½·m·|φ|²
  const u = pkt[0].u,
    Q = Mg.przygotuj(M, tab.bud, tab, [pkt[0]], m / 1000, 0.01, tony10);
  const e = tony10.map((i) => {
    const f2 = [0, 1, 2].reduce((s, q) => s + u[q * M.nm + i + 6] ** 2, 0);
    return abs(Math.log(Q.f[i]) + (0.5 * m * f2) / 1000);
  });
  ok('mała masa: wzór Rayleigha', max(...e) < 1e-7, max(...e).toExponential(1));
}
// ───────── dobór miejsc ─────────
{
  const p = Mg.plan(M, tab, DANE, Wn, O, { kg: 1000, wM: 1e-3, blad: 1e-4 });
  const r = 1000 * Mg.promien(p.gramy / 1000, 1);
  ok(
    'plan: 5 g, dwa miejsca, denko mieści się na płaskowniku',
    p.gramy === 5 &&
      p.punkty.length === 2 &&
      p.punkty.every((q) => q.p[0] > 0.7 * r && q.p[0] < 300 - 0.7 * r && q.p[1] > 0.7 * r && q.p[1] < 30 - 0.7 * r),
    p.punkty.map((q) => q.p.map((v) => v.toFixed(0)).join(' ')).join(' | '),
  );
  ok(
    'plan: poza osiami symetrii',
    p.punkty.every((q) => abs(q.p[0] - 150) > 10 && abs(q.p[1] - 15) > 3),
  );
  ok(
    'plan: pomyłek ubywa z każdym ciężarkiem',
    p.bez > p.z[0] && p.z[0] > p.z[1],
    [p.bez, ...p.z].map((v) => v.toFixed(2)).join(' → '),
  );
}
// ───────── tabela ─────────
const r = P.losowe(100);
const w = (st, cz, f, k = 1e-4) =>
  [st, '20', cz, ...f.slice(0, 10).map((v) => (v * (1 + k * r.n())).toFixed(3))].join(';');
const N1 = String(c.wezly[0]),
  N2 = c.wezly.join('+');
const tabela = (zmien = (f) => f) => {
  const L = ['stan;temperatura;ciezarek;' + tony10.map((i) => 'ton ' + (i + 1)).join(';')];
  ['', N1, N2].forEach((n, k) => {
    for (let q = 0; q < 5; q++) L.push(w('zdrowy', n, c.zdrowy[k]));
    for (let q = 0; q < 3; q++) L.push(w('teraz', n, zmien(c.uszkodzony[k], k)));
  });
  return L.join('\n');
};
const dobra = tabela();
{
  const t = T.wczytaj(dobra, { blad: 1e-4 });
  ok(
    'tabela: dwa zestawy ciężarków od mniejszego',
    t.ciezarki.map((q) => q.wezly.join('+')).join(' ') === `${N1} ${N2}` && !t.bezPary.length,
  );
  ok('tabela: zwykły pomiar nie zależy od wierszy z ciężarkami', abs(t.f0[0] - c.zdrowy[0][0]) < 0.05 && t.n === 10);
  const bez = dobra.split('\n').filter((l) => !(l.startsWith('teraz') && l.includes(`;${N2};`))).join('\n'); // prettier-ignore
  ok('tabela: zestaw bez pomiaru „teraz” jest zgłoszony', T.wczytaj(bez, { blad: 1e-4 }).bezPary[0].brak === 'teraz');
  blad(
    'tabela: numer węzła z literą',
    () => T.wczytaj(dobra.replace(`;${N1};`, ';A1;'), { blad: 1e-4 }),
    /numer węzła/,
  );
  blad(
    'tabela: same wiersze z ciężarkami',
    () =>
      T.wczytaj(
        dobra
          .split('\n')
          .filter((l) => !/;20;;/.test(l))
          .join('\n'),
        { blad: 1e-4 },
      ),
    /bez ciężarka/,
  );
}
// ───────── całe badanie ─────────
const zbadaj = (csv, gramy = 5) => O.zbadaj(M, tab, T.wczytaj(csv, { blad: 1e-4 }), DANE, Wn, j, { gramy });
const odl = (p) => hypot(p.p[0] - 1000 * c.x, p.p[1] - 500 * c.glebokosc);
const samo = dobra.split('\n').map((l) => l.split(';').filter((_, i) => i !== 2).join(';')).filter((_, i) => i < 9).join('\n'); // prettier-ignore
const a = zbadaj(samo, null),
  b = zbadaj(dobra);
ok(
  'bez ciężarków: kilka symetrycznych miejsc, prawdziwe wśród nich',
  a.plamy.length >= 3 && Math.min(...a.plamy.map(odl)) < 12 && a.plamy[0].masa < 0.7,
  a.plamy.map((p) => `${p.p[0].toFixed(0)},${p.p[1].toFixed(0)}`).join(' | '),
);
ok(
  'bez ciężarków: podpowiedź, że by pomogły',
  a.uwagi.some((u) => /ciężarki/.test(u)),
);
ok(
  'z ciężarkami: jedno miejsce, właściwe',
  odl(b.plamy[0]) < 8 && b.plamy[0].masa / b.plamy.reduce((s, p) => s + p.masa, 0) > 0.9,
  `${b.plamy[0].p[0].toFixed(0)}, ${b.plamy[0].p[1].toFixed(0)} mm, naprawdę ${1000 * c.x}, ${500 * c.glebokosc}`,
);
ok(
  'z ciężarkami: mniejszy obszar',
  b.ciezarki.ile === 2 && b.ciezarki.po < b.ciezarki.przed,
  `${(100 * b.ciezarki.przed).toFixed(1)}% → ${(100 * b.ciezarki.po).toFixed(1)}%`,
);
ok(
  'długość nacięcia w podanym przedziale (z dokładnością do siatki wielkości)',
  b.wielkosc.od < 7.2 && b.wielkosc.doo > 5,
  b.wielkoscOpis,
);
{
  // przyklejony od nowa o ok. 0,5 mm obok: tony z ciężarkiem uciekają o kilka promili, każdy inaczej
  const q = P.losowe(4);
  const prz = tony10.map(() => 2.5e-3 * q.n());
  const e = zbadaj(tabela((f, k) => (k ? f.map((v, i) => v * (1 + (prz[i] || 0))) : f)));
  ok(
    'ciężarek przyklejony od nowa: pomiar odrzucony z wyjaśnieniem',
    !e.ciezarki && e.uwagi.some((u) => /od nowa/.test(u)),
    e.uwagi.find((u) => /od nowa/.test(u))?.slice(0, 90),
  );
  ok('…a wynik jest taki jak bez ciężarków', abs(e.obszar.length - a.obszar.length) < 0.6 * a.obszar.length);
}
blad('ciężarki bez masy', () => zbadaj(dobra, null), /ile gramów/);
blad('zła masa', () => zbadaj(dobra, 50), /masę/);
blad('nieistniejący węzeł', () => zbadaj(dobra.replaceAll(`;${N1}`, ';99999')), /nie ma węzła 99999/);
{
  const L = dobra.split('\n');
  const zdr = [L[0], ...L.filter((l) => l.startsWith('zdrowy'))];
  const jak = [zdr[0], ...['', N1, N2].flatMap((n, k) => [1, 2, 3].map(() => w('zdrowy', n, c.zdrowy[k])).concat([1, 2].map(() => w('teraz', n, c.zdrowy[k]))))].join('\n'); // prettier-ignore
  ok('zdrowy z ciężarkami: brak alarmu', zbadaj(jak).uszkodzony === false);
}
// ───────── wiersz poleceń ─────────
{
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-magnes-'));
  fs.writeFileSync(path.join(D, 'tony.csv'), dobra);
  const run = (...x) =>
    spawnSync(process.execPath, [path.join(K, 'stetoskop.js'), 'model', 'płaskownik:300x30x5:stal', ...x], {
      encoding: 'utf8',
      cwd: D,
    });
  let q = run('--pomiary', 'tony.csv', '--blad', '0,01', '--ciezarek', '5');
  ok('polecenie model z ciężarkami: kod 2', q.status === 2 && /Bez ciężarków byłoby to/.test(q.stdout), q.stderr);
  q = run('--paszport');
  ok(
    'polecenie --paszport',
    q.status === 0 && /Przyklej na mocny klej ciężarek 5 g/.test(q.stdout) && /zdrowy;20,0;\d+\+\d+/.test(q.stdout),
    q.stderr,
  );
  q = run('--paszport', '--pomiary', 'tony.csv');
  ok('--paszport razem z --pomiary: kod 1', q.status === 1);
  fs.rmSync(D, { recursive: true });
}
console.log(bad ? 'BŁĘDY: ' + bad : 'magnes: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
