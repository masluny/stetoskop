/* Błąd modelu dla obcych części z zestawu kalibracyjnego: skala b, rozrzut τ, błąd względny r1, wspólny r2.
   node dopasuj-obcy.js bryla|blacha|belka [zapisz]
   Porównuje prawdę z hipotezą najbliższą prawdziwemu uszkodzeniu, więc obejmuje też skończony odstęp miejsc. */
const fs = require('fs');
const S = require('./obce.js');
const W = require('../silnik/wnioski.js');
const { log, exp, abs } = Math;
const rodz = process.argv[2] || 'bryla';
const ROD = S.RODZINY[rodz];
const pary = { pekniecie: [], ubytek: [] };
const stat = [];
const odstajace = [];
for (const cz of ROD.kal) {
  const { T, fm } = S.wczytaj(cz);
  for (const c of S.czyt(`obce-${cz}-kal`)) {
    const d = S.O.dopasuj(fm, c.zdrowy.slice(0, S.ile));
    const Q = c.miejsce.map((v) => v / T.skala);
    // Bryła: hipotezy z najbliższego miejsca. Blacha: wszystkie, których środek leży blisko prawdziwego, bo liczy się też,
    // czy szczelina sięga krawędzi, a wtedy zaczyna się gdzie indziej, niż ma środek.
    const im = T.miejsca.map((m, i) => [S.odl(m.p, Q), i]).sort((a, b) => a[0] - b[0])[0][1];
    const v = S.wielkosc(c) / T.skala;
    let naj = null;
    const [i0, i1] = ROD.p ? [0, T.H.length] : T.zakres[im];
    for (let h = i0; h < i1; h++) {
      const H = T.H[h];
      if (H.typ !== c.typ) continue;
      const r = ROD.p ? S.odl(T.miejsca[H.mc ?? H.m].p, Q) : 0;
      if (r > 1.4 * T.odstep) continue;
      const k =
        c.typ === 'pekniecie' ? 1 - abs(H.g[0] * c.normalna[0] + H.g[1] * c.normalna[1] + H.g[2] * c.normalna[2]) : 0;
      const o =
        abs(log(H.a / v)) +
        6 * k +
        (0.5 * r) / T.odstep +
        (ROD.p && c.typ === 'pekniecie' && !!H.brzeg !== !!c.brzeg ? 2 : 0);
      if (!naj || o < naj[0]) naj = [o, h];
    }
    const h = naj[1];
    // interpolacja wielkości: efekt rośnie jak a³ w bryle, jak a² w blasze
    const f = (v / T.H[h].a) ** ROD.potega;
    const m = d.p.map((p) => T.mu[h * T.n + p] * f);
    const y = c.zdrowy.slice(0, S.ile).map((q, i) => log(c.uszkodzony[i] / q));
    pary[c.typ].push([m, y]);
    const mm = m.reduce((s, q) => s + q * q, 0),
      my = m.reduce((s, q, i) => s + q * y[i], 0),
      yy = y.reduce((s, q) => s + q * q, 0);
    if (my / Math.sqrt(mm * yy) < 0.5)
      odstajace.push(
        [
          cz,
          c.typ,
          c.ziarno,
          'kor',
          (my / Math.sqrt(mm * yy)).toFixed(2),
          'skala',
          (my / mm).toFixed(2),
          'a/L',
          (v / T.L).toFixed(3),
          'odl/odstęp',
          (S.odl(T.miejsca[im].p, Q) / T.odstep).toFixed(2),
          'h',
          Object.values(T.H[h])
            .slice(-2)
            .map((q) => +(+q).toPrecision(3))
            .join(),
        ].join(' '),
      );
    stat.push([
      cz,
      c.typ,
      my / mm,
      my / Math.sqrt(mm * yy),
      Math.sqrt(yy / S.ile),
      v / T.L,
      d.roznice.map(abs).reduce((a, b) => Math.max(a, b)),
      d.p.join('') !== '0123456789',
    ]);
  }
}
const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
for (const cz of ROD.kal)
  for (const t of ['pekniecie', 'ubytek']) {
    const L = stat.filter((s) => s[0] === cz && s[1] === t);
    if (!L.length) continue;
    console.log(
      cz.padEnd(9),
      t.padEnd(10),
      L.length,
      '| skala: mediana',
      med(L.map((s) => s[2])).toFixed(2),
      'kwartyle',
      L.map((s) => s[2])
        .sort((a, b) => a - b)
        [L.length >> 2].toFixed(2),
      L.map((s) => s[2])
        .sort((a, b) => a - b)
        [(3 * L.length) >> 2].toFixed(2),
      '| korelacja wzoru: mediana',
      med(L.map((s) => s[3])).toFixed(3),
      'dolny kwartyl',
      L.map((s) => s[3])
        .sort((a, b) => a - b)
        [L.length >> 2].toFixed(3),
      '| zła kolejność tonów',
      L.filter((s) => s[7]).length,
      '| rozjazd modelu',
      (100 * med(L.map((s) => s[6]))).toFixed(1) + '%',
    );
  }
console.log(odstajace.join('\n'));
const out = { ...S.czyt('blad-obcy'), ogolna: { b: 1, tau: 0, r1: 0.03, r2: 0 } };
for (const t of ['pekniecie', 'ubytek']) {
  if (!pary[t].length) continue;
  const n = S.ile,
    s0 = 1e-5;
  const nll = ([b, tau, r1, r2, r3 = 0]) => {
    const L = [];
    for (const [m0, y] of pary[t]) {
      const m = m0.map((v) => v * b),
        rm = m.reduce((a, v) => a + v * v, 0) / n,
        A = new Float64Array(n * n);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
          A[i * n + j] =
            tau * tau * m[i] * m[j] + (i === j ? (r1 ** 2 + r3 ** 2 * rm) * m[i] ** 2 + r2 * r2 * rm + s0 * s0 : 0);
      L.push(
        -W.llg(
          W.chol(A, n),
          n,
          Float64Array.from(y, (v, i) => v - m[i]),
          new Float64Array(n),
        ),
      );
    }
    // 6% najgorszych par nie wpływa na parametry (pęknięcia w wewnętrznych narożnikach, gdzie naprężenie z siatki nic nie znaczy)
    return L.sort((a, b) => a - b)
      .slice(0, Math.ceil(0.94 * L.length))
      .reduce((a, b) => a + b, 0);
  };
  let q,
    best = Infinity;
  for (const st0 of [
    [1, 0.2, 0.2, 0.1],
    [1.2, 0.3, 0.1, 0.3],
    [0.9, 0.1, 0.4, 0.05],
  ]) {
    let p = ROD.p === 'P' ? [...st0, 10] : [...st0],
      v = nll(p),
      st = [0.15, 0.5, 0.5, 0.5, 0.5];
    for (let it = 0; it < 70; it++) {
      let lepiej = false;
      for (let k = 0; k < p.length; k++)
        for (const z of [1, -1]) {
          const r = [...p];
          r[k] = Math.min(k === 4 ? 60 : k ? 3 : 9, Math.max(1e-3, r[k] * exp(z * st[k])));
          const w = nll(r);
          if (w < v) {
            p = r;
            v = w;
            lepiej = true;
          }
        }
      if (!lepiej) st = st.map((x) => x / 2);
      if (st[0] < 1e-3) break;
    }
    if (v < best) {
      best = v;
      q = p;
    }
  }
  out[t + ROD.p] = Object.fromEntries(
    ['b', 'tau', 'r1', 'r2', ...(q.length > 4 ? ['r3'] : [])].map((k, i) => [k, +q[i].toFixed(4)]),
  );
  out[t + ROD.p].n = pary[t].length;
}
console.log(JSON.stringify(out));
if (process.argv[3] === 'zapisz') fs.writeFileSync(S.K + '/dane/blad-obcy.json', JSON.stringify(out, null, 1));
