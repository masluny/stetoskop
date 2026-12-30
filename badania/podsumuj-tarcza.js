const fs = require('fs'),
  [zest, zapisz] = process.argv.slice(2),
  F = fs.readdirSync(__dirname + '/../dane').filter((f) => f.startsWith(`cz-tarcza-${zest}-`)),
  W = [],
  Z = [];
for (const f of F) {
  const d = JSON.parse(fs.readFileSync(`${__dirname}/../dane/${f}`));
  W.push(...d.wyn);
  Z.push(...d.zdr);
}
const { log, exp } = Math;
const kw = (L, q) => {
    const a = [...L].sort((x, y) => x - y);
    return a[Math.floor(q * (a.length - 1))];
  },
  PF = __dirname + '/../dane/progi.json',
  PR = JSON.parse(fs.readFileSync(PF));
if (zest === 'kalibracja') {
  PR.tarcza = +Math.max(
    log(20),
    kw(
      Z.map((z) => z.lB),
      0.99,
    ),
  ).toFixed(3);
  fs.writeFileSync(PF, JSON.stringify(PR));
}
const T = PR.tarcza;
console.log(
  `tarcza ${zest}: ${W.length} uszkodzonych, ${Z.length} zdrowych, próg ${T}, fałszywe alarmy ${((100 * Z.filter((z) => z.lB > T).length) / Z.length).toFixed(2)}%`,
);
const p = (k) =>
  kw(
    Z.map((z) => z[k]),
    0.99,
  );
console.log(
  ' przy 1% fałszywych alarmów: Bayes',
  W.filter((w) => w.lB > p('lB')).length,
  'suma kwadratów',
  W.filter((w) => w.d2 > p('d2')).length,
  'próg',
  W.filter((w) => w.mx > p('mx')).length,
  'z',
  W.length,
);
for (const t of ['pekniecie', 'ubytek', 'zwichrowanie']) {
  const A = W.filter((w) => w.u.typ === t),
    L = A.filter((w) => w.lB > T),
    K = L.filter((w) => w.kat.length === 3);
  console.log(
    ` ${t}: wykryte ${L.length}/${A.length}, typ ${L.filter((w) => w.traf).length}/${L.length}, wielkość w 90%: ${L.filter((w) => w.wQ).length}/${L.length}`,
  );
  for (const k of [0, 1, 2])
    if (K.length)
      console.log(
        `   po ${k + 1}. magnesie: mediana błędu kąta ${kw(
          K.map((w) => w.kat[k].bl),
          0.5,
        ).toFixed(0)}° (z dokładnością do strony przeciwnej ${kw(
          K.map((w) => w.kat[k].bl2 ?? 999),
          0.5,
        ).toFixed(
          0,
        )}°, do 15° w ${K.filter((w) => w.kat[k].bl2 <= 15).length}/${K.length}), w obszarze 90%: ${K.filter((w) => w.kat[k].w90).length}/${K.length}, obszar ${kw(
          K.map((w) => w.kat[k].obszar),
          0.5,
        )}°`,
      );
}
const P0 = W.filter((w) => w.u.typ === 'pekniecie').map((w) => [log(w.wl), w.lB > T ? 1 : 0]),
  lg = (b0, b1) =>
    P0.reduce((s, [x, y]) => {
      const e = b0 + b1 * x;
      return s + y * e - log(1 + exp(e));
    }, 0) -
    0.5 * (b1 / 12) ** 2;
let bs = [20, 5],
  bl = lg(...bs);
for (let st = 8; st > 0.001; st *= 0.7)
  for (let q = 0; q < 8; q++)
    for (const [i, z] of [
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
    ]) {
      const r = [...bs];
      if (i) {
        const c = -r[0] / r[1];
        r[1] = Math.max(0.2, r[1] + z * st);
        r[0] = -c * r[1];
      } else r[0] += z * st;
      const v = lg(...r);
      if (v > bl) {
        bl = v;
        bs = r;
      }
    }
const wsz = P0.every((q) => q[1]),
  a90 = wsz ? exp(Math.min(...P0.map((q) => q[0]))) : exp((log(9) - bs[0]) / bs[1]);
console.log(' pęknięcia a90 =', (a90 * 1000).toFixed(1), 'mm', wsz ? '(najmniejsze testowane)' : '');
if (zapisz)
  fs.writeFileSync(
    `${__dirname}/../dane/wynik-tarcza-${zest}.json`,
    JSON.stringify({
      ob: 'tarcza',
      zest,
      wyn: W,
      zdr: Z,
      prog: T,
      pod: wsz ? null : bs,
      a90,
      prB: p('lB'),
      pr2: p('d2'),
      prm: p('mx'),
    }),
  );
