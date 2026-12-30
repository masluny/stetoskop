/* Wnioskowanie dla tarczy hamulcowej. Tarcza jest obrotowa, więc jej tony chodzą parami, a pęknięcie pod kątem θ
   działa na parę o n średnicach węzłowych jak wektor d·e^{i2nθ}: średnia pary spada, a para się rozszczepia.
   Idealnie okrągła tarcza w ogóle nie zdradza kąta θ: obrót niczego nie zmienia. Magnes pod znanym kątem dodaje
   wektor m·e^{i2nφ} i dopiero suma zdradza kąt. Paszport zdrowej tarczy (4 pomiary z magnesem) daje dla każdej pary
   siłę magnesu m i niedoskonałość odlewu ε (liczbę zespoloną). */
const Tarcza = (() => {
  const { PI, exp, log, sqrt, cos, sin, max, min, abs, hypot } = Math,
    NP = 72,
    NT = 180,
    TOL = 2;
  /* Temperatura: każdy ton ma własny współczynnik, poznany z kampanii zdrowej tarczy [{y, T}].
     popraw(sesje) → średnia po odjęciu temperatury; wsp(T) mówi, o ile rośnie wariancja z powodu niepewnego współczynnika. */
  function temperatura(ref, n) {
    const m = ref.length,
      Ts = ref.reduce((s, r) => s + r.T, 0) / m,
      S = ref.reduce((s, r) => s + (r.T - Ts) ** 2, 0),
      a = Array.from({ length: n }, (_, i) => ref.reduce((s, r) => s + r.y[i], 0) / m),
      b = a.map((q, i) => ref.reduce((s, r) => s + (r.T - Ts) * (r.y[i] - q), 0) / S);
    return {
      Ts,
      S,
      a,
      b,
      m,
      popraw: (ses) => a.map((_, i) => ses.reduce((s, r) => s + r.y[i] - b[i] * (r.T - Ts), 0) / ses.length),
      wsp: (T, k) => 1 + (k * (T - Ts) ** 2) / S,
    };
  }
  // pomiar: n tonów log f (po odjęciu temperatury) → średnie grup i połówki rozszczepień
  function grupy(T, y) {
    const m = [],
      h = [];
    T.grupy.forEach((g) => {
      if (g.d) {
        const a = y[g.i],
          b = y[g.i + 1];
        m.push((a + b) / 2);
        h.push(abs(b - a) / 2);
      } else {
        m.push(y[g.i]);
        h.push(0);
      }
    });
    return { m, h };
  }
  const KATY = [0, 30, 75, 105]; // kąty paszportu [°]: dla n=1..4 fazy 2nθ dobrze rozłożone
  // paszport: bez = pomiar bez magnesu, zm = [{th, y}] z magnesem → { m, eps:[[x,y]], mag:{sr, r} } na grupę
  function paszport(T, bez, zm) {
    const b = grupy(T, bez),
      Z = zm.map((z) => grupy(T, z.y)),
      eps = [],
      r = [],
      sr = b.m.map((v, j) => Z.reduce((s, z) => s + z.m[j] - v, 0) / Z.length);
    T.grupy.forEach((g, j) => {
      if (!g.d) {
        eps.push([0, 0]);
        r.push(0);
        return;
      } // |ε + r e^{iφ}|² = c + 2r(εx cosφ + εy sinφ)
      const A = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ];
      zm.forEach((z, k) => {
        const f = 2 * g.n * z.th,
          v = [1, cos(f), sin(f)],
          q = Z[k].h[j] ** 2;
        for (let i = 0; i < 3; i++) {
          for (let l = 0; l < 3; l++) A[i][l] += v[i] * v[l];
          A[i][3] += v[i] * q;
        }
      });
      for (let i = 0; i < 3; i++)
        for (let k = 0; k < 3; k++)
          if (k !== i) {
            const f = A[k][i] / A[i][i];
            for (let l = i; l < 4; l++) A[k][l] -= f * A[i][l];
          }
      const [c, p, q] = A.map((v, i) => v[3] / v[i]),
        e2 = b.h[j] ** 2,
        R = sqrt(max(1e-12, c - e2));
      let x = p / 2 / R,
        y = q / 2 / R;
      const z = T.mag[0].mu[2 * j + 1] > 0 ? 1 : -1;
      r.push(z * R);
      x *= z;
      y *= z; // znak z modelu: który mod pary czuje magnes
      const e = hypot(x, y);
      if (e > 1e-9) {
        x *= b.h[j] / e;
        y *= b.h[j] / e;
      }
      eps.push([x, y]);
    }); // długość ε znamy lepiej z pomiaru bez magnesu
    return { m: b.m, h: b.h, eps, mag: { sr, r } };
  }
  /* pomiary: [{ y: log(f/f0) po temperaturze, th: kąt magnesu | null }], baza: paszport */
  function posterior(T, pomiary, baza, par, { prior = 0.5 } = {}) {
    const G = T.grupy,
      K = pomiary.length,
      H = T.H,
      N = H.length,
      pg = pomiary.map((p) => grupy(T, p.y)),
      { s, su, blad } = par,
      nt = NT,
      typy = [...new Set(H.map((h) => h.typ))],
      ile = {};
    H.forEach((h) => (ile[h.typ] = (ile[h.typ] || 0) + 1));
    const psi = Array.from({ length: NP }, (_, i) => (2 * PI * (i + 0.5)) / NP),
      cp = psi.map(cos),
      sp = psi.map(sin);
    const lsr = (mu, e) => {
      let L = 0;
      for (let k = 0; k < K; k++) {
        let A = 0,
          B = 0,
          C = 0,
          D = 0;
        G.forEach((g, j) => {
          const m = e ? e.b * mu[2 * j] : 0,
            mm = pomiary[k].th == null ? 0 : baza.mag.sr[j],
            r = pg[k].m[j] - baza.m[j] - m - mm,
            v =
              s * s * (g.d ? 0.5 : 1) * ((pomiary[k].w || 1) + 1.5 / par.nref) +
              (e ? (e.r1 * m) ** 2 + (e.r2 * e.sk) ** 2 : 0) +
              (0.012 * mm) ** 2;
          A += 1 / v;
          B += r / v;
          C += (r * r) / v;
          D += log(v);
        });
        const t = su * su;
        L += -0.5 * (C - (B * B * t) / (1 + A * t)) - 0.5 * D - 0.5 * log(1 + A * t);
      }
      return L;
    };
    // rozszczepienia: log-wiarygodność po fazie α = 2nθ
    const FZ = pomiary.map((p) =>
      G.map((g, j) =>
        p.th == null ? [0, 0] : [baza.mag.r[j] * cos(2 * g.n * p.th), baza.mag.r[j] * sin(2 * g.n * p.th)],
      ),
    );
    const lroz = (d, m, e, j) => {
      const out = new Float64Array(e ? NP : 1),
        bl = e ? (e.r1 * hypot(d, 0.7 * m)) ** 2 + (e.r2 * e.sk) ** 2 : 0;
      for (let a = 0; a < out.length; a++) {
        const X = baza.eps[j][0] + d * cp[a],
          Y = baza.eps[j][1] + d * sp[a];
        let l = 0;
        for (let k = 0; k < K; k++) {
          const x = X + FZ[k][j][0],
            y = Y + FZ[k][j][1],
            v = s * s * (0.5 * (pomiary[k].w || 1) + 0.9) + bl + (0.012 * hypot(...FZ[k][j])) ** 2,
            q = hypot(x, y),
            o = pg[k].h[j],
            r = o - q;
          l += (-0.5 * r * r) / v - 0.5 * log(v);
        }
        out[a] = l;
      }
      return out;
    };
    const l0 = lsr(null, null) + G.reduce((a, g, j) => a + (g.d ? lroz(0, 0, null, j)[0] : 0), 0),
      ll = new Float64Array(N * nt),
      HER = [
        [-1.7320508, 1 / 6],
        [0, 2 / 3],
        [1.7320508, 1 / 6],
      ];
    let mx = -1e300;
    const ind = G.map((g) =>
      g.d
        ? Array.from({ length: nt }, (_, t) => {
            let a = (((2 * g.n * t) / nt) * NP - 0.5) % NP;
            if (a < 0) a += NP;
            const i = Math.floor(a);
            return [i % NP, (i + 1) % NP, a - i];
          })
        : null,
    );
    for (let h = 0; h < N; h++) {
      const mu = T.mu[h],
        E = skala(blad, H[h]),
        pr = -log(ile[H[h].typ] * typy.length * nt);
      let q = 0;
      for (const v of mu) q += v * v;
      q = sqrt(q / mu.length);
      const L = HER.map(([x, wg]) => {
        const e = { ...E, b: E.b * exp(x * E.tau) };
        e.sk = e.b * q;
        const c = lsr(mu, e) + pr + log(wg),
          R = G.map((g, j) => (g.d ? lroz(e.b * mu[2 * j + 1], e.b * mu[2 * j], e, j) : null)),
          o = new Float64Array(nt).fill(c);
        G.forEach((g, j) => {
          if (g.d)
            for (let t = 0; t < nt; t++) {
              const [a, b, f] = ind[j][t];
              o[t] += R[j][a] * (1 - f) + R[j][b] * f;
            }
        });
        return o;
      });
      for (let t = 0; t < nt; t++) {
        const m = max(L[0][t], L[1][t], L[2][t]),
          l = m + log(exp(L[0][t] - m) + exp(L[1][t] - m) + exp(L[2][t] - m));
        ll[h * nt + t] = l;
        if (l > mx) mx = l;
      }
    }
    let S = 0;
    const w = new Float64Array(N * nt);
    for (let i = 0; i < w.length; i++) S += w[i] = exp(ll[i] - mx);
    {
      const J = [-3, -2, -1, 0, 1, 2, 3],
        kr = J.map((j) => exp(-0.5 * ((j * 360) / NT / TOL) ** 2)),
        sk = kr.reduce((a, b) => a + b, 0),
        z = new Float64Array(nt);
      for (let h = 0; h < N; h++) {
        const o = h * nt;
        for (let t = 0; t < nt; t++) {
          let v = 0;
          for (let j = 0; j < 7; j++) v += kr[j] * w[o + ((t + J[j] + nt) % nt)];
          z[t] = v / sk;
        }
        w.set(z, o);
      }
    } // kąt magnesu i środka szczeliny znamy do TOL stopni
    const pt = {},
      wh = new Float64Array(N),
      kat = new Float64Array(NT);
    for (let i = 0; i < w.length; i++) {
      w[i] /= S;
      const h = Math.floor(i / nt);
      wh[h] += w[i];
      pt[H[h].typ] = (pt[H[h].typ] || 0) + w[i];
      kat[i % nt] += w[i];
    }
    const lB = mx + log(S) - l0;
    return { lB, p: 1 / (1 + ((1 - prior) / prior) * exp(-min(700, lB))), w, wh, nt, typy: pt, kat };
  }
  // błąd modelu dla hipotezy: skala b zależna od wielkości
  const skala = (blad, h) => {
    const e = blad[h.typ];
    return { ...e, b: e.b * ((h.a ?? h.d ?? h.A) / e.w0) ** e.gam };
  };
  // rozkład kąta tylko dla jednego typu
  function katTypu(T, P, typ) {
    const k = new Float64Array(NT);
    T.H.forEach((h, i) => {
      if (h.typ === typ) for (let t = 0; t < NT; t++) k[t] += P.w[i * NT + t];
    });
    const s = k.reduce((a, b) => a + b, 0) || 1;
    return k.map((v) => v / s);
  }
  /* Który kąt magnesu powie najwięcej o kącie uszkodzenia: symulacja wyników dla próbek z obecnego rozkładu. */
  function zysk(T, baza, par, P, katy, los, ile = 40) {
    const G = T.grupy,
      n = ile * 6,
      cum = [];
    let c = 0;
    for (const v of P.w) cum.push((c += v));
    const cz = Array.from({ length: n }, (_, q) => {
      const u = ((q + los.u()) / n) * c;
      let a = 0,
        b = cum.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (cum[m] < u) a = m + 1;
        else b = m;
      }
      const h = Math.floor(a / NT),
        t = a % NT,
        th = (2 * PI * t) / NT,
        e = skala(par.blad, T.H[h]);
      return {
        t,
        v: G.map((g, j) => {
          const d = e.b * T.mu[h][2 * j + 1];
          return [
            baza.eps[j][0] + d * cos(2 * g.n * th),
            baza.eps[j][1] + d * sin(2 * g.n * th),
            (e.r1 * hypot(d, 0.7 * e.b * T.mu[h][2 * j])) ** 2,
          ];
        }),
      };
    });
    const KB = 24,
      H = (k) => {
        let s = 0;
        for (const v of k) if (v > 1e-300) s -= v * log(v);
        return s / Math.LN2;
      },
      h0 = new Float64Array(KB);
    cz.forEach((q) => (h0[Math.floor((q.t / NT) * KB)] += 1 / n));
    const H0 = H(h0);
    return katy.map((th) => {
      const F = G.map((g, j) => [baza.mag.r[j] * cos(2 * g.n * th), baza.mag.r[j] * sin(2 * g.n * th)]),
        Y = cz.map((q) => G.map((g, j) => (g.d ? hypot(q.v[j][0] + F[j][0], q.v[j][1] + F[j][1]) : 0))),
        V = cz.map((q) => G.map((g, j) => par.s ** 2 * 1.4 + q.v[j][2] + (0.012 * baza.mag.r[j]) ** 2));
      let S = 0;
      for (let a = 0; a < ile; a++) {
        const i = a * 6 + 3,
          k = new Float64Array(KB);
        let s = 0,
          mx = -1e300;
        const y = Y[i].map((v, j) => v + sqrt(V[i][j]) * los.n()),
          L = cz.map((_, b) => {
            let l = 0;
            G.forEach((g, j) => {
              if (g.d) l += (-0.5 * (y[j] - Y[b][j]) ** 2) / V[b][j] - 0.5 * log(V[b][j]);
            });
            mx = max(mx, l);
            return l;
          });
        L.forEach((l, b) => {
          const w = exp(l - mx);
          s += w;
          k[Math.floor((cz[b].t / NT) * KB)] += w;
        });
        S += H(k.map((v) => v / s));
      }
      return { th, bity: max(0, H0 - S / ile) };
    });
  }
  return { grupy, temperatura, paszport, posterior, katTypu, zysk, KATY, NT, NP };
})();
if (typeof module !== 'undefined') module.exports = Tarcza;
