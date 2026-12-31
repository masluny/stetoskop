/* Blachy i belki: energia elementów na prawdziwym pliku z MSC Nastrana, na modelach z MYSTRANA i CalculiX-a i na wzorach ścisłych,
   marsz szczeliny po powierzchni, podatności z mechaniki pękania, czytniki kart i zapis Ansysa. */
const fs = require('fs');
const path = require('path');
const N = require('../silnik/nastran.js');
const C = require('../silnik/calculix.js');
const A = require('../silnik/ansys.js');
const B = require('../silnik/bryly.js');
const Ci = require('../silnik/cienkie.js');
const Md = require('../silnik/model.js');
const W = require('../silnik/wczytaj.js');
const Pd = require('../silnik/podglad.js');
const Pl = require('../silnik/plaskownik.js');
const K = path.join(__dirname, '..');
const { abs, max, sqrt, PI, hypot, cos, sin } = Math;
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
  ok(n, e !== null && w.test(e), e && e.slice(0, 130));
};
const tekst = (f) => fs.readFileSync(path.join(K, 'dane', f), 'utf8');
const buf = (f) => {
  const q = fs.readFileSync(path.join(K, 'dane', f));
  return q.buffer.slice(q.byteOffset, q.byteOffset + q.length);
};
const pr = (v) => (100 * v).toFixed(2) + '%';

// ───────── prawdziwy plik z MSC Nastrana: płyta z CQUAD4 pod obciążeniem, praca sił podana w F06 ─────────
{
  const m = N.bdf(tekst('obce/nastran/plate.bdf'));
  const f06 = tekst('obce/nastran/plate.f06').split(/\r?\n/);
  const start = f06.findIndex((l) => /D I S P L A C E M E N T\s+V E C T O R/.test(l));
  const u = new Map();
  for (let i = start + 1; i < start + 60; i++) {
    const q = /^[ 0]\s*(\d+)\s+G\s+(.*)$/.exec(f06[i]);
    if (q && !u.has(+q[1])) u.set(+q[1], q[2].trim().split(/\s+/).map(Number)); // prettier-ignore
  }
  const praca = Number(/^\s+1\s+\S+\s+(\S+)\s*$/.exec(f06[f06.findIndex((l) => /EXTERNAL WORK/.test(l)) + 1])[1]);
  const en = new Float64Array(1);
  for (const el of m.elementy) {
    const x = new Float64Array(24),
      a = new Float64Array(24),
      r = new Float64Array(24);
    el.w.forEach((v, i) => {
      const q = u.get(m.nr[v]);
      for (let c = 0; c < 3; c++) {
        x[3 * i + c] = m.X[3 * v + c];
        a[3 * i + c] = q[c];
        r[3 * i + c] = q[3 + c];
      }
    });
    Ci.elPowloki(
      el,
      { ...m.materialy[el.mat], rho: 1 },
      x,
      a,
      r,
      1,
      en,
      new Float64Array(1),
      new Float64Array(1),
      new Float64Array(48),
    );
  }
  ok(
    'MSC Nastran, CQUAD4: energia odkształcenia = praca sił z F06',
    u.size === 36 && abs(en[0] / 2 / praca - 1) < 0.05,
    `${(en[0] / 2).toExponential(3)} i ${praca.toExponential(3)}`,
  );
}

// ───────── modele z solwerów ─────────
const MOD = {};
for (const [n, gran] of [
  ['panel-quad', 0.025],
  ['ceownik-tri', 0.015],
  ['skrzynka-quad', 0.015],
  ['kadlub-quad', 0.015],
  ['rama-bar', 1e-4],
  ['stojak-bar', 1e-4],
]) {
  // prettier-ignore
  const m = N.bdf(tekst(`modele/${n}.bdf`));
  const M = (MOD[n] = B.przygotuj(m, N.obroc(m, N.op2(buf(`modele/${n}.op2`)))));
  ok(`MYSTRAN ${n}: energia zgodna`, M.kontrola.mediana < gran, pr(M.kontrola.mediana));
}
{
  const t = tekst('modele/kadlub-s8r.frd'),
    m = C.inp(tekst('modele/kadlub-s8r.inp'));
  const M = (MOD.s8r = B.przygotuj(m, C.zloz(m, C.frd(t), t)));
  ok(
    'CalculiX S8R: powłoka złożona z rozdmuchanych brył',
    M.kontrola.mediana < 0.02 && M.kontrola.sztywne === 6,
    pr(M.kontrola.mediana),
  );
  const a = MOD['kadlub-quad'].f.subarray(6, 14),
    b = M.f.subarray(6, 14);
  // MYSTRAN bez sztywności obrotu wokół normalnej wychodzi na zakrzywionej blasze o kilka procent za miękki
  ok(
    'ta sama część z dwóch programów: tony zgodne do 8%, ta sama kolejność',
    a.every((v, i) => abs(v / b[i] - 1) < 0.08),
    [...a].map((v, i) => pr(v / b[i] - 1)).join(' '),
  );
  blad(
    'CalculiX z OUTPUT=2D',
    () => C.zloz(m, C.frd(t), t.replace(/^ {4}3C[\s\S]*?^ -3/m, '    3C\n -3')),
    /OUTPUT=2D/,
  );
}

// ───────── wzory ścisłe ─────────
{
  // belka utwierdzona: 20 elementów, przemieszczenia ze wzoru Eulera, częstotliwość (1,8751)²…
  const L = 1,
    b = 0.02,
    h = 0.03,
    E = 2e11,
    ro = 7800,
    n = 20;
  const be = 1.8751040687;
  const si = (cos(be) + Math.cosh(be)) / (sin(be) + Math.sinh(be));
  const X = [],
    u = [],
    r = [];
  for (let i = 0; i <= n; i++) {
    const z = (be * i) / n;
    X.push((L * i) / n, 0, 0);
    u.push(0, Math.cosh(z) - cos(z) - si * (Math.sinh(z) - sin(z)), 0);
    r.push(0, 0, be * (Math.sinh(z) + sin(z) - si * (Math.cosh(z) - cos(z))));
  }
  const nr = Int32Array.from({ length: n + 1 }, (_, i) => i + 1);
  const f = (be ** 2 * sqrt((E * b * h ** 3) / 12 / (ro * b * h))) / 2 / PI;
  const model = {
    X: Float64Array.from(X),
    nr,
    elementy: Array.from({ length: n }, (_, i) => ({
      typ: 'bel2',
      mat: 'm',
      w: Int32Array.from([i, i + 1]),
      A: b * h,
      I1: (b * h ** 3) / 12,
      I2: (h * b ** 3) / 12,
      J: 1e-7,
      v: [0, 1, 0],
    })),
    materialy: { m: { E, nu: 0.3, rho: ro } },
  };
  const M = B.przygotuj(model, [{ n: 1, f, nr, u: Float64Array.from(u), r: Float64Array.from(r) }]);
  ok(
    'belka utwierdzona: częstotliwość ze wzoru Eulera',
    abs(M.kontrola.mody[0].fSpojna / f - 1) < 1e-4,
    pr(M.kontrola.mody[0].fSpojna / f - 1),
  );
}
{
  // Griffith: szczelina 2c w rozciąganej płycie oddaje πc²σ²h/E; zginanie w granicy Kirchhoffa (1+ν)/(3+ν)/3 tego
  const [c, h, E, nu] = [0.03, 1e-4, 7e10, 0.3];
  const q = Md.podatnosc(2 * c, h, E, nu, false);
  ok('szczelina w płycie: rozciąganie (Griffith)', abs((q[0] * E * h) / (2 * PI * c * c) - 1) < 1e-12);
  ok(
    'szczelina w cienkiej płycie: zginanie (Sih, Williams)',
    abs(q[2] / ((24 * PI * c * c * (1 + nu)) / (3 + nu) / E / h ** 3) - 1) < 0.01,
  );
  // belka z pęknięciem: tablicowa wartość dla czystego zginania, a/h = 0,5: Δθ·E'bh²/12M = 6π·∫ξF²dξ·… (Tada, Paris, Irwin: 5,93·(0,5/(1−0,5))²·…)
  const el = { A: 0.02 * 0.03, I1: (0.02 * 0.03 ** 3) / 12, I2: (0.03 * 0.02 ** 3) / 12 };
  const { C: P } = Ci.podatnoscBelki(el, { E, nu }, 0, 0.5);
  const x = 0.5,
    tada = 4 * (x / (1 - x)) ** 2 * (5.93 - 19.69 * x + 37.14 * x ** 2 - 35.84 * x ** 3 + 13.12 * x ** 4); // θ = σ/E'·V, σ = 6M/bh²
  const ja = P[1][1] / ((6 * (1 - nu * nu)) / (0.02 * 0.03 ** 2 * E));
  ok(
    'belka z pęknięciem do połowy: podatność obrotowa z tablic Tady',
    abs(ja / tada - 1) < 0.03,
    `${ja.toFixed(3)} i ${tada.toFixed(3)}`,
  );
}

// ───────── marsz po powierzchni ─────────
{
  // walec R=1 z trójkątów i ścianka w poprzek: linia śrubowa ma stałą długość, brzeg i zagięcie zatrzymują
  const [n, m] = [60, 20],
    R = 1,
    H = 2;
  const X = [],
    el = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i < n; i++) X.push(R * cos((2 * PI * i) / n), R * sin((2 * PI * i) / n), (H * j) / m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++)
      el.push({
        typ: 'pow4',
        mat: 'm',
        h: 0.01,
        w: [j * n + i, j * n + ((i + 1) % n), (j + 1) * n + ((i + 1) % n), (j + 1) * n + i],
      });
  const S = Ci.siatka({ X, elementy: el });
  const t = S.kto.findIndex((e) => e === 5 * n);
  const w = [0, 1, 2].map((i) => S.tr[3 * t + i]),
    p = [0, 1, 2].map((c) => (X[3 * w[0] + c] + X[3 * w[1] + c] + X[3 * w[2] + c]) / 3);
  const nn = S.nor[t];
  const styk = [-nn[1], nn[0], 0];
  const kat = 0.3,
    d = [cos(kat) * styk[0], cos(kat) * styk[1], sin(kat)];
  const r = Ci.marsz(S, t, p, d, nn, 4);
  const k = r.O[r.O.length - 1],
    kon = k.p.map((v, c) => v + (k.do - k.od) * k.d[c]);
  ok(
    'marsz po walcu: linia śrubowa trzyma kąt',
    r.koniec === 'dal' && abs(kon[2] - p[2] - 4 * sin(kat)) < 1e-9 && abs(hypot(kon[0], kon[1]) - R) < 0.01,
    `wzniesienie ${(kon[2] - p[2]).toFixed(4)}`,
  );
  const g = Ci.marsz(S, t, p, [0, 0, 1], nn, 9);
  ok('marsz do brzegu blachy', g.koniec === 'brzeg' && abs(g.s - (H - p[2])) < 1e-9);
  const z = Ci.marsz(
    Ci.siatka({ X: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 1, 1], elementy: [{ typ: 'pow4', mat: 'm', h: 0.01, w: [0, 1, 2, 3] }, { typ: 'pow4', mat: 'm', h: 0.01, w: [1, 4, 5, 2] }] }),
    0, [0.7, 0.2, 0], [1, 0, 0], [0, 0, 1], 2,
  ); // prettier-ignore
  ok('marsz zatrzymuje się na zagięciu 90°', z.koniec === 'zagiecie' && abs(z.s - 0.3) < 1e-9);
}

// ───────── karty Nastrana ─────────
{
  const G = 'GRID,1,,0.,0.,0.\nGRID,2,,1.,0.,0.\nGRID,3,,1.,1.,0.\nGRID,4,,0.,1.,0.\nMAT1,1,2.+11,,.3,7800.\n';
  const c = (s) => N.bdf('BEGIN BULK\n' + G + s + '\nENDDATA\n');
  let m = c('PSHELL,5,1,.02,1,,1\nCQUAD4,1,5,1,2,3,4,,.005\n,,,.01,.01,.03,.03');
  ok('CQUAD4: odsunięcie i grubości z elementu', m.elementy[0].z0 === 0.005 && abs(m.elementy[0].h - 0.02) < 1e-15);
  m = c('PSHELL,5,1,.02\nCTRIA3,1,5,1,2,3');
  ok('PSHELL bez MID2: sama membrana', m.elementy[0].typ === 'pow3' && m.elementy[0].bi === 0);
  blad('kompozyt', () => c('PCOMP,5\n,1,.001,0.,,1,.001,90.\nCQUAD4,1,5,1,2,3,4'), /kompozyt/);
  m = c('PBARL,7,1,,BOX\n,.06,.04,.002,.003\nCBAR,1,7,1,2,0.,1.,0.');
  const e = m.elementy[0];
  ok(
    'PBARL BOX: pole i momenty',
    abs(e.A - (0.06 * 0.04 - 0.054 * 0.036)) < 1e-12 &&
      abs(e.I1 - (0.06 * 0.04 ** 3 - 0.054 * 0.036 ** 3) / 12) < 1e-15,
  );
  m = c(
    'PBAR,7,1,1.-4,2.-9,3.-9,4.-9\nCBAR,1,7,1,2,4\n,,,0.,0.,.1,0.,0.,.1\nCONM2,9,3,,2.5\nCELAS2,10,1.+6,3,3\nRBE2,11,1,123456,3',
  );
  ok('CBAR: orientacja z węzła, odsunięte końce, masa i sprężyna', m.elementy[0].v.join() === '0,1,0' && m.elementy[0].wa.join() === '0,0,0.1' && m.masy[0].m === 2.5 && m.sprezyny[0].k === 1e6 && m.sprezyny[0].kon[0].d.join() === '0,0,1' && m.uwagi.some((u) => /RBE/.test(u))); // prettier-ignore
  blad('nieznany przekrój', () => c('PBARL,7,1,,HAT\n,1.,1.,1.,1.\nCBAR,1,7,1,2,0.,1.,0.'), /HAT/);
}

// ───────── Ansys: ten sam panel zapisany jako CDB i RST ─────────
{
  const M = MOD['ceownik-tri'],
    m = M.model;
  const i10 = (v) => String(v).padStart(10);
  const gr = [...new Set(m.elementy.map((e) => e.h))]; // sekcja na każdą grubość, na zmianę oba sposoby zapisu
  const cdb = [
    'ET, 1,181', 'MPDATA,R5.0, 1,EX  , 1, 1, ' + m.materialy['7'].E, 'MPDATA,R5.0, 1,NUXY, 1, 1, ' + m.materialy['7'].nu, 'MPDATA,R5.0, 1,DENS, 1, 1, ' + m.materialy['7'].rho,
    ...gr.flatMap((h, i) => [`SECTYPE, ${i + 3},SHELL, ,`, 'SECOFFSET, MID', ...(i % 2 ? [`SECDATA, ${h}, 1, 0.0, 3`] : ['SECBLOCK, 1', ` ${h}, 1, 0.0, 3`])]),
    'NBLOCK,6,SOLID', '(3i10,6e21.13e3)', ...[...m.nr].map((id, i) => i10(id) + i10(0) + i10(0) + [0, 1, 2].map((c) => m.X[3 * i + c].toExponential(13).padStart(21)).join('')), 'N,R5.3,LOC, -1,',
    'EBLOCK,19,SOLID', '(19i10)', ...m.elementy.map((e, i) => { const w = [...e.w].map((v) => m.nr[v]); return [1, 1, 1, gr.indexOf(e.h) + 3, 0, 0, 0, 0, 4, 0, i + 1, w[0], w[1], w[2], w[2]].map(i10).join(''); }), '        -1',
  ].join('\n'); // prettier-ignore
  // RST: nagłówek, indeksy i po jednym rekordzie na postać; tylko te pola, które czyta ansys.js
  const slowa = [];
  const rek = (dane, rodz) => {
    const o = slowa.length;
    const n = rodz === 'i' ? dane.length : 2 * dane.length;
    slowa.push(n, rodz === 'i' ? 0x80000000 | 0 : 0);
    if (rodz === 'i') slowa.push(...dane);
    else slowa.push(...new Int32Array(Float64Array.from(dane).buffer));
    slowa.push(n);
    return o;
  };
  const nw = m.nr.length,
    nm = 12;
  const std = Array(100).fill(0);
  std[0] = 12;
  rek(std, 'i');
  const naglowek = Array(80).fill(0);
  const gdzieH = rek(naglowek, 'i');
  rek([1, 2, 3, 4, 5, 6], 'i');
  const nod = rek([...m.nr], 'i');
  const U = N.op2(buf('modele/ceownik-tri.op2'));
  const poz = new Map();
  U[0].nr.forEach((id, i) => poz.set(id, i));
  const bazy = [];
  for (let k = 0; k < nm; k++) {
    const sol = Array(200).fill(0);
    sol[19] = 6;
    const o = rek(sol, 'i');
    const a = rek(
      [...m.nr].flatMap((id) => [
        ...U[k].u.subarray(3 * poz.get(id), 3 * poz.get(id) + 3),
        ...U[k].r.subarray(3 * poz.get(id), 3 * poz.get(id) + 3),
      ]),
      'd',
    );
    slowa[o + 2 + 10] = a - o;
    bazy.push(o);
  }
  const dsi = rek([...bazy, ...Array(nm).fill(0)], 'i');
  const tim = rek(U.slice(0, nm).map((t) => t.f), 'd'); // prettier-ignore
  const h = gdzieH + 2;
  Object.entries({ 2: nw, 3: nm, 4: 6, 7: 2, 8: nm, 10: dsi, 11: tim, 14: nod }).forEach(
    ([i, v]) => (slowa[h + +i] = v),
  );
  const V = new Int32Array(slowa);
  const mA = A.cdb(cdb),
    dA = A.rst(V.buffer);
  const Q = B.przygotuj(mA, dA);
  ok(
    'Ansys SHELL181 (zapis z dokumentacji): ta sama energia co z Nastrana',
    abs(Q.kontrola.mediana - M.kontrola.mediana) < 0.004 &&
      gr.length > 3 &&
      mA.elementy.every((e, i) => e.typ === 'pow3' && e.h === m.elementy[i].h),
    pr(Q.kontrola.mediana),
  );
  ok(
    'Ansys: uwaga, że powłok nie sprawdzono na prawdziwym pliku',
    mA.uwagi.some((u) => /nie był sprawdzony/.test(u)),
  );
}

// ───────── płaskownik i rysunek ─────────
{
  const z = Pl.zrob('300x30x5:stal'),
    M = B.przygotuj(z.model, z.drgania);
  const P = JSON.parse(tekst('plaskownik-prawda.json'));
  // sztuka z prawdy ma inne wymiary; nominalną liczy ten sam solver bryłowy w prawda/plaskownik.py
  const nom = [292.4, 805.6, 1578.0, 1665.1, 1696.4, 2605.1, 3352.0, 3883.7, 4419.5, 5081.6];
  ok(
    'płaskownik: tony jak z solvera w Pythonie',
    nom.every((v, i) => abs(M.f[i + 6] / v - 1) < 2e-3),
    pr(max(...nom.map((v, i) => abs(M.f[i + 6] / v - 1)))),
  );
  ok('płaskownik: prawda do próby ma cztery nacięcia', P.length === 4 && P[3].wezly.length === 2);
  blad('płaskownik: za krępy', () => Pl.wymiary('30x30x5'), /krępy/);
  blad('płaskownik: zły materiał', () => Pl.wymiary('300x30x5:drewno'), /materiału/);
  ok(
    'płaskownik: przecinek dziesiętny i polska nazwa',
    Pl.wymiary('300 × 30,5 x 5:Mosiądz').mat === 'mosiadz' && Pl.wymiary('300 × 30,5 x 5').szer === 0.0305,
  );
  for (const [n, M2] of [
    ['blacha', MOD['panel-quad']],
    ['belki', MOD['stojak-bar']],
    ['płaskownik', M],
  ]) {
    // prettier-ignore
    const G = Pd.siatka(M2, 0.05 * (M2.pole ? sqrt(M2.pole) : 300));
    const D = Pd.drgania(M2, G, 3);
    ok(
      `rysunek: ${n}`,
      G.P.length > 900 && G.P.every(isFinite) && G.N.every(isFinite) && D.W.every((w) => w.every(isFinite)),
      `${G.P.length / 9} trójkątów`,
    );
  }
  const o = W.opis(M, W.jednostki(M));
  ok(
    'opis płaskownika: masa 0,353 kg, bez uwag i błędu',
    /0,353 kg/.test(o.wiersze.join()) && !o.blad && !o.uwagi.length,
  );
}
console.log(bad ? 'BŁĘDY: ' + bad : 'cienkie: wszystko w porządku');
process.exitCode = bad ? 1 : 0;
