/* Import obcych modeli: pliki z prawdziwych solwerów (Nastran, Ansys, CalculiX, MYSTRAN), zapis w różnych odmianach,
   układy współrzędnych, pomylone pliki, a potem całe badanie w Node, w wierszu poleceń i w wątku strony. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const N = require('../silnik/nastran.js');
const C = require('../silnik/calculix.js');
const A = require('../silnik/ansys.js');
const B = require('../silnik/bryly.js');
const O = require('../silnik/obcy.js');
const T = require('../silnik/tony.js');
const W = require('../silnik/wczytaj.js');
const Wn = require('../silnik/wnioski.js');
const DANE = require('../silnik/obcy-dane.js');
const P = require('../silnik/pomiar.js');
const K = path.join(__dirname, '..');
const { abs, max } = Math;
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
const blisko = (a, b, t) => a.length === b.length && a.every((v, i) => abs(v - b[i]) <= t * max(1e-12, abs(b[i])));

(async () => {
  // ───────── funkcje kształtu ─────────
  for (const t of Object.keys(B.BAZA)) {
    const F = B.typ(t),
      p = { hex: [0.3, -0.2, 0.5], pir: [0.2, -0.1, 0.4], tet: [0.2, 0.3, 0.25], pri: [0.2, 0.3, 0.25] }[F.r];
    const k = F.ksztalt(p),
      h = 1e-5;
    const kw = (q) =>
      0.3 + q[0] - 2 * q[1] + 0.7 * q[2] + (F.n > F.nn ? q[0] * q[1] + 0.4 * q[2] * q[2] - q[0] * q[0] : 0);
    const w = F.wezly.reduce((s, q, i) => s + kw(q) * k.N[i], 0);
    const poch = [0, 1, 2].every((c) => {
      const a = [...p],
        b = [...p];
      a[c] += h;
      b[c] -= h;
      return abs((kw(a) - kw(b)) / 2 / h - F.wezly.reduce((s, q, i) => s + kw(q) * k.D[3 * i + c], 0)) < 1e-6;
    });
    ok(`${t}: odtwarza pole ${F.n > F.nn ? 'kwadratowe' : 'liniowe'} i jego pochodne`, abs(w - kw(p)) < 1e-12 && poch);
  }

  // ───────── prawdziwe pliki ─────────
  const msc = N.f06(tekst('obce/nastran/mode_solid_shell_bar.f06')),
    mscB = N.op2(buf('obce/nastran/mode_solid_shell_bar.op2'));
  ok(
    'MSC Nastran F06',
    blisko(
      msc.map((t) => t.f),
      [71.26832, 75.95746, 125.7872],
      1e-6,
    ) && msc[0].nr.length === 25,
  );
  ok(
    'MSC Nastran OP2 = F06',
    mscB.every((t, i) => abs(t.f / msc[i].f - 1) < 1e-6 && t.u.every((v, k) => abs(v - msc[i].u[k]) < 2e-6)),
  );
  ok('stary układ F06', N.f06(tekst('obce/nastran/beam_modes.f06')).length === 10);
  const rst = A.rst(buf('obce/ansys/file.rst'));
  // częstotliwości podane w dokumentacji pymapdl-reader dla tego pliku
  ok(
    'Ansys RST: częstotliwości z dokumentacji',
    blisko(
      rst.map((t) => t.f),
      [7366.49503969, 7366.49503969, 11504.89523664, 17285.70459456, 17285.70459457, 20137.19299035],
      1e-9,
    ),
  );
  const hb = A.cdb(tekst('obce/ansys/HexBeam.cdb'));
  const kan = B.przygotuj(hb, A.rst(buf('obce/ansys/beam_modal_cantilever.rst')));
  ok(
    'Ansys CDB + RST: energia zgodna z częstotliwością',
    kan.kontrola.mediana < 0.02 && abs(kan.V - 5) < 1e-9,
    (100 * kan.kontrola.mediana).toFixed(2) + '%',
  );
  ok('pomylona para Ansysa wykryta', B.przygotuj(hb, rst).kontrola.mediana > 0.5);
  ok(
    'zdegenerowane kostki: czworościan, ostrosłup, graniastosłup, kostka',
    ['tet10', 'pir13', 'pri15', 'hex20'].join() ===
      [
        [1, 2, 3, 3, 4, 4, 4, 4],
        [1, 2, 3, 4, 5, 5, 5, 5],
        [1, 2, 3, 3, 4, 5, 6, 6],
        [1, 2, 3, 4, 5, 6, 7, 8],
      ]
        .map((w) => A.rozplacz([...w, ...Array(12).fill(9)], true)[0])
        .join(),
  );

  const MOD = {};
  for (const [n, gran] of [
    ['wspornik-tet10', 1e-4],
    ['dzwignia-hex8', 0.015],
    ['plyta-hex20', 1e-3],
    ['korbowod-hex20', 1e-3],
    ['dzwignia-tet10', 1e-3],
    ['wal-penta15', 3e-3],
  ]) {
    const bdf = fs.existsSync(path.join(K, 'dane/modele', n + '.bdf'));
    const m = bdf ? N.bdf(tekst(`modele/${n}.bdf`)) : C.inp(tekst(`modele/${n}.inp`));
    const M = (MOD[n] = B.przygotuj(m, bdf ? N.op2(buf(`modele/${n}.op2`)) : C.frd(tekst(`modele/${n}.frd`))));
    ok(
      `${bdf ? 'MYSTRAN' : 'CalculiX'} ${n}: energia zgodna`,
      M.kontrola.mediana < gran,
      (100 * M.kontrola.mediana).toFixed(3) + '%' + (M.kontrola.skupiona ? ', masa skupiona' : ''),
    );
  }

  // ───────── odmiany zapisu BDF: ten sam model na cztery sposoby ─────────
  const wzor = N.bdf(tekst('modele/dzwignia-hex8.bdf'));
  const karty = N.karty(tekst('modele/dzwignia-hex8.bdf'));
  const wolny =
    'BEGIN BULK\n' +
    karty
      .map((k) => {
        const p = k.slice();
        while (p.length > 1 && p[p.length - 1] === '') p.pop();
        let s = p.slice(0, 9).join(',');
        for (let i = 9; i < p.length; i += 8) s += '\n,' + p.slice(i, i + 8).join(',');
        return s;
      })
      .join('\n') +
    '\nENDDATA\n';
  const tenSam = (m, t = 1e-9) =>
    m.nr.length === wzor.nr.length &&
    m.X.every((v, i) => abs(v - wzor.X[i]) < t) &&
    m.elementy.every((e, i) => e.w.join() === wzor.elementy[i].w.join());
  ok('BDF: zapis z przecinkami', tenSam(N.bdf(wolny)));
  ok(
    'BDF: komentarze, tabulatory, małe litery',
    tenSam(
      N.bdf(
        '$ naglowek\n' +
          tekst('modele/dzwignia-hex8.bdf')
            .replace(/^SPC1,1,123,(\d+),/gm, 'spc1\t1\t123\t$1\t')
            .replace(/^CHEXA /gm, 'chexa ')
            .replace(/^(MAT1\*.*)$/m, '$1 $ stal'),
      ),
    ),
  );
  ok(
    'BDF: liczby 7.+7, 2.9-3, 1.5D+2',
    N.liczba('7.+7') === 7e7 && N.liczba('2.9-3') === 2.9e-3 && N.liczba('1.5D+2') === 150 && N.liczba('-.5') === -0.5,
  );
  const [gora, dol] = [
    wolny.split('\n').filter((l) => /^GRID/.test(l)),
    wolny.split('\n').filter((l) => !/^GRID/.test(l)),
  ];
  const zInc = dol.join('\n').replace('BEGIN BULK', "BEGIN BULK\nINCLUDE 'wezly.inc'");
  ok('BDF: INCLUDE', tenSam(N.bdf(zInc, (n) => (n === 'wezly.inc' ? gora.join('\n') : null))));
  blad('BDF: brak dołączonego pliku', () => N.bdf(zInc, () => null), /wezly\.inc/);

  // węzły podane w układzie walcowym, a przemieszczenia w kulistym: po obrocie ma wyjść to samo
  const wek = [0.3, 0.5, 0.81],
    lw = Math.hypot(...wek);
  const k3 = wek.map((v) => v / lw),
    A0 = [12, -7, 30];
  const Bp = A0.map((v, i) => v + 10 * k3[i]),
    Cp = [A0[0] + 5, A0[1] + 1, A0[2]];
  const uklady = `CORD2C,5,,${[...A0, ...Bp]
    .map((v) => v.toFixed(9))
    .slice(0, 6)
    .join(',')}\n,${Cp.join(',')}\nCORD2S,6,,${[...A0, ...Bp].map((v) => v.toFixed(9)).join(',')}\n,${Cp.join(',')}`;
  const sam = N.bdf(
    'BEGIN BULK\n' +
      uklady +
      '\n' +
      wolny
        .split('\n')
        .slice(1)
        .join('\n')
        .replace(/^(GRID,\d+),(.*)$/gm, (_, a, r) => {
          const p = r.split(',');
          while (p.length < 4) p.push('');
          return `${a},${p.slice(0, 4).join(',')},6`;
        }),
  );
  // przeliczamy położenia na układ walcowy 5 niezależnym wzorem
  const p5 = Cp.map((v, i) => v - A0[i]);
  const s5 = p5[0] * k3[0] + p5[1] * k3[1] + p5[2] * k3[2];
  const e1 = p5.map((v, i) => v - s5 * k3[i]),
    l1 = Math.hypot(...e1);
  const x5 = e1.map((v) => v / l1),
    y5 = [k3[1] * x5[2] - k3[2] * x5[1], k3[2] * x5[0] - k3[0] * x5[2], k3[0] * x5[1] - k3[1] * x5[0]];
  const nrW = new Map([...wzor.nr].map((id, i) => [id, i]));
  const walc = N.bdf(
    'BEGIN BULK\n' +
      uklady +
      '\n' +
      wolny
        .split('\n')
        .slice(1)
        .join('\n')
        .replace(/^GRID,(\d+),.*$/gm, (_, id) => {
          const i = nrW.get(+id);
          const d = [0, 1, 2].map((c) => wzor.X[3 * i + c] - A0[c]);
          const [a, b, c] = [x5, y5, k3].map((e) => e[0] * d[0] + e[1] * d[1] + e[2] * d[2]);
          return `GRID,${id},5,${Math.hypot(a, b)},${(Math.atan2(b, a) * 180) / Math.PI},${c}`;
        }),
  );
  ok('BDF: węzły w układzie walcowym', tenSam(walc, 1e-6));
  const U0 = N.op2(buf('modele/dzwignia-hex8.op2')),
    U1 = N.op2(buf('modele/dzwignia-hex8.op2'));
  // przemieszczenia przeliczone na układ kulisty 6, tak jak wypisałby je Nastran
  for (const t of U1)
    t.nr.forEach((id, i) => {
      const R = sam.obroty.get(id);
      const u = [...t.u.subarray(3 * i, 3 * i + 3)];
      R.forEach((e, c) => (t.u[3 * i + c] = e[0] * u[0] + e[1] * u[1] + e[2] * u[2]));
    });
  ok(
    'kierunki układu kulistego są prostopadłe',
    [...sam.obroty.values()].every(
      (R) =>
        abs(R[0][0] * R[1][0] + R[0][1] * R[1][1] + R[0][2] * R[1][2]) < 1e-12 && abs(Math.hypot(...R[2]) - 1) < 1e-12,
    ),
  );
  N.obroc(sam, U1);
  ok(
    'przemieszczenia w układzie węzła wracają do globalnego',
    U1.every((t, k) => t.u.every((v, i) => abs(v - U0[k].u[i]) < 1e-4)),
  );
  blad(
    'złożenie Abaqusa',
    () => C.inp(tekst('modele/plyta-hex20.inp').replace('*NODE', '*Instance, name=a, part=p\n1.,0.,0.\n*NODE')),
    /jedną część/,
  );

  // ───────── komunikaty ─────────
  const pl = (n, f) => ({ nazwa: n, bufor: buf(f) });
  blad('sam model', () => W.pliki([pl('a.bdf', 'modele/dzwignia-hex8.bdf')]), /Brakuje pliku wyników/);
  blad(
    'wyniki z innego programu',
    () => W.pliki([pl('a.bdf', 'modele/dzwignia-hex8.bdf'), pl('a.frd', 'modele/plyta-hex20.frd')]),
    /nie pasuje/,
  );
  blad('ucięty OP2', () => N.op2(buf('modele/dzwignia-hex8.op2').slice(0, 50001)), /ucięty|uszkodzony/);
  blad('ucięty RST', () => A.rst(buf('obce/ansys/file.rst').slice(0, 60000)), /ucięty|uszkodzony/);
  blad('to nie OP2', () => N.op2(buf('modele/plyta-hex20.inp')), /nie wygląda/);
  blad(
    'nic do policzenia',
    () => N.bdf('BEGIN BULK\nGRID,1,,0.,0.,0.\nGRID,2,,1.,0.,0.\nCBUSH,1,1,1,2\nENDDATA\n'),
    /CBUSH/,
  );
  blad(
    'powłoki bez obrotów w wynikach',
    () => {
      const m = N.bdf(tekst('modele/panel-quad.bdf'));
      B.przygotuj(
        m,
        N.op2(buf('modele/panel-quad.op2')).map((t) => ({ ...t, r: undefined })),
      );
    },
    /obrotów/,
  );
  blad(
    'materiał bez gęstości',
    () =>
      B.przygotuj(
        C.inp(tekst('modele/plyta-hex20.inp').replace(/\*DENSITY\n.*\n/, '')),
        C.frd(tekst('modele/plyta-hex20.frd')),
      ),
    /gęstości/,
  );
  ok(
    'rozpoznanie po treści, nie po nazwie',
    W.rodzaj(pl('model.dat', 'modele/dzwignia-hex8.bdf')) === 'nastran' &&
      W.rodzaj(pl('model.dat', 'obce/ansys/HexBeam.cdb')) === 'ansys' &&
      W.rodzaj(pl('x.txt', 'modele/plyta-hex20.inp')) === 'calculix',
  );

  // ───────── dopasowanie tonów ─────────
  const fm = [100, 150, 210, 215, 300, 420, 500, 610, 700, 820, 900];
  const pom = [0, 1, 2, 3, 5, 6, 7, 8].map((i) => fm[i] * 1.03 * (1 + 0.002 * Math.sin(i * 5)));
  ok('tony: pominięty piąty i wspólna skala 3%', O.dopasuj(fm, pom).p.join() === '0,1,2,3,5,6,7,8');

  // ───────── całe badanie ─────────
  const M = MOD['korbowod-hex20'],
    tab = O.hipotezy(M, { miejsc: 350 });
  const csv = fs.readFileSync(path.join(K, 'strona/dane/przyklad/korbowod-tony.txt'), 'utf8');
  const j = W.jednostki(M);
  const bad1 = O.zbadaj(M, tab, T.wczytaj(csv, { blad: 1e-4 }), DANE, Wn, j);
  const odl = Math.min(...bad1.plamy.slice(0, 3).map((p) => Math.hypot(p.p[0] - 0.04, p.p[1] - 0.018, p.p[2] - 0.012)));
  ok(
    'pęknięty korbowód: rodzaj, miejsce w pierwszej trójce, wielkość',
    bad1.rodzaj === 'pekniecie' && odl < 0.009 && bad1.wielkosc.od < 0.0062 && bad1.wielkosc.doo > 0.0062,
    `${(1000 * odl).toFixed(1)} mm od prawdy`,
  );
  const zdr = csv.split('\n').filter((l) => !l.startsWith('teraz'));
  const zdrowy = [...zdr.slice(0, 5), ...zdr.slice(5, 7).map((l) => l.replace('zdrowy', 'teraz'))].join('\n');
  ok(
    'zdrowy korbowód: bez uszkodzenia',
    O.zbadaj(M, tab, T.wczytaj(zdrowy, { blad: 1e-4 }), DANE, Wn, j).uszkodzony === false,
  );
  // temperatura o 12 °C wyższa bez uszkodzenia
  const r = P.losowe(8);
  const w = (s, Tm) =>
    [s, Tm, ...M.f.slice(6, 16).map((f) => (f * 1.01 * (1 - 2.6e-4 * (Tm - 20) + 1e-4 * r.n())).toFixed(3))].join(';');
  const ciep = [
    'stan;temperatura;' + Array.from({ length: 10 }, (_, i) => 'f' + i).join(';'),
    w('zdrowy', 19),
    w('zdrowy', 21),
    w('zdrowy', 20),
    w('teraz', 32),
    w('teraz', 33),
  ].join('\n');
  ok(
    'sama temperatura +12 °C: bez uszkodzenia',
    !O.zbadaj(M, tab, T.wczytaj(ciep, { blad: 1e-4 }), DANE, Wn, j).uszkodzony,
  );
  const bezT = ciep
    .split('\n')
    .map((l) =>
      l
        .split(';')
        .filter((_, i) => i !== 1)
        .join(';'),
    )
    .join('\n');
  const rb = O.zbadaj(M, tab, T.wczytaj(bezT, { blad: 1e-4 }), DANE, Wn, j);
  ok('ta sama próba bez kolumny temperatury: „zmiana całej części”, nie pęknięcie', rb.rodzaj === 'ogolna', rb.rodzaj);
  blad(
    'inna część',
    () =>
      O.zbadaj(
        MOD['wal-penta15'],
        { ...tab, obs: Array.from({ length: 20 }, (_, i) => i + 6) },
        T.wczytaj(csv, { blad: 1e-4 }),
        DANE,
        Wn,
        j,
      ),
    /nie pasują do modelu/,
  );
  blad('CSV bez kolumny stan', () => T.wczytaj('a;b;c\n1;2;3\n', {}), /stan/);
  blad('CSV: zły stan', () => T.wczytaj('stan;a;b;c;d\nzdrowy;1;2;3;4\njutro;1;2;3;4', {}), /Wiersz 3/);
  blad('CSV: za mało tonów', () => T.wczytaj('stan;a;b\nzdrowy;1;2\nteraz;1;2', {}), /co najmniej 4/);

  // ───────── wiersz poleceń ─────────
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-pliki-'));
  fs.writeFileSync(path.join(D, 'tony.csv'), csv);
  const run = (...a) =>
    spawnSync(process.execPath, [path.join(K, 'stetoskop.js'), 'model', ...a], { encoding: 'utf8', cwd: D });
  const f = (n) => path.join(K, 'dane/modele', n);
  let q = run(f('korbowod-hex20.inp'), f('korbowod-hex20.frd'), '--pomiary', 'tony.csv', '--blad', '0,01', '--json');
  ok('polecenie model: kod 2 i JSON', q.status === 2 && JSON.parse(q.stdout).rodzaj === 'pekniecie', q.stderr);
  q = run(f('wspornik-tet10.bdf'), f('wspornik-tet10.f06'));
  ok('polecenie model bez pomiarów: sprawdza pliki', q.status === 0 && /Zgodność plików: 0,00%/.test(q.stdout));
  q = run(f('wspornik-tet10.bdf'), f('dzwignia-hex8.op2'));
  ok('polecenie model: pomylone pliki, kod 1', q.status === 1 && /pasuj/.test(q.stderr), q.stderr.split('\n')[0]);
  fs.rmSync(D, { recursive: true });

  // ───────── wątek strony ─────────
  const cz = new Map();
  let postepy = 0;
  const ctx = vm.createContext({
    console,
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    Uint32Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    Array,
    Object,
    JSON,
    Promise,
    String,
    Number,
    Error,
    TextDecoder,
    performance,
  });
  const plk = (g) => fs.readFileSync(path.join(K, 'strona', g));
  ctx.fetch = async (g) => ({
    ok: true,
    json: async () => JSON.parse(plk(g)),
    arrayBuffer: async () =>
      vm.runInContext('(n) => new ArrayBuffer(n)', ctx)(plk(g).length) && new Uint8Array(plk(g)).buffer,
  });
  ctx.importScripts = (...L) => L.forEach((g) => vm.runInContext(plk(g).toString(), ctx, { filename: g }));
  ctx.postMessage = (m) => {
    if (m.postep !== undefined) return postepy++;
    const [a, b] = cz.get(m.id);
    m.blad ? b(Error(m.blad)) : a(m.o);
  };
  vm.runInContext(plk('robotnik.js').toString(), ctx);
  let id = 0;
  const pyt = (typ, dane) =>
    new Promise((a, b) => {
      cz.set(++id, [a, b]);
      vm.runInContext('onmessage', ctx)({ data: { id, typ, dane } });
    });
  const m = await pyt('wlasny-model', { przyklad: 'korbowod' });
  ok(
    'strona: przykład wczytany',
    m.csv.includes('Prawda') &&
      m.G.P.length === m.G.N.length &&
      m.D.W.length === 8 &&
      m.G.P.every(isFinite) &&
      m.D.W[3].every(isFinite),
    m.wymiary.join(' × '),
  );
  const o = await pyt('wlasne-badanie', { csv: m.csv, blad: 1e-4, zdroweDo: null });
  ok(
    'strona: ten sam wynik, barwa i postęp',
    o.rodzaj === 'pekniecie' &&
      o.H.length === m.G.P.length / 3 &&
      Math.max(...o.H) > 0.9 &&
      o.H.filter((v) => v > 0.05).length / o.H.length < 0.4 &&
      postepy > 5,
    `barwa na ${((100 * o.H.filter((v) => v > 0.05).length) / o.H.length).toFixed(0)}% wierzchołków`,
  );
  const zl = await pyt('wlasny-model', {
    pliki: [
      { nazwa: 'a.bdf', bufor: buf('modele/wspornik-tet10.bdf') },
      { nazwa: 'a.op2', bufor: buf('modele/dzwignia-hex8.op2') },
    ],
  }).catch((e) => e.message);
  ok('strona: pomylone pliki dają komunikat', /pasuj/.test(zl), String(zl).slice(0, 90));
  console.log(bad ? 'BŁĘDY: ' + bad : 'pliki: wszystko w porządku');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.error('ŹLE', e);
  process.exit(1);
});
