// Krzywa wykrywalności: P(wykryte | a) = 1/(1+exp(−k·(log a − log a50))), największa wiarygodność na siatce z zawężaniem + przedział z bootstrapu
const { log, exp, max, min } = Math;
function dopasuj(P) {
  const X = P.map((p) => log(p[0])),
    Y = P.map((p) => p[1]),
    l = (m, k) => {
      let s = -0.5 * ((log(k) - log(5)) / 1.2) ** 2;
      for (let i = 0; i < X.length; i++) {
        const e = max(-60, min(60, k * (X[i] - m)));
        s += Y[i] * e - log(1 + exp(e));
      }
      return s;
    };
  let b = [-1e9];
  const lo = min(...X) - 1,
    hi = max(...X) + 1;
  for (let i = 0; i <= 60; i++)
    for (let j = 0; j <= 40; j++) {
      const m = lo + ((hi - lo) * i) / 60,
        k = 0.8 * 60 ** (j / 40),
        v = l(m, k);
      if (v > b[0]) b = [v, m, k];
    }
  let dm = (hi - lo) / 60,
    dk = 1.12;
  for (let r = 0; r < 40; r++) {
    let im = false;
    for (const [m, k] of [
      [b[1] + dm, b[2]],
      [b[1] - dm, b[2]],
      [b[1], b[2] * dk],
      [b[1], b[2] / dk],
    ]) {
      const v = l(m, k);
      if (v > b[0]) {
        b = [v, m, k];
        im = true;
      }
    }
    if (!im) {
      dm /= 2;
      dk = Math.sqrt(dk);
    }
  }
  return { a50: exp(b[1]), k: b[2], a90: exp(b[1] + log(9) / b[2]) };
}
function pod(P, ziarno = 3) {
  const f = dopasuj(P);
  let s = ziarno;
  const u = () => (s = (s * 16807) % 2147483647) / 2147483647,
    B = Array.from({ length: 200 }, () => dopasuj(P.map(() => P[Math.floor(u() * P.length)])).a90).sort(
      (a, b) => a - b,
    );
  return { ...f, a90lo: B[9], a90hi: B[189] };
}
module.exports = { pod };
if (require.main === module) {
  const fs = require('fs'),
    R = {},
    w = (f) => JSON.parse(fs.readFileSync(`${__dirname}/../dane/wynik-${f}.json`)),
    pk = (L, T) => L.filter((x) => x.u.typ === 'pekniecie').map((x) => [x.wl, x.lB > T ? 1 : 0]);
  const l1 = w('lopatka-test3'),
    l2 = w('lopatka-male'),
    m = w('most-test3'),
    t = w('tarcza-test3');
  R.lopatka = pod([...pk(l1.wyn, l1.prog), ...pk(l2.wyn, l2.prog)]);
  R.most = pod(pk(m.wyn, m.prog));
  const pt = pk(t.wyn, t.prog);
  R.tarcza = pt.every((p) => p[1]) ? { min: min(...pt.map((p) => p[0])), wszystkie: pt.length } : pod(pt);
  fs.writeFileSync(__dirname + '/../dane/pod.json', JSON.stringify(R));
  console.log(R);
}
