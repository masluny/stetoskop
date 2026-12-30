// Monitoring i CSV: syntetyczna konstrukcja z pogodą, zmianą i brakami; potem prawdziwy KW51 jako test regresji
const M = require('../silnik/monitor.js'),
  C = require('../silnik/csv.js'),
  K = require('../badania/kw51.js'),
  P = require('../silnik/pomiar.js'),
  { sin, PI, exp } = Math;
let bad = 0;
const ok = (n, c, s = '') => {
    console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
    if (!c) bad++;
  },
  rzuca = (f, r) => {
    try {
      f();
      return false;
    } catch (e) {
      return r.test(e.message);
    }
  };
function swiat(z, { dni = 300, krok = 1, zmiana = 0, od = 200, braki = 0.2, bezT = false } = {}) {
  const r = P.losowe(z),
    f0 = [2.1, 3.4, 5.2, 7.7],
    t = [],
    T = [],
    F = f0.map(() => []);
  let w = 0;
  for (let h = 0; h < dni * 24; h += krok) {
    w = 0.97 * w + r.n() * 0.6;
    const temp = 10 - 9 * Math.cos((2 * PI * h) / 8760) + 4 * sin((2 * PI * h) / 24) + w;
    t.push(h);
    T.push(bezT ? null : +temp.toFixed(1));
    f0.forEach((f, k) =>
      F[k].push(
        r.u() < braki
          ? null
          : f * exp(-0.0004 * (1 + k * 0.3) * temp + 0.0015 * r.n() + (h >= od * 24 ? zmiana * (k % 2 ? 1 : 0.4) : 0)),
      ),
    );
  }
  return { t, T, F };
}
{
  let fa = 0,
    dni = 0;
  for (let z = 1; z <= 6; z++) {
    const R = M.raport(swiat(z), 120 * 24);
    const N = R.nadzor.filter((w) => w.koniec > 120 * 24 + 168 && w.S !== null);
    fa += N.filter((w) => w.alarm).length;
    dni += N.length;
  }
  ok('zdrowa konstrukcja, 6 lat-światów: fałszywe alarmy ≤ 2% dni', fa / dni <= 0.02, `${fa}/${dni}`);
}
{
  const R = M.raport(swiat(9, { zmiana: -0.004 }), 120 * 24),
    d = R.zmiana && R.zmiana.dzien / 24;
  ok(
    'zmiana −0,4%: wykryta, data ±3 dni',
    d !== null && Math.abs(d - 200) <= 3,
    `dzień ${d}, alarm po ${(R.trwaly / 24 - 200).toFixed(0)} dniach`,
  );
  ok(
    'wielkość zmiany w granicach błędu',
    R.zmiana && Math.abs(R.zmiana.delta[1].d + 0.004) < 4 * R.zmiana.delta[1].sd + 3e-4,
    (R.zmiana.delta[1].d * 100).toFixed(3) + '%',
  );
}
{
  const R = M.raport(swiat(11, { krok: 24, zmiana: -0.006, dni: 420, od: 300 }), 220 * 24);
  ok(
    'pomiar raz dziennie też działa',
    R.zmiana && Math.abs(R.zmiana.dzien / 24 - 300) < 12,
    R.zmiana ? 'dzień ' + R.zmiana.dzien / 24 + ', okno ' + R.okno / 24 + ' dni' : 'brak',
  );
}
{
  const R = M.raport(swiat(9, { zmiana: -0.03 }), 120 * 24),
    d = R.zmiana.delta[1].d;
  ok('duża zmiana −3% nie jest przycinana', Math.abs(d + 0.03) < 0.002, (d * 100).toFixed(2) + '%');
}
{
  // tony zaokrąglone do 0,05 Hz prawie stoją w miejscu; pojedyncze skoki o działkę to nie zmiana konstrukcji
  const r = P.losowe(3);
  const t = Array.from({ length: 200 * 24 }, (_, h) => h);
  const D = {
    t,
    T: t.map(() => null),
    F: [2.12, 3.4, 5.21].map((f) => t.map(() => Math.round((f * (1 + 0.002 * r.n())) / 0.05) * 0.05)),
  };
  const N = M.raport(D, 100 * 24).nadzor.filter((w) => w.koniec > 107 * 24 && w.S !== null);
  ok(
    'tony zaokrąglone do 0,05 Hz: bez lawiny alarmów',
    N.filter((w) => w.alarm).length <= N.length * 0.1,
    `${N.filter((w) => w.alarm).length}/${N.length}`,
  );
}
ok('brak temperatury nie wywraca', M.raport(swiat(5, { bezT: true, dni: 120 }), 60 * 24).nadzor.length > 30);
ok(
  'za krótki okres zdrowy: czytelny błąd',
  rzuca(() => M.raport(swiat(5, { dni: 20 }), 20), /Za mało/),
);
{
  const a = C.wczytaj(
    'data;temperatura [°C];f1;f2\n2024-05-15 13:00;12,5;3,21;5,4\n15.05.2024 14:00;;3,22;\n2024-05-15 14:00;1;9;9\n',
  );
  ok(
    'CSV: średnik, przecinek dziesiętny, dwa zapisy daty, braki, duplikat',
    a.t.length === 2 &&
      a.t[1] - a.t[0] === 1 &&
      a.T[0] === 12.5 &&
      a.T[1] === null &&
      a.F[0][1] === 3.22 &&
      a.F[1][1] === null &&
      a.nazwy.join() === 'f1,f2',
  );
  const b = C.wczytaj('\uFEFFtime,T,"mode, 1",m2\r\n0,1,2.5,3\r\n1,2,2.6,NaN\r\n');
  ok('CSV: BOM, cudzysłów, CRLF, NaN', b.nazwy[0] === 'mode, 1' && b.F[1][1] === null && b.temperatura);
  ok('CSV: bez temperatury', C.wczytaj('czas,a,b\n0,1,2\n1,1,2\n').temperatura === false);
}
ok(
  'CSV: pusty plik',
  rzuca(() => C.wczytaj(''), /pusty/),
);
ok(
  'CSV: jedna kolumna',
  rzuca(() => C.wczytaj('a\n1\n2\n3'), /trzy kolumny/),
);
ok(
  'CSV: bez nagłówka',
  rzuca(() => C.wczytaj('1,2,3\n4,5,6\n7,8,9'), /nazwami kolumn/),
);
ok(
  'CSV: zły czas',
  rzuca(() => C.wczytaj('czas,a,b\nx,1,2\ny,1,2\nz,1,2'), /kolumny czasu/),
);
{
  const A = K.wczytaj('trening.json'),
    B = K.wczytaj('reszta.json'),
    D = { t: [...A.t, ...B.t], T: [...A.T, ...B.T], F: A.F.map((f, k) => [...f, ...B.F[k]]) },
    g = (s) => K.godz(A.start, s),
    t0 = Date.now(),
    R = M.raport(D, g('2019-03-01')),
    N = R.nadzor.filter((w) => w.koniec > g('2019-03-01') && w.koniec <= g('2019-05-15') && w.S !== null);
  ok('KW51: zdrowe miesiące bez alarmu', N.filter((w) => w.alarm).length === 0, N.length + ' dni');
  ok(
    'KW51: remont wykryty w tydzień, data 18 maja ± 3 dni',
    (R.trwaly - g('2019-05-15')) / 24 <= 7 && Math.abs(R.zmiana.dzien - g('2019-05-18')) <= 72,
    K.data(A.start, R.zmiana.dzien) + ', ' + (Date.now() - t0) + ' ms',
  );
}
console.log(bad ? 'BŁĘDY: ' + bad : 'monitor: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
