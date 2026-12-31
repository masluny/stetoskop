/* Stetoskop: interfejs. Obliczenia w robotnik.js (dwa wątki: szybki do werdyktu, wolny do modelu i następnych pomiarów). */
{
  const $ = (i) => document.getElementById(i),
    { abs, max, min, round, log, exp, PI, sin } = Math,
    pl = (v, d = 0) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d }),
    esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const zak = (a, b, d = 0) => (pl(a, d) === pl(b, d) ? pl(a, d) : pl(a, d) + '–' + pl(b, d));
  const ile = (n, jeden, dwa, wiele) =>
    `${pl(n)} ${n === 1 ? jeden : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? dwa : wiele}`; // 1 ton, 2 tony, 5 tonów
  const spokojnie = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // ───────── wątki ─────────
  class Watek {
    constructor() {
      this.w = new Worker('strona/robotnik.js');
      this.n = 0;
      this.c = new Map();
      this.w.onmessage = (e) => {
        const p = this.c.get(e.data.id);
        if (e.data.postep !== undefined) {
          if (p && p[2]) p[2](e.data.postep);
          return;
        }
        this.c.delete(e.data.id);
        e.data.blad ? p[1](Error(e.data.blad)) : p[0](e.data.o);
      };
      this.w.onerror = (e) => {
        for (const p of this.c.values()) p[1](Error(e.message));
        this.c.clear();
      };
    }
    pytaj(typ, dane, postep = null, oddaj = []) {
      return new Promise((a, b) => {
        const id = ++this.n;
        this.c.set(id, [a, b, postep]);
        this.w.postMessage({ id, typ, dane }, oddaj);
      });
    }
  }
  let A, B, C3;
  const watki = () => {
    A = A || new Watek();
    B = B || new Watek();
  };

  // ───────── motyw i trasy ─────────
  const kolor = (v) => {
    const s = document.createElement('i');
    s.style.color = `var(${v})`;
    document.body.append(s);
    const c = getComputedStyle(s).color;
    s.remove();
    const cv = kolor.c || (kolor.c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    cv.fillStyle = c;
    cv.fillRect(0, 0, 1, 1);
    return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
  };
  const W = [];
  const motyw = () => {
    const t = kolor('--bg'),
      noc = t[0] + t[1] + t[2] < 1.2;
    W.forEach((w) => w.motyw(noc, t));
    if (widm.rys) widm.rys();
  };
  const widm = {};
  new MutationObserver(motyw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', motyw);
  const WIDOKI = ['badanie', 'most-z24', 'monitoring', 'wlasny-model', 'przedmiot', 'wyniki'],
    otw = {};
  let gdzie = null;
  function trasa() {
    const h = WIDOKI.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'badanie';
    if (h === gdzie) return;
    gdzie = h;
    for (const w of WIDOKI) $(w).hidden = w !== h;
    document
      .querySelectorAll('nav a')
      .forEach((a) =>
        a.hash.slice(1) === h ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
      );
    scrollTo(0, 0);
    if (!otw[h]) {
      otw[h] = true;
      ({
        badanie: startBadanie,
        'most-z24': startZ24,
        monitoring: startMonitoring,
        'wlasny-model': startWlasny,
        przedmiot: startPrzedmiot,
        wyniki: startWyniki,
      })[h]();
    }
    obudz();
  }
  addEventListener('hashchange', trasa);

  // ───────── pętla rysowania: tylko gdy coś się zmienia ─────────
  let ostat = 0,
    id = 0;
  const klatka = (t) => {
      id = 0;
      const dt = min(0.05, (t - ostat) / 1000 || 0.016);
      ostat = t;
      krok(dt);
    },
    krok = (dt) => {
      let z = false;
      for (const w of W)
        if (w.c.offsetParent !== null) {
          if (w.klatka(dt)) z = true;
          if (w.poKlatce) w.poKlatce();
        }
      if (z) obudz();
    },
    obudz = () => {
      if (!id) {
        ostat = performance.now();
        id = requestAnimationFrame(klatka);
      }
    };
  for (const z of ['resize', 'pageshow', 'focus'])
    addEventListener(z, () => {
      W.forEach((w) => (w.brudne = true));
      obudz();
    });
  document.addEventListener('visibilitychange', () => {
    W.forEach((w) => (w.brudne = true));
    obudz();
  });
  function widok(canvas) {
    const w = new Scena.Widok(canvas);
    W.push(w);
    motyw();
    let p = null,
      ruch = 0;
    const pal = new Map();
    canvas.addEventListener('pointerdown', (e) => {
      pal.set(e.pointerId, [e.clientX, e.clientY]);
      p = [e.clientX, e.clientY];
      ruch = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pal.has(e.pointerId)) return;
      const q = pal.get(e.pointerId),
        dx = e.clientX - q[0],
        dy = e.clientY - q[1];
      if (pal.size === 2) {
        const o = [...pal.entries()].find(([k]) => k !== e.pointerId)[1],
          a = Math.hypot(q[0] - o[0], q[1] - o[1]),
          b = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
        w.zoom = max(0.6, min(4, (w.zoom * b) / (a || 1)));
        ruch = 99;
      } else {
        w.yaw -= dx * 0.007;
        w.pitch = max(w.dol ?? -0.25, min(1.45, w.pitch + dy * 0.006));
        ruch += abs(dx) + abs(dy);
      }
      pal.set(e.pointerId, [e.clientX, e.clientY]);
      w.brudne = true;
      obudz();
    });
    const kon = (e) => {
      if (pal.has(e.pointerId) && e.type === 'pointerup' && ruch < 6 && w.klik) w.klik(e.clientX, e.clientY);
      pal.delete(e.pointerId);
    };
    canvas.addEventListener('pointerup', kon);
    canvas.addEventListener('pointercancel', kon);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        w.zoom = max(0.6, min(4, w.zoom * exp(-e.deltaY * 0.0012)));
        w.brudne = true;
        obudz();
      },
      { passive: false },
    );
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (k) {
        w.yaw += k[0];
        w.pitch = max(w.dol ?? -0.25, min(1.45, w.pitch + k[1]));
      } else if (e.key === '+' || e.key === '=') w.zoom = min(4, w.zoom * 1.15);
      else if (e.key === '-') w.zoom = max(0.6, w.zoom / 1.15);
      else return;
      e.preventDefault();
      w.brudne = true;
      obudz();
    });
    return w;
  }

  // ───────── wykres tonów ─────────
  function rysTony(svg, T, o = {}) {
    const w = svg.clientWidth || 600,
      h = svg.clientHeight || 112,
      n = T.length,
      m = max(1e-5, ...T.map((t) => max(abs(t.sur), abs(t.res)))),
      sr = 34,
      sz = (w - 4) / n,
      waski = sz < 46,
      dol = h - 20,
      zer = o.dol ? dol * 0.32 : dol * (T.some((t) => t.sur > m * 0.25 || t.res > m * 0.25) ? 0.5 : 0.2),
      sk = (v) => (v / m) * (v < 0 ? dol - zer - 16 : zer - 16);
    let s = `<line x1="0" x2="${w}" y1="${zer}" y2="${zer}" stroke="var(--linia)" stroke-width="1.5"/>`;
    T.forEach((t, i) => {
      const x = i * sz + sz / 2,
        b = min(18, sz * 0.3),
        sl = (v, dx, c) => {
          const y = zer - sk(v);
          return `<rect x="${x + dx}" y="${min(y, zer)}" width="${b}" height="${max(1.5, abs(y - zer))}" fill="${c}"/>`;
        };
      if (!o.bezT) s += sl(t.tem, -b - 1, 'var(--tem)');
      s += sl(
        t.res,
        o.bezT ? -b / 2 : 1,
        abs(t.res) > 3.2 * t.sig ? 'var(--barw)' : 'color-mix(in srgb,var(--barw) 38%,var(--pole))',
      );
      if (!waski || i % 2 === 0) {
        s += `<text x="${x}" y="${h - 3}" text-anchor="middle">${esc(o.hz ? o.hz(t.f) : t.f >= 1000 ? pl(t.f / 1000, 1) + ' kHz' : pl(t.f, t.f < 100 ? 1 : 0) + ' Hz')}</text>`;
      }
      if (abs(t.res) > 3.2 * t.sig && !waski) {
        const y = zer - sk(t.res);
        s += `<text class="mocny" x="${x + (o.bezT ? 0 : 1 + b / 2)}" y="${t.res < 0 ? min(dol - 1, y + 13) : max(10, y - 4)}" text-anchor="middle">${pl(t.res * 100, abs(t.res) < 1e-3 ? 2 : abs(t.res) < 0.01 ? 2 : 1)}%</text>`;
      }
    });
    svg.innerHTML = s;
    svg.dane = () => rysTony(svg, T, o);
  }
  new ResizeObserver((L) =>
    L.forEach((e) => {
      if (e.target.dane) {
        const f = e.target.dane;
        requestAnimationFrame(f);
      }
    }),
  ).observe($('tony'));
  const obsT2 = new ResizeObserver(() => $('tony2').dane && $('tony2').dane());
  obsT2.observe($('tony2'));

  // ───────── język ─────────
  const NAZ = {
    lopatka: { pekniecie: 'Pęknięcie', ubytek: 'Ubytek materiału', luz: 'Luz w zamku', wygiecie: 'Wygięta końcówka' },
    tarcza: { pekniecie: 'Pęknięcie', ubytek: 'Ubytek materiału', zwichrowanie: 'Zwichrowanie' },
    most: { pekniecie: 'Pęknięty dźwigar', ubytek: 'Ubytek betonu', luz: 'Osłabiony filar' },
  };
  const TYT = {
    lopatka: 'Program słucha łopatki i szuka uszkodzenia',
    tarcza: 'Tarcza hamulcowa: gdzie jest pęknięcie, skoro jest okrągła?',
    most: 'Wiadukt: temperatura zmienia go bardziej niż pęknięcie',
  };
  const lub = (L) => (L.length < 2 ? L[0] : L.slice(0, -1).join(', ') + ' albo ' + L[L.length - 1]);
  const katy = (K) => {
    const m = K.filter((k) => k[2] > 0.06).map(([a, b]) => {
      const d = (b - a + 360) % 360;
      return d < 26 ? '~' + round((a + d / 2) % 360) + '°' : round(a) + '–' + round(b) + '°';
    });
    return lub(m.length ? m : ['wielu kątach']);
  };
  function opis(ob, r) {
    const Q = r.Q,
      m = r.msc,
      mm = (d = 1) => zak(Q[0] * 1000, Q[2] * 1000, d),
      pr = () => zak(Q[0] * 100, Q[2] * 100),
      odc = (L, j) =>
        lub(
          L.filter((q) => q[2] > 0.08)
            .slice(0, 4)
            .sort((a, b) => a[0] - b[0])
            .map((q) => zak(max(0, q[0]), q[1]) + ' ' + j),
        );
    if (ob === 'lopatka') {
      if (r.top === 'pekniecie')
        return `Na krawędzi ${m.brzeg ? 'spływu' : 'natarcia'}${m.pb < 0.9 ? ` (${pl(m.pb * 100)}% pewności co do krawędzi)` : ''}, ${odc(m.odc, 'mm')} od zamka, długość ${mm()} mm.`;
      if (r.top === 'ubytek')
        return `${odc(m.odc, 'mm')} od zamka, ${m.xi < -0.3 ? 'bliżej krawędzi natarcia' : m.xi > 0.3 ? 'bliżej krawędzi spływu' : 'blisko środka cięciwy'}, ubyło ${pr()}% grubości.`;
      if (r.top === 'luz') return `Zamek trzyma o ${pr()}% słabiej niż powinien.`;
      return `Końcówka wygięta o ${zak(Q[0], Q[2], 1)}°.`;
    }
    if (ob === 'tarcza') {
      if (r.top === 'zwichrowanie') return `Pierścień odkształcony o ${zak(Q[0] * 1000, Q[2] * 1000, 2)} mm.`;
      const w = r.top === 'pekniecie' ? `Od obrzeża w głąb na ${mm()} mm` : `Ubyło ${pr()}% grubości`;
      return m.wszedzie
        ? `${w}. Kąta nie da się podać: obrócona tarcza brzmi tak samo. Potrzebny magnes.`
        : `${w}, przy ${katy(m.kat)}.`;
    }
    if (r.top === 'luz') {
      const [a, b] = m.filary;
      return `Filar ${max(a, b) > 0.9 ? (a > b ? 'przy 14 m' : 'przy 44 m') : 'przy 14 m albo przy 44 m'} stracił ${pr()}% podparcia.${max(a, b) > 0.9 ? '' : ' Z samych tonów nie widać który: most jest symetryczny.'}`;
    }
    const wsz = m.odc.filter((q) => q[2] > 0.08).length,
      d = r.top === 'pekniecie' ? `Rysa od spodu na ${pr()}% wysokości` : `Od spodu ubyło ${pr()}% grubości płyty`;
    return `${d}, w ${odc(m.odc, 'm')}.${!r.kroki.length && wsz > 1 ? ' Oba końce mostu brzmią tak samo.' : ''}`;
  }
  const prawdaTxt = (ob, u) => {
    if (!u) return 'obiekt był zdrowy';
    const n = NAZ[ob][u.typ].toLowerCase();
    if (ob === 'lopatka')
      return u.typ === 'pekniecie'
        ? `pęknięcie ${pl(u.a * 1000, 1)} mm, krawędź ${u.brzeg < 0 ? 'natarcia' : 'spływu'}, ${pl(u.s * 180)} mm od zamka`
        : u.typ === 'ubytek'
          ? `ubytek ${pl(u.d * 100)}% grubości, ${pl(u.s * 180)} mm od zamka`
          : u.typ === 'luz'
            ? `zamek słabszy o ${pl(u.q * 100)}%${u.strona ? ' z jednej strony' : ''}`
            : `końcówka wygięta o ${pl(abs(u.kat), 1)}°`;
    if (ob === 'tarcza') {
      const k = pl((u.th * 180) / PI) + '°';
      return u.typ === 'pekniecie'
        ? `pęknięcie ${pl(u.a * 1000, 1)} mm przy ${k}`
        : u.typ === 'ubytek'
          ? `ubytek ${pl(u.d * 100)}% grubości przy ${k}`
          : `zwichrowanie ${pl(u.A * 1000, 2)} mm`;
    }
    return u.typ === 'pekniecie'
      ? `rysa na ${pl(u.a * 100)}% wysokości w ${pl(u.x, 1)} m${u.strona ? ', po jednej stronie' : ''}`
      : u.typ === 'ubytek'
        ? `ubytek ${pl(u.d * 100)}% płyty wokół ${pl(u.x, 1)} m`
        : `filar przy ${u.filar ? 44 : 14} m słabszy o ${pl(u.q * 100)}%`;
  };

  // ───────── 1. badanie ─────────
  const Z = { ob: 'lopatka', nr: null, szum: 1, T: 31, ziarno: 1, tura: 0, tryb: 'gdzie', dod: [] };
  let V;
  const paski = (el, P, naz) => {
    el.innerHTML = Object.entries(P)
      .sort((a, b) => b[1] - a[1])
      .map(
        ([k, v]) =>
          `<div class="pas1"><span>${esc(naz[k])}</span><i><b style="width:${(v * 100).toFixed(1)}%"></b></i><span>${v > 0.995 ? '>99' : v < 0.005 ? '<1' : pl(v * 100)}%</span></div>`,
      )
      .join('');
  };
  function blad(e) {
    console.error(e);
    $('w-nad').textContent = 'Coś poszło nie tak';
    $('w-tyt').textContent = 'Nie udało się policzyć';
    $('w-opis').textContent = e.message.split('\n')[0];
  }
  function pokaz(r, stuk) {
    Z.r = r;
    const kl = document.querySelector('#badanie .werdykt');
    kl.classList.toggle('cisza', !r.alarm);
    if (r.alarm) {
      $('w-nad').textContent = r.kroki.length ? 'Po dodatkowym pomiarze' : 'Obiekt jest uszkodzony, najpewniej to:';
      $('w-tyt').textContent = NAZ[Z.ob][r.top];
      $('w-opis').textContent = opis(Z.ob, r);
      paski($('typy'), r.typy, NAZ[Z.ob]);
    } else {
      $('w-nad').textContent = 'Wynik badania';
      $('w-tyt').textContent = 'Nie słychać uszkodzenia';
      $('w-opis').textContent =
        'Zmiany tonów mieszczą się w tym, co robią temperatura i niedokładność pomiaru. To nie dowód, że obiekt jest cały: małych uszkodzeń nie słychać.';
      $('typy').innerHTML = '';
    }
    if (r.poza)
      $('w-opis').textContent += ' W takiej temperaturze program nie poznał zdrowego obiektu, więc jest ostrożniejszy.';
    if (Z.tryb === 'gdzie') V.mapa(r.mapa, r.filary);
    if (stuk) {
      V.stuknij(spokojnie ? 0.15 : 1);
    }
    if (r.tony) rysTony($('tony'), r.tony);
    obudz();
  }
  async function badaj(stuk = true) {
    const t = ++Z.tura,
      d = { ob: Z.ob, nr: Z.nr, T: Z.T, szum: Z.szum, ziarno: Z.ziarno };
    Z.dod = [];
    V.dodatki([]);
    $('nast').innerHTML = '';
    $('n-opis').textContent = 'Liczę, który pomiar powie najwięcej…';
    try {
      const r = await A.pytaj('badaj', d);
      if (t !== Z.tura) return;
      pokaz(r, stuk);
      if (Z.odsloniete) prawda();
      const rb = B.pytaj('badaj', d);
      if (!r.alarm) {
        $('n-opis').textContent = 'Nic do wyjaśniania. Dokładniejszy pomiar wykryłby mniejsze uszkodzenia.';
        return;
      }
      if (['zwichrowanie', 'luz', 'wygiecie'].includes(r.top) && Z.ob !== 'most') {
        $('n-opis').textContent = 'Miejsce wynika z rodzaju uszkodzenia, więc dodatkowy pomiar nie jest potrzebny.';
        return;
      }
      await rb;
      await dalej(t);
    } catch (e) {
      if (t === Z.tura) blad(e);
    }
  }
  async function dalej(t) {
    const K = await B.pytaj('kandydaci', { ob: Z.ob });
    if (t !== Z.tura) return;
    const zr = Z.r.kroki.map((k) => `<div class="zrob">Zrobione: ${esc(k.opis)}</div>`).join(''),
      sens = K.filter((k) => k.bity > 0.12);
    $('n-opis').textContent = sens.length
      ? 'Kliknij, żeby wykonać. Bity mówią, o ile średnio ubędzie niepewności co do miejsca (1 bit = połowa możliwości mniej).'
      : Z.ob === 'tarcza' && Z.r.kroki.length
        ? 'Więcej magnesów już nie pomoże. Miejsca θ i θ+180° brzmią tak samo zawsze: obejrzyj oba.'
        : 'Żaden pomiar z listy nie powie istotnie więcej o miejscu.';
    $('nast').innerHTML =
      zr +
      sens
        .map((k) => `<button data-k="${k.id}"><span>${esc(k.opis)}</span><small>${pl(k.bity, 1)} bita</small></button>`)
        .join('');
  }
  $('nast').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const t = Z.tura,
      id = +b.dataset.k;
    $('nast')
      .querySelectorAll('button')
      .forEach((q) => (q.disabled = true));
    try {
      const r = await B.pytaj('wykonaj', { ob: Z.ob, id });
      if (t !== Z.tura) return;
      r.tony = null;
      if (Z.ob === 'tarcza') Z.dod = r.magnesy.map((th) => ({ th }));
      else if (Z.ob === 'most') Z.dod = [r.kroki[r.kroki.length - 1]];
      else {
        const q = Z.punkty[Nr[id]];
        Z.dod.push({ xi: q[0], s: q[1] });
      }
      V.dodatki(Z.dod);
      pokaz(r, true);
      await dalej(t);
    } catch (x) {
      if (t === Z.tura) blad(x);
    }
  });
  const Nr = [9, 10, 11, 6, 8, 3, 5];
  function losuj() {
    const n = Z.przypadki.length;
    let k;
    if (Math.random() < 0.25) k = null;
    else
      do k = Z.przypadki[Math.floor(Math.random() * n)].nr;
      while (k === Z.nr && n > 1);
    Z.nr = k;
    Z.ziarno = 1 + Math.floor(Math.random() * 1e6);
    ukryj();
    badaj();
  }
  function ukryj(t) {
    Z.odsloniete = false;
    V.prawda(null);
    $('podpis').hidden = true;
    $('odslon').disabled = false;
    $('prawda').textContent = t || 'Uszkodzenie ukryte. Program zna tylko tony. Możesz też kliknąć miejsce na modelu.';
  }
  function prawda() {
    const u = Z.nr == null ? null : Z.przypadki.find((p) => p.nr === Z.nr).u;
    Z.odsloniete = true;
    V.prawda(u);
    $('podpis').hidden = !u;
    $('podpis').textContent = 'Prawda';
    $('odslon').disabled = true;
    $('prawda').textContent = 'Prawda: ' + prawdaTxt(Z.ob, u) + '. ' + ocen(u);
    obudz();
  }
  function ocen(u) {
    const r = Z.r;
    if (!u) return r.alarm ? 'Fałszywy alarm.' : 'Program miał rację.';
    if (!r.alarm) return 'Za małe, żeby je usłyszeć.';
    if (r.top !== u.typ) return 'Program pomylił rodzaj uszkodzenia.';
    const m = r.msc;
    let ok = true,
      d = null;
    if (m && m.odc) {
      const x = Z.ob === 'most' ? u.x : u.s * 180,
        w = m.odc.map(([a, b]) => max(0, a - x, x - b));
      d = min(...w);
      ok = d <= (Z.ob === 'most' ? 1 : 3) && !(u.brzeg && (m.brzeg ? 1 : -1) !== u.brzeg);
    } else if (m && m.kat && !m.wszedzie) {
      const x = (u.th * 180) / PI,
        w = m.kat.map(([a, b]) => {
          const l = (b - a + 360) % 360,
            q = (x - a + 360) % 360;
          return q <= l ? 0 : min(q - l, 360 - q);
        });
      ok = min(...w) <= 4;
    } else if (m && m.wszedzie) return 'Rodzaj i wielkość się zgadzają, kąt wymaga magnesu.';
    return ok ? 'Leży we wskazanym miejscu.' : 'Program wskazał inne miejsce.';
  }
  const PIERWSZY = {
    lopatka: (u) => u.typ === 'pekniecie' && u.a > 0.0045 && u.a < 0.009 && u.s > 0.25 && u.s < 0.6,
    tarcza: (u) => u.typ === 'pekniecie' && u.a > 0.012 && u.a < 0.02,
    most: (u) => u.typ === 'pekniecie' && u.a > 0.3 && u.a < 0.55 && !u.strona && abs(u.x - 29) > 16.5,
  };
  async function obiekt(ob) {
    const t = ++Z.tura;
    Z.ob = ob;
    document.querySelectorAll('[data-ob]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ob === ob));
    $('tytul').textContent = TYT[ob];
    $('w-nad').textContent = 'Wczytuję dane…';
    $('w-tyt').innerHTML = '&nbsp;';
    $('w-opis').textContent = '';
    $('typy').innerHTML = '';
    $('nast').innerHTML = '';
    $('n-opis').textContent = '';
    V.ustaw(ob);
    ukryj();
    martwe(false);
    obudz();
    $('temp').value = Z.T = ob === 'most' ? 3 : 31;
    $('t-out').textContent = Z.T + ' °C';
    try {
      const d = await A.pytaj('wczytaj', { ob });
      if (t !== Z.tura) return;
      Z.przypadki = d.przypadki;
      Z.punkty = d.punkty;
      Z.f0 = d.f0;
      const p = d.przypadki.find((p) => PIERWSZY[ob](p.u)) || d.przypadki[0];
      Z.nr = p.nr;
      Z.ziarno = 11;
      const w = B.pytaj('wczytaj', { ob })
        .then(() => B.pytaj('drgania', { ob }))
        .then((g) => {
          if (Z.ob === ob && V.ob === ob) {
            V.drgania(g);
            V.stuknij(spokojnie ? 0.15 : 1);
            obudz();
          }
        });
      w.catch(blad);
      badaj();
    } catch (e) {
      if (t === Z.tura) blad(e);
    }
  }
  async function martwe(wl) {
    Z.tryb = wl ? 'martwe' : 'gdzie';
    $('m-gdzie').setAttribute('aria-pressed', !wl);
    $('m-martwe').setAttribute('aria-pressed', wl);
    if (!wl) {
      $('legenda').textContent = '';
      if (Z.r && V.g) V.mapa(Z.r.mapa, Z.r.filary, 0);
      obudz();
      return;
    }
    const ob = Z.ob;
    $('legenda').textContent = 'Liczę…';
    try {
      const m = await A.pytaj('martwe', { ob });
      if (Z.ob !== ob || Z.tryb !== 'martwe') return;
      V.mapa(m.mapa, [0, 0], 1);
      const j = ob === 'most' ? (v) => pl(v * 100) + '% wysokości' : (v) => pl(v * 1000, 1) + ' mm';
      $('legenda').innerHTML =
        ob === 'tarcza'
          ? `Pęknięcie od obrzeża słychać od ok. ${esc(j(m.min))} niezależnie od kąta, bo tarcza jest okrągła. Z tego samego powodu bez magnesu nie wiadomo, gdzie ono jest.`
          : `Najmniejsze słyszalne pęknięcie: ${esc(j(m.min))}<span class="skala"></span>${esc(j(m.max))}. Im ciemniej, tym większe się ukryje.${ob === 'most' ? ' Mapa jest lustrzana: oba końce mostu są nie do odróżnienia.' : ''}`;
      obudz();
    } catch (e) {
      blad(e);
    }
  }
  function klik(x, y) {
    const h = V.traf(x, y);
    if (!h || !Z.przypadki) return;
    let b = null,
      bd = 1e9;
    for (const p of Z.przypadki) {
      const u = p.u;
      let d;
      if (Z.ob === 'lopatka') {
        const s = u.typ === 'luz' ? 0.01 : u.s,
          c = u.typ === 'pekniecie' ? (u.brzeg < 0 ? 0.02 : 0.98) : u.typ === 'ubytek' ? (u.xi + 1) / 2 : 0.5;
        d = Math.hypot((s - h.u) * 180, (c - h.v) * 60 * (u.typ === 'luz' || u.typ === 'wygiecie' ? 0.3 : 1));
        if (h.m === 1 && u.typ !== 'luz') d += 500;
      } else if (Z.ob === 'tarcza') {
        const a = Math.atan2(h.p[1], h.p[0]);
        d = u.typ === 'zwichrowanie' ? 90 : abs(((((u.th - a) * 180) / PI + 540) % 360) - 180);
      } else if (h.m === 2 || h.m === 3) d = u.typ === 'luz' && u.filar === h.m - 2 ? Math.random() : 999;
      else d = u.typ === 'luz' ? 999 : abs(u.x - (h.u * 63.4 - 2.7));
      d += Math.random() * (Z.ob === 'most' ? 1.5 : 6);
      if (d < bd) {
        bd = d;
        b = p;
      }
    }
    Z.nr = b.nr;
    Z.ziarno = 1 + Math.floor(Math.random() * 1e6);
    ukryj('Ukryto uszkodzenie blisko klikniętego miejsca. Program tego nie wie.');
    if (Z.tryb === 'martwe') martwe(false);
    badaj();
  }
  function startBadanie() {
    watki();
    try {
      V = widok($('c1'));
    } catch (e) {
      $('w-nad').textContent = 'Brak grafiki 3D';
      $('w-tyt').textContent = 'Ta przeglądarka nie obsługuje WebGL2';
      $('w-opis').textContent = 'Zakładki Twój przedmiot i Wyniki działają bez niej.';
      return;
    }
    V.ins = { g: 96, d: 150 };
    V.klik = klik;
    V.poKlatce = () => {
      if (V.kotwica && !$('podpis').hidden) {
        const [x, y] = V.naEkran(V.kotwica);
        $('podpis').style.left = max(40, min(V.c.clientWidth - 40, x)) + 'px';
        $('podpis').style.top = max(30, y) + 'px';
      }
    };
    document.querySelectorAll('[data-ob]').forEach((b) => (b.onclick = () => obiekt(b.dataset.ob)));
    document.querySelectorAll('[data-sz]').forEach(
      (b) =>
        (b.onclick = () => {
          Z.szum = +b.dataset.sz;
          document.querySelectorAll('[data-sz]').forEach((q) => q.setAttribute('aria-pressed', q === b));
          badaj(false);
        }),
    );
    $('nowe').onclick = losuj;
    $('odslon').onclick = prawda;
    $('m-gdzie').onclick = () => martwe(false);
    $('m-martwe').onclick = () => martwe(true);
    let tt;
    $('temp').oninput = (e) => {
      Z.T = +e.target.value;
      $('t-out').textContent = Z.T + ' °C';
      clearTimeout(tt);
      tt = setTimeout(() => badaj(false), 130);
    };
    $('g-zdr').onclick = () => graj(false);
    $('g-bad').onclick = () => graj(true);
    krok(0.016);
    obiekt('lopatka');
  }

  // ───────── dźwięk ─────────
  let ac;
  function graj(bad) {
    const r = Z.r;
    if (!Z.tonyO) return;
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
    const k = Z.ob === 'most' ? 60 : 1,
      fs = ac.sampleRate,
      n = (fs * 2.4) | 0,
      b = ac.createBuffer(1, n, fs),
      x = b.getChannelData(0);
    Z.tonyO.forEach((t, i) => {
      const f = t.f * k * (bad ? exp(t.sur) : 1),
        a = (0.6 + 0.4 * sin(i * 2.4 + 1)) / (1 + f / 2600),
        d = 2.2 + f / 900,
        w = (2 * PI * f) / fs;
      if (f > fs * 0.45) return;
      for (let j = 0; j < n; j++) x[j] += a * exp((-d * j) / fs) * sin(w * j);
    });
    let m = 0;
    for (const v of x) m = max(m, abs(v));
    for (let j = 0; j < n; j++) x[j] *= (0.5 / m) * min(1, j / 60) * min(1, (n - j) / 2000);
    if (graj.s)
      try {
        graj.s.stop();
      } catch {}
    const s = (graj.s = ac.createBufferSource());
    s.buffer = b;
    s.connect(ac.destination);
    s.start();
    V.stuknij(spokojnie ? 0.15 : 1);
    obudz();
    $('g-opis').textContent =
      Z.ob === 'most'
        ? 'Prawdziwe tony mostu są za niskie dla ucha, więc gram je 60 razy szybciej.'
        : 'Różnicy zwykle nie słychać. Program widzi zmiany rzędu setnych części procenta.';
  }
  const pokaz0 = pokaz;
  pokaz = function (r, s) {
    if (r.tony) Z.tonyO = r.tony;
    pokaz0(r, s);
  };

  // ───────── 2. Z24 ─────────
  async function startZ24() {
    let d;
    try {
      d = await fetch('strona/dane/z24.json').then((r) => r.json());
    } catch {
      $('z-tyt').textContent = 'Nie udało się wczytać pomiarów';
      return;
    }
    const P = d.pomiary,
      E = Object.keys(P.etap).sort(),
      R = d.wynik;
    let V2 = null;
    try {
      V2 = widok($('c2'));
      V2.ustaw('most');
      V2.ins = { g: 130, d: 150 };
    } catch {}
    const NZ = { pekniecie: 'Rysy w dźwigarze', ubytek: 'Ubytek betonu', luz: 'Osłabione podparcie' };
    const KOM = {
      '02': 'Stan początkowy, z którym porównywane są wszystkie następne.',
      '03': 'Filar w x = 44 m opuszczono o 2 cm. Zmiany są mniejsze niż niedokładność pomiaru, więc brak alarmu jest uczciwy.',
      '04': 'Filar opuszczono o 4 cm. Program słyszy zmianę podparcia, nie rysy.',
      '05': 'Filar w x = 44 m opuszczono o 8 cm. Program słyszy już rysy i podaje to miejsce albo jego lustrzane odbicie.',
      '06': 'Filar opuszczono o 9,5 cm. Po obu jego stronach powstały rysy, mniej więcej od 37 do 49 m. Program wskazuje sam środek tego pasa albo jego lustrzane odbicie.',
      '07': 'Filar podniesiono, a jego fundament przechylono o pół stopnia. Program przestaje wskazywać rysy i słyszy zmienione podparcie. Rodzaj się zgadza.',
      '08': 'Filar ustawiono z powrotem i przyjęto to za nowy stan odniesienia. Tony nie wróciły do dawnych.',
      '09': 'Odłupano 12 m² betonu od spodu. Program tego nie rozpoznał: nadal słyszy tylko zmienione podparcie.',
      10: 'Odłupano 24 m² betonu. Program wciąż wskazuje podparcie, więc rodzaju tego uszkodzenia nie rozpoznał.',
      11: 'Usunięto grunt przy przyczółku, czyli podparcie końca mostu. Rodzaj uszkodzenia się zgadza.',
      12: 'Przecięto betonowe przeguby pod końcem mostu. Rodzaj uszkodzenia się zgadza.',
      13: 'Zniszczono głowice kotwiące cięgien. Tony prawie się nie zmieniły względem poprzedniego etapu, więc tego program nie słyszy.',
      14: 'Kolejne głowice kotwiące. Nadal bez wyraźnej zmiany tonów.',
      15: 'Przecięto pierwsze 2 z 16 cięgien sprężających. Tony prawie się nie zmieniły względem poprzedniego etapu.',
      16: 'Przecięto następne cięgna. Bez wyraźnej zmiany.',
      17: 'Przecięto 6 z 16 cięgien. Tony nadal niemal te same: przykład poważnego uszkodzenia, którego nie słychać.',
    };
    $('etapy').innerHTML = E.map(
      (e) =>
        `<button data-e="${e}" aria-pressed="false"><span>${esc(P.etap[e][0].toUpperCase() + P.etap[e].slice(1))}</span><i title="prawdopodobieństwo uszkodzenia"><b style="width:${e === '02' ? 0 : (R[e].p * 100).toFixed(0)}%"></b></i></button>`,
    ).join('');
    $('z-zrodlo').innerHTML =
      `Pomiary: ${esc(P.zrodlo)}. <a href="${esc(P.url)}">Źródło</a>. Model mostu dopasowano tylko do stanu początkowego. Założony błąd pomiaru: 0,5% na ton.`;
    const ust = (e) => {
      $('etapy')
        .querySelectorAll('button')
        .forEach((b) => b.setAttribute('aria-pressed', b.dataset.e === e));
      const r = R[e],
        f = P.f[e],
        f0 = P.f['02'];
      rysTony(
        $('tony2'),
        f.map((v, i) => {
          const x = log(v / f0[i]);
          return { f: v, sur: x, tem: 0, res: x, sig: 0.0022 };
        }),
        { bezT: true, hz: (v) => pl(v, 2) + ' Hz' },
      );
      $('z-prawda').textContent = KOM[e];
      const we = document.querySelector('#most-z24 .werdykt');
      if (e === '02') {
        $('z-nad').textContent = 'Punkt wyjścia';
        $('z-tyt').textContent = 'Most przed niszczeniem';
        $('z-opis').textContent = 'Od tego pomiaru liczone są zmiany tonów.';
        we.classList.add('cisza');
        if (V2) {
          V2.mapa(null);
          V2.prawda(null);
        }
        $('podpis2').hidden = true;
        obudz();
        return;
      }
      const top = Object.entries(r.typy).sort((a, b) => b[1] - a[1])[0],
        al = r.p > 0.9;
      we.classList.toggle('cisza', !al);
      $('z-nad').textContent = `Prawdopodobieństwo uszkodzenia: ${r.p > 0.995 ? '>99' : pl(r.p * 100)}%`;
      $('z-tyt').textContent = al ? NZ[top[0]] : 'Za mało, żeby ogłosić alarm';
      const s = r.mapa.reduce((a, b) => a + b, 0) || 1,
        k = r.mapa
          .map((v, i) => [i, v / s])
          .filter((q) => q[1] > 0.05)
          .map((q) => q[0]),
        g = [];
      k.forEach((x) => {
        const q = g[g.length - 1];
        q && x - q[1] <= 1 ? (q[1] = x) : g.push([x, x]);
      });
      $('z-opis').textContent = !al
        ? 'Program nie wskazuje miejsca.'
        : top[0] === 'pekniecie'
          ? `Miejsce: ${lub(g.map((q) => zak(q[0], q[1]) + ' m'))}. Która strona, tego z samych tonów nie widać. (Rodzaj: ${pl(top[1] * 100)}% pewności.)`
          : top[0] === 'luz'
            ? `Zmieniło się podparcie mostu (${top[1] > 0.995 ? '>99' : pl(top[1] * 100)}% pewności co do rodzaju).`
            : `${pl(top[1] * 100)}% pewności co do rodzaju.`;
      if (V2) {
        const m = new Float32Array(Scena.TW * Scena.TH),
          mx = max(...r.mapa, 1e-9),
          pk = al && top[0] === 'pekniecie';
        if (pk)
          for (let x = 0; x < Scena.TW; x++) {
            const X = (x / Scena.TW) * 63.4 - 2.7,
              i = Math.floor(X),
              a = r.mapa[max(0, min(57, round(X)))] / mx;
            if (X > 0 && X < 58) for (let y = 0; y < Scena.TH; y++) m[y * Scena.TW + x] = a ** 0.6;
          }
        V2.mapa(m, al && top[0] === 'luz' ? [0.85, 0.85] : [0, 0]);
        const fil = +e <= 7;
        V2.prawda(+e >= 3 && fil ? { typ: 'luz', filar: 1, q: 0.5 } : null);
        $('podpis2').hidden = !(+e >= 3 && fil);
        $('podpis2').textContent = 'Ten filar opuszczano, x = 44 m';
        V2.stuknij(0.6);
      }
      obudz();
    };
    if (V2) {
      V2.poKlatce = () => {
        if (V2.kotwica && !$('podpis2').hidden) {
          const [x, y] = V2.naEkran(V2.kotwica);
          $('podpis2').style.left = max(110, min(V2.c.clientWidth - 110, x)) + 'px';
          $('podpis2').style.top = y + 'px';
        }
      };
      watki();
      B.pytaj('wczytaj', { ob: 'most' })
        .then(() => B.pytaj('drgania', { ob: 'most' }))
        .then((g) => {
          V2.drgania(g);
        })
        .catch(() => {});
    }
    $('etapy').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) ust(b.dataset.e);
    };
    ust('06');
  }

  // ───────── monitoring ciągły ─────────
  function startMonitoring() {
    const W4 = new Watek();
    const svg = $('mo-wykres');
    const suwak = $('mo-dzien');
    const stan = { r: null, wlasne: null, start: null, nazwy: null };
    const dataH = (h) => new Date((stan.start !== null ? Date.parse(stan.start + 'Z') : 0) + h * 36e5);
    const dzien = (h) =>
      stan.daty
        ? dataH(h).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        : 'dzień ' + pl(h / 24);
    const godz = (s) => (Date.parse(s + 'T00:00:00Z') - Date.parse(stan.start + 'Z')) / 36e5;
    const proc = (v, d = 2) => (v > 0 ? '+' : '') + pl(v * 100, d) + '%';
    let uklad = null;

    function rysuj() {
      const r = stan.r;
      if (!r) return;
      const w = svg.clientWidth;
      const h = svg.clientHeight;
      if (!w || !h) return; // zakładka schowana: ResizeObserver narysuje wykres po jej pokazaniu
      const ile = r.surowe[0].length;
      const lewy = w < 560 ? 44 : 58;
      const dol = 58;
      const gora = 18;
      const wys = (h - dol - gora) / ile;
      const n = r.dni.length;
      const X = (i) => lewy + ((i + 0.5) / n) * (w - lewy);
      const naX = (g) => lewy + ((g - r.dni[0]) / (r.co * n)) * (w - lewy);
      uklad = { X, lewy, w, n };
      // wspólna skala dla wszystkich tonów; największe zmiany dotykają krawędzi wiersza
      const v = [...r.surowe, ...r.reszty]
        .flat()
        .filter((x) => x !== null)
        .map(abs)
        .sort((a, b) => a - b);
      const m = max(1e-4, v[Math.floor(v.length * 0.975)]);
      const alarm = new Map(
        r.nadzor.map((q) => [Math.round((q.koniec - r.dni[0]) / r.co) - 1, q.alarm && q.koniec > r.zdroweDo]),
      );
      let s = `<rect x="${lewy}" y="0" width="${max(0, naX(r.zdroweDo) - lewy)}" height="${h - dol + 4}" fill="var(--pole)" opacity=".6"/><text x="${lewy + 6}" y="12">${naX(r.zdroweDo) - lewy > 170 ? 'tu program się uczy' : 'nauka'}</text>`;
      if (!stan.wlasne) {
        const [a, b] = [naX(godz('2019-05-15')), naX(godz('2019-09-27'))];
        s += `<rect x="${a}" y="0" width="${b - a}" height="${h - dol + 4}" fill="none" stroke="var(--cichy)" stroke-dasharray="3 4"/><text x="${a + 6}" y="12">remont</text>`;
        const z = naX(godz('2019-01-22'));
        if (w > 700) s += `<text x="${z}" y="${h - dol + 1}" text-anchor="middle">mróz</text>`;
      }
      for (let k = 0; k < ile; k++) {
        const y0 = gora + wys * (k + 0.5);
        const Y = (q) => y0 - max(-1, min(1, q / m)) * wys * 0.48;
        const linia = (dane, warunek) => {
          let d = '';
          let ciag = false;
          let ost = null;
          for (let i = 0; i < n; i++) {
            const q = dane[i][k];
            if (q === null) {
              if (ost !== null && i - ost > 4) ciag = false;
              continue;
            }
            if (!warunek(i)) {
              ciag = false;
              continue;
            }
            d += (ciag ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(q).toFixed(1);
            ciag = true;
            ost = i;
          }
          return d;
        };
        s += `<line x1="${lewy}" x2="${w}" y1="${y0}" y2="${y0}" stroke="var(--linia)"/><text x="0" y="${y0 + 4}">${esc(w < 560 ? pl(r.f0[k], 1) : pl(r.f0[k], 2) + ' Hz')}</text>`;
        if (!r.uzyte[k]) continue;
        s += `<path d="${linia(r.surowe, () => true)}" fill="none" stroke="var(--tem)" stroke-width="1.2" opacity=".8"/>`;
        s += `<path d="${linia(r.reszty, (i) => !alarm.get(i))}" fill="none" stroke="var(--ink)" stroke-width="1.5"/>`;
        s += `<path d="${linia(r.reszty, (i) => alarm.get(i))}" fill="none" stroke="var(--barw)" stroke-width="2"/>`;
      }
      // pasek decyzji: wynik względem progu, skala logarytmiczna
      const y1 = h - 24;
      const sk = (q) => max(0, min(1, (log(q / r.prog) / log(10) + 1.2) / 2.6));
      const sz = max(1, ((w - lewy) / n) * 0.9);
      for (const q of r.nadzor) {
        if (q.S === null) continue;
        const i = Math.round((q.koniec - r.dni[0]) / r.co) - 1;
        const hh = sk(q.S) * 28;
        s += `<rect x="${(X(i) - sz / 2).toFixed(1)}" y="${(y1 - hh).toFixed(1)}" width="${sz.toFixed(1)}" height="${hh.toFixed(1)}" fill="${q.alarm && q.koniec > r.zdroweDo ? 'var(--barw)' : 'var(--tem)'}"/>`;
      }
      const yp = y1 - sk(r.prog) * 28;
      s += `<line x1="${lewy}" x2="${w}" y1="${yp}" y2="${yp}" stroke="var(--ink)" stroke-width="1"/><text x="0" y="${yp + 4}">próg</text>`;
      let ostX = -99;
      for (let i = 0; i < n; i++) {
        const d = dataH(r.dni[i]);
        if (stan.daty ? d.getUTCDate() !== 1 : i % max(1, Math.round(n / 8))) continue;
        const x = X(i);
        if (x - ostX < 58 || x > w - 26) continue;
        ostX = x;
        s += `<text x="${x}" y="${h - 6}" text-anchor="middle">${stan.daty ? d.toLocaleDateString('pl-PL', { month: 'short', timeZone: 'UTC' }) + (d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : '') : pl(r.dni[i] / 24)}</text>`;
      }
      svg.innerHTML = s + '<line id="mo-kursor" y1="0" stroke="var(--ink)" stroke-width="1.5"/>';
      ustaw();
    }

    function ustaw() {
      const r = stan.r;
      const i = +suwak.value;
      const x = uklad.X(i);
      const kur = $('mo-kursor');
      kur.setAttribute('x1', x);
      kur.setAttribute('x2', x);
      kur.setAttribute('y2', svg.clientHeight - 24);
      const g = r.dni[i];
      const q = r.nadzor.find((z) => Math.abs(z.koniec - g - r.co) < r.co / 2);
      const nauka = g + r.co <= r.zdroweDo;
      const al = !nauka && q && q.alarm;
      document.querySelector('#monitoring .werdykt').classList.toggle('cisza', !al);
      $('mo-nad').textContent = dzien(g) + (r.T[i] !== null ? `, ${pl(r.T[i], 1)} °C` : '');
      $('mo-tyt').textContent = nauka
        ? 'Program poznaje konstrukcję'
        : !q || q.S === null
          ? 'Za mało pomiarów'
          : al
            ? 'Konstrukcja się zmieniła'
            : 'Bez zmian';
      const z = r.zmiana;
      $('mo-opis').textContent = nauka
        ? 'Uczy się, jak temperatura i mróz przesuwają każdy ton.'
        : al
          ? `Tego nie tłumaczy pogoda ani zwykły rozrzut. Zmiana zaczęła się około ${dzien(z ? z.dzien : g)}.`
          : q && q.poza > 1
            ? 'Jest cieplej lub zimniej niż w okresie nauki, więc program ocenia ostrożniej. Zmiany nie widzi.'
            : q && q.S !== null
              ? 'Wszystkie odchylenia z ostatnich dni mieszczą się w tym, co robi pogoda.'
              : 'W tym tygodniu zabrakło danych, żeby coś powiedzieć.';
      if (!stan.wlasne)
        $('mo-prawda').textContent =
          g < godz('2019-01-18')
            ? 'Zdrowy most.'
            : g < godz('2019-02-04')
              ? 'Długi mróz. Wyższe tony skoczyły o 1–2% i wróciły z opóźnieniem, prawdopodobnie dlatego, że zamarzło podłoże torów. Most był zdrowy.'
              : g < godz('2019-05-15')
                ? 'Zdrowy most, przed remontem.'
                : g < godz('2019-09-27')
                  ? 'Trwa remont: wzmacnianie połączeń ukośnych prętów z łukami i pomostem. Zaczął się 15 maja 2019.'
                  : 'Po remoncie. Część tonów wzrosła do 2,6%, część spadła do 1,2%: wzmocnienia dodały i sztywności, i prawdopodobnie masy.';
      const m = max(0.002, ...r.reszty[i].filter((v) => v !== null).map(abs));
      $('mo-tony').innerHTML = r.reszty[i]
        .map((v, k) => {
          if (v === null) return '';
          const p = (abs(v) / m) * 50;
          return `<div class="ton"><span>${pl(r.f0[k], 2)} Hz</span><i><b class="${al && abs(v) > 0.6 * r.sd[k] ? '' : 'sl'}" style="left:${v < 0 ? 50 - p : 50}%;width:${max(0.5, p)}%"></b></i><span>${proc(v)}</span></div>`;
        })
        .join('');
    }

    function pokazRaport(r) {
      stan.r = r;
      suwak.max = r.dni.length - 1;
      const cel = r.trwaly !== null ? r.trwaly + 24 : r.dni[r.dni.length - 1];
      suwak.value = max(0, min(r.dni.length - 1, Math.round((cel - r.dni[0]) / r.co)));
      rysuj();
    }

    async function kw51() {
      stan.wlasne = null;
      $('mo-blad').textContent = '';
      for (const [id, b] of [
        ['mo-prawda-s', false],
        ['mo-zrodlo', false],
        ['mo-kw51', true],
        ['mo-zdr-l', true],
      ])
        $(id).hidden = b;
      $('mo-tytul').textContent = 'Prawdziwy most przez 15 miesięcy';
      $('mo-wstep').textContent =
        'Most kolejowy KW51 w Leuven. Szara linia to zmierzony ton, ciemna to ten sam ton po odjęciu pogody. Kolor zaznacza to, czego pogoda nie tłumaczy.';
      const [r, S] = await Promise.all([
        W4.pytaj('monitoring', {}),
        fetch('strona/dane/wyniki.json').then((q) => q.json()),
      ]);
      stan.start = r.start;
      stan.daty = true;
      const K = S.kw51;
      $('mo-liczby').innerHTML =
        `<div><b>${K.wynik.pelne.falszywe} z ${K.wynik.pelne.zdrowe}</b><span>dni zdrowego mostu z fałszywym alarmem</span></div><div><b>${K.wynik.pelne.pierwszy} dni</b><span>od startu remontu do trwałego alarmu</span></div><div><b>${pl(K.czulosc.pelne.wszystkie * 100, 2)}%</b><span>najmniejsza wspólna zmiana tonów, którą tu słychać w 9 na 10 dni</span></div><div><b>${pl(K.czulosc.brak.wszystkie * 100, 2)}%</b><span>tyle trzeba bez odejmowania pogody</span></div>`;
      pokazRaport(r);
    }

    async function licz() {
      const D = stan.wlasne;
      const do_ = D.t[0] + ((D.t[D.t.length - 1] - D.t[0]) * +$('mo-zdr').value) / 100;
      $('mo-zdr-o').textContent = dzien(do_);
      $('mo-blad').textContent = '';
      try {
        const r = await W4.pytaj('monitoring', { dane: { t: D.t, T: D.T, F: D.F }, zdroweDo: do_ });
        if (stan.wlasne !== D) return;
        $('mo-liczby').innerHTML =
          `<div><b>${r.nadzor.filter((q) => q.alarm && q.koniec > do_).length}</b><span>dni z alarmem po okresie nauki</span></div><div><b>${pl(r.okno / 24)}</b><span>dni w oknie, z którego zapada decyzja</span></div>`;
        pokazRaport(r);
      } catch (e) {
        $('mo-blad').textContent = e.message.split('\n')[0].replace(/^Error: /, '');
      }
    }

    $('mo-plik').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        if (f.size > 60e6) throw Error('Plik jest za duży (limit 60 MB).');
        const D = Csv.wczytaj(await f.text());
        stan.wlasne = D;
        stan.daty = D.daty;
        stan.start = '1970-01-01T00:00:00';
        for (const [id, b] of [
          ['mo-prawda-s', true],
          ['mo-zrodlo', true],
          ['mo-kw51', false],
          ['mo-zdr-l', false],
        ])
          $(id).hidden = b;
        $('mo-tytul').textContent = f.name;
        $('mo-wstep').textContent =
          `${ile(D.t.length, 'pomiar', 'pomiary', 'pomiarów')}, ${ile(D.F.length, 'ton', 'tony', 'tonów')}${D.temperatura ? '' : ', bez temperatury: program nie odejmie pogody, więc zauważy dopiero większe zmiany'}${D.pominiete ? `, pominięto ${ile(D.pominiete, 'wiersz', 'wiersze', 'wierszy')}` : ''}. Ustaw, do kiedy konstrukcja była zdrowa.`;
        await licz();
      } catch (x) {
        $('mo-blad').textContent = x.message;
      }
    };
    $('mo-kw51').onclick = kw51;
    let tt;
    $('mo-zdr').oninput = () => {
      clearTimeout(tt);
      tt = setTimeout(licz, 150);
    };
    suwak.oninput = ustaw;
    const wsk = (e) => {
      if (!uklad) return;
      const x = e.clientX - svg.getBoundingClientRect().left;
      suwak.value = Math.floor(((x - uklad.lewy) / (uklad.w - uklad.lewy)) * uklad.n);
      ustaw();
    };
    svg.addEventListener('pointerdown', wsk);
    svg.addEventListener('pointermove', (e) => (e.buttons || e.pointerType === 'mouse') && wsk(e));
    new ResizeObserver(() => rysuj()).observe(svg);
    kw51().catch((e) => {
      console.error(e);
      $('mo-tyt').textContent = 'Nie udało się wczytać pomiarów';
    });
  }

  // ───────── własny model z Ansysa, Nastrana albo CalculiX-a ─────────
  function startWlasny() {
    const RODZ = { pekniecie: 'Pęknięcie', ubytek: 'Ubytek materiału', ogolna: 'Zmiana całej części' };
    const SZUM = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2]; // %
    const D = new Watek();
    let V3 = null,
      tura = 0,
      prawda = null,
      wynik = null;
    try {
      V3 = widok($('c3'));
      V3.ins = { g: 120, d: 150 };
      V3.dol = -1.3;
      V3.poKlatce = () => {
        if (!V3.kotwica || $('podpis3').hidden) return;
        const [x, y] = V3.naEkran(V3.kotwica);
        $('podpis3').style.left = max(70, min(V3.c.clientWidth - 70, x)) + 'px';
        $('podpis3').style.top = max(30, y) + 'px';
      };
    } catch {
      $('wm-wstep').textContent = 'Ta przeglądarka nie ma WebGL2, więc nie narysuję części. Obliczenia działają.';
    }
    const blad = (e) => {
      // z wątku przychodzi treść błędu razem ze śladem stosu: człowiekowi pokazujemy sam komunikat
      $('wm-blad').textContent = String(e.message)
        .replace(/^Error: /, '')
        .split('\n    at ')[0]
        .replace(/\n\s+at .*$/s, '');
      $('wm-postep').hidden = true;
    };
    const werdykt = (nad, tyt, opis, cisza = true) => {
      $('wm-nad').textContent = nad;
      $('wm-tyt').textContent = tyt;
      $('wm-opis').textContent = opis;
      document.querySelector('#wlasny-model .werdykt').classList.toggle('cisza', cisza);
    };
    const wyczysc = () => {
      wynik = null;
      $('wm-typy').innerHTML = '';
      $('wm-gdzie').hidden = true;
      $('podpis3').hidden = true;
      $('tony3').innerHTML = '';
      $('tony3').dane = null;
      $('wm-blad').textContent = '';
      if (V3 && V3.g) V3.barwa(null);
      obudz();
    };
    const szum = () => {
      $('wm-szum-o').textContent =
        pl(SZUM[$('wm-szum').value], SZUM[$('wm-szum').value] < 0.01 ? 3 : SZUM[$('wm-szum').value] < 0.1 ? 2 : 1) +
        '%';
    };
    $('wm-szum').oninput = szum;
    szum();

    async function wczytaj(dane, oddaj = []) {
      const t = ++tura;
      wyczysc();
      prawda = null;
      $('wm-prawda-s').hidden = true;
      $('wm-info').innerHTML = '';
      $('wm-pomiar').hidden = true;
      $('wm-plan-o').textContent = '';
      werdykt('Czytam pliki i sprawdzam, czy do siebie pasują…', 'Chwila', '');
      $('wm-postep').hidden = false;
      $('wm-postep').removeAttribute('value');
      try {
        const r = await D.pytaj('wlasny-model', dane, null, oddaj);
        if (t !== tura) return;
        $('wm-postep').hidden = true;
        $('wm-tytul').textContent =
          { korbowod: 'Pęknięty korbowód', kadlub: 'Pęknięty fragment kadłuba' }[dane.przyklad] || r.pliki[0];
        $('wm-wstep').textContent =
          `${r.wymiary.join(' × ')}, ${pl(r.opis.wezlow)} węzłów, ${ile(r.opis.tony.length, 'ton', 'tony', 'tonów')} ${dane.plaskownik ? 'z własnego solvera' : 'w pliku ' + r.pliki[1]}.`;
        $('wm-info').innerHTML = [
          ...(dane.plaskownik
            ? []
            : [
                `Pliki pasują do siebie: częstotliwości zgadzają się co do ${pl(max(0.01, r.opis.zgodnosc * 100), 2)}%.`,
              ]),
          ...r.opis.uwagi,
        ]
          .map((u) => `<li>${esc(u)}</li>`)
          .join('');
        if (V3) {
          V3.obcy(r.G);
          V3.obcyDrgania(r.D);
          V3.stuknij(spokojnie ? 0.15 : 1);
        }
        $('wm-pomiar').hidden = false;
        if (r.csv) {
          const L = r.csv.trim().split('\n');
          prawda = L[0].replace(/^# Prawda: /, '');
          $('wm-csv').value = L.slice(1).join('\n');
          $('wm-szum').value = 1;
          $('wm-gramy').value = r.gramy ? String(r.gramy).replace('.', ',') : '';
          szum();
        } else {
          const n = min(10, r.opis.tony.length);
          $('wm-csv').value =
            `stan;temperatura;${Array.from({ length: n }, (_, i) => 'ton ' + (i + 1)).join(';')}\nzdrowy;20,0;\nteraz;20,0;`;
        }
        werdykt(
          'Model gotowy',
          'Podaj zmierzone tony',
          r.csv
            ? r.gramy
              ? 'W przykładzie są już wpisane: zdrowa i badana sztuka, bez ciężarków, z jednym i z dwoma.'
              : 'W przykładzie są już wpisane: pięć sesji zdrowej sztuki i trzy badanej.'
            : `Model przewiduje: ${r.opis.tony
                .slice(0, 6)
                .map((f) => pl(f, f < 100 ? 1 : 0))
                .join(', ')} Hz i dalej.`,
        );
        obudz();
      } catch (e) {
        if (t !== tura) return;
        werdykt('Nie da się użyć tych plików', 'Brak modelu', '');
        blad(e);
      }
    }
    document
      .querySelectorAll('[data-przyklad]')
      .forEach((b) => (b.onclick = () => wczytaj({ przyklad: b.dataset.przyklad })));
    const pole = (id) => $(id).value.trim().replace(',', '.');
    $('wm-pla').onclick = () =>
      wczytaj({ plaskownik: `${pole('wm-dl')}x${pole('wm-sz')}x${pole('wm-gr')}:${$('wm-mat').value}` });
    const gramy = () => {
      const v = pole('wm-gramy');
      if (!v) return null;
      if (!(Number(v) > 0)) throw Error('Masa ciężarka ma być liczbą większą od zera, w gramach.');
      return Number(v);
    };
    // plan ciężarków: węzły, współrzędne i wiersze do uzupełnienia
    $('wm-plan').onclick = async () => {
      const t = ++tura;
      $('wm-blad').textContent = '';
      $('wm-plan-o').textContent = 'Sprawdzam, które miejsca najlepiej rozróżnią uszkodzenia…';
      $('wm-postep').hidden = false;
      $('wm-postep').value = 0;
      $('wm-plan').disabled = true;
      try {
        const r = await D.pytaj(
          'wlasny-plan',
          { blad: SZUM[$('wm-szum').value] / 100 },
          (v) => t === tura && ($('wm-postep').value = v),
        );
        if (t !== tura) return;
        if (!r.punkty.length) {
          $('wm-plan-o').textContent = 'Ciężarki nic tu nie dadzą: typowych uszkodzeń tej części i tak nie słychać.';
          return;
        }
        $('wm-gramy').value = String(r.gramy).replace('.', ',');
        const xyz = (q) => `węzeł ${q.wezel} (x ${cyfry(q.p[0])}, y ${cyfry(q.p[1])}, z ${cyfry(q.p[2])})`;
        const zest = r.punkty.map((_, i) => r.punkty.slice(0, i + 1).map((q) => q.wezel).join('+')); // prettier-ignore
        $('wm-plan-o').textContent =
          `Ciężarek ${String(r.gramy).replace('.', ',')} g: najpierw ${xyz(r.punkty[0])}` +
          (r.punkty[1] ? `, potem drugi taki sam ${xyz(r.punkty[1])}` : '') +
          '. Przyklej na mocny klej i zostaw. Wiersze do uzupełnienia są już w tabeli.';
        $('wm-csv').value = zCiezarkami($('wm-csv').value, zest);
        if (V3) {
          V3.kotwica = r.punkty[0].ekran;
          przodem(r.punkty[0].n);
          $('podpis3').textContent = `Ciężarek: węzeł ${r.punkty[0].wezel}`;
          $('podpis3').hidden = false;
          V3.brudne = true;
          obudz();
        }
      } catch (e) {
        if (t !== tura) return;
        $('wm-plan-o').textContent = '';
        blad(e);
      } finally {
        $('wm-plan').disabled = false;
        if (t === tura) $('wm-postep').hidden = true;
      }
    };
    // dopisuje kolumnę „ciezarek” i puste wiersze dla każdego zestawu, nie ruszając tego, co już wpisano
    const zCiezarkami = (csv, zest) => {
      const L = csv.trim().split('\n'),
        N = L[0].split(';');
      if (N.some((q) => /^ci[eę]żar|^ciezar/i.test(q.trim()))) return csv;
      const i = N.findIndex((q) => /^temp/i.test(q.trim())) + 1 || 1;
      const w = L.map((l, k) => {
        const p = l.split(';');
        p.splice(i, 0, k ? '' : 'ciezarek');
        return p.join(';');
      });
      for (const st of ['zdrowy', 'teraz'])
        for (const z of zest) w.push([st, ...(i > 1 ? ['20,0'] : []), z, ''].join(';'));
      return w.join('\n');
    };
    $('wm-audio').onchange = async (e) => {
      const F = [...e.target.files];
      e.target.value = '';
      if (!F.length) return;
      const t = ++tura;
      wyczysc();
      werdykt('Dekoduję i słucham nagrań…', 'Chwila', '');
      $('wm-postep').hidden = false;
      $('wm-postep').value = 0;
      const c = new (window.AudioContext || window.webkitAudioContext)();
      try {
        const g = gramy();
        const sesje = [];
        for (const f of F) {
          let d;
          try {
            d = await c.decodeAudioData(await f.arrayBuffer());
          } catch {
            throw Error(`Nie umiem odczytać ${f.name}. Spróbuj WAV, MP3 albo M4A.`);
          }
          sesje.push({
            nazwa: f.name,
            fs: d.sampleRate,
            x: Float32Array.from(d.getChannelData(0).subarray(0, d.sampleRate * 90)),
          });
        }
        const r = await D.pytaj(
          'wlasne-nagrania',
          { sesje, gramy: g },
          (v) => t === tura && ($('wm-postep').value = v),
          sesje.map((s) => s.x.buffer),
        );
        if (t !== tura) return;
        $('wm-csv').value = r.csv;
        werdykt(
          'Nagrania zamienione na tony',
          ile(r.tony.length, 'ton', 'tony', 'tonów'),
          `${ile(F.length, 'nagranie', 'nagrania', 'nagrań')}, ${ile(
            r.stuk.reduce((a, b) => a + b, 0),
            'stuknięcie',
            'stuknięcia',
            'stuknięć',
          )}.${r.rozrzut ? ` Te same tony powtarzają się między sesjami co do ${pl(100 * r.rozrzut, 3)}%.` : ''} Tabela jest gotowa. ${r.uwagi.join(' ')}`,
        );
      } catch (e2) {
        if (t !== tura) return;
        werdykt('Nie da się użyć tych nagrań', 'Popraw nagrania', '');
        blad(e2);
      } finally {
        c.close();
        if (t === tura) $('wm-postep').hidden = true;
      }
    };
    $('wm-pliki').onchange = async (e) => {
      const F = [...e.target.files];
      e.target.value = '';
      if (!F.length) return;
      if (F.reduce((s, f) => s + f.size, 0) > 900e6) {
        $('wm-blad').textContent = 'Pliki są za duże dla przeglądarki (limit 900 MB). Użyj polecenia stetoskop model.';
        return;
      }
      const pliki = await Promise.all(F.map(async (f) => ({ nazwa: f.name, bufor: await f.arrayBuffer() })));
      wczytaj(
        { pliki },
        pliki.map((p) => p.bufor),
      );
    };
    $('wm-plik').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) $('wm-csv').value = await f.text();
    };
    const naMiejsce = (i) => {
      const p = wynik.plamy[i];
      document.querySelectorAll('#wm-plamy button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
      if (!V3) return;
      V3.kotwica = p.ekran;
      // blachę widać z obu stron, więc wybieramy górną
      przodem(p.rodz === 'blacha' && p.n[2] < 0 ? p.n.map((v) => -v) : p.n);
      $('podpis3').textContent = `Węzeł ${p.wezel}`;
      $('podpis3').hidden = false;
      V3.brudne = true;
      obudz();
    };
    // obrót tak, żeby miejsce o normalnej n było z przodu
    const przodem = ([nx, ny, nz]) => {
      const bok = Math.hypot(nx, ny);
      V3.yaw = bok > 0.15 ? Math.atan2(nx, -ny) + 0.45 : -0.6;
      V3.pitch = nz > 0.75 ? 0.75 : nz < -0.75 ? -0.7 : 0.25 + 0.5 * nz;
    };
    $('wm-szukaj').onclick = async () => {
      const t = ++tura;
      wyczysc();
      werdykt('Sprawdzam kilkadziesiąt tysięcy możliwych uszkodzeń…', 'Szukam', '');
      $('wm-postep').hidden = false;
      $('wm-postep').value = 0;
      $('wm-szukaj').disabled = true;
      try {
        const r = await D.pytaj(
          'wlasne-badanie',
          { csv: $('wm-csv').value, blad: SZUM[$('wm-szum').value] / 100, zdroweDo: null, gramy: gramy() },
          (v) => t === tura && ($('wm-postep').value = v),
        );
        if (t !== tura) return;
        $('wm-postep').hidden = true;
        wynik = r;
        rysTony(
          $('tony3'),
          r.tony.map((q) => ({ f: q.f0, sur: q.zmiana, tem: 0, res: q.zmiana, sig: q.sd })),
          { bezT: true },
        );
        const uw = r.uwagi.length ? ' ' + r.uwagi.join(' ') : '';
        if (!r.uszkodzony)
          werdykt(
            'Wynik badania',
            'Nie słychać uszkodzenia',
            'Zmiany tonów mieszczą się w błędzie pomiaru. Małych uszkodzeń nie słychać, więc to nie dowód, że część jest cała.' +
              uw,
          );
        else {
          werdykt(
            r.niepasuje
              ? 'Część się zmieniła, ale wzór nie pasuje do jednego uszkodzenia. Najbliżej:'
              : 'Część jest uszkodzona, najpewniej to:',
            RODZ[r.rodzaj],
            (r.rodzaj === 'ogolna'
              ? 'Wszystkie tony przesunęły się prawie tak samo. Zwykle to temperatura albo inny materiał.'
              : r.wielkoscOpis) + uw,
            false,
          );
          paski($('wm-typy'), r.rodzaje, RODZ);
          if (r.plamy.length) {
            const s = r.plamy.reduce((a, b) => a + b.masa, 0);
            $('wm-plamy').innerHTML = r.plamy
              .slice(0, 4)
              .map(
                (p, i) =>
                  `<button data-i="${i}" aria-pressed="false"><span>x ${esc(cyfry(p.p[0]))}, y ${esc(cyfry(p.p[1]))}, z ${esc(cyfry(p.p[2]))}<br><small>węzeł ${p.wezel}</small></span><b>${pl((100 * p.masa) / s)}%</b></button>`,
              )
              .join('');
            $('wm-obszar').textContent =
              `Barwny obszar to ${pl(100 * r.powierzchnia, 1)}% ${r.czego} i zawiera uszkodzenie z szansą ok. 90%. ` +
              (r.ciezarki
                ? `Bez ciężarków byłoby to ${pl(100 * r.ciezarki.przed, 1)}%.`
                : 'Symetryczne miejsca brzmią podobnie, dlatego bywa ich kilka.');
            $('wm-gdzie').hidden = false;
            if (V3) V3.barwa(r.H);
            naMiejsce(0);
          }
        }
        if (V3 && !spokojnie) V3.stuknij(0.6);
        $('wm-prawda-s').hidden = !prawda;
        $('wm-prawda').hidden = true;
        $('wm-odslon').hidden = false;
        obudz();
      } catch (e) {
        if (t !== tura) return;
        werdykt('Nie da się policzyć', 'Popraw dane', '');
        blad(e);
      } finally {
        $('wm-szukaj').disabled = false;
      }
    };
    const cyfry = (v) =>
      abs(v) < 1e-9 ? '0' : pl(+v.toPrecision(3), abs(v) < 1 ? 4 : abs(v) < 100 ? 1 : 0).replace('-', '−');
    $('wm-plamy').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) naMiejsce(+b.dataset.i);
    };
    $('wm-odslon').onclick = () => {
      $('wm-odslon').hidden = true;
      $('wm-prawda').hidden = false;
      $('wm-prawda').textContent =
        prawda[0].toUpperCase() +
        prawda.slice(1) +
        '. Prawdę liczy osobny solver na innej siatce, a sztuka odbiega od rysunku o ok. 1%.';
    };
  }

  // ───────── 3. twój przedmiot ─────────
  function startPrzedmiot() {
    C3 = new Watek();
    const S = { a: null, b: null },
      cv = $('widmo'),
      g = cv.getContext('2d');
    let nag = null;
    const rysW = (P, T, fs) => {
      const r = min(2, devicePixelRatio || 1),
        w = (cv.width = cv.clientWidth * r),
        h = (cv.height = cv.clientHeight * r),
        k = (v) =>
          `rgb(${kolor(v)
            .map((q) => round(q * 255))
            .join()})`;
      g.clearRect(0, 0, w, h);
      g.font = `${13 * r}px Barlow, sans-serif`;
      g.fillStyle = k('--cichy');
      const X = (f) => ((log(f) - log(200)) / (log(12000) - log(200))) * w;
      for (const f of [300, 500, 1000, 2000, 5000, 10000]) {
        g.fillStyle = k('--linia');
        g.fillRect(X(f), 0, r, h - 22 * r);
        g.fillStyle = k('--cichy');
        g.fillText(f < 1000 ? f + ' Hz' : f / 1000 + ' kHz', X(f) + 5 * r, h - 6 * r);
      }
      if (P) {
        g.beginPath();
        const mx = P.mx;
        g.moveTo(0, h - 22 * r);
        for (let i = 1; i < P.v.length; i++) {
          const f = i * P.df;
          if (f < 200) continue;
          if (f > 12000) break;
          g.lineTo(X(f), (h - 22 * r) * (1 - max(0, min(1, (P.v[i] - mx + 70) / 74))));
        }
        g.lineTo(w, h - 22 * r);
        g.closePath();
        g.fillStyle = k('--barw');
        g.fill();
      } else {
        g.fillStyle = k('--cichy');
        g.textAlign = 'center';
        g.font = `${16 * r}px Barlow, sans-serif`;
        g.fillText('Tu pojawi się widmo: każdy szczyt to jeden ton przedmiotu', w / 2, h / 2);
        g.textAlign = 'left';
      }
      if (T)
        for (const t of T) {
          g.fillStyle = k('--ink');
          g.fillRect(X(t.f) - r, 0, 2 * r, 10 * r);
        }
    };
    let ost = [null];
    widm.rys = () => rysW(...ost);
    const rysuj = (...q) => {
      ost = q;
      rysW(...q);
    };
    new ResizeObserver(() => widm.rys()).observe(cv);
    const widmoZ = (x, fs, od) => {
      const n = 8192,
        re = new Float64Array(n),
        im = new Float64Array(n);
      for (let i = 0; i < n && od + i < x.length; i++) re[i] = x[od + i] * exp((-3 * i) / n) * min(1, i / 30);
      Sluch.fft(re, im);
      const v = new Float32Array(n / 2);
      let mx = -200;
      for (let i = 0; i < n / 2; i++) {
        v[i] = 10 * Math.log10(re[i] ** 2 + im[i] ** 2 + 1e-14);
        if ((i * fs) / n > 200) mx = max(mx, v[i]);
      }
      return { v, df: fs / n, mx };
    };
    const koniec = async (x, fs, k) => {
      const st = $(k === 'a' ? 's1' : 's2');
      st.textContent = 'Analizuję stuknięcia…';
      try {
        const r = await C3.pytaj('sluch', { x, fs });
        const stale = r.seria.filter((q) => q.staly);
        if (r.ile < 4 || stale.length < 2) {
          st.textContent =
            r.ile < 4
              ? `Usłyszałem tylko ${r.ile} ${r.ile === 1 ? 'stuknięcie' : 'stuknięcia'}. Potrzeba co najmniej 4, najlepiej 10.`
              : 'Za mało czystych tonów. Stukaj w coś, co dźwięczy, i postaw to na miękkim.';
          return;
        }
        S[k] = r.seria;
        st.textContent = `Stuknięć: ${r.ile}. Stałe tony: ${stale
          .slice(0, 5)
          .map((q) => pl(q.f))
          .join(', ')}${stale.length > 5 ? '…' : ''} Hz.`;
        const T = Sluch.stukniecia(x, fs);
        rysuj(widmoZ(x, fs, T[0].i), stale, fs);
        if (k === 'a') {
          $('n2').disabled = false;
          $('s2').textContent = 'Gotowe do nagrania.';
          S.b = null;
          $('r-tony').innerHTML = '';
          $('r-tyt').textContent = 'Wynik';
        }
        if (S.a && S.b) werd();
      } catch (e) {
        st.textContent = 'Nie udało się przeanalizować nagrania.';
        console.error(e);
      }
    };
    const werd = () => {
      const q = Sluch.porownaj(S.a, S.b),
        w = document.querySelector('.wynik');
      w.classList.toggle('zmiana', !!q.zmiana);
      if (q.za_malo) {
        $('r-tyt').textContent = 'Nie da się porównać';
        $('r-opis').textContent = 'Obie serie mają za mało wspólnych tonów.';
        return;
      }
      const wd = q.x.filter((x, i) => q.z[i] > 4),
        dol = wd.filter((x) => x < 0).length;
      $('r-tyt').textContent = q.zmiana
        ? 'Przedmiot się zmienił'
        : q.slad
          ? 'Ślad zmiany, ale tylko w jednym tonie'
          : 'Bez zmian';
      $('r-opis').textContent = q.zmiana
        ? `${wd.length} z ${q.n} tonów przesunęło się bardziej, niż tłumaczą rozrzut stuknięć i temperatura. ${dol >= wd.length * 0.8 ? 'Tony spadły, więc doszła masa albo ubyło sztywności. Bez modelu przedmiotu nie wiadomo, które z dwojga.' : 'Część tonów wzrosła, więc zmieniło się też podparcie albo sztywność.'}`
        : q.slad
          ? 'Jeden ton uciekł, reszta stoi. Powtórz drugą serię, zanim w to uwierzysz.'
          : `Wszystkie ${q.n} tonów mieszczą się w zwykłym rozrzucie stuknięć.`;
      const m = max(1e-3, ...q.x.map(abs));
      $('r-tony').innerHTML = q.pary
        .map(([a], i) => {
          const x = q.x[i],
            p = (abs(x) / m) * 50;
          return `<div class="ton"><span>${pl(a.f)} Hz</span><i><b class="${q.z[i] > 4 ? '' : 'sl'}" style="left:${x < 0 ? 50 - p : 50}%;width:${max(0.4, p)}%"></b></i><span>${x > 0 ? '+' : ''}${pl(x * 100, 2)}%</span></div>`;
        })
        .join('');
    };
    const nagraj = async (k) => {
      const b = $(k === 'a' ? 'n1' : 'n2'),
        st = $(k === 'a' ? 's1' : 's2');
      if (nag) {
        nag.stop();
        return;
      }
      let s;
      try {
        if (!navigator.mediaDevices) throw Error('brak');
        s = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
      } catch (e) {
        st.textContent =
          'Mikrofon jest tu niedostępny. Nagraj stuknięcia telefonem i wczytaj plik albo zobacz symulowany kubek.';
        return;
      }
      const ctx = new (window.AudioContext || window.webkitAudioContext)(),
        src = ctx.createMediaStreamSource(s),
        pr = ctx.createScriptProcessor(4096, 1, 1),
        cz = [];
      let n = 0,
        konc = false;
      await ctx.resume();
      b.textContent = 'Zakończ';
      const inny = $(k === 'a' ? 'n2' : 'n1'),
        byl = inny.disabled;
      inny.disabled = true;
      st.textContent = 'Słucham… stuknij.';
      const calosc = () => {
        const x = new Float32Array(n);
        let o = 0;
        for (const c of cz) {
          x.set(c, o);
          o += c.length;
        }
        return x;
      };
      const stop = () => {
        if (konc) return;
        konc = true;
        clearInterval(it);
        pr.disconnect();
        src.disconnect();
        s.getTracks().forEach((t) => t.stop());
        const fs = ctx.sampleRate;
        ctx.close();
        nag = null;
        b.textContent = 'Nagraj';
        inny.disabled = byl;
        koniec(calosc(), fs, k);
      };
      pr.onaudioprocess = (e) => {
        const d = Float32Array.from(e.inputBuffer.getChannelData(0));
        cz.push(d);
        n += d.length;
      };
      src.connect(pr);
      pr.connect(ctx.destination);
      const it = setInterval(() => {
        if (n < ctx.sampleRate * 0.5) return;
        const x = calosc(),
          T = Sluch.stukniecia(x, ctx.sampleRate);
        st.textContent = T.length ? `Słucham… ${T.length} z 10 stuknięć.` : 'Słucham… stuknij.';
        if (T.length) {
          const l = T[T.length - 1].i;
          if (l + 8192 < x.length) rysuj(widmoZ(x, ctx.sampleRate, l), null, ctx.sampleRate);
        }
        if ((T.length >= 10 && x.length - T[T.length - 1].i > ctx.sampleRate * 0.6) || n > ctx.sampleRate * 40) stop();
      }, 350);
      nag = { stop };
    };
    $('n1').onclick = () => nagraj('a');
    $('n2').onclick = () => nagraj('b');
    const plik = (inp, k) =>
      (inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return;
        const st = $(k === 'a' ? 's1' : 's2');
        st.textContent = 'Wczytuję plik…';
        try {
          const c = new (window.AudioContext || window.webkitAudioContext)(),
            d = await c.decodeAudioData(await f.arrayBuffer());
          koniec(Float32Array.from(d.getChannelData(0).subarray(0, d.sampleRate * 60)), d.sampleRate, k);
          c.close();
        } catch {
          st.textContent = 'Tego pliku nie da się odczytać. Spróbuj WAV, MP3 albo M4A.';
        }
        inp.value = '';
      });
    plik($('p1'), 'a');
    plik($('p2'), 'b');
    const demo = async (masa) => {
      $('r-tyt').textContent = 'Stukam w symulowany kubek…';
      $('r-opis').textContent = masa
        ? 'Drugi raz z 1,5 g plasteliny na brzegu i o 2 °C cieplejszy.'
        : 'Drugi raz bez żadnej zmiany, tylko o 2 °C cieplejszy.';
      $('r-tony').innerHTML = '';
      const q = await C3.pytaj('kubek', { ziarno: 1 + Math.floor(Math.random() * 1e5), masa });
      await koniec(q.a, 48000, 'a');
      await koniec(q.b, 48000, 'b');
      $('s1').textContent = 'Symulacja: ' + $('s1').textContent;
      $('s2').textContent = 'Symulacja: ' + $('s2').textContent;
    };
    $('demo').onclick = () => demo(0.0015);
    $('demo0').onclick = () => demo(0);
    rysuj(null);
  }

  // ───────── 4. wyniki ─────────
  // blachy, belki i ciężarki na stronie wyników
  const cienkie = (I) => {
    const z = ([a, b]) => `${a} z ${b}`,
      pc = ([a, b]) => pl((100 * a) / b),
      plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
    const C = I.ciezarki2,
      B = I.blacha,
      zle = I.warunki.filter((w) => !w.ok && w.grupa !== 'Ciężarki');
    return `<h2 style="margin-top:36px">Blachy i belki</h2><p>Fragment kadłuba, dźwigar skrzynkowy, skręcona łopata wentylatora i stojak z prętów. Program dostał cienkie powłoki i belki z Nastrana, a uszkodzenia policzył solver bryłowy z prawdziwą szczeliną.</p><div class="liczby"><div><b>${z(B.duze)}</b><span>pęknięć blachy dłuższych niż 5% jej wymiaru wykrytych; w stojaku ${z(I.belka.duze)} pęknięć na co najmniej 1/5 wysokości pręta</span></div><div><b>${z(plus(B.falszywe, I.belka.falszywe))}</b><span>zdrowych pomiarów z fałszywym alarmem</span></div><div><b>${pc(plus(plus(B.miejsce.pekniecie, B.miejsce.ubytek), I.belka.miejsce.pekniecie))}%</b><span>uszkodzeń leżało w obszarze podanym jako „90%”; zwykle to ${pl(100 * B.obszar, 1)}% powierzchni blachy</span></div><div><b>${z(B.rodzajUbytku)}</b><span>ubytków grubości rozpoznanych jako ubytki; resztę program wziął za pęknięcia</span></div></div><h2 style="margin-top:36px">Dwa ciężarki</h2><p>Miejsce i jego lustrzane odbicie brzmią tak samo. Dwa małe ciężarki, przyklejone na zdrowej części tam, gdzie wskaże program, sprawiają, że brzmią inaczej.</p><div class="liczby"><div><b>${pc(C.pierwsza[0])}% → ${pc(C.pierwsza[2])}%</b><span>przypadków, w których pierwsze wskazane miejsce było właściwe: bez ciężarków i z dwoma</span></div><div><b>${pl(100 * C.obszar[0], 1)}% → ${pl(100 * C.obszar[2], 1)}%</b><span>powierzchni do obejrzenia</span></div></div>${
      zle.length
        ? `<p>Nie wszystko się udało. Z ${I.warunki.filter((w) => w.grupa !== 'Ciężarki').length} warunków zapisanych przed tymi testami nie ${zle.length === 1 ? 'przeszedł jeden' : 'przeszły ' + zle.length}: ${zle.map((w) => `${w.grupa.toLowerCase()}, ${esc(w.n)}: ${esc(w.s)}`).join('; ')}.</p>`
        : ''
    }`;
  };
  async function startWyniki() {
    let S;
    try {
      S = await fetch('strona/dane/wyniki.json').then((r) => r.json());
    } catch {
      $('w-tresc').innerHTML = '<div class="pas"><div class="szer"><h1>Nie udało się wczytać wyników</h1></div></div>';
      return;
    }
    const OB = ['lopatka', 'tarcza', 'most'],
      N = { lopatka: 'Łopatka', tarcza: 'Tarcza', most: 'Wiadukt' },
      su = (o, k) => Object.values(S[o].typy).reduce((a, t) => a + (t[k] || 0), 0),
      pr = (a, b) => pl((100 * a) / b) + '%',
      L = S.pod.lopatka,
      M = S.pod.most;
    const kat = Object.values(S.tarcza.typy).filter((t) => t.kat),
      w90 = {
        lopatka: [su('lopatka', 'w90'), su('lopatka', 'n90')],
        most: [su('most', 'w90'), su('most', 'n90')],
        tarcza: [kat.reduce((a, t) => a + t.kat[1].w90, 0), kat.reduce((a, t) => a + t.kat[1].n, 0)],
      },
      wyk = (o) => su(o, 'wykryte'),
      ok = (b) => (b ? 'tak' : '<span class="nie">nie</span>'),
      tk = S.tarcza.typy.pekniecie.kat[1];
    const RODZ = {
      pekniecie: 'pęknięcie',
      ubytek: 'ubytek',
      luz: 'luz',
      wygiecie: 'wygięcie',
      zwichrowanie: 'zwichrowanie',
    };
    // rodzaje, dla których podawane „90%” trafia rzadziej niż w 80% (co najmniej 20 wykryć)
    const ponizej = (malo) =>
      OB.flatMap((o) =>
        Object.entries(S[o].typy).flatMap(([t, v]) => {
          if (v.wykryte < 20 !== malo) return [];
          const [a, b] = v.kat ? [v.kat[1].w90, v.kat[1].n] : [v.w90, v.n90];
          const L2 = [];
          if (b && a / b < 0.8) L2.push(`${N[o].toLowerCase()}, ${RODZ[t]}: miejsce ${pr(a, b)}`);
          if (v.wQ / v.wykryte < 0.8) L2.push(`${N[o].toLowerCase()}, ${RODZ[t]}: wielkość ${pr(v.wQ, v.wykryte)}`);
          return L2;
        }),
      );
    const slabe = ponizej(false),
      male = ponizej(true); // za mało wykryć, żeby liczyć do warunku, ale pokazać trzeba
    const KR = [
      [
        'Fałszywe alarmy',
        '≤ 2%',
        ...OB.map((o) => [pl((100 * S[o].falszywe) / S[o].zdrowe, 2) + '%', S[o].falszywe / S[o].zdrowe <= 0.02]),
      ],
      [
        'Pęknięcie wykrywane w 9 na 10 przypadków',
        '≤ 3 mm, ≤ 10 mm, ≤ 35% wysokości',
        ['od ' + pl(L.a90 * 1000, 1) + ' mm', L.a90 <= 0.003],
        ['≤ ' + pl(S.pod.tarcza.min * 1000, 1) + ' mm', true],
        ['od ' + pl(M.a90 * 100) + '%', M.a90 <= 0.35],
      ],
      [
        'Dobry rodzaj wśród wykrytych',
        '≥ 85%, ≥ 85%, ≥ 80%',
        ...OB.map((o, i) => [pr(su(o, 'typ'), wyk(o)), su(o, 'typ') / wyk(o) >= [0.85, 0.85, 0.8][i]]),
      ],
      [
        'Prawda we wskazanym obszarze „90%”',
        '80–97%',
        ...OB.map((o) => [pr(...w90[o]), w90[o][0] / w90[o][1] >= 0.8 && w90[o][0] / w90[o][1] <= 0.97]),
      ],
      [
        'Wielkość w podanym przedziale „90%”',
        '80–97%',
        ...OB.map((o) => [pr(su(o, 'wQ'), wyk(o)), su(o, 'wQ') / wyk(o) >= 0.8]),
      ],
      [
        'Mediana błędu miejsca pęknięcia',
        '≤ 5 mm, ≤ 15°, ≤ 2 m',
        [pl(S.lopatka.typy.pekniecie.bl, 1) + ' mm', S.lopatka.typy.pekniecie.bl <= 5],
        [`${pl(tk.bl2)}°, bez rozróżniania stron przeciwnych`, tk.bl2 <= 15],
        [pl(S.most.typy.pekniecie.bl, 1) + ' m, bez rozróżniania końców', S.most.typy.pekniecie.bl <= 2],
      ],
    ];
    const wsp = (o, naz, p) =>
      `<div><h3>${naz}</h3>${[
        ['Stetoskop', S[o].bayes, 'my'],
        ['Mahalanobis', S[o].maha, ''],
        ['Zwykły próg', S[o].zwykly, ''],
      ]
        .map(
          ([n, v, k]) =>
            `<div class="por ${k}"><span>${n}</span><i><b style="width:${(v / S[o].ile) * 100}%"></b></i><span>${v} z ${S[o].ile}</span></div>`,
        )
        .join('')}<p class="maly">${p}</p></div>`;
    $('w-tresc').innerHTML = `
<div class="pas"><div class="szer"><h1>Pęknięcie ${pl(L.a90 * 1000, 1)} mm w łopatce program słyszy w 9 przypadkach na 10</h1><p class="wstep">Uszkodzenia do testów policzył inny program niż ten, który ich szuka: inny język, inna teoria (bryły zamiast powłok), prawdziwa szczelina w siatce. Progi zapisałem przed otwarciem zestawów testowych.</p>
<div class="liczby"><div><b>${S.nastepny.dobra} z ${S.nastepny.ile}</b><span>razy jeden dodatkowy pomiar wskazał właściwy koniec mostu; wcześniej był to rzut monetą</span></div><div><b>${pl(S.nastepny.b0, 1)} → ${pl(S.nastepny.b1, 1)} m</b><span>mediana błędu miejsca na moście przed tym pomiarem i po nim</span></div><div><b>${pl(S.lopatka.typy.pekniecie.bl, 1)} mm</b><span>mediana błędu miejsca pęknięcia na łopatce długiej na 180 mm</span></div><div><b>${S.lopatka.falszywe + S.tarcza.falszywe + S.most.falszywe} z ${pl(S.lopatka.zdrowe + S.tarcza.zdrowe + S.most.zdrowe)}</b><span>zdrowych pomiarów dało fałszywy alarm, przy zmiennej temperaturze, podparciu i szumie</span></div></div></div></div>
<div class="pas inny"><div class="szer"><h2>Jak duże musi być pęknięcie, żeby je usłyszeć</h2><div class="trojka">${OB.map((o) => `<div><h3>${N[o]}</h3><svg data-pod="${o}" role="img" aria-label="Krzywa wykrywalności: ${N[o]}"></svg></div>`).join('')}</div><p>Punkty to pojedyncze pęknięcia z testu: na górze wykryte, na dole przeoczone. Przy pomiarze 3 razy gorszym granica dla łopatki rośnie do ${pl(S.szum.lopatka[3] * 1000, 1)} mm, przy 10 razy gorszym do ${pl(S.szum.lopatka[10] * 1000, 1)} mm.</p></div></div>
<div class="pas"><div class="szer"><h2>Czy prostsza metoda nie wystarczy?</h2><p>Wykryte uszkodzenia przy tym samym odsetku fałszywych alarmów (1%).</p><div class="trojka">${wsp('most', 'Wiadukt', 'Tu model daje najwięcej: temperatura i grunt przesuwają tony mocniej niż pęknięcie.')}${wsp('lopatka', 'Łopatka', `${abs(S.lopatka.bayes - S.lopatka.maha) < 4 ? 'Praktycznie remis z odległością Mahalanobisa.' : ''} W samym wskazaniu miejsca klasyczne porównanie wzorców jest równie dobre (${pl(S.lopatka.typy.pekniecie.mdlac, 1)} mm).`)}${wsp('tarcza', 'Tarcza', (S.tarcza.zwykly > S.tarcza.bayes ? 'Tu zwykły próg wygrywa o włos.' : 'Samo wykrycie: remis wszystkich trzech.') + ' Model przydaje się dopiero do pytania, co to jest i gdzie.')}</div></div></div>
<div class="pas inny"><div class="szer"><h2>Warunki zapisane przed testem</h2><table class="stack"><thead><tr><th>Warunek</th><th>Próg</th>${OB.map((o) => `<th>${N[o]}</th>`).join('')}</tr></thead><tbody>${KR.map(
      (r) =>
        `<tr><td><b>${r[0]}</b></td><td data-l="Próg">${r[1]}</td>${r
          .slice(2)
          .map((q, i) => `<td data-l="${N[OB[i]]}">${q[0]}${q[1] ? '' : ' <span class="nie">nie spełnia</span>'}</td>`)
          .join('')}</tr>`,
    ).join(
      '',
    )}</tbody></table><p>${slabe.length ? `Osobno dla rodzajów poniżej 80% wypada: ${slabe.join(', ')}.` : 'Oba warunki „90%” spełnia też każdy rodzaj uszkodzenia z osobna (liczone od 20 wykryć).'}${male.length ? ` Poniżej 80% wypada tylko rodzaj, który miał mniej niż 20 wykryć: ${male.join(', ')}.` : ''} Kąt na tarczy podaję z dokładnością do strony przeciwnej, bo pęknięcia pod kątem θ i θ+180° brzmią tak samo przy dowolnej liczbie magnesów.</p><p>To trzeci zamknięty zestaw. Pierwszy nie wykrył fałszywych alarmów na mrozie, drugi pokazał za wąskie przedziały. Po każdej poprawce wszystko liczyłem od nowa na nowych uszkodzeniach.</p></div></div>
<div class="pas"><div class="szer"><h2>Prawdziwy most i prawdziwa pogoda</h2><p>Most kolejowy KW51 mierzono co godzinę przez 15 miesięcy. Program uczył się od października do lutego, a progi zapisałem, zanim otworzyłem dalsze dane.</p><div class="liczby"><div><b>${S.kw51.wynik.pelne.falszywe} z ${S.kw51.wynik.pelne.zdrowe}</b><span>dni zdrowego mostu z fałszywym alarmem</span></div><div><b>${S.kw51.wynik.pelne.pierwszy} dni</b><span>od startu remontu do trwałego alarmu; początek zmiany oszacowany na 17 maja, prace ruszyły 15 maja</span></div><div><b>${pl(S.kw51.czulosc.pelne.wszystkie * 100, 2)}%</b><span>najmniejsza wspólna zmiana tonów, którą słychać; bez odejmowania pogody ${pl(S.kw51.czulosc.brak.wszystkie * 100, 2)}%</span></div><div><b>${S.kw51.wiadukt.wykryte} z ${S.kw51.wiadukt.ile}</b><span>symulowanych uszkodzeń wiaduktu wykrytych, gdy szum i pogoda pochodzą z KW51; fałszywe alarmy ${pl(S.kw51.wiadukt.falszywe * 100, 1)}%</span></div></div><p>Sam remont był na tyle duży, że wykryłyby go też prostsze metody, ${S.kw51.wynik.brak.pierwszy - S.kw51.wynik.pelne.pierwszy} dni później. Różnica jest w małych zmianach. Cały przebieg jest w zakładce <a href="#monitoring">Monitoring</a>.</p></div></div>
<div class="pas inny"><div class="szer"><h2>Cudzy model z Nastrana i CalculiX-a</h2><p>Trzy części, których program nigdy nie widział: korbowód, dźwignia i drążony wał. Dostał tylko siatkę i drgania z innego solwera oraz tony sztuk, które odbiegały od rysunku o ok. 1%.</p><div class="liczby"><div><b>${S.obce.duzePekniecia.join(' z ')}</b><span>pęknięć większych niż 12% wymiaru części wykrytych; z najmniejszych, poniżej 6%, ${S.obce.progi[0].slice(2).join(' z ')}</span></div><div><b>${S.obce.falszywe.join(' z ')}</b><span>zdrowych pomiarów z fałszywym alarmem</span></div><div><b>${pl((100 * (S.obce.miejsce.pekniecie[0] + S.obce.miejsce.ubytek[0])) / (S.obce.miejsce.pekniecie[1] + S.obce.miejsce.ubytek[1]))}%</b><span>uszkodzeń leżało w obszarze podanym jako „90%”; zwykle to ${pl(100 * S.obce.obszar)}% powierzchni</span></div><div><b>${pl((100 * S.obce.rodzaj[0]) / S.obce.rodzaj[1])}%</b><span>dobrze rozpoznanych rodzajów; na korbowodzie mały ubytek bywa mylony z pęknięciem</span></div></div>${cienkie(S.import2)}<p>Wypróbuj w zakładce <a href="#wlasny-model">Własny model</a>.</p></div></div>
<div class="pas"><div class="szer"><h2>Prawdziwe belki z laboratoriów</h2><p>Zmierzone tony czterech naciętych belek stalowych z dwóch publikacji. Program dostał tylko częstotliwości przed nacięciem i po nim.</p><table class="stack"><thead><tr><th>Belka</th><th>Miejsce według programu</th><th>Prawda</th><th>Głębokość według programu</th><th>Prawda</th></tr></thead><tbody>${S.belki.map((b) => `<tr><td><b>${esc(b.nazwa)}</b></td><td data-l="Miejsce">${pl(b.x * 100, 1)} cm (${zak(b.x05 * 100, b.x95 * 100, 1)})</td><td data-l="Prawda">${esc(b.prawda.x)}</td><td data-l="Głębokość">${pl(b.a * 1000, 1)} mm (${zak(b.a05 * 1000, b.a95 * 1000, 1)})</td><td data-l="Prawda">${esc(b.prawda.a)}</td></tr>`).join('')}</tbody></table><p>Miejsca się zgadzają (z dokładnością do odbicia lustrzanego belki). Głębokość w pierwszych dwóch belkach program zawyża: prawdziwe nacięcia osłabiły je mocniej, niż przewidują oba moje modele. Ta sama metoda na prawdziwym moście jest w zakładce <a href="#most-z24">Most Z24</a>.</p></div></div>
<div class="pas inny"><div class="szer dwa"><div><h2>Jak to działa</h2><ul><li>Zdrowy obiekt jest liczony raz jako cienka powłoka. Zostaje kilkadziesiąt kształtów drgań i naprężenia w nich.</li><li>Pęknięcie nie wymaga nowej siatki: mechanika pękania mówi, ile energii uwalnia szczelina w danym miejscu, a to wprost przesuwa tony.</li><li>Program porównuje pomiar z tysiącami hipotez (rodzaj, miejsce, wielkość) i podaje rozkład prawdopodobieństwa zamiast jednego strzału.</li><li>Wpływu pogody uczy się z pomiarów zdrowego obiektu.</li><li>Potem symuluje możliwe dodatkowe pomiary i wybiera ten, który średnio najbardziej zmniejszy niepewność.</li></ul></div><div><h2>Czego nie wiadomo</h2><ul><li>Trzy obiekty z zakładki Badanie i części z testu cudzych modeli są symulowane. Prawdziwe są pomiary mostów Z24 i KW51 oraz czterech belek.</li><li>KW51 był remontowany, nie uszkadzany: to dowód, że program słyszy zmianę, nie że rozpoznaje jej rodzaj.</li><li>Program zakłada jedno uszkodzenie naraz i szczelinę otwartą. Pęknięcie, które się zamyka, słychać słabiej.</li><li>Potrzebny jest pomiar z czasu, gdy obiekt był zdrowy.</li><li>Dokładność pomiaru dla łopatki i tarczy (ok. 0,01%) to warunki laboratorium.</li><li>Przeciętych cięgien w Z24 program nie słyszy. Brak alarmu nie znaczy, że konstrukcja jest bezpieczna.</li></ul></div></div></div>
<div class="pas"><div class="szer"><h2>Źródła</h2><ul class="maly"><li>Pęknięcie w dowolnej bryle: podatność z pola i długości czoła według <a href="https://doi.org/10.1016/0020-7683(76)90044-5">Budiansky’ego i O’Connella, 1976</a>. Modele do testu policzyły <a href="https://www.calculix.de/">CalculiX</a> i <a href="https://www.mystran.com/">MYSTRAN</a>.</li><li>Pomiary Z24: Brincker, Andersen 2002, <a href="https://vbn.aau.dk/ws/portalfiles/portal/12774337/Identification_of_the_Swiss_Z24_Highway_Bridge_by_Frequency_Domain_Decomposition">Uniwersytet w Aalborgu</a>. Wymiary i rysy mostu: <a href="https://doi.org/10.1007/s44290-024-00091-x">Monteiro i in. 2024</a>.</li><li>Pomiary KW51: Maes, Lombaert, KU Leuven, <a href="https://doi.org/10.5281/zenodo.3745914">Zenodo</a>, CC BY-NC-SA 4.0. Daty remontu: <a href="https://arxiv.org/abs/2406.01262">Wittenberg i in. 2024</a>.</li><li>Belki: <a href="https://comptes-rendus.academie-sciences.fr/mecanique/articles/10.1016/j.crme.2017.11.008/">Khatir i in. 2018</a>, <a href="https://www.mdpi.com/2673-3161/1/2/10/htm">Applied Mechanics 2020</a>.</li><li>Temperatura: tony mostu Alamosa Canyon zmieniały się w ciągu doby o 4,7–6,6% (<a href="https://lirias.kuleuven.be/retrieve/47ee1286-21dd-4b10-8cfe-d6218a074a9a">Meruane, Heylen</a>), a Z24 o ok. 0,1% na stopień i skokowo przy mrozie (<a href="https://kitchingroup.cheme.cmu.edu/f26-06763/case-studies/bridge-health-monitoring.html">omówienie danych, CMU</a>).</li><li>Badanie rezonansem prawdziwych łopatek turbin: <a href="https://www.vibrantndt.com/wp-content/uploads/2020/11/2008-ata-ndt-forum-pcrt-of-jt8d-t1-blades-final.pdf">Delta TechOps i Vibrant</a>.</li></ul></div></div>`;
    const rys = () =>
      document.querySelectorAll('svg[data-pod]').forEach((s) => {
        if (!s.clientWidth) return;
        const o = s.dataset.pod,
          w = s.clientWidth,
          h = s.clientHeight,
          P = S[o].pek,
          j = o === 'most' ? 100 : 1000,
          A = P.map((p) => p[0] * j),
          lo = min(...A) * 0.85,
          hi = max(...A) * 1.1,
          X = (v) => 6 + (log(v / lo) / log(hi / lo)) * (w - 12),
          Y = (v) => h - 34 - v * (h - 62),
          f = S.pod[o],
          K = o === 'most' ? [10, 20, 30, 60] : o === 'tarcza' ? [3, 5, 10, 20] : [0.3, 1, 3, 10];
        let t =
          `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--linia)"/>` +
          K.map(
            (v) =>
              `<text x="${X(v)}" y="${h - 8}" text-anchor="middle">${pl(v, v < 1 ? 1 : 0)}${o === 'most' ? '%' : ' mm'}</text>`,
          ).join('');
        if (f.a90) {
          let d = '';
          for (let i = 0; i <= 80; i++) {
            const v = lo * (hi / lo) ** (i / 80);
            d += (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(1 / (1 + (v / j / f.a50) ** -f.k)).toFixed(1);
          }
          t += `<path d="${d}" fill="none" stroke="var(--barw)" stroke-width="3"/><line x1="${X(f.a90 * j)}" x2="${X(f.a90 * j)}" y1="${Y(0.9)}" y2="${Y(0)}" stroke="var(--ink)" stroke-width="1.5"/><text class="mocny" x="${X(f.a90 * j) + 6}" y="${Y(0.42)}">90% od ${pl(f.a90 * j, o === 'most' ? 0 : 1)}${o === 'most' ? '%' : ' mm'}</text>`;
        } else
          t += `<text class="mocny" x="${w / 2}" y="${Y(0.45)}" text-anchor="middle">wykryte wszystkie ${f.wszystkie}</text>`;
        P.forEach(
          ([a, d], i) =>
            (t += `<circle cx="${X(a * j)}" cy="${Y(d ? 1.07 : -0.0) + (d ? -1 : 1) * (4 + ((i * 7) % 10))}" r="2.6" fill="${d ? 'var(--barw)' : 'var(--tem)'}"/>`),
        );
        s.innerHTML = t;
      });
    rys();
    new ResizeObserver(rys).observe($('w-tresc'));
  }

  trasa();
  window.__st = {
    Z,
    krok,
    get V() {
      return V;
    },
    W,
  };
}
