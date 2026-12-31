/* Odczyt modeli Nastrana (MSC, NX, Autodesk, MYSTRAN): siatka z BDF, drgania z F06 (tekst) albo OP2 (binarny).
   Zwraca wspólny opis modelu, taki sam jak ansys.js i calculix.js:
   { X, nr, elementy: [{typ, w, mat, …}], materialy: {klucz: {E, nu, rho}}, pominiete, uwagi, obroty?, masy?, sprezyny? }
   Powłoki (typ powN) mają jeszcze h, z0, nsm, a belki (bel2) A, I1, I2, J, v, wa, wb.
   drgania: [{ f, nr: numery węzłów, u: przemieszczenia xyz, r: obroty xyz }] */
const Nastran = (() => {
  const { PI, sqrt, max, sin, cos, hypot } = Math;
  const ELEMENTY = {
    CTETRA: ['tet', 4, 10],
    CHEXA: ['hex', 8, 20],
    CPENTA: ['pri', 6, 15],
    CPYRAM: ['pir', 5, 13],
    CPYRA: ['pir', 5, 13],
  };
  const POWLOKI = { CQUAD4: 4, CQUADR: 4, CTRIA3: 3, CTRIAR: 3, CQUAD8: 8, CTRIA6: 6 };
  const BELKI = /^(CBAR|CBEAM|CROD|CONROD)$/;
  const SZTYWNE = /^(RBE[123]|RBAR|RSPLINE|RROD)$/; // nie gromadzą energii, więc nie trzeba ich liczyć
  // części modelu, których Stetoskop nie umie uwzględnić; nazwy po to, żeby powiedzieć o nich wprost
  const INNE =
    /^(CQUAD|CQUADX\d*|CTRIAX\d*|CTUBE|CBUSH\w*|CELAS[34]|CDAMP\d|CMASS\d|CONM1|CSHEAR|CGAP|CFAST|CWELD|CORD3G|SPOINT|CBEND)$/;
  /* Przekroje z biblioteki PBARL i PBEAML: [A, I1, I2, J]. Płaszczyzna 1 to zginanie wzdłuż osi y elementu. */
  const PRZEKROJE = {
    ROD: ([r]) => [PI * r * r, (PI * r ** 4) / 4, (PI * r ** 4) / 4, (PI * r ** 4) / 2],
    TUBE: ([a, b]) => [
      PI * (a * a - b * b),
      (PI * (a ** 4 - b ** 4)) / 4,
      (PI * (a ** 4 - b ** 4)) / 4,
      (PI * (a ** 4 - b ** 4)) / 2,
    ],
    BAR: ([b, h]) => [b * h, (b * h ** 3) / 12, (h * b ** 3) / 12, skrecanie(b, h)],
    BOX: ([b, h, t1, t2]) => {
      const [bi, hi] = [b - 2 * t2, h - 2 * t1];
      const p = 2 * ((b - t2) * (h - t1)) ** 2 * t1 * t2;
      return [
        b * h - bi * hi,
        (b * h ** 3 - bi * hi ** 3) / 12,
        (h * b ** 3 - hi * bi ** 3) / 12,
        p / ((b - t2) * t2 + (h - t1) * t1),
      ];
    },
    I: ([h, a, b, tw, ta, tb]) => {
      const hw = h - ta - tb;
      const C = [
        [a * ta, ta / 2, a, ta],
        [tw * hw, ta + hw / 2, tw, hw],
        [b * tb, h - tb / 2, b, tb],
      ];
      const A = C.reduce((s, c) => s + c[0], 0),
        y = C.reduce((s, c) => s + c[0] * c[1], 0) / A;
      return [
        A,
        C.reduce((s, c) => s + (c[2] * c[3] ** 3) / 12 + c[0] * (c[1] - y) ** 2, 0),
        C.reduce((s, c) => s + (c[3] * c[2] ** 3) / 12, 0),
        (a * ta ** 3 + b * tb ** 3 + hw * tw ** 3) / 3,
      ];
    },
  };
  const skrecanie = (b, h) => {
    const [d, k] = b > h ? [b, h] : [h, b];
    return d * k ** 3 * (1 / 3 - 0.21 * (k / d) * (1 - (k / d) ** 4 / 12));
  };
  const PRZESTAWHEX = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18, 19, 12, 13, 14, 15]; // krawędzie: dół, pion, góra → dół, góra, pion
  const PRZESTAWPRI = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 9, 10, 11];

  // liczby w zapisie Nastrana: 7.+7, 2.9-3, 1.5D+2
  function liczba(s) {
    if (s === undefined) return null;
    const t = s.trim();
    if (!t) return null;
    const v = Number(t.replace(/[dD]/, 'E').replace(/^([-+]?[\d.]+)([-+]\d+)$/, '$1E$2'));
    if (!isFinite(v)) throw Error(`Nie rozumiem liczby „${t}” w pliku BDF.`);
    return v;
  }
  function tabulatory(l) {
    if (!l.includes('\t')) return l;
    let o = '';
    for (const z of l) o += z === '\t' ? ' '.repeat(8 - (o.length % 8)) : z;
    return o;
  }
  // plik → karty [nazwa, pole2, pole3, ...] z doklejonymi kontynuacjami
  function karty(tekst, dolacz, glebokosc = 0) {
    if (glebokosc > 8) throw Error('Za dużo zagnieżdżonych INCLUDE.');
    const linie = tekst.split(/\r?\n/);
    const start = glebokosc ? -1 : linie.findIndex((l) => /^\s*BEGIN\s*(BULK|\b)/i.test(l));
    const K = [];
    let ost = null;
    for (let i = start + 1; i < linie.length; i++) {
      let l = linie[i];
      const d = l.indexOf('$');
      if (d >= 0) l = l.slice(0, d);
      if (!l.trim()) continue;
      if (/^\s*ENDDATA/i.test(l)) break;
      const inc = /^\s*INCLUDE\s+['"]?([^'"]+)['"]?\s*$/i.exec(l);
      if (inc) {
        const t = dolacz && dolacz(inc[1].trim());
        if (t == null) K.brak = [...(K.brak || []), inc[1].trim()];
        else {
          const W = karty(t, dolacz, glebokosc + 1);
          K.push(...W);
          if (W.brak) K.brak = [...(K.brak || []), ...W.brak];
        }
        ost = null;
        continue;
      }
      let pola, glowa;
      if (l.includes(',')) {
        const p = l.split(',').map((s) => s.trim());
        glowa = p[0];
        const duze = /\*$/.test(glowa) || glowa === '*';
        pola = p.slice(1, duze ? 5 : 9);
        while (pola.length < (duze ? 4 : 8)) pola.push('');
      } else {
        l = tabulatory(l);
        glowa = l.slice(0, 8).trim();
        const duze = glowa.includes('*');
        pola = [];
        for (let k = 0; k < (duze ? 4 : 8); k++)
          pola.push(l.slice(8 + k * (duze ? 16 : 8), 8 + (k + 1) * (duze ? 16 : 8)).trim());
      }
      if (glowa === '' || /^[+*]/.test(glowa)) {
        if (ost) ost.push(...pola);
      } else {
        ost = [glowa.replace(/\*$/, '').trim().toUpperCase(), ...pola];
        K.push(ost);
      }
    }
    return K;
  }

  // ───────── układy współrzędnych ─────────
  const osie = (A, B, C) => {
    const z = [0, 1, 2].map((i) => B[i] - A[i]);
    const lz = hypot(...z);
    const k = z.map((v) => v / lz);
    const p = [0, 1, 2].map((i) => C[i] - A[i]);
    const s = p[0] * k[0] + p[1] * k[1] + p[2] * k[2];
    const x = p.map((v, i) => v - s * k[i]);
    const lx = hypot(...x);
    if (!(lz > 0) || !(lx > 0)) throw Error('Błędny układ współrzędnych w pliku BDF (punkty na jednej prostej).');
    const e1 = x.map((v) => v / lx);
    return [e1, [k[1] * e1[2] - k[2] * e1[1], k[2] * e1[0] - k[0] * e1[2], k[0] * e1[1] - k[1] * e1[0]], k];
  };
  const kartez = (typ, p) => {
    const g = PI / 180;
    if (typ === 'C') return [p[0] * cos(p[1] * g), p[0] * sin(p[1] * g), p[2]];
    if (typ === 'S')
      return [p[0] * sin(p[1] * g) * cos(p[2] * g), p[0] * sin(p[1] * g) * sin(p[2] * g), p[0] * cos(p[1] * g)];
    return p;
  };
  const doGlob = (u, p) => {
    const q = kartez(u.typ, p);
    return [0, 1, 2].map((i) => u.O[i] + q[0] * u.R[0][i] + q[1] * u.R[1][i] + q[2] * u.R[2][i]);
  };
  // kierunki lokalne w danym punkcie (dla układów walcowych i kulistych zależą od miejsca)
  const kierunki = (u, x) => {
    if (u.typ === 'R') return u.R;
    const d = [0, 1, 2].map((i) => x[i] - u.O[i]);
    const [a, b, c] = u.R.map((r) => d[0] * r[0] + d[1] * r[1] + d[2] * r[2]);
    const r = hypot(a, b);
    const [C, S] = r > 1e-12 ? [a / r, b / r] : [1, 0];
    const L = (p, q, s) => [0, 1, 2].map((i) => p * u.R[0][i] + q * u.R[1][i] + s * u.R[2][i]);
    if (u.typ === 'C') return [L(C, S, 0), L(-S, C, 0), u.R[2]];
    const ro = hypot(r, c) || 1;
    return [L((C * r) / ro, (S * r) / ro, c / ro), L((C * c) / ro, (S * c) / ro, -r / ro), L(-S, C, 0)];
  };

  function bdf(tekst, dolacz) {
    const K = karty(tekst, dolacz);
    const uwagi = [];
    const G = new Map(),
      M = {},
      PS = {},
      EL = [],
      CS = [],
      pominiete = {},
      PO = [],
      BE = [],
      PB = {},
      PP = {},
      CM = [],
      SP = [],
      PE = {};
    let sztywne = 0;
    let wtmass = 1,
      domyslne = null;
    for (const k of K) {
      const n = k[0];
      if (n === 'GRID') G.set(liczba(k[1]), k);
      else if (ELEMENTY[n]) EL.push(k);
      else if (POWLOKI[n]) PO.push(k);
      else if (BELKI.test(n)) BE.push(k);
      else if (n === 'PSHELL' || /^PCOMPG?$/.test(n)) PP[liczba(k[1])] = k;
      else if (/^(PBARL?|PBEAML?|PROD)$/.test(n)) PB[liczba(k[1])] = k;
      else if (n === 'CONM2') CM.push(k);
      else if (n === 'CELAS1' || n === 'CELAS2') SP.push(k);
      else if (n === 'PELAS') for (const i of [1, 5]) k[i] && (PE[liczba(k[i])] = liczba(k[i + 1]));
      else if (SZTYWNE.test(n)) sztywne++;
      else if (n === 'PSOLID') PS[liczba(k[1])] = liczba(k[2]);
      else if (n === 'MAT1') M[liczba(k[1])] = k;
      else if (/^MAT(9|11|3|2|8)$/.test(n)) M[liczba(k[1])] = k;
      else if (/^CORD[12][RCS]$/.test(n)) CS.push(k);
      else if (n === 'GRDSET') domyslne = k;
      else if (n === 'PARAM' && /^WTMASS$/i.test(k[1])) wtmass = liczba(k[2]);
      else if (INNE.test(n)) pominiete[n] = (pominiete[n] || 0) + 1;
    }
    if (K.brak) uwagi.push('Nie wczytano dołączonych plików: ' + K.brak.join(', ') + '.');
    if (!G.size) throw Error('W pliku BDF nie ma węzłów (GRID).' + (K.brak ? ' ' + uwagi[0] : ''));
    // układy mogą zależeć od siebie nawzajem: rozwiązujemy, aż wszystkie będą znane
    const U = new Map([
      [
        0,
        {
          typ: 'R',
          O: [0, 0, 0],
          R: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        },
      ],
    ]);
    const X = new Map();
    const cpDom = domyslne ? liczba(domyslne[2]) || 0 : 0,
      cdDom = domyslne ? liczba(domyslne[6]) || 0 : 0;
    const wezel = (i) => {
      if (X.has(i)) return X.get(i);
      const k = G.get(i);
      if (!k) throw Error(`Brak węzła ${i}.`);
      const u = U.get(liczba(k[2]) ?? cpDom);
      if (!u) return null;
      const x = doGlob(
        u,
        [3, 4, 5].map((j) => liczba(k[j]) || 0),
      );
      X.set(i, x);
      return x;
    };
    let czeka = CS.flatMap((k) => (k[0][4] === '1' && liczba(k[5]) ? [k.slice(0, 5), [k[0], ...k.slice(5, 9)]] : [k]));
    while (czeka.length) {
      const dalej = czeka.filter((k) => {
        const typ = k[0][5];
        if (k[0][4] === '2') {
          const b = U.get(liczba(k[2]) || 0);
          if (!b) return true;
          const p = [3, 6, 9].map((j) =>
            doGlob(
              b,
              [0, 1, 2].map((q) => liczba(k[j + q]) || 0),
            ),
          );
          U.set(liczba(k[1]), { typ, O: p[0], R: osie(...p) });
        } else {
          const p = [2, 3, 4].map((j) => wezel(liczba(k[j])));
          if (p.includes(null)) return true;
          U.set(liczba(k[1]), { typ, O: p[0], R: osie(...p) });
        }
        return false;
      });
      if (dalej.length === czeka.length)
        throw Error('Nieznany układ odniesienia dla układu współrzędnych ' + dalej[0][1] + '.');
      czeka = dalej;
    }
    if (!EL.length && !PO.length && !BE.length)
      throw Error(
        'W modelu nie ma elementów, które umiem policzyć: brył (CTETRA, CHEXA, CPENTA, CPYRAM), powłok (CQUAD4, CTRIA3, CQUAD8, CTRIA6) ani belek (CBAR, CBEAM, CROD).' +
          (Object.keys(pominiete).length ? ' Są za to: ' + Object.keys(pominiete).join(', ') + '.' : ''),
      );
    const uzyte = new Map();
    const materialy = {};
    const nrW = (v) => {
      if (!v) return -1;
      if (!uzyte.has(v)) uzyte.set(v, uzyte.size);
      return uzyte.get(v);
    };
    const material = (mid) => {
      if (materialy[mid]) return String(mid);
      const m = M[mid];
      if (!m) throw Error(`Brak materiału ${mid}.`);
      if (m[0] !== 'MAT1') throw Error(`Materiał ${mid} jest typu ${m[0]}. Obsługiwane są tylko izotropowe MAT1.`);
      const E = liczba(m[2]),
        g = liczba(m[3]),
        nu = liczba(m[4]) ?? (E && g ? E / 2 / g - 1 : null);
      materialy[mid] = { E: E ?? 2 * g * (1 + nu), nu, rho: (liczba(m[5]) || 0) * wtmass };
      return String(mid);
    };
    const elementy = EL.map((k) => {
      const [rodz, n0, n1] = ELEMENTY[k[0]];
      const w = [];
      for (let j = 3; j < 3 + n1; j++) w.push(liczba(k[j]) || 0);
      const kwadr = w.slice(n0).some((v) => v > 0);
      let q = kwadr ? w : w.slice(0, n0);
      if (kwadr && rodz === 'hex') q = PRZESTAWHEX.map((i) => q[i]);
      if (kwadr && rodz === 'pri') q = PRZESTAWPRI.map((i) => q[i]);
      const mid = PS[liczba(k[2])];
      if (mid === undefined) throw Error(`Element ${k[1]}: brak PSOLID ${k[2]}.`);
      return { typ: rodz + (kwadr ? n1 : n0), mat: material(mid), w: Int32Array.from(q, nrW) };
    });
    // ───────── powłoki ─────────
    for (const k of PO) {
      const n = POWLOKI[k[0]];
      let w = Array.from({ length: n }, (_, i) => liczba(k[3 + i]) || 0);
      const nn = n % 2 && n === 3 ? 3 : n === 6 ? 3 : 4;
      if (n > 4 && w.slice(nn).some((v) => !v)) {
        if (w.slice(nn).some((v) => v)) throw Error(`Element ${k[1]}: brakuje części węzłów na środkach krawędzi.`);
        w = w.slice(0, nn);
      }
      const p = PP[liczba(k[2])];
      if (!p) throw Error(`Element ${k[1]}: brak PSHELL ${k[2]}.`);
      if (p[0] !== 'PSHELL')
        throw Error(
          `Własność ${k[2]} to kompozyt warstwowy (${p[0]}). Stetoskop zna tylko jednorodne blachy (PSHELL z MAT1).`,
        );
      const mid = liczba(p[2]) ?? liczba(p[4]);
      if (!mid) throw Error(`PSHELL ${k[2]} nie ma materiału.`);
      // grubość z elementu (T1…T4), a jeśli jej nie ma, z własności
      const [iz, it, tf] = { 3: [7, 11, 10], 4: [8, 11, 10], 6: [10, 11, 0], 8: [16, 11, 0] }[n];
      const T = Array.from({ length: nn }, (_, i) => liczba(k[it + i])).filter((v) => v !== null);
      const t0 = liczba(p[3]);
      let h = T.length ? T.reduce((a, b) => a + b, 0) / T.length : t0;
      if (T.length && tf && liczba(k[tf]) === 1) h *= t0;
      if (!(h > 0)) throw Error(`Element ${k[1]}: brak grubości.`);
      if (liczba(p[2]) && p[4] && liczba(p[4]) > 0 && liczba(p[4]) !== mid)
        uwagi.push(`PSHELL ${k[2]} ma inny materiał na zginanie niż na rozciąganie. Liczę oba z materiału ${mid}.`);
      elementy.push({
        typ: 'pow' + w.length,
        mat: material(mid),
        w: Int32Array.from(w, nrW),
        h,
        bi: liczba(p[4]) ? (liczba(p[5]) ?? 1) : 0,
        z0: liczba(k[iz]) || 0,
        nsm: (liczba(p[8]) || 0) * wtmass,
      });
    }
    // ───────── belki i pręty ─────────
    const wektory = [];
    for (const k of BE) {
      const pret = k[0] === 'CONROD';
      const p = pret ? null : PB[liczba(k[2])];
      if (!pret && !p) throw Error(`Element ${k[1]}: brak własności ${k[2]}.`);
      let A,
        I1,
        I2,
        J,
        nsm,
        mid,
        ks = null; // jaka część przekroju przenosi ścinanie w każdej płaszczyźnie; brak = belka nieodkształcalna na ścinanie
      if (pret) [mid, A, J, nsm] = [4, 5, 6, 8].map((i) => liczba(k[i]));
      else if (p[0] === 'PROD') [mid, A, J, nsm] = [2, 3, 4, 6].map((i) => liczba(p[i]));
      else if (p[0] === 'PBAR') {
        [mid, A, I1, I2, J, nsm] = [2, 3, 4, 5, 6, 7].map((i) => liczba(p[i]));
        ks = [17, 18].map((i) => liczba(p[i]) || 0);
      } else if (p[0] === 'PBEAM') {
        [mid, A, I1, I2, J, nsm] = [2, 3, 4, 5, 7, 8].map((i) => liczba(p[i]));
        ks = [1, 1]; // domyślna wartość K1 i K2 w PBEAM
      } else {
        mid = liczba(p[2]);
        const t = (p[4] || p[3]).toUpperCase(),
          f = PRZEKROJE[t];
        if (!f)
          throw Error(
            `Przekrój ${t} (${p[0]} ${k[2]}) nie jest obsługiwany. Znam: ${Object.keys(PRZEKROJE).join(', ')}. Zapisz go jako PBAR.`,
          );
        const ile = { ROD: 1, TUBE: 2, BAR: 2, BOX: 4, I: 6 }[t];
        const D = p.slice(9, 9 + ile + 1).map(liczba);
        [A, I1, I2, J] = f(D);
        nsm = D[ile];
        ks = { ROD: [0.9, 0.9], TUBE: [0.5, 0.5], BAR: [5 / 6, 5 / 6] }[t] || null;
      }
      if (!(A > 0)) throw Error(`Element ${k[1]}: brak pola przekroju.`);
      const w = pret ? [liczba(k[2]), liczba(k[3])] : [liczba(k[3]), liczba(k[4])];
      const el = {
        typ: 'bel2',
        mat: material(mid),
        w: Int32Array.from(w, nrW),
        A,
        I1: I1 || 0,
        I2: I2 || 0,
        J: J || 0,
        nsm: (nsm || 0) * wtmass,
        ks,
      };
      if (/^CB/.test(k[0])) {
        const x = [5, 6, 7].map((i) => liczba(k[i]));
        const g0 = /^\d+$/.test((k[5] || '').trim()) && !x[1] && !x[2] ? x[0] : null;
        wektory.push([el, g0 !== null ? ['wezel', g0, w[0]] : ['wektor', x.map((v) => v || 0), w[0]]]);
        const of = (i) => [i, i + 1, i + 2].map((j) => liczba(k[j]) || 0);
        const [wa, wb] = [of(11), of(14)];
        if (wa.some((v) => v)) el.wa = wa;
        if (wb.some((v) => v)) el.wb = wb;
        if (liczba(k[9]) || liczba(k[10]))
          pominiete[k[0] + ' z przegubem'] = (pominiete[k[0] + ' z przegubem'] || 0) + 1;
      }
      elementy.push(el);
    }
    // masy skupione i sprężyny: liczą się do energii, nie do szukania uszkodzeń
    const masy = CM.map((k) => ({
      w: nrW(liczba(k[2])),
      m: (liczba(k[4]) || 0) * wtmass,
      x: [5, 6, 7].map((i) => liczba(k[i]) || 0),
      id: liczba(k[2]),
    }));
    const sprezyny = SP.map((k) => {
      const kk = k[0] === 'CELAS2' ? liczba(k[2]) : PE[liczba(k[2])];
      if (kk === undefined) throw Error(`Element ${k[1]}: brak PELAS ${k[2]}.`);
      return {
        k: kk,
        kon: [
          [3, 4],
          [5, 6],
        ].map(([a, b]) =>
          liczba(k[a]) ? { w: nrW(liczba(k[a])), id: liczba(k[a]), c: (liczba(k[b]) || 1) - 1 } : null,
        ),
      };
    });
    if (sztywne)
      uwagi.push(
        `Sztywne połączenia (RBE, RBAR: ${sztywne}) nie magazynują energii, więc nie przeszkadzają w obliczeniach.`,
      );
    const nr = Int32Array.from(uzyte.keys());
    const xyz = new Float64Array(3 * nr.length);
    const obroty = new Map();
    nr.forEach((id, i) => {
      const x = wezel(id);
      if (!x) throw Error(`Węzeł ${id} jest w nieznanym układzie współrzędnych.`);
      xyz.set(x, 3 * i);
      const cd = liczba(G.get(id)[6]) ?? cdDom;
      if (cd > 0) {
        const u = U.get(cd);
        if (!u) throw Error(`Węzeł ${id}: nieznany układ przemieszczeń ${cd}.`);
        obroty.set(id, kierunki(u, x));
      }
    });
    for (const [el, [jak, v, a]] of wektory) {
      if (jak === 'wezel') {
        const [p, q] = [wezel(v), wezel(a)];
        el.v = [0, 1, 2].map((c) => p[c] - q[c]);
      } else {
        const R = obroty.get(a);
        el.v = R ? [0, 1, 2].map((c) => v[0] * R[0][c] + v[1] * R[1][c] + v[2] * R[2][c]) : v;
      }
    }
    // stopnie swobody sprężyn są w układzie węzła, a my liczymy w globalnym
    for (const s of sprezyny)
      for (const q of s.kon)
        if (q) q.d = (obroty.get(q.id) || [[1, 0, 0], [0, 1, 0], [0, 0, 1]])[q.c % 3]; // prettier-ignore
    return { format: 'Nastran', X: xyz, nr, elementy, materialy, pominiete, uwagi, obroty, masy, sprezyny };
  }

  // przemieszczenia z układu węzła do globalnego
  function obroc(model, tryby) {
    if (model.obroty && model.obroty.size)
      for (const t of tryby)
        t.nr.forEach((id, i) => {
          const R = model.obroty.get(id);
          if (!R) return;
          for (const V of [t.u, t.r]) {
            if (!V) continue;
            const [a, b, c] = V.subarray(3 * i, 3 * i + 3);
            for (let q = 0; q < 3; q++) V[3 * i + q] = a * R[0][q] + b * R[1][q] + c * R[2][q];
          }
        });
    return tryby;
  }

  // ───────── wyniki tekstowe F06 ─────────
  function f06(tekst) {
    const linie = tekst.split(/\r?\n/);
    const czest = new Map(),
      T = new Map();
    let stan = null,
      mode = 0,
      biez = null,
      wTabeli = 0;
    const LICZ = /[-+]?\d*\.\d*(?:[EeDd][-+]?\d+)?/g;
    for (let i = 0; i < linie.length; i++) {
      const l = linie[i];
      const z = l.replace(/\s+/g, '');
      if (/REALEIGENVALUES/.test(z)) {
        stan = 'wart';
        wTabeli = 0;
        continue;
      }
      if (/EIGENVECTOR/.test(z) && !/MESSAGE|OUTPUTFOR|DISPLACEMENT/i.test(z)) {
        const m = /EIGENVECTORNO\.?(\d+)/.exec(z);
        // MYSTRAN podaje numer w wierszu „OUTPUT FOR EIGENVECTOR n” tuż nad tabelą
        if (m) mode = +m[1];
        else
          for (let k = i - 1; k > max(0, i - 8); k--) {
            const q = /OUTPUT\s+FOR\s+EIGENVECTOR\s+(\d+)/i.exec(linie[k]);
            if (q) {
              mode = +q[1];
              break;
            }
          }
        if (!T.has(mode)) T.set(mode, { nr: [], u: [], r: [] });
        biez = T.get(mode);
        const c = /CYCLES\s*=\s*([-+\d.EeDd]+)/.exec(l);
        if (c) biez.f = Number(c[1].replace(/[dD]/, 'E'));
        stan = 'wekt';
        continue;
      }
      if (stan === 'wart') {
        const m = /^\s*(\d+)\s+(\d+)\s+/.exec(l);
        const L = m && l.slice(m[0].length).match(LICZ);
        if (L && L.length >= 3) {
          czest.set(+m[1], Number(L[2].replace(/[dD]/, 'E')));
          wTabeli = 1;
        } else if (wTabeli && l.trim() && !/^\d/.test(l)) stan = null;
      } else if (stan === 'wekt') {
        const m = /^[ 0]?\s*(\d+)\s+([A-Z]|\d+)\s+(?=[-+.\d])/.exec(l);
        const L = m && l.slice(m[0].length).match(LICZ);
        if (L && L.length === 6) {
          biez.nr.push(+m[1]);
          for (let q = 0; q < 6; q++) (q < 3 ? biez.u : biez.r).push(Number(L[q].replace(/[dD]/, 'E')));
        } else if (/[A-Z]\s[A-Z]\s[A-Z]\s[A-Z]/.test(l) && !/P O I N T/.test(l)) stan = null; // tytuł następnej tabeli
      }
    }
    return zloz(
      [...T].map(([n, t]) => ({
        n,
        f: czest.get(n) ?? t.f,
        nr: Int32Array.from(t.nr),
        u: Float64Array.from(t.u),
        r: Float64Array.from(t.r),
      })),
      'F06',
    );
  }
  function zloz(T, skad) {
    const R = T.filter((t) => t.nr.length && isFinite(t.f)).sort((a, b) => a.n - b.n);
    if (!R.length)
      throw Error(
        `W pliku ${skad} nie ma postaci drgań. Policz SOL 103 z DISPLACEMENT(PRINT,PLOT) = ALL${skad === 'OP2' ? ' i PARAM,POST,-1' : ''}.`,
      );
    return R;
  }

  // ───────── wyniki binarne OP2 ─────────
  function op2(bufor) {
    const V = new DataView(bufor);
    const N = V.byteLength;
    const LE = N > 12 && V.getInt32(0, true) === 4;
    if (!LE && !(N > 12 && V.getInt32(0, false) === 4))
      throw Error(
        N > 8 && (V.getInt32(0, true) === 8 || V.getInt32(0, false) === 8)
          ? 'Ten OP2 ma liczby 64-bitowe. Zapisz go jako 32-bitowy albo użyj pliku F06.'
          : 'To nie wygląda na plik OP2.',
      );
    let p = 0;
    const rekord = () => {
      if (p + 8 > N) return null;
      const n = V.getInt32(p, LE);
      if (n < 0 || p + 8 + n > N || V.getInt32(p + 4 + n, LE) !== n)
        throw Error('Plik OP2 jest ucięty albo uszkodzony.');
      const r = [p + 4, n];
      p += n + 8;
      return r;
    };
    const znacznik = () => {
      const r = rekord();
      if (!r) return null;
      if (r[1] !== 4) throw Error('Nieoczekiwany układ pliku OP2.');
      return V.getInt32(r[0], LE);
    };
    const napis = (o, n) => {
      let s = '';
      for (let i = 0; i < n; i++) s += String.fromCharCode(V.getUint8(o + i));
      return s;
    };
    const T = new Map();
    let ident = null,
      tablica = null,
      nowa = true;
    for (;;) {
      const m = znacznik();
      if (m === null) break;
      if (m > 0) {
        // dane jednego rekordu logicznego mogą iść w kilku kawałkach
        const cz = [];
        let k = m;
        let r = rekord();
        if (!r) break;
        cz.push(r);
        while (p < N) {
          const zap = p;
          k = znacznik();
          if (k > 0) cz.push(rekord());
          else {
            p = zap;
            break;
          }
        }
        const dl = cz.reduce((s, q) => s + q[1], 0);
        if (nowa && dl === 8) {
          tablica = napis(cz[0][0], 8).trim();
          nowa = false;
          ident = null;
        } else if (/^(OUGV1|OUG1|BOUGV1|BOPHIG|OUGV1PAT|OUG)$/.test(tablica)) {
          if (dl === 584) {
            const o = cz[0][0];
            const i = (q) => V.getInt32(o + 4 * (q - 1), LE);
            const kod = i(2);
            ident = {
              analiza: Math.floor(i(1) / 10),
              tabela: kod % 1000,
              sort: Math.floor(kod / 1000),
              tryb: i(5),
              wart: V.getFloat32(o + 20, LE),
              szer: i(10),
            };
          } else if (ident && dl > 28 && (ident.analiza === 2 || ident.tabela === 7)) {
            if (ident.sort !== 0 || ident.szer !== 8)
              throw Error('Ten OP2 ma postacie w nieobsługiwanym układzie (SORT2 albo zespolone). Użyj pliku F06.');
            const nr = [],
              u = [],
              r = [];
            for (const [o, n] of cz)
              for (let q = 0; q + 32 <= n; q += 32) {
                nr.push(Math.floor(V.getInt32(o + q, LE) / 10));
                for (let c = 0; c < 6; c++) (c < 3 ? u : r).push(V.getFloat32(o + q + 8 + 4 * c, LE));
              }
            T.set(ident.tryb, {
              n: ident.tryb,
              f: sqrt(max(0, ident.wart)) / 2 / PI,
              nr: Int32Array.from(nr),
              u: Float64Array.from(u),
              r: Float64Array.from(r),
            });
            ident = null;
          }
        }
      } else if (m === 0) nowa = true;
      else if (m <= -2) {
        // po znaczniku końca rekordu idą dwa słowa sterujące: 1 i typ następnego rekordu
        const zap = p;
        const a = znacznik();
        if (a === 1) znacznik();
        else p = zap;
      }
    }
    return zloz([...T.values()], 'OP2');
  }
  return { bdf, f06, op2, obroc, karty, liczba };
})();
if (typeof module !== 'undefined') module.exports = Nastran;
