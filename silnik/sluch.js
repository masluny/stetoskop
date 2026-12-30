/* Słuch: z nagrania stuknięć na listę tonów własnych, a z dwóch serii stuknięć na odpowiedź "zmieniło się / nie".
   1) wykrycie stuknięć, 2) tony: szczyty widma, potem dopasowanie sumy gasnących sinusoid (Gauss–Newton),
   3) grupowanie tonów między stuknięciami, 4) porównanie serii z rozrzutem poznanym na stanie wyjściowym. */
const Sluch = (() => {
  const { PI, sqrt, abs, log, exp, max, min, cos, sin, hypot, round, floor } = Math;
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let b = n >> 1;
      for (; j & b; b >>= 1) j ^= b;
      j ^= b;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let l = 2; l <= n; l <<= 1) {
      const a = (-2 * PI) / l,
        wr = cos(a),
        wi = sin(a),
        h = l >> 1;
      for (let i = 0; i < n; i += l) {
        let r = 1,
          s = 0;
        for (let k = 0; k < h; k++) {
          const p = i + k,
            q = p + h,
            x = re[q] * r - im[q] * s,
            y = re[q] * s + im[q] * r;
          re[q] = re[p] - x;
          im[q] = im[p] - y;
          re[p] += x;
          im[p] += y;
          const t = r * wr - s * wi;
          s = r * wi + s * wr;
          r = t;
        }
      }
    }
  }
  const med = (a) => {
    const b = Float64Array.from(a).sort();
    return b.length ? (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2 : 0;
  };

  // miejsca stuknięć: skok energii krótkich ramek ponad tło
  function stukniecia(x, fs, { odstep = 0.25 } = {}) {
    const h = round(fs * 0.004),
      n = floor(x.length / h),
      E = new Float64Array(n);
    let dc = 0;
    for (let i = 0; i < x.length; i++) dc += x[i];
    dc /= x.length;
    for (let i = 0; i < n; i++) {
      let s = 0,
        p = 0;
      for (let k = i * h; k < (i + 1) * h; k++) {
        const v = x[k] - dc,
          d = v - p;
        s += d * d;
        p = v;
      }
      E[i] = 10 * Math.log10(s / h + 1e-14);
    }
    const tlo = med(E),
      roz = med(E.map((v) => abs(v - tlo))),
      prog = tlo + max(12, 5 * roz),
      T = [];
    let last = -1e9,
      szcz = -1e9;
    for (let i = 2; i < n; i++)
      if (E[i] > prog && E[i] - min(E[i - 1], E[i - 2]) > 8 && (i - last) * h > odstep * fs) {
        let j = i;
        while (j + 1 < min(n, i + 6) && E[j + 1] > E[j]) j++;
        T.push({ i: i * h, db: E[j] });
        last = i;
        szcz = max(szcz, E[j]);
      }
    return T.filter((t) => t.db > szcz - 26);
  }

  /* Tony jednego stuknięcia: s(t) ≈ Σ e^{-d t}(a cos ωt + b sin ωt). Zwraca [{f, d, A}] posortowane po f. */
  function tony(x, fs, od, { ile = 14, fmin = 150, fmax = 12000, dl = 0.5, prog = 5 } = {}) {
    const N0 = min(floor(dl * fs), x.length - od);
    if (N0 < fs * 0.04) return [];
    let N = 1;
    while (N < N0 * 4) N <<= 1;
    N = max(N, 32768);
    const re = new Float64Array(N),
      im = new Float64Array(N),
      start = od + round(0.004 * fs),
      L = min(N0, x.length - start);
    let m = 0;
    for (let i = 0; i < L; i++) m += x[start + i];
    m /= L;
    // okno: krótki narost, wykładniczy zanik (dopasowany do gasnących drgań)
    const tau = L / fs / 3.2;
    for (let i = 0; i < L; i++) {
      const t = i / fs;
      re[i] = (x[start + i] - m) * exp(-t / tau) * min(1, i / 40);
    }
    fft(re, im);
    const df = fs / N,
      a = max(2, floor(fmin / df)),
      b = min(N / 2 - 2, floor(min(fmax, fs * 0.45) / df)),
      P = new Float64Array(b + 2);
    for (let i = a - 1; i <= b + 1; i++) P[i] = log(re[i] * re[i] + im[i] * im[i] + 1e-30) / 2;
    // tło: mediana w ruchomym pasie
    const pas = floor(400 / df),
      kr = max(1, floor(pas / 40)),
      tlo = (i) => {
        const q = [];
        for (let k = max(a, i - pas); k <= min(b, i + pas); k += kr) q.push(P[k]);
        return med(q);
      };
    let S = [];
    for (let i = a; i <= b; i++) if (P[i] > P[i - 1] && P[i] >= P[i + 1]) S.push(i);
    S.sort((p, q) => P[q] - P[p]);
    S = S.slice(0, 160);
    const W = [],
      mxP = S.length ? P[S[0]] : 0,
      sze = (1 / (PI * tau)) * 1.6;
    for (const i of S) {
      if (W.length >= ile) break;
      if (P[i] < mxP - 6.2) break;
      if (P[i] - tlo(i) < log(prog)) continue;
      const y0 = P[i - 1],
        y1 = P[i],
        y2 = P[i + 1],
        f = (i + (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2)) * df;
      if (W.some((w) => abs(w.f - f) < sze)) continue;
      W.push({ f, d: 8 });
    }
    if (!W.length) return [];
    W.sort((p, q) => p.f - q.f);
    // zawężanie: najpierw początkowe tłumienie z szerokości, potem Gauss–Newton na decymowanym fragmencie
    return dopasuj(x, start, L, fs, W, m);
  }
  function dopasuj(x, od, L, fs, W, sr) {
    // tony dalekie od siebie są praktycznie niezależne: dopasowujemy grupami przez demodulację do pasma podstawowego
    const G = [];
    for (const w of W) {
      const g = G[G.length - 1];
      if (g && w.f - g[g.length - 1].f < 45) g.push(w);
      else G.push([w]);
    }
    const out = [];
    for (const g of G) {
      const fc = g.reduce((s, w) => s + w.f, 0) / g.length,
        bw = 60 + (g[g.length - 1].f - g[0].f),
        D = max(1, floor(fs / (bw * 6))),
        M = floor(L / D),
        zr = new Float64Array(M),
        zi = new Float64Array(M),
        h = 2 * D,
        ok = [];
      if (M < 12) {
        out.push(...g.map((w) => ({ ...w, A: 0, blad: 1 })));
        continue;
      }
      const okno = Array.from({ length: 2 * h + 1 }, (_, k) => 0.5 + 0.5 * cos((PI * (k - h)) / (h + 1))),
        so = okno.reduce((a, b) => a + b, 0),
        c1 = cos((2 * PI * fc) / fs),
        s1 = sin((2 * PI * fc) / fs);
      const br = new Float64Array(L),
        bi = new Float64Array(L);
      let c = 1,
        s = 0;
      for (let i = 0; i < L; i++) {
        const v = x[od + i] - sr;
        br[i] = v * c;
        bi[i] = -v * s;
        const t = c * c1 - s * s1;
        s = s * c1 + c * s1;
        c = t;
        if (i % 1024 === 0) {
          const r = 1 / hypot(c, s);
          c *= r;
          s *= r;
        }
      }
      for (let q = 0; q < M; q++) {
        const k0 = q * D;
        if (k0 < h || k0 + h >= L) continue;
        let u = 0,
          v = 0;
        for (let k = -h; k <= h; k++) {
          u += okno[k + h] * br[k0 + k];
          v += okno[k + h] * bi[k0 + k];
        }
        zr[q] = u / so;
        zi[q] = v / so;
        ok.push(q);
      }
      const T = ok.map((q) => (q * D) / fs);
      let K = g.length;
      const licz = (p) => {
        const K = p.length; // liniowe amplitudy zespolone metodą najmniejszych kwadratów, potem reszta
        const Er = [],
          Ei = [];
        for (const [w, d] of p) {
          const a = new Float64Array(T.length),
            b = new Float64Array(T.length),
            dt = T[1] - T[0],
            e = exp(-d * dt),
            c1 = cos(w * dt) * e,
            s1 = sin(w * dt) * e;
          let c = exp(-d * T[0]) * cos(w * T[0]),
            s = exp(-d * T[0]) * sin(w * T[0]);
          for (let k = 0; k < T.length; k++) {
            a[k] = c;
            b[k] = s;
            const t = c * c1 - s * s1;
            s = s * c1 + c * s1;
            c = t;
          }
          Er.push(a);
          Ei.push(b);
        }
        const A = Array.from({ length: 2 * K }, () => new Float64Array(2 * K + 1));
        for (let i = 0; i < K; i++) {
          for (let j = 0; j < K; j++) {
            let r = 0,
              m = 0;
            for (let k = 0; k < T.length; k++) {
              r += Er[i][k] * Er[j][k] + Ei[i][k] * Ei[j][k];
              m += Er[i][k] * Ei[j][k] - Ei[i][k] * Er[j][k];
            }
            A[2 * i][2 * j] = r;
            A[2 * i][2 * j + 1] = -m;
            A[2 * i + 1][2 * j] = m;
            A[2 * i + 1][2 * j + 1] = r;
          }
          let r = 0,
            m = 0;
          for (let k = 0; k < T.length; k++) {
            const q = ok[k];
            r += Er[i][k] * zr[q] + Ei[i][k] * zi[q];
            m += Er[i][k] * zi[q] - Ei[i][k] * zr[q];
          }
          A[2 * i][2 * K] = r;
          A[2 * i + 1][2 * K] = m;
          A[2 * i][2 * i] *= 1 + 1e-10;
          A[2 * i + 1][2 * i + 1] *= 1 + 1e-10;
        }
        for (let i = 0; i < 2 * K; i++) {
          let b = i;
          for (let k = i; k < 2 * K; k++) if (abs(A[k][i]) > abs(A[b][i])) b = k;
          [A[i], A[b]] = [A[b], A[i]];
          for (let k = 0; k < 2 * K; k++)
            if (k !== i) {
              const f = A[k][i] / (A[i][i] || 1e-30);
              for (let j = i; j <= 2 * K; j++) A[k][j] -= f * A[i][j];
            }
        }
        const am = A.map((r, i) => r[2 * K] / (r[i] || 1e-30));
        const R = new Float64Array(2 * T.length);
        let J = 0;
        for (let k = 0; k < T.length; k++) {
          let u = zr[ok[k]],
            v = zi[ok[k]];
          for (let i = 0; i < K; i++) {
            u -= am[2 * i] * Er[i][k] - am[2 * i + 1] * Ei[i][k];
            v -= am[2 * i] * Ei[i][k] + am[2 * i + 1] * Er[i][k];
          }
          R[2 * k] = u;
          R[2 * k + 1] = v;
          J += u * u + v * v;
        }
        return { am, R, J, Er, Ei };
      };
      const zejdz = (p, ile = 25) => {
        const K = p.length;
        let lam = 1e-2,
          best = licz(p);
        for (let it = 0; it < ile; it++) {
          const m = 2 * K,
            Jc = [];
          for (let i = 0; i < K; i++) {
            const a = best.am[2 * i],
              b = best.am[2 * i + 1],
              dw = new Float64Array(2 * T.length),
              dd = new Float64Array(2 * T.length);
            for (let k = 0; k < T.length; k++) {
              const u = a * best.Er[i][k] - b * best.Ei[i][k],
                v = a * best.Ei[i][k] + b * best.Er[i][k];
              dw[2 * k] = -v * T[k];
              dw[2 * k + 1] = u * T[k];
              dd[2 * k] = -u * T[k];
              dd[2 * k + 1] = -v * T[k];
            }
            Jc.push(dw, dd);
          }
          const H = Array.from({ length: m }, (_, i) => [
              ...Array.from({ length: m }, (_, j) => Jc[i].reduce((s, v, k) => s + v * Jc[j][k], 0)),
              Jc[i].reduce((s, v, k) => s + v * best.R[k], 0),
            ]),
            dg = H.map((r, i) => r[i]);
          let done = false;
          for (let pr = 0; pr < 5; pr++) {
            const Q = H.map((r, i) => r.map((v, j) => (i === j ? v + lam * dg[i] + 1e-30 : v)));
            for (let i = 0; i < m; i++)
              for (let k = 0; k < m; k++)
                if (k !== i) {
                  const f = Q[k][i] / Q[i][i];
                  for (let j = i; j <= m; j++) Q[k][j] -= f * Q[i][j];
                }
            const st = Q.map((r, i) => r[m] / r[i]),
              np = p.map(([w, d], i) => [w + max(-60, min(60, st[2 * i])), max(0.3, min(400, d + st[2 * i + 1]))]),
              nb = licz(np);
            if (nb.J < best.J) {
              const dz = (best.J - nb.J) / best.J;
              np.forEach((v, i) => (p[i] = v));
              best = nb;
              lam = max(1e-6, lam / 6);
              if (dz < 1e-7) done = true;
              break;
            }
            lam *= 8;
            if (pr === 4) done = true;
          }
          if (done) break;
        }
        return { p, best };
      };
      let { p, best } = zejdz(g.map((w) => [2 * PI * (w.f - fc), w.d]));
      // para tonów zlanych w jeden szczyt: czy druga składowa wyraźnie poprawia dopasowanie?
      const reszta = (R) => {
        let s = 0;
        const k = R.length >> 2;
        for (let i = R.length - k; i < R.length; i++) s += R[i] * R[i];
        return s / k;
      }; // szum z końcówki, gdy tony już zgasły
      for (let proba = 0; proba < 2 && p.length < 5; proba++) {
        const sn = reszta(best.R),
          sm = best.J / (2 * T.length),
          Ae = max(...p.map((_, i) => best.am[2 * i] ** 2 + best.am[2 * i + 1] ** 2));
        if (sm < 2.2 * sn || best.J < 2e-5 * Ae * T.length) break;
        let q = null;
        const gr = max(...p.map(([w, d]) => d));
        for (const [w0] of p)
          for (const o of [-1, 1])
            for (const k of [0.9, 2.2]) {
              const z = zejdz([...p.map((v) => [...v]), [w0 + o * k * max(20, gr), gr]], 14);
              if (!q || z.best.J < q.best.J) q = z;
            }
        const n2 = 2 * T.length,
          s2n = q.best.J / max(1, n2 - 4 * q.p.length),
          am = (i) => hypot(q.best.am[2 * i], q.best.am[2 * i + 1]),
          Am = q.p.map((_, i) => am(i)),
          om = q.p.map((v) => v[0]).sort((a, b) => a - b),
          ods = min(...om.slice(1).map((v, i) => v - om[i]));
        if (
          best.J - q.best.J > 40 * s2n &&
          q.best.J < 0.5 * best.J &&
          min(...Am) > 0.02 * max(...Am) &&
          max(...Am) < 6 * max(...p.map((_, i) => hypot(best.am[2 * i], best.am[2 * i + 1]))) &&
          ods > 2 * PI * 1.2 &&
          q.p.every((v) => v[1] < 380 && v[1] > 0.4)
        )
          ({ p, best } = zejdz(q.p));
        else break;
      }
      K = p.length;
      const s2 = best.J / max(1, 2 * T.length - 4 * K);
      p.forEach(([w, d], i) => {
        const A = hypot(best.am[2 * i], best.am[2 * i + 1]),
          Te = min(1 / d, L / fs);
        out.push({
          f: fc + w / 2 / PI,
          d,
          A,
          blad: sqrt((s2 / (A * A + 1e-30) / max(1, (Te * fs) / D)) * 3) / Te / 2 / PI,
        });
      });
    }
    const mA = max(...out.map((w) => w.A));
    return out.filter((w) => w.A > mA * 2e-3 && w.d < 390 && isFinite(w.f)).sort((a, b) => a.f - b.f);
  }

  // seria: tony tej samej wysokości w kolejnych stuknięciach. staly = słyszany w większości stuknięć
  function seria(listy, { tol = 4e-4, udzial = 0.55 } = {}) {
    const wsz = listy.flatMap((L, i) => L.map((t) => ({ l: log(t.f), A: t.A, d: t.d, i }))).sort((a, b) => a.l - b.l),
      G = [];
    for (const t of wsz) {
      const g = G[G.length - 1];
      if (g && t.l - g[g.length - 1].l < tol && t.l - g[0].l < 4 * tol) g.push(t);
      else G.push([t]);
    }
    return G.map((g) => {
      const w = Array(listy.length).fill(null);
      for (const t of g) if (!w[t.i] || t.A > w[t.i].A) w[t.i] = t;
      const k = w.filter(Boolean),
        v = k.map((t) => t.l),
        m = med(v),
        sd =
          v.length > 1
            ? sqrt(
                v.reduce((s, x) => s + min((x - m) ** 2, (3 * 1.4826 * med(v.map((y) => abs(y - m))) + 1e-5) ** 2), 0) /
                  (v.length - 1),
              )
            : 0;
      return {
        f: exp(m),
        l: m,
        sd,
        n: v.length,
        d: med(k.map((t) => t.d)),
        A: med(k.map((t) => t.A)),
        staly: v.length >= max(3, udzial * listy.length),
      };
    }).filter((g) => g.n > 1);
  }
  /* Porównanie dwóch serii. "Bez zmian" dopuszcza wspólne przesunięcie (temperatura) o rozrzucie wsp.
     Stały ton jednej serii szuka najbliższego tonu drugiej, także słyszanego rzadko: brak bliźniaczego tonu
     z powodu miejsca stuknięcia nie jest dowodem zmiany. */
  function porownaj(A, B, { wsp = 6e-4, podloga = 6e-5, okno = 0.05 } = {}) {
    const naj = (l, L) => {
        let b = -1,
          d = okno;
        L.forEach((q, i) => {
          const e = abs(q.l - l);
          if (e < d) {
            d = e;
            b = i;
          }
        });
        return b;
      },
      m = new Map();
    A.forEach((a, i) => {
      if (a.staly) {
        const j = naj(a.l, B);
        if (j >= 0) m.set(i + '|' + j, [i, j]);
      }
    });
    B.forEach((b, j) => {
      if (b.staly) {
        const i = naj(b.l, A);
        if (i >= 0) m.set(i + '|' + j, [i, j]);
      }
    });
    // jeden ton wchodzi raz: zostaje para bliższa
    const kand = [...m.values()].sort((p, q) => abs(A[p[0]].l - B[p[1]].l) - abs(A[q[0]].l - B[q[1]].l)),
      ua = new Set(),
      ub = new Set(),
      pary = [];
    for (const [i, j] of kand)
      if (!ua.has(i) && !ub.has(j)) {
        ua.add(i);
        ub.add(j);
        pary.push([A[i], B[j]]);
      }
    pary.sort((p, q) => p[0].f - q[0].f);
    const n = pary.length;
    if (n < 2) return { n, za_malo: true };
    // rozrzut tonu ściągany do wspólnego (mało stuknięć na ton)
    const st = [...A, ...B].filter((g) => g.staly),
      s0 = max(podloga ** 2, med(st.map((g) => g.sd * g.sd))),
      n0 = 5,
      x = pary.map(([a, b]) => b.l - a.l),
      v = pary.map(([a, b]) => {
        const s2 = (n0 * s0 + a.sd * a.sd * (a.n - 1) + b.sd * b.sd * (b.n - 1)) / (n0 + a.n + b.n - 2);
        return max(s2, podloga * podloga) * (1 / a.n + 1 / b.n) + (podloga / 2) ** 2;
      }),
      nu = med(pary.map(([a, b]) => a.n + b.n - 2)) + n0;
    const W = v.map((q) => 1 / q),
      sw = W.reduce((a, b) => a + b, 0),
      m0 = x.reduce((s, q, i) => s + q * W[i], 0) / sw,
      c = (m0 * (wsp * wsp)) / (wsp * wsp + 1 / sw),
      Q = x.reduce((s, q, i) => s + (q - c) ** 2 * W[i], 0) + (c * c) / (wsp * wsp),
      F = Q / n,
      p = ogonF(F, n, max(3, nu));
    // zmiana musi być widoczna w co najmniej dwóch tonach albo skrajnie wyraźna w jednym
    const z = x.map((q, i) => abs(q - c) / sqrt(v[i])),
      ile = z.filter((q) => q > 4).length;
    return {
      n,
      pary,
      x,
      sd: v.map(sqrt),
      wspolne: m0,
      F,
      p,
      z,
      zmiana: p < 1e-3 && ile >= 2,
      slad: p < 1e-3 && ile < 2,
    };
  }
  function lg(x) {
    const c = [
      76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2,
      -0.5395239384953e-5,
    ];
    let y = x,
      t = x + 5.5,
      s = 1.000000000190015;
    t -= (x + 0.5) * log(t);
    for (const q of c) s += q / ++y;
    return -t + log((2.5066282746310005 * s) / x);
  }
  function betai(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = exp(lg(a + b) - lg(a) - lg(b) + a * log(x) + b * log(1 - x)),
      cf = (a, b, x) => {
        let c = 1,
          d = 1 - ((a + b) * x) / (a + 1);
        d = 1 / (abs(d) < 1e-300 ? 1e-300 : d);
        let h = d;
        for (let m = 1; m < 300; m++) {
          const m2 = 2 * m;
          let q = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
          d = 1 / (1 + q * d || 1e-300);
          c = 1 + q / c || 1e-300;
          h *= d * c;
          q = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
          d = 1 / (1 + q * d || 1e-300);
          c = 1 + q / c || 1e-300;
          const e = d * c;
          h *= e;
          if (abs(e - 1) < 1e-12) break;
        }
        return h;
      };
    return x < (a + 1) / (a + b + 2) ? (bt * cf(a, b, x)) / a : 1 - (bt * cf(b, a, 1 - x)) / b;
  }
  const ogonF = (F, n, m) => betai(m / 2, n / 2, m / (m + n * F));

  // nagranie → serie tonów
  function analizuj(x, fs, o = {}) {
    const T = stukniecia(x, fs, o),
      L = T.map((t, i) =>
        tony(x, fs, t.i, { ...o, dl: min(o.dl || 0.5, i + 1 < T.length ? (T[i + 1].i - t.i) / fs - 0.02 : 9) }),
      ).filter((l) => l.length);
    return { stuk: T, listy: L, seria: seria(L, o) };
  }

  /* Symulowany kubek z uchem i kulką plasteliny: pary tonów owalizacji, zanik, losowe miejsce i siła stuknięcia, szum pokoju. */
  function kubek(
    r,
    { fs = 48000, ile = 8, masa = 0, kat = 0.7, dT = 0, szum = 2e-3, buczenie = 1e-3, skala = 1 } = {},
  ) {
    const mody = [
        [2, 1480, 0.018],
        [3, 3120, 0.006],
        [0, 4350, 0],
        [4, 5210, 0.003],
        [1, 6480, 0.009],
        [5, 7600, 0.002],
      ],
      x = new Float32Array(floor(fs * (0.5 + ile * 0.75))),
      mm = masa / 0.31;
    for (let i = 0; i < x.length; i++)
      x[i] =
        szum * r.n() * 0.5 + buczenie * sin((2 * PI * 50 * i) / fs) + buczenie * 0.6 * sin((2 * PI * 150 * i) / fs + 1);
    for (let q = 0; q < ile; q++) {
      const t0 = floor(fs * (0.35 + q * 0.75 + 0.06 * r.u())),
        th = 0.5 + 0.25 * r.n(),
        sila = 0.35 * exp(0.35 * r.n()),
        dr = 1 - 1.1e-4 * dT + 3e-5 * r.n();
      for (const [n, f, e] of mody)
        for (const z of n ? [0, 1] : [0]) {
          // para: symetryczna i antysymetryczna względem ucha; masa m w kącie kat obniża ton o m/M·A²
          const fi = z ? sin(n * th) : cos(n * th),
            am = n ? (z ? sin(n * kat) : cos(n * kat)) ** 2 * 1.15 : 0.5,
            F = (f * skala * (1 - (z ? 0 : e)) * dr) / sqrt(1 + 2 * mm * am),
            d = 14 + F / 260 + ((6 * masa) / 0.002) * am * 0.3,
            A = ((sila * fi) / (1 + (F / 5200) ** 2)) * (n === 2 ? 1 : 0.6),
            ph = r.u() * 0.3;
          for (let i = 0; i < fs * 0.6 && t0 + i < x.length; i++)
            x[t0 + i] += A * min(1, i / 20) * exp((-d * i) / fs) * sin((2 * PI * F * i) / fs + ph);
        }
      for (let i = 0; i < fs * 0.004; i++) x[t0 + i] += sila * 0.5 * r.n() * exp(-i / (fs * 0.0008));
    }
    return { x, fs };
  }
  return { fft, stukniecia, tony, seria, porownaj, analizuj, kubek, ogonF, med };
})();
if (typeof module !== 'undefined') module.exports = Sluch;
