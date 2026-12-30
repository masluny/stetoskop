/* Usługa na Raspberry Pi: uruchamia odczyt czujnika, składa zapisy, pilnuje zegara, wysyła alarmy i pokazuje stronę stanu. */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const Oma = require('../silnik/oma.js');
const { Pudelko } = require('./rdzen.js');
const { serwer, sluchaj } = require('../polecenia/serwer.js');

const DZIALKA = 3.9; // µg na jednostkę ADXL355 przy ±2 g

// ───────── rozbiór strumienia z czujnika ─────────
class Strumien {
  constructor(naPorcje) {
    this.b = Buffer.alloc(0);
    this.naPorcje = naPorcje;
  }
  dane(d) {
    this.b = this.b.length ? Buffer.concat([this.b, d]) : d;
    let o = 0;
    while (this.b.length - o >= 15) {
      if (this.b[o] !== 0x50) throw Error('Zepsuty strumień z czujnika.');
      const n = this.b[o + 1];
      if (this.b.length - o < 15 + 12 * n) break;
      const P = [];
      for (let i = 0; i < n; i++) P.push([0, 1, 2].map((k) => this.b.readInt32LE(o + 15 + 12 * i + 4 * k)));
      this.naPorcje({ zgubione: this.b[o + 2] === 1, T: this.b.readFloatLE(o + 3), t: this.b.readDoubleLE(o + 7), P });
      o += 15 + 12 * n;
    }
    this.b = this.b.subarray(o);
  }
}

/* Składa ciągły zapis zadanej długości. Dziura w danych (przepełnienie kolejki) zaczyna go od nowa,
   bo sklejenie dwóch kawałków zafałszowałoby widmo. */
class Zapis {
  constructor(n) {
    this.n = n;
    this.zacznij();
  }
  zacznij() {
    this.K = [0, 1, 2].map(() => new Float64Array(this.n));
    this.i = 0;
    this.z = [];
    this.T = [];
  }
  dodaj(p) {
    if (p.zgubione && this.i) this.zacznij();
    for (const q of p.P) {
      if (this.i >= this.n) break;
      for (let k = 0; k < 3; k++) this.K[k][this.i] = q[k] * DZIALKA;
      this.i++;
    }
    this.z.push([this.i, p.t]);
    this.T.push(p.T);
    return this.i >= this.n;
  }
  wynik() {
    return { K: this.K, fs: Oma.probkowanie(this.z.slice(1, -1)), T: Oma.med(this.T) };
  }
}

// termometr DS18B20 na magistrali 1-wire; null, gdy go nie ma albo źle odpowiada
function termometr() {
  const kat = '/sys/bus/w1/devices';
  try {
    for (const d of fs.readdirSync(kat)) {
      if (!d.startsWith('28-')) continue;
      const v = Number(fs.readFileSync(path.join(kat, d, 'temperature'), 'utf8')) / 1000;
      if (isFinite(v) && v > -55 && v < 125 && v !== 85) return v; // 85 °C to odpowiedź po restarcie układu
    }
  } catch {}
  return null;
}

async function wyslij(alarm, z) {
  const o = await fetch(alarm.adres, {
    method: 'POST',
    headers: { 'content-type': alarm.format === 'json' ? 'application/json' : 'text/plain; charset=utf-8' },
    body: alarm.format === 'json' ? JSON.stringify(z) : `${z.nazwa}: ${z.tekst}`,
    signal: AbortSignal.timeout(15000),
  });
  if (!o.ok) throw Error('odpowiedź ' + o.status);
}

async function usluga(konf, { log = console.log } = {}) {
  const p = new Pudelko(konf, { wyslij: (z) => wyslij(p.k.alarm, z), log });
  const k = p.k;
  // ───────── strona stanu, tylko do odczytu ─────────
  const s = serwer({
    trasy: {
      '/': () => fs.readFileSync(path.join(__dirname, 'strona.html'), 'utf8'),
      '/stan.json': () => p.widok(),
      '/pomiary.csv': () => (fs.existsSync(p.csv) ? fs.readFileSync(p.csv, 'utf8') : ''),
    },
    wolno: ['strona'],
  });
  const port = await sluchaj(s, k.strona.port, k.strona.adres);
  log(`Strona stanu: http://${k.strona.adres === '0.0.0.0' ? 'adres-tego-komputera' : 'localhost'}:${port}/`);

  // ───────── czujnik ─────────
  let proces = null,
    zapis = null,
    koniec = false,
    przerwa = 2000,
    praca = Promise.resolve();
  let nastepny = 0;
  const porcja = (d) => {
    const teraz = Date.now();
    if (!zapis) {
      if (teraz < nastepny) return; // między pomiarami próbki przepadają
      zapis = new Zapis(k.probek);
    }
    if (!zapis.dodaj(d)) return;
    const w = zapis.wynik();
    zapis = null;
    // równe odstępy od pełnej godziny, a nie od końca poprzedniego zapisu
    const co = k.co_minut * 60000;
    nastepny = (Math.floor(teraz / co) + 1) * co;
    przerwa = 2000;
    if (new Date(teraz).getUTCFullYear() < 2025) {
      log('Zegar nie jest ustawiony (brak internetu?), pomijam zapis.');
      return;
    }
    const T = k.temperatura === '1wire' ? termometr() : w.T;
    praca = praca.then(() => p.przyjmij({ ...w, T, ms: teraz })).catch((e) => log('Błąd obliczeń: ' + e.message));
  };
  const uruchom = () => {
    if (koniec) return;
    const [cmd, ...arg] = k.czujnik;
    const st = new Strumien(porcja);
    proces = spawn(cmd, arg, { stdio: ['ignore', 'pipe', 'pipe'] });
    let zepsuty = false;
    proces.stdout.on('data', (d) => {
      if (zepsuty) return;
      try {
        st.dane(d);
      } catch (e) {
        zepsuty = true;
        log(e.message);
        proces.kill();
      }
    });
    readline.createInterface({ input: proces.stderr }).on('line', (l) => log('czujnik: ' + l));
    let zamkniety = false;
    const padl = (dlaczego) => {
      if (zamkniety) return;
      zamkniety = true;
      zapis = null;
      if (koniec) return;
      log(`Odczyt czujnika się zatrzymał (${dlaczego}), ponawiam za ${przerwa / 1000} s.`);
      setTimeout(uruchom, przerwa);
      przerwa = Math.min(300000, przerwa * 2);
    };
    proces.on('error', (e) => padl(e.message));
    proces.on('close', (kod) => padl('kod ' + kod));
  };
  uruchom();
  const straz = setInterval(() => p.sprawdzCisze(Date.now()), 60000);
  const zamknij = async () => {
    if (koniec) return;
    koniec = true;
    clearInterval(straz);
    if (proces) proces.kill();
    s.close();
    s.closeAllConnections?.();
    await praca;
    p.zapiszStan();
  };
  return { port, zamknij, pudelko: p };
}
module.exports = { usluga, Strumien, Zapis, termometr, DZIALKA };
