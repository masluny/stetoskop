/* Płaskownik z samych wymiarów, bez zewnętrznego solwera: prosta próba w domu, na kawałku metalu ze sklepu.
   Drgania z małego solvera brył, wynik w tej samej postaci, co powłoki z cudzych programów. */
const Plaskownik = (() => {
  const Pw = typeof Powloka !== 'undefined' ? Powloka : require('./powloka.js');
  const Br = typeof Bryly !== 'undefined' ? Bryly : require('./bryly.js');
  const MATERIALY = {
    stal: { nazwa: 'stal', E: 2.06e11, nu: 0.29, rho: 7850 },
    aluminium: { nazwa: 'aluminium', E: 6.95e10, nu: 0.33, rho: 2700 },
    mosiadz: { nazwa: 'mosiądz', E: 1.0e11, nu: 0.35, rho: 8500 },
  };
  /* opis „300x30x5:stal” w milimetrach → { dl, szer, gr, mat } w metrach */
  function wymiary(s) {
    const m = /^\s*([\d.,]+)\s*[x×]\s*([\d.,]+)\s*[x×]\s*([\d.,]+)\s*(?::\s*(\S+))?\s*$/i.exec(s);
    if (!m)
      throw Error(
        `Płaskownik podaj jako długość x szerokość x grubość w mm, np. plaskownik:300x30x5:stal. Jest: „${s}”.`,
      );
    const [dl, szer, gr] = m.slice(1, 4).map((v) => Number(v.replace(',', '.')) / 1000);
    const k = (m[4] || 'stal').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace('ł', 'l');
    const mat = Object.keys(MATERIALY).find((q) => q.startsWith(k.slice(0, 3)));
    if (!mat)
      throw Error(
        `Nie znam materiału „${m[4]}”. Do wyboru: ${Object.values(MATERIALY)
          .map((q) => q.nazwa)
          .join(', ')}.`,
      );
    if (!(dl > 0 && szer > 0 && gr > 0)) throw Error('Wymiary płaskownika muszą być większe od zera.');
    if (szer < 3 * gr || dl < 3 * szer)
      throw Error(
        'To za krępy kształt na ten model. Długość ma być co najmniej 3 razy większa niż szerokość, a szerokość 3 razy większa niż grubość.',
      );
    if (dl > 5) throw Error('Płaskownik dłuższy niż 5 m. Wymiary podaje się w milimetrach.');
    return { dl, szer, gr, mat };
  }
  /* Jedna warstwa kostek 20-węzłowych. Drgania liczymy w trzech wymiarach, bo cienka płyta zawyża ton skrętny
     płaskownika o ok. 0,3·grubość/szerokość i przez to zamienia kolejność tonów. */
  function kostki(w, m, nx, ny) {
    const T = Br.typ('hex20'),
      gx = 2 * nx + 1,
      gy = 2 * ny + 1;
    const nr = new Map(),
      X = [];
    // numeracja przekrojami wzdłuż pręta: najwęższe pasmo macierzy
    for (let i = 0; i < gx; i++)
      for (let j = 0; j < gy; j++)
        for (let k = 0; k < 3; k++) {
          if ((i % 2) + (j % 2) + (k % 2) > 1) continue; // kostka 20-węzłowa ma węzły tylko w narożnikach i na krawędziach
          nr.set((i * gy + j) * 3 + k, X.length);
          X.push([(i * w.dl) / 2 / nx, (j * w.szer) / 2 / ny, ((k - 1) * w.gr) / 2]);
        }
    const E = [];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        E.push(T.wezly.map((p) => nr.get(((2 * i + 1 + p[0]) * gy + 2 * j + 1 + p[1]) * 3 + 1 + p[2])));
    const N = 3 * X.length;
    let bw = 0;
    for (const e of E) bw = Math.max(bw, 3 * (Math.max(...e) - Math.min(...e)) + 2);
    const sz = bw + 1,
      K = new Float64Array(N * sz);
    // wszystkie kostki są jednakowe: jedna macierz sztywności i jedna masy
    const h = [w.dl / nx / 2, w.szer / ny / 2, w.gr / 2],
      dV = h[0] * h[1] * h[2];
    const la = (m.E * m.nu) / (1 + m.nu) / (1 - 2 * m.nu),
      G = m.E / 2 / (1 + m.nu);
    const Ke = Array.from({ length: 60 }, () => new Float64Array(60)),
      Me = Array.from({ length: 20 }, () => new Float64Array(20));
    for (const g of T.fK)
      for (let a = 0; a < 20; a++)
        for (let b = 0; b < 20; b++) {
          const p = [0, 1, 2].map((c) => g.D[3 * a + c] / h[c]),
            q = [0, 1, 2].map((c) => g.D[3 * b + c] / h[c]),
            s = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++)
              Ke[3 * a + i][3 * b + j] += g.w * dV * (la * p[i] * q[j] + G * p[j] * q[i] + (i === j ? G * s : 0));
        }
    for (const g of T.fM)
      for (let a = 0; a < 20; a++) for (let b = 0; b < 20; b++) Me[a][b] += g.w * dV * m.rho * g.N[a] * g.N[b];
    const dodaj = (L, f) => {
      for (const e of E)
        for (let a = 0; a < 20; a++)
          for (let b = 0; b < 20; b++)
            for (let i = 0; i < 3; i++)
              for (let j = 0; j < 3; j++) {
                const [r, c] = [3 * e[a] + i, 3 * e[b] + j];
                if (r >= c) L[r * sz + (c - r) + bw] += f(a, i, b, j);
              }
    };
    dodaj(K, (a, i, b, j) => Ke[3 * a + i][3 * b + j]);
    const S = {
      n: X.length,
      N,
      bw,
      w: sz,
      ss: 3,
      K,
      pos: Int32Array.from(X, (_, i) => i),
      dodajM: (L, sig) => dodaj(L, (a, i, b, j) => (i === j ? sig * Me[a][b] : 0)),
      razyM(v, out) {
        out.fill(0);
        for (const e of E)
          for (let a = 0; a < 20; a++)
            for (let b = 0; b < 20; b++) for (let c = 0; c < 3; c++) out[3 * e[a] + c] += Me[a][b] * v[3 * e[b] + c];
      },
    };
    return { S, wezel: (i, j, k) => nr.get((i * gy + j) * 3 + k) };
  }
  function zrob(o, tonow = 26) {
    const w = typeof o === 'string' ? wymiary(o) : o,
      m = MATERIALY[w.mat];
    const ny = 4,
      nx = Math.min(60, Math.max(16, Math.round(((w.dl / w.szer) * ny) / 1.4)));
    const { S, wezel } = kostki(w, m, nx, ny);
    const f1 = (1.03 * w.gr * Math.sqrt(m.E / m.rho)) / w.dl ** 2; // pierwszy ton belki swobodnej: do przesunięcia widma
    const r = Pw.modes(S, tonow, { free: true, fs: f1 });
    // powierzchnia środkowa: czworokąty 8-węzłowe; od tego miejsca milimetry, tony i MPa, żeby wyniki dało się odmierzyć linijką
    const P = new Map(),
      X = [],
      ij = [];
    const nr = (i, j) => {
      const k = i * 1000 + j;
      if (!P.has(k)) {
        P.set(k, X.length);
        X.push([(500 * i * w.dl) / nx, (500 * j * w.szer) / ny, 0]);
        ij.push([i, j]);
      }
      return P.get(k);
    };
    const elementy = [];
    for (let i = 0; i < 2 * nx; i += 2)
      for (let j = 0; j < 2 * ny; j += 2)
        elementy.push({
          typ: 'pow8',
          mat: 'm',
          h: 1000 * w.gr,
          w: Int32Array.from([[0, 0], [2, 0], [2, 2], [0, 2], [1, 0], [2, 1], [1, 2], [0, 1]], ([a, b]) => nr(i + a, j + b)), // prettier-ignore
        });
    const id = Int32Array.from(X, (_, i) => i + 1);
    const drgania = Array.from({ length: tonow }, (_, k) => {
      const u = new Float64Array(3 * X.length),
        ob = new Float64Array(3 * X.length),
        F = r.Phi[k];
      ij.forEach(([i, j], a) => {
        const d = 3 * wezel(i, j, 0),
          g = 3 * wezel(i, j, 2);
        for (let c = 0; c < 3; c++) u[3 * a + c] = 500 * (F[d + c] + F[g + c]);
        // włókno poprzeczne f = θ × z, więc θx = −f_y, θy = f_x
        ob[3 * a] = -(F[g + 1] - F[d + 1]) / w.gr;
        ob[3 * a + 1] = (F[g] - F[d]) / w.gr;
      });
      return { n: k + 1, f: k < 6 ? 0 : r.f[k], nr: id, u, r: ob };
    });
    const model = {
      format: 'Płaskownik',
      X: Float64Array.from(X.flat()),
      nr: id,
      elementy,
      materialy: { m: { E: m.E * 1e-6, nu: m.nu, rho: m.rho * 1e-12 } },
      pominiete: {},
      uwagi: [],
    };
    const mm = (v) => String(+(v * 1000).toFixed(1)).replace('.', ',');
    return {
      model,
      drgania,
      pliki: [`Płaskownik ${mm(w.dl)} × ${mm(w.szer)} × ${mm(w.gr)} mm, ${m.nazwa}`, 'własny solver'],
    };
  }
  return { zrob, wymiary, MATERIALY };
})();
if (typeof module !== 'undefined') module.exports = Plaskownik;
