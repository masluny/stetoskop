/* Tony konstrukcji z drgań, które robią wiatr, ruch i sama praca (analiza modalna bez wymuszenia).
   Wejście: zapis z akcelerometru, kilka osi. Wyjście: częstotliwości z błędem, takie same wiersze, jakie czyta monitor.js.

   1. prawdziwa częstotliwość próbkowania z zegara komputera: zegar czujnika potrafi zmienić się z temperaturą o ponad 1%,
      a to przesunęłoby wszystkie tony naraz, dokładnie tak jak uszkodzenie,
   2. widmo wszystkich osi i odróżnienie tonów konstrukcji od buczenia silników i sieci (za wąskie jak na drgania własne),
   3. każdy ton dopasowany osobno największą wiarygodnością do nieuśrednionego widma (Whittle), z błędem z krzywizny. */
const Oma = (() => {
  const Sl = typeof Sluch !== 'undefined' ? Sluch : require('./sluch.js');
  const { PI, sqrt, log, exp, abs, min, max, floor, ceil, round, cos } = Math;

  const med = (v) => {
    const s = Float64Array.from(v).sort();
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
  };

  /* Rzeczywiste próbkowanie: prosta (numer próbki → czas) przez dolną obwiednię, bo odczyt może się tylko spóźnić.
     z: [[ile próbek do tej pory, czas w sekundach], ...] */
  function probkowanie(z) {
    if (z.length < 8) throw Error('Za mało znaczników czasu.');
    const proste = (P) => {
      const n = P.length;
      const mx = P.reduce((s, p) => s + p[0], 0) / n,
        my = P.reduce((s, p) => s + p[1], 0) / n;
      let a = 0,
        b = 0;
      for (const [x, y] of P) {
        a += (x - mx) ** 2;
        b += (x - mx) * (y - my);
      }
      return [b / a, my - (b / a) * mx];
    };
    let P = z,
      [k, c] = proste(P);
    for (let i = 0; i < 6; i++) {
      const r = P.map(([x, y]) => y - k * x - c);
      const g = med(r);
      const Q = P.filter((_, j) => r[j] <= g);
      if (Q.length < 8) break;
      // obwiednia ma sięgać obu końców zapisu, inaczej nachylenie byłoby zgadywaniem
      if (Q[Q.length - 1][0] - Q[0][0] < 0.8 * (z[z.length - 1][0] - z[0][0])) break;
      P = Q;
      [k, c] = proste(P);
    }
    return 1 / k;
  }

  // widmo mocy zapisu na siatce co 1/T; okno płaskie z wygaszonymi brzegami (po 10%), usunięta średnia i powolny dryf
  function widmo(kanaly, fs) {
    const n = kanaly[0].length;
    let N = 1;
    while (N < n) N *= 2;
    const osie = kanaly.map((x) => {
      const re = new Float64Array(N),
        im = new Float64Array(N);
      let s = 0,
        st = 0,
        tt = 0;
      const h = (n - 1) / 2;
      for (let i = 0; i < n; i++) s += x[i] / n;
      for (let i = 0; i < n; i++) {
        st += (i - h) * (x[i] - s);
        tt += (i - h) ** 2;
      }
      const k = st / tt;
      let e = 0;
      for (let i = 0; i < n; i++) {
        const u = min(i + 0.5, n - i - 0.5) / (0.1 * n);
        const w = u < 1 ? 0.5 - 0.5 * cos(PI * u) : 1;
        re[i] = (x[i] - s - k * (i - h)) * w;
        e += w * w;
      }
      Sl.fft(re, im);
      const S = new Float64Array(N / 2);
      for (let i = 0; i < N / 2; i++) S[i] = (re[i] ** 2 + im[i] ** 2) / (fs * e);
      return S;
    });
    return { osie, df: fs / N, rozdz: fs / n, N, n, fs };
  }
  // wygładzenie w pasmie ±b prążków
  function gladkie(S, b) {
    const n = S.length,
      K = new Float64Array(n + 1),
      R = new Float64Array(n);
    for (let i = 0; i < n; i++) K[i + 1] = K[i] + S[i];
    for (let i = 0; i < n; i++) {
      const a = max(0, i - b),
        c = min(n, i + b + 1);
      R[i] = (K[c] - K[a]) / (c - a);
    }
    return R;
  }

  /* Dopasowanie jednego tonu w pasmie [f1, f2]: gęstość mocy = A·r(f) + B, r = rezonans o częstotliwości f0 i tłumieniu ζ.
     Funkcja celu Σ ln S + I/S to dokładna wiarygodność prążków nieuśrednionego widma. */
  function dopasuj(S, df, rozdz, f1, f2, f0, z0 = 0.01) {
    const i1 = max(1, ceil(f1 / df)),
      i2 = min(S.length - 1, floor(f2 / df));
    const m = i2 - i1 + 1;
    if (m < 12) return null;
    const co = max(1, round(rozdz / df)); // dopełnienie zerami: prążki są zależne, bierzemy co któryś
    const F = [],
      I = [];
    for (let i = i1; i <= i2; i += co) {
      F.push(i * df);
      I.push(S[i]);
    }
    const n = F.length;
    if (n < 10) return null;
    const sr = I.reduce((a, b) => a + b, 0) / n;
    const dol = [...I].sort((a, b) => a - b)[floor(n * 0.2)] / 0.223; // 20% kwantyl rozkładu wykładniczego
    const cel = (p) => {
      const [f, lz, la, lb] = p;
      const z = exp(lz),
        A = exp(la),
        B = exp(lb);
      if (f < f1 || f > f2 || z > 0.2 || z < 1e-5) return 1e300;
      const g = 2 * z * f,
        g2 = g * g;
      let s = 0;
      for (let i = 0; i < n; i++) {
        const x = F[i];
        const d = (x - f) * (1 + x / f) * f; // (x² − f²)
        const v = (A * (x / f) ** 2) / ((d * d) / (g2 * x * x) + 1) + B; // przyspieszenie przy szerokopasmowej sile
        s += log(v) + I[i] / v;
      }
      return s;
    };
    // start: f0 i maksimum wygładzonego widma w pasmie
    const start = [f0];
    {
      const b = max(1, floor(n / 40));
      let j = 0,
        naj = -1;
      for (let i = b; i < n - b; i++) {
        let v = 0;
        for (let k = -b; k <= b; k++) v += I[i + k];
        if (v > naj) {
          naj = v;
          j = i;
        }
      }
      start.push(F[j]);
    }
    let best = null;
    for (const f of start)
      for (const z of [z0, z0 * 3]) {
        const w = nelder(
          cel,
          [f, log(z), log(max(sr, 1e-300)), log(max(min(dol, sr), 1e-300))],
          [0.3 * z * f + rozdz, 0.6, 1, 0.7],
        );
        if (!best || w.v < best.v) best = w;
      }
    const p = best.p;
    // błąd z krzywizny funkcji celu (macierz drugich pochodnych)
    const h = [max(rozdz * 0.1, exp(p[1]) * p[0] * 0.05), 0.05, 0.05, 0.05];
    const Hs = p.map((_, i) =>
      p.map((__, j) => {
        const q = (a, b) => {
          const r = [...p];
          r[i] += a * h[i];
          r[j] += b * h[j];
          return cel(r);
        };
        return i === j
          ? (q(1, 0) - 2 * best.v + q(-1, 0)) / h[i] ** 2
          : (q(1, 1) - q(1, -1) - q(-1, 1) + q(-1, -1)) / 4 / h[i] / h[j];
      }),
    );
    const C = odwroc(Hs);
    const sd = C && C[0][0] > 0 ? sqrt(C[0][0]) : NaN;
    // zysk wiarygodności względem samego tła
    const plask = n * (log(sr) + 1);
    return { f: p[0], sd, tlumienie: exp(p[1]), moc: exp(p[2]), tlo: exp(p[3]), zysk: plask - best.v, n };
  }
  function odwroc(A) {
    const n = A.length,
      M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      if (!(abs(M[i][i]) > 0)) return null;
      const d = M[i][i];
      M[i] = M[i].map((v) => v / d);
      for (let k = 0; k < n; k++)
        if (k !== i) {
          const f = M[k][i];
          M[k] = M[k].map((v, j) => v - f * M[i][j]);
        }
    }
    return M.map((r) => r.slice(n));
  }
  function nelder(f, p0, krok, it = 220) {
    const n = p0.length;
    let S = [p0, ...p0.map((_, i) => p0.map((v, j) => v + (i === j ? krok[i] : 0)))].map((p) => ({ p, v: f(p) }));
    for (let k = 0; k < it; k++) {
      S.sort((a, b) => a.v - b.v);
      if (S[n].v - S[0].v < 1e-7) break;
      const c = p0.map((_, j) => S.slice(0, n).reduce((s, q) => s + q.p[j], 0) / n);
      const w = (t) => {
        const p = c.map((v, j) => v + t * (S[n].p[j] - v));
        return { p, v: f(p) };
      };
      const r = w(-1);
      if (r.v < S[0].v) {
        const e = w(-2);
        S[n] = e.v < r.v ? e : r;
      } else if (r.v < S[n - 1].v) S[n] = r;
      else {
        const q = r.v < S[n].v ? w(-0.5) : w(0.5);
        if (q.v < min(r.v, S[n].v)) S[n] = q;
        else S = S.map((s, i) => (i ? ((p) => ({ p, v: f(p) }))(s.p.map((v, j) => (v + S[0].p[j]) / 2)) : s));
      }
    }
    return S.sort((a, b) => a.v - b.v)[0];
  }

  /* Pierwsze rozpoznanie: szczyty widma uśrednionego z wielu zapisów. zapisy: wyniki widmo() o tej samej długości.
     Zwraca tony od najniższego: [{ f, os, tlumienie, stosunek }] i osobno to, co wygląda na maszyny. */
  function rozpoznaj(zapisy, { fmin = 0.3, fmax = Infinity, ile = 14 } = {}) {
    const W = zapisy[0];
    const nf = W.osie[0].length;
    const T = [];
    W.osie.forEach((_, os) => {
      const S = new Float64Array(nf);
      for (const z of zapisy) for (let i = 0; i < nf; i++) S[i] += z.osie[os][i] / zapisy.length;
      const co = max(1, round(W.rozdz / W.df));
      const G = gladkie(S, 2 * co);
      for (let i = max(3, ceil(fmin / W.df)); i < nf - 3 && i * W.df <= min(fmax, 0.4 * W.fs); i++) {
        const f = i * W.df;
        const o = max(4 * co, round((0.02 * f) / W.df));
        if (G[i] < G[i - 1] || G[i] < G[i + 1]) continue;
        let szczyt = true;
        for (let k = max(0, i - o); k <= min(nf - 1, i + o) && szczyt; k++) if (G[k] > G[i]) szczyt = false;
        if (!szczyt) continue;
        const a = max(1, i - 6 * o),
          b = min(nf, i + 6 * o);
        const tlo = med(G.subarray(a, b));
        if (G[i] > 4 * tlo) T.push({ f, os, stosunek: G[i] / tlo });
      }
    });
    // ten sam ton widać zwykle na kilku osiach: zostaje najwyraźniejszy
    T.sort((a, b) => b.stosunek - a.stosunek);
    const R = [];
    for (const t of T) if (!R.some((r) => abs(log(r.f / t.f)) < 0.015)) R.push(t);
    const tony = [],
      maszyny = [];
    for (const t of R) {
      // tłumienie z dopasowania w kilku zapisach; drgania własne mają szerokość, wirująca maszyna nie
      const w = max(0.05 * t.f, 12 * W.rozdz);
      const D = zapisy
        .slice(0, 12)
        .map((z) => dopasuj(z.osie[t.os], z.df, z.rozdz, t.f - w, t.f + w, t.f))
        .filter((d) => d && d.zysk > 6);
      if (D.length < min(zapisy.length, 12) * 0.6) continue;
      const z = med(D.map((d) => d.tlumienie)),
        f = med(D.map((d) => d.f));
      const szer = 2 * z * f;
      (szer < 1.2 * W.rozdz ? maszyny : tony).push({ f, os: t.os, tlumienie: z, stosunek: t.stosunek });
    }
    const N = tony
      .sort((a, b) => b.stosunek - a.stosunek)
      .slice(0, ile)
      .sort((a, b) => a.f - b.f);
    return { tony: N, maszyny: maszyny.sort((a, b) => a.f - b.f) };
  }

  /* Tony jednego zapisu. wzor: lista z rozpoznaj(); ostatnie: poprzednie częstotliwości (albo null).
     Ton niepewny zostaje pusty: brak pomiaru jest lepszy niż zły pomiar. */
  function tony(W, wzor, ostatnie = null) {
    const f0 = wzor.map((t, i) => (ostatnie && ostatnie[i] ? 0.5 * ostatnie[i] + 0.5 * t.f : t.f));
    return wzor.map((t, i) => {
      const l = i ? (f0[i - 1] + f0[i]) / 2 : 0,
        p = i < wzor.length - 1 ? (f0[i] + f0[i + 1]) / 2 : Infinity;
      const w = max(0.07 * f0[i], 14 * W.rozdz);
      const d = dopasuj(
        W.osie[t.os],
        W.df,
        W.rozdz,
        max(l, f0[i] - w),
        min(p, f0[i] + w, 0.45 * W.fs),
        f0[i],
        t.tlumienie,
      );
      if (!d || !(d.zysk > 7) || !(d.sd > 0) || d.sd > 0.01 * d.f || d.moc < 1.5 * d.tlo) return null;
      if (d.tlumienie > 6 * t.tlumienie + 0.01 || d.tlumienie < t.tlumienie / 12) return null; // coś innego niż ten ton
      return { f: d.f, sd: d.sd, tlumienie: d.tlumienie };
    });
  }
  return { probkowanie, widmo, gladkie, dopasuj, rozpoznaj, tony, med };
})();
if (typeof module !== 'undefined') module.exports = Oma;
