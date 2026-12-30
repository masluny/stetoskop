// Przegląd całej drogi strony bez przeglądarki: ładuje robotnik.js jak wątek i odgrywa sesję użytkownika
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
const ctx = vm.createContext({
  console,
  Math,
  Float32Array,
  Float64Array,
  Int32Array,
  Map,
  Set,
  Array,
  Object,
  JSON,
  Promise,
  String,
  Number,
  Error,
  setTimeout,
});
ctx.fetch = async (f) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(R, 'strona', f))) });
ctx.importScripts = (...L) =>
  L.forEach((f) => vm.runInContext(fs.readFileSync(path.join(R, 'strona', f), 'utf8'), ctx, { filename: f }));
ctx.postMessage = (m) => {
  const p = cze.get(m.id);
  m.blad ? p[1](Error(m.blad)) : p[0](m.o);
};
vm.runInContext(fs.readFileSync(path.join(R, 'strona/robotnik.js'), 'utf8'), ctx, { filename: 'robotnik.js' });
const pytaj = (typ, dane) =>
  new Promise((a, b) => {
    const id = ++nr;
    cze.set(id, [a, b]);
    vm.runInContext('onmessage', ctx)({ data: { id, typ, dane } });
  });
(async () => {
  for (const ob of process.argv.slice(2).length ? process.argv.slice(2) : ['lopatka', 'tarcza', 'most']) {
    let t = Date.now();
    const cz = () => {
        const d = Date.now() - t;
        t = Date.now();
        return d + ' ms';
      },
      w = await pytaj('wczytaj', { ob });
    ok(ob + ': wczytany', w.przypadki.length > 40, cz());
    const T = ob === 'most' ? 4 : 27,
      z = await pytaj('badaj', { ob, nr: null, T, szum: 1, ziarno: 4 });
    ok('  zdrowy: brak alarmu', !z.alarm, 'ln B ' + z.lB.toFixed(1) + ' ' + cz());
    let d = 0,
      traf = 0;
    const L = w.przypadki.filter((_, i) => i % 6 === 0);
    for (const p of L) {
      const r = await pytaj('badaj', { ob, nr: p.nr, T, szum: 1, ziarno: 100 + p.nr });
      if (r.alarm) {
        d++;
        if (r.top === p.u.typ) traf++;
      }
    }
    ok(
      '  uszkodzone',
      d >= L.length * (ob === 'most' ? 0.45 : 0.6) && traf >= d * 0.8,
      `wykryte ${d}/${L.length}, typ ${traf}/${d}, średnio ${((Date.now() - t) / L.length).toFixed(0)} ms`,
    );
    cz();
    const p = w.przypadki.find(
        (p) => p.u.typ === 'pekniecie' && (ob !== 'most' || p.u.a > 0.25) && (ob !== 'tarcza' || p.u.a > 0.012),
      ),
      r = await pytaj('badaj', { ob, nr: p.nr, T, szum: 1, ziarno: 7 });
    console.log(
      '   ',
      JSON.stringify(p.u),
      '→',
      r.top,
      JSON.stringify(r.msc),
      r.Q.map((v) => v.toPrecision(3)).join('–'),
    );
    const g = await pytaj('drgania', { ob });
    ok('  drgania', g.W.length > 5 && g.W[0].every(isFinite), cz());
    let k = await pytaj('kandydaci', { ob });
    ok(
      '  propozycje pomiaru',
      k.length && k[0].bity >= 0,
      k.map((q) => q.opis.slice(0, 34) + ' ' + q.bity.toFixed(2)).join('; ') + ' ' + cz(),
    );
    let r2 = await pytaj('wykonaj', { ob, id: k[0].id });
    console.log('    po pomiarze', JSON.stringify(r2.msc), cz());
    if (ob === 'tarcza') {
      k = await pytaj('kandydaci', { ob });
      r2 = await pytaj('wykonaj', { ob, id: k[0].id });
      console.log('    po drugim', JSON.stringify(r2.msc), cz());
    }
    ok('  mapa bez NaN', r2.mapa.every(isFinite) && Math.max(...r2.mapa) <= 1.0001);
    const m = await pytaj('martwe', { ob });
    ok('  martwe pola', m.min > 0, m.min.toPrecision(3) + '–' + m.max.toPrecision(3) + ' ' + cz());
  }
  console.log(bad ? 'BŁĘDY: ' + bad : 'robotnik: wszystko w porządku');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.log('WYJĄTEK', e.message);
  process.exitCode = 1;
});
