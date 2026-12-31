/* Odczyt modeli CalculiX-a: siatka z INP (ten sam zapis co w Abaqusie), drgania z FRD.
   Powłoki S3…S8R CalculiX rozdmuchuje na cienkie bryły i takie wypisuje do FRD. Składamy je z powrotem:
   przemieszczenie środka to średnia z góry i dołu, a obrót wynika z ich różnicy. */
const Calculix = (() => {
  const ELEMENTY = {
    C3D4: 'tet4',
    C3D10: 'tet10',
    C3D10M: 'tet10',
    C3D10H: 'tet10',
    C3D8: 'hex8',
    C3D8R: 'hex8',
    C3D8I: 'hex8',
    C3D8H: 'hex8',
    C3D20: 'hex20',
    C3D20R: 'hex20',
    C3D20RH: 'hex20',
    C3D6: 'pri6',
    C3D15: 'pri15',
    C3D5: 'pir5',
    C3D13: 'pir13',
  };
  const POWLOKI = { S3: 'pow3', S4: 'pow4', S4R: 'pow4', S6: 'pow6', S8: 'pow8', S8R: 'pow8' };
  const ILE = (t) => +/\d+$/.exec(t)[0];

  function inp(tekst, dolacz) {
    const G = new Map(),
      EL = [],
      zbiory = {},
      materialy = {},
      sekcje = [],
      pominiete = {},
      uwagi = [];
    let mat = null,
      blok = null,
      op = {},
      wiersz = 0,
      resztka = '',
      instancje = 0;
    const czytaj = (t, gl) => {
      if (gl > 8) throw Error('Za dużo zagnieżdżonych *INCLUDE.');
      for (const l0 of t.split(/\r?\n/)) {
        if (l0.startsWith('**') || !l0.trim()) continue;
        if (l0.trim().startsWith('*')) {
          const [n, ...r] = l0
            .trim()
            .slice(1)
            .split(',')
            .map((s) => s.trim());
          blok = n.toUpperCase().replace(/\s+/g, ' ');
          op = Object.fromEntries(
            r.map((q) => {
              const [k, ...v] = q.split('=');
              return [k.trim().toUpperCase(), v.join('=').trim().replace(/^"|"$/g, '')];
            }),
          );
          wiersz = 0;
          resztka = '';
          if (blok === 'MATERIAL') materialy[(mat = op.NAME.toUpperCase())] = {};
          else if (blok === 'SOLID SECTION') sekcje.push([op.ELSET.toUpperCase(), op.MATERIAL.toUpperCase()]);
          else if (blok === 'SHELL SECTION') {
            if ('COMPOSITE' in op)
              throw Error('Kompozyt warstwowy (*Shell Section, Composite). Stetoskop zna tylko jednorodne blachy.');
            if (Number(op.OFFSET || 0))
              throw Error('Powłoki odsunięte od węzłów (OFFSET) nie są obsługiwane w plikach CalculiX-a.');
            sekcje.push([op.ELSET.toUpperCase(), op.MATERIAL.toUpperCase(), null]);
          } else if (blok === 'INSTANCE') instancje++;
          else if (blok === 'ELEMENT' && !ELEMENTY[op.TYPE.toUpperCase()] && !POWLOKI[op.TYPE.toUpperCase()])
            pominiete[op.TYPE.toUpperCase()] = 0;
          else if (blok === 'INCLUDE') {
            const d = dolacz && dolacz(op.INPUT);
            if (d == null) uwagi.push(`Nie wczytano dołączonego pliku ${op.INPUT}.`);
            else czytaj(d, gl + 1);
          }
          continue;
        }
        const l = resztka + l0.trim();
        wiersz++;
        if (blok === 'NODE') {
          const [i, x, y, z] = l.split(',').map(Number);
          G.set(i, [x, y, z || 0]);
        } else if (blok === 'ELEMENT') {
          const t = ELEMENTY[op.TYPE.toUpperCase()] || POWLOKI[op.TYPE.toUpperCase()];
          if (!t) {
            pominiete[op.TYPE.toUpperCase()]++;
            continue;
          }
          const p = l
            .split(',')
            .filter((s) => s.trim())
            .map(Number);
          if (p.length < ILE(t) + 1) {
            resztka = l.endsWith(',') ? l : l + ',';
            continue;
          }
          resztka = '';
          EL.push({ typ: t, id: p[0], w: p.slice(1, 1 + ILE(t)), zb: (op.ELSET || '').toUpperCase() });
        } else if (blok === 'ELSET') {
          const n = (op.ELSET || '').toUpperCase();
          const Z = (zbiory[n] ??= []);
          const p = l
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if ('GENERATE' in op) for (let i = +p[0]; i <= +p[1]; i += +(p[2] || 1)) Z.push(i);
          else Z.push(...p.map((s) => (isFinite(s) ? +s : s.toUpperCase())));
        } else if (blok === 'SHELL SECTION' && wiersz === 1) sekcje[sekcje.length - 1][2] = Number(l.split(',')[0]);
        else if (blok === 'ELASTIC' && wiersz === 1) {
          if (op.TYPE && !/^ISO/i.test(op.TYPE)) throw Error('Obsługiwane są tylko materiały izotropowe.');
          const [E, nu] = l.split(',').map(Number);
          Object.assign(materialy[mat], { E, nu });
        } else if (blok === 'DENSITY' && wiersz === 1) materialy[mat].rho = Number(l.split(',')[0]);
        else if (blok === 'INSTANCE')
          throw Error('Złożenie z przesuniętymi częściami (*Instance z przesunięciem). Zapisz model jako jedną część.');
      }
    };
    czytaj(tekst, 0);
    if (instancje > 1) throw Error('Plik ma kilka części (*Instance). Zapisz model jako jedną część.');
    if (!EL.length)
      throw Error(
        'W pliku INP nie ma brył C3D… ani powłok S3…S8R.' +
          (Object.keys(pominiete).length ? ' Są za to: ' + Object.keys(pominiete).join(', ') + '.' : ''),
      );
    const wZbiorze = {};
    const rozwin = (n, gl = 0) => {
      const S = new Set();
      if (gl < 8)
        for (const v of zbiory[n] || []) typeof v === 'number' ? S.add(v) : rozwin(v, gl + 1).forEach((q) => S.add(q));
      return S;
    };
    for (const [n] of sekcje) wZbiorze[n] = rozwin(n);
    const uzyte = new Map();
    const elementy = EL.map((e) => {
      const s = sekcje.find(([n]) => n === e.zb || wZbiorze[n].has(e.id));
      if (!s) throw Error(`Element ${e.id} nie ma przypisanego materiału (*Solid Section albo *Shell Section).`);
      if (e.typ.startsWith('pow') && !(s[2] > 0)) throw Error(`Element ${e.id}: brak grubości w *Shell Section.`);
      return {
        ...(e.typ.startsWith('pow') ? { h: s[2], nrEl: e.id } : null),
        typ: e.typ,
        mat: s[1],
        w: Int32Array.from(e.w, (v) => {
          if (!G.has(v)) throw Error(`Brak węzła ${v}.`);
          if (!uzyte.has(v)) uzyte.set(v, uzyte.size);
          return uzyte.get(v);
        }),
      };
    });
    const nr = Int32Array.from(uzyte.keys());
    const X = new Float64Array(3 * nr.length);
    nr.forEach((id, i) => X.set(G.get(id), 3 * i));
    return { format: 'CalculiX', X, nr, elementy, materialy, pominiete, uwagi };
  }

  function frd(tekst) {
    if (!/^\s*1C/.test(tekst.slice(0, 40))) throw Error('To nie wygląda na plik FRD.');
    const T = [];
    let t = null,
      wDisp = false,
      f = NaN,
      modal = false,
      dl = 10;
    for (const l of tekst.split(/\r?\n/)) {
      if (l.startsWith('  100C')) {
        f = Number(l.slice(12, 24));
        modal = /MODAL/.test(l) || l.slice(57, 58) === '2';
        const q = +l.slice(73, 75).trim();
        if (q === 2) throw Error('Binarny plik FRD. Zapisz go jako tekstowy.');
        dl = q === 0 ? 5 : 10;
      } else if (l.startsWith(' -4')) {
        wDisp = modal && /DISP/.test(l.slice(3, 13));
        if (wDisp) T.push((t = { n: T.length + 1, f, nr: [], u: [] }));
      } else if (l.startsWith(' -3')) wDisp = false;
      else if (wDisp && l.startsWith(' -1')) {
        t.nr.push(+l.slice(3, 3 + dl));
        for (let c = 0; c < 3; c++) t.u.push(Number(l.slice(3 + dl + 12 * c, 15 + dl + 12 * c)));
      }
    }
    if (!T.length) throw Error('W pliku FRD nie ma postaci drgań. Policz krok *FREQUENCY z *NODE FILE i U.');
    return T.map((q) => ({ ...q, nr: Int32Array.from(q.nr), u: Float64Array.from(q.u) }));
  }
  /* Drgania modelu z powłokami: z rozdmuchanych brył w FRD do węzłów i obrotów z INP.
     Kolejność węzłów w FRD: dół, góra, krawędzie dołu, krawędzie pionowe, krawędzie góry. */
  function zloz(model, T, tekst) {
    if (!model.elementy.some((e) => e.nrEl)) return T;
    const E = new Map();
    let w3 = false,
      biez = null;
    for (const l of tekst.split(/\r?\n/)) {
      if (l.startsWith('    3C')) w3 = true;
      else if (!w3) continue;
      else if (l.startsWith(' -3')) break;
      else if (l.startsWith(' -1')) E.set(+l.slice(3, 13), (biez = []));
      else if (l.startsWith(' -2')) for (let k = 3; k + 10 <= l.length; k += 10) biez.push(+l.slice(k, k + 10));
    }
    const X = model.X,
      nw = model.nr.length;
    const wsad = [];
    for (const el of model.elementy) {
      if (!el.nrEl) continue;
      const f = E.get(el.nrEl),
        nn = el.typ === 'pow3' || el.typ === 'pow6' ? 3 : 4,
        n = el.w.length;
      if (!f || f.length !== (n === nn ? 2 * nn : 5 * nn))
        throw Error('Plik FRD nie zawiera pełnych powłok. Zapisz wyniki bez OUTPUT=2D (domyślnie są pełne).');
      for (let i = 0; i < n; i++)
        wsad.push([el.w[i], i < nn ? f[i] : f[2 * nn + i - nn], i < nn ? f[nn + i] : f[4 * nn + i - nn]]);
      // położenia dołu i góry nie są potrzebne: normalną wyznacza kolejność węzłów, tak samo jak w CalculiX-ie
      const p = [0, 1, nn - 1].map((i) => [0, 1, 2].map((c) => X[3 * el.w[i] + c]));
      const a = [0, 1, 2].map((c) => p[1][c] - p[0][c]),
        b = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
      const m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
        q = Math.hypot(...m);
      for (let i = wsad.length - n; i < wsad.length; i++)
        wsad[i].push(
          m.map((v) => v / q),
          el.h,
        );
    }
    return T.map((t) => {
      const gdzie = new Map();
      t.nr.forEach((id, i) => gdzie.set(id, i));
      const u = new Float64Array(3 * nw),
        r = new Float64Array(3 * nw),
        ile = new Int32Array(nw),
        jest = new Uint8Array(nw);
      model.nr.forEach((id, i) => {
        const k = gdzie.get(id);
        if (k !== undefined) for (let c = 0; c < 3; c++) u[3 * i + c] = t.u[3 * k + c];
      });
      for (const [w, d, g, n, h] of wsad) {
        const [a, b] = [gdzie.get(d), gdzie.get(g)];
        if (a === undefined || b === undefined) throw Error(`W pliku FRD brakuje węzła ${a === undefined ? d : g}.`);
        if (!jest[w]) ((jest[w] = 1), u.fill(0, 3 * w, 3 * w + 3));
        const U = t.u.subarray(3 * a, 3 * a + 3),
          G = t.u.subarray(3 * b, 3 * b + 3);
        const f = [0, 1, 2].map((c) => (G[c] - U[c]) / h);
        // θ×n = f, więc θ = n×f (bez obrotu wokół n)
        const o = [n[1] * f[2] - n[2] * f[1], n[2] * f[0] - n[0] * f[2], n[0] * f[1] - n[1] * f[0]];
        for (let c = 0; c < 3; c++) {
          u[3 * w + c] += (U[c] + G[c]) / 2;
          r[3 * w + c] += o[c];
        }
        ile[w]++;
      }
      for (let i = 0; i < nw; i++)
        if (ile[i]) for (let c = 0; c < 3; c++) ((u[3 * i + c] /= ile[i]), (r[3 * i + c] /= ile[i]));
      return { n: t.n, f: t.f, nr: model.nr, u, r };
    });
  }
  return { inp, frd, zloz };
})();
if (typeof module !== 'undefined') module.exports = Calculix;
