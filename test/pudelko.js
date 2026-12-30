/* Pudełko z czujnikiem bez sprzętu: dokładność tonów, zegar, strumień z czujnika, restart, zanik prądu,
   brak internetu, przekręcony i milczący czujnik, a na końcu cała usługa z udawanym czujnikiem. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const Oma = require('../silnik/oma.js');
const P = require('../silnik/pomiar.js');
const { Pudelko, sprawdzKonfiguracje } = require('../pudelko/rdzen.js');
const { Strumien, Zapis, usluga } = require('../pudelko/usluga.js');
const { zapis, MOST } = require('../pudelko/symulator.js');
let bad = 0;
const ok = (n, c, s = '') => {
  console.log((c ? '  ok   ' : '  ŹLE  ') + n, s);
  if (!c) bad++;
};
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'stetoskop-pudelko-'));
const czekaj = (f, ms = 15000) =>
  new Promise((g, z) => {
    const t = Date.now();
    const i = setInterval(() => {
      if (f()) (clearInterval(i), g());
      else if (Date.now() - t > ms) (clearInterval(i), z(Error('za długo')));
    }, 30);
  });

(async () => {
  // ───────── tony ─────────
  const n = 65536;
  const W = Array.from({ length: 24 }, (_, i) => zapis(50 + i, n, 125, { ruch: 0.6 + (i % 5) * 0.25 })).map((z) =>
    Oma.widmo(z.K, z.fs),
  );
  const r = Oma.rozpoznaj(W);
  ok(
    'rozpoznaje 7 tonów mostu',
    r.tony.length === 7 && r.tony.every((t, i) => Math.abs(t.f / MOST.f[i] - 1) < 0.004),
    r.tony.map((t) => t.f.toFixed(2)).join(' '),
  );
  ok('buczenie silnika 24,3 Hz odrzucone', r.maszyny.length === 1 && Math.abs(r.maszyny[0].f - 24.3) < 0.02);
  const E = [],
    Q = [];
  for (let i = 0; i < 40; i++) {
    const z = zapis(500 + i, n, 125);
    Oma.tony(Oma.widmo(z.K, z.fs), r.tony).forEach((q, k) => {
      if (!q) return;
      const e = Math.log(q.f / MOST.f[k]);
      E.push(e);
      Q.push((e * q.f) / q.sd);
    });
  }
  const rms = (v) => Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length);
  ok('błąd tonu z zapisu 9 minut ≤ 0,2%', rms(E) < 0.002, (100 * rms(E)).toFixed(3) + '%');
  ok('brak stałego przesunięcia', Math.abs(E.reduce((a, b) => a + b, 0) / E.length) < 3e-4);
  ok('podany błąd odpowiada prawdziwemu', rms(Q) > 0.7 && rms(Q) < 1.5, rms(Q).toFixed(2));
  ok('ton zmierzony w ≥ 85% zapisów', E.length > 0.85 * 280, E.length + '/280');
  const cisza = zapis(9, n, 125, { ruch: 0 });
  ok('sam szum: żadnych tonów na siłę', Oma.tony(Oma.widmo(cisza.K, cisza.fs), r.tony).filter(Boolean).length <= 1);

  // ───────── zegar i strumień ─────────
  const g = P.losowe(3);
  const zn = Array.from({ length: 4096 }, (_, i) => [
    16 * i,
    1000 + (16 * i) / 126.7125 + 4e-4 + Math.abs(g.n()) * 0.002 + (g.u() < 0.05 ? 0.05 * g.u() : 0),
  ]);
  ok(
    'zegar czujnika z błędem 1,4% zmierzony do 0,002%',
    Math.abs(Oma.probkowanie(zn) / 126.7125 - 1) < 2e-5,
    Oma.probkowanie(zn).toFixed(4),
  );
  const porcja = (P0, t, zg = 0, T = 21.5) => {
    const b = Buffer.alloc(15 + 12 * P0.length);
    b[0] = 0x50;
    b[1] = P0.length;
    b[2] = zg;
    b.writeFloatLE(T, 3);
    b.writeDoubleLE(t, 7);
    P0.forEach((q, i) => q.forEach((v, k) => b.writeInt32LE(v, 15 + 12 * i + 4 * k)));
    return b;
  };
  const L = Array.from({ length: 50 }, (_, i) => Array.from({ length: i % 5 }, (_, j) => [i, -j, i * j - 500000]));
  const cale = Buffer.concat(L.map((q, i) => porcja(q, i / 10)));
  const wy = [];
  const st = new Strumien((p) => wy.push(p));
  for (let i = 0; i < cale.length;) {
    const k = 1 + Math.floor(g.u() * 40);
    st.dane(cale.subarray(i, i + k));
    i += k;
  }
  ok(
    'strumień pocięty w losowych miejscach',
    JSON.stringify(wy.map((p) => p.P)) === JSON.stringify(L) && Math.abs(wy[7].T - 21.5) < 1e-6,
  );
  const zp = new Zapis(100);
  zp.dodaj({ P: Array(60).fill([1, 1, 1]), t: 1, T: 20, zgubione: false });
  zp.dodaj({ P: Array(30).fill([2, 2, 2]), t: 2, T: 20, zgubione: true });
  ok('dziura w danych zaczyna zapis od nowa', zp.i === 30 && zp.K[0][0] === 7.8);

  // ───────── restart, zanik prądu, brak internetu, przekręcenie ─────────
  const kat = path.join(D, 'a');
  const wyslane = [];
  let siec = false;
  const nowe = () =>
    new Pudelko(
      { katalog: kat, probek: 16384, co_minut: 360, nauka_dni: 30, rozpoznanie: 8, alarm: { adres: 'http://x/' } },
      { wyslij: async (z) => (siec ? void wyslane.push(z) : Promise.reject(Error('brak sieci'))) },
    );
  let p = nowe();
  const t0 = Date.UTC(2026, 0, 5);
  const podaj = async (i, o = {}) => {
    const T = 8 + 5 * Math.sin(i / 30) + 3 * Math.sin((i * Math.PI) / 2);
    const z = zapis(7000 + i, 16384, 125, { T, ruch: 1.6, ...o });
    if (o.obrot) for (let k = 0; k < z.K[0].length; k++) z.K[0][k] += Math.tan((o.obrot * Math.PI) / 180) * 1e6;
    await p.przyjmij({ K: z.K, fs: z.fs, T, ms: t0 + i * 216e5 });
  };
  for (let i = 0; i < 60; i++) await podaj(i);
  const przed = p.wiersze.length;
  p = nowe();
  ok(
    'po restarcie pamięta tony i pomiary',
    p.wzor.tony.length === 7 && p.wiersze.length === przed && przed === 60,
    przed,
  );
  fs.appendFileSync(p.csv, '2026-01-20 00:00;4,1;2.3');
  p = nowe();
  ok(
    'ucięty ostatni wiersz usunięty',
    p.wiersze.length === przed && fs.readFileSync(p.csv, 'utf8').trim().split('\n').length === przed + 1,
  );
  const zm = MOST.f.map((_, i) => (i < 4 ? -0.012 : 0));
  for (let i = 60; i < 160; i++) await podaj(i);
  ok('zdrowy most po nauce: bez alarmu', p.stan.etap === 'pilnuje' && !p.stan.alarm);
  for (let i = 160; i < 200; i++) await podaj(i, { zmiana: zm });
  const pp = p.stan.ocena.zmiana;
  ok(
    'zmiana −1,2% wykryta, data ±2 dni',
    !!p.stan.alarm && Math.abs((pp.dzien - t0) / 864e5 - 40) <= 2,
    pp && ((pp.dzien - t0) / 864e5).toFixed(1) + ' (prawda 40)',
  );
  ok(
    'brak sieci: alarm czeka na dysku',
    wyslane.length === 0 && nowe().stan.doWyslania.some((z) => z.rodzaj === 'alarm'),
  );
  siec = true;
  await p.wyslijZalegle();
  ok(
    'sieć wraca: alarm wysłany raz',
    wyslane.filter((z) => z.rodzaj === 'alarm').length === 1 && p.stan.doWyslania.length === 0,
  );
  await podaj(200, { zmiana: zm, obrot: 3 });
  ok(
    'przekręcony czujnik zgłoszony osobno',
    wyslane.some((z) => z.rodzaj === 'czujnik' && /3,0|3\.0/.test(z.tekst)),
  );
  const ile = wyslane.length;
  await p.sprawdzCisze(t0 + 200 * 216e5 + 4 * 36e5);
  await p.sprawdzCisze(t0 + 200 * 216e5 + 5 * 36e5);
  ok('milczący czujnik: jedno ostrzeżenie', wyslane.length === ile + 1 && /Brak pomiarów/.test(wyslane[ile].tekst));
  for (const [k, w] of [
    [{ probek: 5000 }, 'potęgą dwójki'],
    [{ co_minut: 5 }, 'dłużej niż odstęp'],
    [{ nauka: 3 }, 'Nieznane pola'],
    [{ alarm: { adres: 'ftp://x' } }, 'http'],
  ]) {
    let e = '';
    try {
      sprawdzKonfiguracje(k);
    } catch (q) {
      e = q.message;
    }
    ok('zła konfiguracja: ' + JSON.stringify(k), e.includes(w), e);
  }

  // ───────── cała usługa: udawany czujnik jako osobny proces, który raz się wywraca ─────────
  const odebrane = [];
  const h = http.createServer((q, o) => {
    let b = '';
    q.on('data', (d) => (b += d)).on('end', () => (odebrane.push(b), o.end()));
  });
  await new Promise((q) => h.listen(0, '127.0.0.1', q));
  const u = await usluga(
    {
      nazwa: 'Próba',
      katalog: path.join(D, 'b'),
      czujnik: [process.execPath, path.join(__dirname, 'udawany-czujnik.js'), path.join(D, 'raz')],
      hz: 1e7,
      probek: 8192,
      co_minut: 0.0002,
      rozpoznanie: 6,
      alarm: { adres: `http://127.0.0.1:${h.address().port}/`, cisza_h: 1e-9 },
      strona: { port: 0 },
    },
    { log: (t) => /zatrzymał/.test(t) && fs.appendFileSync(path.join(D, 'log'), t + '\n') },
  );
  await czekaj(() => u.pudelko.wiersze.length > 9);
  ok(
    'usługa: czujnik padł i wrócił, pomiary lecą',
    fs.existsSync(path.join(D, 'log')),
    u.pudelko.wiersze.length + ' pomiarów',
  );
  const stan = await (await fetch(`http://127.0.0.1:${u.port}/stan.json`)).json();
  ok(
    'strona stanu',
    stan.nazwa === 'Próba' && stan.tony.length >= 2 && stan.etap === 'nauka',
    stan.tony.length + ' tonów',
  );
  ok('temperatura z układu trafia do dziennika', Math.abs(stan.temperatura - 19.25) < 0.01);
  const csv = await (await fetch(`http://127.0.0.1:${u.port}/pomiary.csv`)).text();
  ok('CSV do pobrania', csv.startsWith('czas;temperatura;ton ') && csv.trim().split('\n').length > 9);
  const kody = await Promise.all(
    ['/konfig', '/../package.json', '/stan.json'].map((a, i) =>
      fetch(`http://127.0.0.1:${u.port}${a}`, { method: i === 2 ? 'POST' : 'GET' }).then((o) => o.status),
    ),
  );
  ok('nic więcej nie wystawia, tylko odczyt', kody.join() === '404,404,405', kody.join());
  ok(
    'strona ładuje się z pudełka',
    /<h1 id="nazwa">/.test(await (await fetch(`http://127.0.0.1:${u.port}/`)).text()) &&
      (await fetch(`http://127.0.0.1:${u.port}/strona/czcionki/czcionki.css`)).status === 200,
  );
  await u.pudelko.sprawdzCisze(Date.now() + 1000);
  ok(
    'powiadomienie dociera po HTTP',
    odebrane.some((t) => t.startsWith('Próba: Brak pomiarów')),
    odebrane[0],
  );
  await u.zamknij();
  h.close();
  fs.rmSync(D, { recursive: true });
  console.log(bad ? 'BŁĘDY: ' + bad : 'pudełko: wszystko w porządku');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => {
  console.error('ŹLE', e);
  process.exit(1);
});
