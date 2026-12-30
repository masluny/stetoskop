// Scena 3D bez przeglądarki: atrapa WebGL, prawdziwe drgania z robotnik.js. Pilnuje, żeby żaden wierzchołek nie dostał NaN
// (raz przez to znikał dźwigar mostu) i żeby wskazane miejsce na modelu dało się trafić promieniem.
const vm = require('vm'),
  fs = require('fs'),
  path = require('path'),
  R = path.join(__dirname, '..');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const cze = new Map();
let nr = 0;
const baza = {
    console,
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    Uint32Array,
    Map,
    Set,
    Array,
    Object,
    JSON,
    Promise,
    String,
    Number,
    Error,
    performance,
  },
  ctx = vm.createContext({ ...baza });
ctx.fetch = async (f) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(R, 'strona', f))) });
ctx.importScripts = (...L) =>
  L.forEach((f) => vm.runInContext(fs.readFileSync(path.join(R, 'strona', f), 'utf8'), ctx, { filename: f }));
ctx.postMessage = (m) => {
  const p = cze.get(m.id);
  m.blad ? p[1](Error(m.blad)) : p[0](m.o);
};
vm.runInContext(fs.readFileSync(path.join(R, 'strona/robotnik.js'), 'utf8'), ctx);
const pyt = (typ, dane) =>
  new Promise((a, b) => {
    const id = ++nr;
    cze.set(id, [a, b]);
    vm.runInContext('onmessage', ctx)({ data: { id, typ, dane } });
  });
const c2 = vm.createContext({ ...baza, window: { devicePixelRatio: 1 } });
for (const f of ['silnik/parametry.js', 'silnik/powloka.js', 'silnik/obiekty.js', 'strona/scena.js'])
  vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), c2, { filename: f });
const Scena = vm.runInContext('Scena', c2);
const gl = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'getShaderParameter' || k === 'getProgramParameter'
          ? (p, q) => (q === 'AU' ? 0 : true)
          : k === 'ACTIVE_UNIFORMS'
            ? 'AU'
            : /^[A-Z_0-9]+$/.test(String(k))
              ? String(k)
              : () => ({}),
    },
  ),
  canvas = {
    getContext: () => gl,
    clientWidth: 900,
    clientHeight: 700,
    width: 0,
    height: 0,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 700 }),
  };
(async () => {
  for (const ob of ['lopatka', 'tarcza', 'most']) {
    await pyt('wczytaj', { ob });
    const V = new Scena.Widok(canvas);
    V.ustaw(ob);
    V.klatka(0.016);
    V.drgania(await pyt('drgania', { ob }));
    V.stuknij(1);
    let zle = 0,
      mx = 0;
    for (let k = 0; k < 20; k++) {
      V.klatka(1 / 60);
      for (let i = 0; i < V.Pt.length; i++) {
        const d = Math.abs(V.Pt[i] - V.g.P0[i]);
        if (!isFinite(d) || !isFinite(V.Nt[i])) zle++;
        else if (d > mx) mx = d;
      }
    }
    ok(
      ob + ': drgania bez NaN, wychylenie widoczne',
      !zle && mx > 0.01 && mx < 0.4,
      `NaN ${zle}, max ${mx.toFixed(3)}`,
    );
    const u = ob === 'most' ? [0.3, 0.16] : ob === 'tarcza' ? [0.72, 0.6] : [0.5, 0.4],
      [x, y] = V.naEkran(V.d.punkt(u)),
      h = V.traf(x, y);
    ok(
      ob + ': kliknięcie trafia w miejsce',
      h && Math.abs(h.u - u[0]) < 0.04,
      h ? `${h.u.toFixed(2)} / ${u[0]}` : 'pudło',
    );
  }
  console.log(bad ? 'BŁĘDY: ' + bad : 'scena: wszystko w porządku');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.log('WYJĄTEK', e.stack.split('\n').slice(0, 3).join('\n'));
  process.exitCode = 1;
});
