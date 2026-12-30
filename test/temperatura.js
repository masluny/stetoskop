// Fałszywe alarmy zdrowego obiektu w zależności od temperatury ustawionej suwakiem (ta sama droga co na stronie)
const vm = require('vm'),
  fs = require('fs'),
  path = require('path'),
  R = path.join(__dirname, '..'),
  cze = new Map();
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
});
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
(async () => {
  const ob = process.argv[2],
    N = +process.argv[3] || 150,
    prog = 0.04;
  let zle = 0;
  await pyt('wczytaj', { ob });
  for (const szum of [1, 3]) {
    const w = [];
    for (const T of [-15, 0, 10, 20, 31, 40]) {
      let k = 0;
      for (let i = 0; i < N; i++)
        if ((await pyt('badaj', { ob, nr: null, T, szum, ziarno: 5000 + i + T * 1000 + 20000 })).alarm) k++;
      if (k / N > prog) zle++;
      w.push(T + '°: ' + ((100 * k) / N).toFixed(1) + '%');
    }
    console.log(ob, 'szum ×' + szum, w.join('  '));
  }
  console.log(zle ? 'BŁĘDY: alarmy powyżej 4% w ' + zle + ' ustawieniach' : ob + ': w porządku');
  process.exitCode = zle ? 1 : 0;
})();
