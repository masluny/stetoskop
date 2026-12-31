// Zbiera wyniki zamkniętych testów blach, belek i ciężarków i sprawdza warunki z PROGI.md. Zapisuje dane/wynik-import2.json
const fs = require('fs');
const S = require('./obce.js');
const med = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
const ile = (L, f) => [L.filter(f).length, L.length];
const ul = ([a, b]) => a / b;
const p = ([a, b]) => `${a}/${b} (${((100 * a) / b).toFixed(1).replace('.', ',')}%)`;
const pr = (v) => (100 * v).toFixed(1).replace('.', ',') + '%';
const out = {};
const WAR = [];
const war = (grupa, n, ok, s) => {
  WAR.push({ grupa, n, ok, s });
  console.log((ok ? 'tak ' : 'NIE ') + grupa + ': ' + n + ': ' + s);
};
const NAZWY = { blacha: 'Blachy', belka: 'Belki' };
for (const [rodz, duze, opis, blisko] of [
  ['blacha', (w) => w.a >= 0.05, 'pęknięcia ≥ 0,05 L', 0.15],
  ['belka', (w, c) => c.xi >= 0.2, 'pęknięcia na ≥ 20% wysokości', 0.05],
]) {
  const R = S.RODZINY[rodz].test.map((c) => {
    const r = S.czyt(`wynik-obce-${c}-test`);
    const prawda = new Map(S.czyt(`obce-${c}-test`).map((q) => [q.ziarno, q]));
    return { ...r, wyn: r.wyn.map((w) => ({ ...w, c: prawda.get(w.ziarno) })) };
  });
  const W = R.flatMap((r) => r.wyn),
    D = W.filter((w) => w.wykryte);
  const T = (t) => D.filter((w) => w.typ === t);
  const g = NAZWY[rodz];
  const o = (out[rodz] = {
    czesci: R.map((r) => ({
      czesc: r.czesc,
      model: r.model,
      zgodnosc: r.zgodnosc,
      L: r.L,
      wykryte: ile(r.wyn, (w) => w.wykryte),
      rodzaj: ile(r.wyn.filter((w) => w.wykryte), (w) => w.naj === w.typ), // prettier-ignore
      wObszarze: ile(r.wyn.filter((w) => w.wykryte), (w) => w.w90), // prettier-ignore
      obszar: med(r.wyn.filter((w) => w.wykryte).map((w) => w.obszar)),
      blad3: med(r.wyn.filter((w) => w.wykryte).map((w) => w.bl3)),
    })),
    falszywe: [R.reduce((s, r) => s + r.falszywe, 0), R.reduce((s, r) => s + r.zdrowe, 0)],
    duze: ile(W.filter((w) => w.typ === 'pekniecie' && duze(w, w.c)), (w) => w.wykryte), // prettier-ignore
    wykryte: ile(W, (w) => w.wykryte),
    obszar: med(D.map((w) => w.obszar)),
    blad1: med(D.map((w) => w.bl1)),
    blad3: med(D.map((w) => w.bl3)),
  });
  war(g, 'fałszywe alarmy ≤ 2%', ul(o.falszywe) <= 0.02, p(o.falszywe));
  war(g, `${opis} wykryte ≥ 90%`, ul(o.duze) >= 0.9, p(o.duze));
  if (rodz === 'blacha') {
    o.rodzaj = ile(D, (w) => w.naj === w.typ);
    o.rodzajUbytku = ile(T('ubytek'), (w) => w.naj === w.typ);
    war(g, 'rodzaj ≥ 80%', ul(o.rodzaj) >= 0.8, p(o.rodzaj));
  }
  for (const [t, n] of [
    ['pekniecie', 'pęknięć'],
    ['ubytek', 'ubytków'],
  ]) {
    // prettier-ignore
    if (!T(t).length) continue;
    const m = ((o.miejsce ??= {})[t] = ile(T(t), (w) => w.w90)),
      q = ((o.wielkosc ??= {})[t] = ile(T(t), (w) => w.wQ));
    war(g, `miejsce ${n} w obszarze „90%” ≥ 80%`, ul(m) >= 0.8, p(m));
    war(g, `wielkość ${n} w przedziale „90%” ≥ 80%`, ul(q) >= 0.8, p(q));
  }
  war(g, 'mediana obszaru ≤ 10%', o.obszar <= 0.1, pr(o.obszar));
  war(
    g,
    `najbliższa z trzech plam: mediana ≤ ${pr(blisko)} L`,
    o.blad3 <= blisko,
    `${pr(o.blad3)} (pierwsza: ${pr(o.blad1)})`,
  );
}
// ciężarki: pierwszy test i test po poprawce
const ciezarki = (zest, g, klucz) => {
  const cz = (rodz) => {
    const R = S.RODZINY[rodz].test.map((c) => S.czyt(`wynik-magnes-${c}-${zest}`));
    const D = R.flatMap((r) => r.wyn.filter((w) => w.wykryte).map((w) => ({ ...w, czesc: r.czesc })));
    const z = [0, 1, 2].map((k) => ({
      pierwsza: ile(D, (w) => w.m[k].bl1 < 0.25),
      trzy: ile(D, (w) => w.m[k].bl3 < 0.25),
      wObszarze: ile(D, (w) => w.m[k].w),
      obszar: med(D.map((w) => w.m[k].obszar)),
      blad1: med(D.map((w) => w.m[k].bl1)),
    }));
    const czesci = R.map((r) => {
      const A = r.wyn.filter((w) => w.wykryte);
      return {
        czesc: r.czesc,
        z: [0, 1, 2].map((k) => ile(A, (w) => w.m[k].bl1 < 0.25)),
        obszar: [0, 1, 2].map((k) => med(A.map((w) => w.m[k].obszar))),
        wObszarze: ile(A, (w) => w.m[2].w),
      };
    });
    return { D, z, czesci };
  };
  const [a, b, c] = ['bryla', 'blacha', 'belka'].map(cz);
  const suma = (f) => [0, 1, 2].map((k) => [a, b].map((q) => f(q.z[k])).reduce(([x, y], [u, v]) => [x + u, y + v]));
  const M = (out[klucz] = {
    pierwsza: suma((q) => q.pierwsza),
    wObszarze: suma((q) => q.wObszarze),
    obszar: [0, 1, 2].map((k) => med([...a.D, ...b.D].map((w) => w.m[k].obszar))),
    bryla: { z: a.z, czesci: a.czesci },
    blacha: { z: b.z, czesci: b.czesci },
    belka: { z: c.z, czesci: c.czesci },
  });
  const zysk = ul(M.pierwsza[2]) - ul(M.pierwsza[0]);
  war(
    g,
    'pierwsze miejsce trafione w ≥ 75%',
    ul(M.pierwsza[2]) >= 0.75,
    `${p(M.pierwsza[2])}, bez ciężarków ${p(M.pierwsza[0])}`,
  );
  war(
    g,
    'o ≥ 10 punktów częściej niż bez',
    zysk >= 0.1,
    `${zysk < 0 ? '−' : '+'}${Math.abs(100 * zysk)
      .toFixed(1)
      .replace('.', ',')} pkt`,
  );
  war(
    g,
    'mediana obszaru ≥ 2 razy mniejsza',
    M.obszar[2] <= 0.5 * M.obszar[0],
    `${pr(M.obszar[0])} → ${pr(M.obszar[1])} → ${pr(M.obszar[2])}`,
  );
  war(g, 'prawda w obszarze „90%” ≥ 80%', ul(M.wObszarze[2]) >= 0.8, p(M.wObszarze[2]));
  const C = [...a.czesci, ...b.czesci, ...c.czesci];
  if (klucz === 'ciezarki2') {
    const gorsze = C.filter((q) => q.z[2][0] < q.z[0][0]).map((q) => q.czesc);
    war(
      g,
      'na żadnej części nie gorzej niż bez',
      !gorsze.length,
      gorsze.length ? 'gorzej: ' + gorsze.join(', ') : 'żadna',
    );
  }
  console.log(
    C.map(
      (q) =>
        `  ${q.czesc}: ${q.z.map((v) => v[0]).join(' → ')} z ${q.z[0][1]}, obszar ${q.obszar.map(pr).join(' → ')}, prawda w obszarze ${q.wObszarze[0]}`,
    ).join('\n'),
  );
};
ciezarki('test-magnes', 'Ciężarki', 'ciezarki');
if (fs.existsSync(`${S.K}/dane/wynik-magnes-wal-test-magnes2.json`))
  ciezarki('test-magnes2', 'Ciężarki po poprawce', 'ciezarki2');
out.warunki = WAR;
fs.writeFileSync(S.K + '/dane/wynik-import2.json', JSON.stringify(out, null, 1));
