/* Odczyt modeli Ansysa: siatka i materiał z CDB (polecenie CDWRITE,DB), drgania z pliku wyników RST.
   Układ rekordów RST: dwa słowa nagłówka (długość, znaczniki), dane, słowo końcowe; wskaźniki liczone w słowach po 4 bajty. */
const Ansys = (() => {
  const RODZAJ = { 185: 'hex', 186: 'hex', 45: 'hex', 95: 'hex', 187: 'tet', 92: 'tet', 285: 'tet', 72: 'tet' };
  const KWADR = { 186: 1, 95: 1, 187: 1, 92: 1 };
  const POWLOKI = { 181: 4, 281: 8 };

  /* Zdegenerowana kostka (powtórzone węzły) → graniastosłup, ostrosłup albo czworościan.
     Numeracja Ansysa: I J K L M N O P | Q R S T (dół) U V W X (góra) Y Z A B (pion). */
  function rozplacz(w, kw) {
    const [I, J, K, L, M, N, O, P] = w;
    const s = w.slice(8);
    if (M === N && N === O && O === P) {
      if (K === L) return ['tet' + (kw ? 10 : 4), [I, J, K, M, ...(kw ? [s[0], s[1], s[3], s[8], s[9], s[10]] : [])]];
      return [
        'pir' + (kw ? 13 : 5),
        [I, J, K, L, M, ...(kw ? [s[0], s[1], s[2], s[3], s[8], s[9], s[10], s[11]] : [])],
      ];
    }
    if (K === L && O === P)
      return [
        'pri' + (kw ? 15 : 6),
        [I, J, K, M, N, O, ...(kw ? [s[0], s[1], s[3], s[4], s[5], s[7], s[8], s[9], s[10]] : [])],
      ];
    return ['hex' + (kw ? 20 : 8), w];
  }

  function cdb(tekst) {
    const linie = tekst.split(/\r?\n/);
    const G = new Map(),
      EL = [],
      ET = {},
      MP = {},
      SEK = {},
      pominiete = {};
    let sek = null;
    const mp = (m, wl, v) => {
      if (isFinite(v)) (MP[m] ??= {})[wl.toUpperCase()] ??= v; // pierwsza podana temperatura
    };
    for (let i = 0; i < linie.length; i++) {
      const l = linie[i];
      const p = l.split(',').map((s) => s.trim());
      const n = p[0].toUpperCase();
      if (n === 'ET') ET[+p[1]] = +/\d+$/.exec(p[2])[0];
      else if (n === 'SECTYPE') sek = SEK[+p[1]] = { rodz: (p[2] || '').toUpperCase(), w: [] };
      else if (n === 'SECDATA' && sek && sek.rodz === 'SHELL') sek.w.push(Number(p[1]));
      else if (n === 'SECBLOCK' && sek && sek.rodz === 'SHELL')
        for (let k = 0; k < +p[1]; k++) sek.w.push(Number(linie[++i].split(',')[0]));
      else if (n === 'SECOFFSET' && sek) sek.of = (p[1] || 'MID').toUpperCase();
      else if (n === 'MP') mp(+p[2], p[1], Number(p[3]));
      else if (n === 'MPDATA') {
        const o = /^R/i.test(p[1]) ? 2 : 1; // MPDATA,R5.0, 1,EX  ,  mat, start, wartości
        const [, wl, m] = [p[o], p[o + 1], p[o + 2]];
        mp(+m, wl, Number(p[o + 4]));
      } else if (n === 'NBLOCK') {
        const f = /\((\d+)i(\d+),\s*(\d+)e(\d+)/i.exec(linie[++i]);
        if (!f) throw Error('Nie rozumiem formatu NBLOCK.');
        const [ni, wi, , we] = f.slice(1).map(Number);
        for (i++; i < linie.length; i++) {
          const q = linie[i];
          if (/^\s*(-1|N,)/i.test(q)) break;
          const x = [0, 1, 2, 3, 4, 5].map((k) => Number(q.slice(ni * wi + k * we, ni * wi + (k + 1) * we)) || 0);
          G.set(+q.slice(0, wi), x);
        }
      } else if (n === 'EBLOCK') {
        if (!/SOLID/i.test(p[2] || '')) throw Error('EBLOCK bez słowa SOLID. Zapisz model poleceniem CDWRITE,DB.');
        const f = /\((\d+)i(\d+)/i.exec(linie[++i]);
        const wi = +f[2];
        const wiersz = (q) => {
          const r = [];
          for (let k = 0; k + 1 <= q.trimEnd().length; k += wi) r.push(+q.slice(k, k + wi));
          return r;
        };
        for (i++; i < linie.length; i++) {
          if (/^\s*-1\s*$/.test(linie[i])) break;
          const r = wiersz(linie[i]);
          const ile = r[8];
          let w = r.slice(11);
          while (w.length < ile && i + 1 < linie.length) w = w.concat(wiersz(linie[++i]));
          EL.push({ mat: r[0], et: r[1], sek: r[3], w: w.slice(0, ile) });
        }
      }
    }
    if (!G.size) throw Error('W pliku CDB nie ma węzłów (NBLOCK). Zapisz model poleceniem CDWRITE,DB.');
    const uzyte = new Map();
    const materialy = {};
    const elementy = [];
    for (const e of EL) {
      const t = ET[e.et];
      const rodz = RODZAJ[t];
      const material = () => {
        if (materialy[e.mat]) return;
        const m = MP[e.mat];
        if (!m || !m.EX) throw Error(`Brak modułu Younga dla materiału ${e.mat} (MP,EX).`);
        if (m.EY && Math.abs(m.EY / m.EX - 1) > 1e-6) throw Error('Obsługiwane są tylko materiały izotropowe.');
        materialy[e.mat] = { E: m.EX, nu: m.NUXY ?? m.PRXY ?? 0.3, rho: m.DENS || 0 };
      };
      const nrW = (v) => {
        if (!v) return -1; // brak węzła na środku krawędzi
        if (!uzyte.has(v)) uzyte.set(v, uzyte.size);
        return uzyte.get(v);
      };
      if (POWLOKI[t]) {
        const s = SEK[e.sek];
        if (!s || !(s.w[0] > 0))
          throw Error(`Powłoka SHELL${t}: brak grubości (SECTYPE,SHELL i SECDATA) dla sekcji ${e.sek}.`);
        if (s.w.length > 1)
          throw Error('Kompozyt warstwowy (kilka warstw w SECDATA). Stetoskop zna tylko jednorodne blachy.');
        const [I, J, K, L, M, N, O, P] = e.w;
        const tr = K === L;
        const w =
          POWLOKI[t] === 4 || !M ? (tr ? [I, J, K] : [I, J, K, L]) : tr ? [I, J, K, M, N, P] : [I, J, K, L, M, N, O, P];
        material();
        const h = s.w[0];
        elementy.push({
          typ: 'pow' + w.length,
          mat: String(e.mat),
          w: Int32Array.from(w, nrW),
          h,
          z0: { TOP: -h / 2, BOT: h / 2 }[s.of] || 0,
        });
        continue;
      }
      if (!rodz) {
        pominiete[t] = (pominiete[t] || 0) + 1;
        continue;
      }
      const kw = !!KWADR[t];
      let [typ, w] =
        rodz === 'tet' && e.w.length !== 8 && e.w.length !== 20
          ? ['tet' + (kw ? 10 : 4), e.w.slice(0, kw ? 10 : 4)]
          : rozplacz([...e.w, ...Array(Math.max(0, (kw ? 20 : 8) - e.w.length)).fill(0)], kw);
      material();
      elementy.push({
        typ,
        mat: String(e.mat),
        w: Int32Array.from(w, nrW),
      });
    }
    if (!elementy.length)
      throw Error(
        'W pliku CDB nie ma obsługiwanych elementów: brył SOLID185, 186, 187, 285, 45, 92, 95 ani powłok SHELL181 i 281.',
      );
    const nr = Int32Array.from(uzyte.keys());
    const X = new Float64Array(3 * nr.length);
    nr.forEach((id, i) => {
      const x = G.get(id);
      if (!x) throw Error(`Brak węzła ${id}.`);
      if (x[3] || x[4] || x[5])
        throw Error('Węzły mają obrócone układy (NROTAT). Tego odczyt z Ansysa jeszcze nie obsługuje.');
      X.set(x.slice(0, 3), 3 * i);
    });
    const P = {};
    for (const [t, k] of Object.entries(pominiete)) P['typ ' + t] = k;
    const uwagi = elementy.some((e) => e.h)
      ? [
          'Odczyt powłok z Ansysa powstał z dokumentacji i nie był sprawdzony na prawdziwym pliku. Patrz na zgodność plików.',
        ]
      : [];
    return { format: 'Ansys', X, nr, elementy, materialy, pominiete: P, uwagi };
  }

  function rst(bufor) {
    const V = new DataView(bufor);
    const rekord = (slowo) => {
      const o = slowo * 4;
      if (!(slowo >= 0) || o + 8 > V.byteLength) throw Error('Plik RST jest ucięty albo uszkodzony.');
      const n = V.getInt32(o, true);
      const z = V.getUint8(o + 7);
      if (n < 0 || o + 8 + 4 * n > V.byteLength) throw Error('Plik RST jest ucięty albo uszkodzony.');
      if (z & 0b00111000)
        throw Error('Ten RST jest skompresowany. Zapisz wyniki poleceniem /FCOMP,RST,0 i policz jeszcze raz.');
      const calk = !!(z & 128),
        poj = !!(z & 64);
      const d = o + 8;
      let R;
      if (calk)
        R = Array.from({ length: poj ? 2 * n : n }, (_, i) =>
          poj ? V.getInt16(d + 2 * i, true) : V.getInt32(d + 4 * i, true),
        );
      else if (poj) R = Float64Array.from({ length: n }, (_, i) => V.getFloat32(d + 4 * i, true));
      else R = Float64Array.from({ length: n >> 1 }, (_, i) => V.getFloat64(d + 8 * i, true));
      return { R, nast: slowo + n + 3 };
    };
    const std = rekord(0);
    if (std.R.length < 90 || std.R[0] !== 12) throw Error('To nie wygląda na plik wyników Ansysa (RST).');
    const h = rekord(std.nast);
    const [, , nnod, resmax, numdof, , , kan, nsets] = h.R;
    if (kan !== 2) throw Error('Ten RST nie pochodzi z analizy modalnej (ANTYPE,2).');
    const wsk = (l, w) => h.R[l] + (w ? h.R[w] * 2 ** 32 : 0);
    const dof = rekord(h.nast).R.slice(0, numdof);
    const nod = rekord(wsk(14)).R;
    const dsi = rekord(wsk(10)).R;
    const tim = rekord(wsk(11)).R;
    const ix = [1, 2, 3].map((d) => dof.indexOf(d));
    if (ix.includes(-1)) throw Error('W pliku RST brakuje przemieszczeń UX, UY, UZ.');
    const ir = [4, 5, 6].map((d) => dof.indexOf(d)),
      obroty = !ir.includes(-1);
    const T = [];
    for (let s = 0; s < nsets; s++) {
      const baza = (dsi[s] >>> 0) + (dsi[resmax + s] >>> 0) * 2 ** 32;
      const sol = rekord(baza).R;
      const ile = sol[19] || numdof;
      const a = rekord(baza + sol[10]);
      let kto = null;
      let w = a.R.length / ile;
      if (w > nnod) w = nnod;
      if (w < nnod) kto = rekord(a.nast).R; // zapisano tylko część węzłów
      const nr = new Int32Array(w),
        u = new Float64Array(3 * w),
        r = obroty ? new Float64Array(3 * w) : null;
      for (let i = 0; i < w; i++) {
        nr[i] = nod[kto ? kto[i] - 1 : i];
        for (let c = 0; c < 3; c++) {
          const v = a.R[i * ile + ix[c]];
          u[3 * i + c] = Math.abs(v) > 1e90 ? 0 : v;
          if (r) {
            const q = a.R[i * ile + ir[c]];
            r[3 * i + c] = Math.abs(q) > 1e90 ? 0 : q;
          }
        }
      }
      T.push({ n: s + 1, f: tim[s], nr, u, ...(r ? { r } : null) });
    }
    if (!T.length) throw Error('W pliku RST nie ma żadnej postaci drgań.');
    return T;
  }
  return { cdb, rst, rozplacz };
})();
if (typeof module !== 'undefined') module.exports = Ansys;
