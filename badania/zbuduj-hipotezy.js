// Buduje tablice hipotez dane/hip-<obiekt>.json (skutek każdej hipotezy na obserwowanych tonach). node zbuduj-hipotezy.js lopatka
const fs = require('fs'),
  Md = require('../silnik/model.js'),
  P = require('../silnik/pomiar.js'),
  H = require('../silnik/hipotezy.js'),
  { log, cos, sin, PI } = Math;
const ob = process.argv[2],
  D = JSON.parse(fs.readFileSync(`${__dirname}/../dane/${ob}-kalibracja.json`)),
  t0 = Date.now();
// zdrowy wzorzec: średnia zdrowych częstotliwości z zestawu kalibracyjnego (ta sama konstrukcja, różne siatki)
const n = ob === 'tarcza' ? 22 : P.OBS[ob],
  f0 = Array.from({ length: n }, (_, i) => D.przypadki.reduce((s, c) => s + c.zdrowy.f[i], 0) / D.przypadki.length);
const M = P.modele(ob),
  dop = P.dopasuj(M, D);
let siat = H.siatka(ob);
const geomFEM = (op) => {
  const m = Md.Ob[ob](op),
    S = Md.Pw.build(m),
    r = Md.Pw.modes(S, n + M.sk + 2, { free: m.free, fs: m.fs, tol: 1e-9 });
  return [...r.lam].slice(M.sk);
};
if (ob !== 'tarcza') {
  P.dostroj(M, f0, dop.perm);
  const s0 = [...M.lam].slice(M.sk).sort((a, b) => a - b),
    g0 = geomFEM({}),
    mu = [],
    pam = new Map();
  for (const u of siat) {
    let w;
    if (u.typ === 'wygiecie') {
      const g = geomFEM({ wgiecie: u.kat, s0: u.s });
      w = g.slice(0, n).map((v, i) => 0.5 * log(v / g0[i]));
    } else {
      const e = Md.widmo(M, H.zmiana(M, u));
      w = Array.from({ length: n }, (_, i) => 0.5 * log(e[i + M.sk] / s0[i]));
    }
    mu.push(w.map((v) => Math.round(v * 1e7)));
  }
  fs.writeFileSync(
    `${__dirname}/../dane/hip-${ob}.json`,
    JSON.stringify({ obiekt: ob, n, f0, perm: dop.perm, mac: dop.mac.map((v) => +v.toFixed(4)), H: siat, mu }),
  );
} else {
  // tarcza: dublety opisane średnią i podziałem ze znakiem (dodatni: mod parzysty względem uszkodzenia ma wyższy ton)
  const { m } = M,
    gr = [];
  for (let i = M.sk; i < M.nm - 4;) {
    const d = i + 1 < M.nm && M.f[i + 1] / M.f[i] - 1 < 1e-5;
    gr.push({ i: i - M.sk, d });
    i += d ? 2 : 1;
  }
  const obw = (k) => {
    const v = M.Phi[k],
      A = [];
    for (let q = 0; q <= 8; q++) {
      let s = 0;
      for (const j of [m.m - 1, 2, m.nd + 1])
        for (let c = 0; c < 3; c++) {
          let a = 0,
            b = 0;
          for (let t = 0; t < m.nt; t++) {
            const th = (2 * PI * t) / m.nt,
              id = t * m.m + j,
              u =
                c === 2
                  ? v[id * 6 + 2]
                  : c === 0
                    ? v[id * 6] * cos(th) + v[id * 6 + 1] * sin(th)
                    : -v[id * 6] * sin(th) + v[id * 6 + 1] * cos(th);
            a += u * cos(q * th);
            b += u * sin(q * th);
          }
          s += a * a + b * b;
        }
      A.push(s * (q ? 1 : 0.5));
    }
    return A.indexOf(Math.max(...A));
  };
  gr.forEach((g) => (g.n = obw(g.i + M.sk)));
  // tony słuchane u prawdziwej tarczy: [pierwszy indeks na liście częstotliwości, liczba średnic węzłowych, która z kolei taka para]
  // pary 3,9 kHz (n=1 i n=5) leżą za blisko siebie, para 5,0 kHz (n=2) prawie nie reaguje, a dla 5,3 kHz (n=6) model myli znak rozszczepienia: pominięte
  const SLUCH = [
      [0, 2, 0],
      [2, 0, 0],
      [3, 3, 0],
      [5, 1, 0],
      [7, 2, 1],
      [9, 4, 0],
      [11, 0, 1],
      [20, 3, 1],
    ],
    wsz = gr.splice(0);
  SLUCH.forEach(([i, k, q]) => {
    const g = wsz.filter((g) => g.n === k)[q];
    gr.push({ i, im: g.i, n: k, d: g.d });
  });
  const skutek = (Z) => {
    const { d, V } = Md.widmo(M, Z, true),
      nm = M.nm,
      out = [];
    for (const g of gr) {
      if (!g.d) {
        out.push([0.5 * log(d[g.im + M.sk] / M.lam[g.im + M.sk]), 0]);
        continue;
      }
      const l0 = (M.lam[g.im + M.sk] + M.lam[g.im + M.sk + 1]) / 2,
        a = 0.5 * log(d[g.im + M.sk] / l0),
        b = 0.5 * log(d[g.im + M.sk + 1] / l0);
      // parzystość niższego modu względem θ=0: z-składowa na obrzeżu
      let ev = 0,
        od = 0;
      for (let t = 1; t < m.nt / 2; t++)
        for (const [c, z] of [
          [0, 1],
          [1, -1],
          [2, 1],
        ]) {
          let u = 0,
            w = 0;
          for (let k = M.sk; k < nm; k++) {
            const q = V[(g.im + M.sk) * nm + k];
            u += q * M.Phi[k][(t * m.m + m.m - 1) * 6 + c];
            w += q * M.Phi[k][((m.nt - t) * m.m + m.m - 1) * 6 + c];
          }
          ev += (u + z * w) ** 2;
          od += (u - z * w) ** 2;
        }
      out.push([(a + b) / 2, ((b - a) / 2) * (ev > od ? -1 : 1)]);
    }
    return out;
  };
  // zwichrowanie zmienia geometrię: pełna powłoka przy 0,4 mm, dalej liniowo z amplitudą (sprawdzone bryłowo do 1 mm)
  const nt = 64,
    wz = (n0) => {
      const mm = Md.Ob.tarcza({ nt, wichr: n0 === null ? null : { n: n0, A: 4e-4 } }),
        r = Md.Pw.modes(Md.Pw.build(mm), 34, { free: true, fs: 300, tol: 1e-9 });
      return gr.map((g) => {
        const a = r.lam[g.im + M.sk],
          b = r.lam[g.im + M.sk + 1];
        if (!g.d) return [0.5 * log(a), 0];
        let ev = 0,
          od = 0;
        const v = r.Phi[g.im + M.sk];
        for (let t = 1; t < nt / 2; t++)
          for (const [c, z] of [
            [0, 1],
            [1, -1],
            [2, 1],
          ]) {
            const p = v[(t * mm.m + mm.m - 1) * 6 + c],
              q = v[((nt - t) * mm.m + mm.m - 1) * 6 + c];
            ev += (p + z * q) ** 2;
            od += (p - z * q) ** 2;
          }
        return [0.25 * log(a * b), 0.25 * log(b / a) * (ev > od ? -1 : 1)];
      });
    };
  const w0 = wz(null),
    WZ = {};
  for (const q of [0, 2, 3]) {
    const w = wz(q);
    WZ[q] = w.map((v, j) => [v[0] - w0[j][0], gr[j].d ? v[1] : 0]);
    console.log(
      'zwichrowanie n=' + q + ', 0,4 mm [%]:',
      WZ[q].map((v) => (v[0] * 100).toFixed(3) + '±' + (v[1] * 100).toFixed(3)).join(' '),
    );
  }
  const mu = siat.map((u) => {
    if (u.typ === 'zwichrowanie') return WZ[u.n].flat().map((v) => Math.round(((v * u.A) / 4e-4) * 1e8));
    return skutek(H.zmiana(M, u))
      .flat()
      .map((v) => Math.round(v * 1e8));
  });
  const mag = [0.02, 0.04, 0.08].map((kg) => {
    const Z = Md.nowa(M);
    let b = 0,
      bd = 1e9;
    m.X.forEach((x, i) => {
      const d = Math.hypot(x[0] - 0.14, x[1], x[2]);
      if (d < bd) {
        bd = d;
        b = i;
      }
    });
    Md.masaPkt(M, Z, b, kg);
    return {
      kg,
      mu: skutek(Z)
        .flat()
        .map((v) => Math.round(v * 1e8)),
    };
  });
  fs.writeFileSync(
    `${__dirname}/../dane/hip-${ob}.json`,
    JSON.stringify({ obiekt: ob, n, f0, grupy: gr, H: siat, mu, mag }),
  );
  console.log(
    gr.map((g) => `n=${g.n}${g.d ? '×2' : ''}`).join(' '),
    '| magnes 40 g:',
    mag[1].mu.map((v) => (v / 1e6).toFixed(3)).join(' '),
  );
}
console.log(ob, siat.length, 'hipotez', ((Date.now() - t0) / 1000).toFixed(1), 's');
