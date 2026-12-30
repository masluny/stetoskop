/* Rdzeń pudełka z czujnikiem: z kolejnych zapisów drgań robi tony, dziennik pomiarów i alarmy.
   Nie wie nic o sprzęcie ani o zegarze, dlatego ta sama logika działa na Raspberry Pi i w próbie na symulatorze.

   Etapy: rozpoznanie tonów (pierwsza doba) → nauka pogody (zwykle 60 dni) → codzienna ocena. */
const fs = require('fs');
const path = require('path');
const Oma = require('../silnik/oma.js');
const Csv = require('../silnik/csv.js');
const Monitor = require('../silnik/monitor.js');
const { acos, hypot, PI, min, max } = Math;

const DOMYSLNE = {
  nazwa: 'Moja konstrukcja',
  katalog: './stetoskop-dane',
  czujnik: ['python3', path.join(__dirname, 'czujnik_adxl355.py'), '--hz', '125'],
  hz: 125,
  co_minut: 60,
  probek: 65536,
  temperatura: 'czujnik',
  rozpoznanie: 24,
  nauka_dni: 60,
  zdrowe_do: null,
  pasmo: [0.5, 40],
  alarm: { adres: null, format: 'tekst', cisza_h: 3 },
  strona: { port: 8794, adres: '127.0.0.1' },
};

function sprawdzKonfiguracje(k) {
  const nieznane = Object.keys(k).filter((n) => !(n in DOMYSLNE));
  if (nieznane.length) throw Error('Nieznane pola w konfiguracji: ' + nieznane.join(', '));
  const w = {
    ...DOMYSLNE,
    ...k,
    alarm: { ...DOMYSLNE.alarm, ...k.alarm },
    strona: { ...DOMYSLNE.strona, ...k.strona },
  };
  const dod = (n, v) => {
    if (!(typeof v === 'number' && v > 0)) throw Error(`Pole „${n}” ma być liczbą większą od zera.`);
  };
  for (const n of ['hz', 'co_minut', 'probek', 'rozpoznanie', 'nauka_dni']) dod(n, w[n]);
  if (w.probek < 4096 || Math.log2(w.probek) % 1) throw Error('Pole „probek” ma być potęgą dwójki, co najmniej 4096.');
  if (w.probek / w.hz / 60 > w.co_minut * 0.9) throw Error('Jeden zapis trwa dłużej niż odstęp między pomiarami.');
  if (w.zdrowe_do !== null && Csv.czas(w.zdrowe_do, false) === null) throw Error('Nie rozumiem daty „zdrowe_do”.');
  if (w.alarm.adres && !/^https?:\/\//.test(w.alarm.adres))
    throw Error('Adres alarmu ma się zaczynać od http:// albo https://.');
  if (!['tekst', 'json'].includes(w.alarm.format)) throw Error('Format alarmu: tekst albo json.');
  return w;
}

const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const sr = (v) => v.reduce((a, b) => a + b, 0) / v.length;

class Pudelko {
  /* wyslij(zdarzenie) → Promise; odrzucona obietnica znaczy „spróbuj później” */
  constructor(konf, { wyslij = async () => {}, log = () => {} } = {}) {
    this.k = sprawdzKonfiguracje(konf);
    this.wyslij = wyslij;
    this.log = log;
    fs.mkdirSync(this.k.katalog, { recursive: true });
    this.wzor = this.czytaj('wzor.json');
    this.stan = {
      etap: this.wzor ? 'nauka' : 'rozpoznanie',
      ostatni: null,
      zapisow: 0,
      odrzuconych: 0,
      alarm: null,
      ocena: null,
      czujnik: null,
      doWyslania: [],
      ...this.czytaj('stan.json'),
    };
    this.pierwsze = []; // zapisy z etapu rozpoznania; po restarcie zbieramy je od nowa
    this.ostatnie = null;
    this.wiersze = this.wzor ? this.wczytajDziennik() : [];
    this.wysylam = false;
  }
  plik(n) {
    return path.join(this.k.katalog, n);
  }
  czytaj(n) {
    try {
      return JSON.parse(fs.readFileSync(this.plik(n), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') this.log(`Uszkodzony plik ${n}, zaczynam bez niego: ${e.message}`);
      return null;
    }
  }
  // zapis przez plik tymczasowy: zanik prądu w trakcie nie zostawi połowy pliku
  zapisz(n, v) {
    const p = this.plik(n);
    const f = fs.openSync(p + '.nowy', 'w');
    fs.writeSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 1));
    fs.fsyncSync(f);
    fs.closeSync(f);
    fs.renameSync(p + '.nowy', p);
  }
  get csv() {
    return this.plik('pomiary.csv');
  }
  naglowek() {
    return 'czas;temperatura;' + this.wzor.tony.map((t) => `ton ${t.f.toFixed(2)} Hz`).join(';');
  }
  wczytajDziennik() {
    if (!fs.existsSync(this.csv)) return [];
    const L = fs.readFileSync(this.csv, 'utf8').split('\n');
    const n = this.wzor.tony.length + 2;
    // ostatni wiersz mógł zostać ucięty przy zaniku prądu
    const W = L.slice(1).filter((l) => l && l.split(';').length === n);
    if (W.length !== L.slice(1).filter(Boolean).length || (L[L.length - 1] !== '' && L.length > 1))
      this.zapisz('pomiary.csv', [L[0], ...W, ''].join('\n'));
    return W;
  }
  dopisz(ms, T, tony) {
    const w = [iso(ms), T === null ? '' : T.toFixed(2), ...tony.map((t) => (t ? t.f.toFixed(5) : ''))].join(';');
    if (!this.wiersze.length) this.zapisz('pomiary.csv', this.naglowek() + '\n');
    const f = fs.openSync(this.csv, 'a');
    fs.writeSync(f, w + '\n');
    fs.fsyncSync(f);
    fs.closeSync(f);
    this.wiersze.push(w);
  }

  /* Jeden zapis: K = trzy osie w µg, fs = rzeczywiste próbkowanie, T = temperatura albo null, ms = czas zakończenia */
  async przyjmij({ K, fs: hz, T = null, ms }) {
    const s = this.stan;
    s.zapisow++;
    s.ostatni = ms;
    this.ustawienie(K, ms);
    const W = Oma.widmo(K, hz);
    if (!this.wzor) {
      this.pierwsze.push({ W, T, ms });
      if (this.pierwsze.length >= this.k.rozpoznanie) this.rozpoznaj();
    } else {
      const t = Oma.tony(W, this.wzor.tony, this.ostatnie);
      this.zapamietaj(ms, T, t);
    }
    if (this.wzor) this.moznaOcenic(ms);
    this.zapiszStan();
    await this.wyslijZalegle();
  }
  zapamietaj(ms, T, t) {
    const ile = t.filter(Boolean).length;
    this.ostatnie = t.map((q, i) => (q ? q.f : this.ostatnie ? this.ostatnie[i] : null));
    if (ile < 2) {
      this.stan.odrzuconych++; // za cicho, żeby cokolwiek zmierzyć
      return;
    }
    this.dopisz(ms, T, t);
    this.stan.tony = t.map((q, i) => ({ nazwa: this.wzor.tony[i].f, f: q ? q.f : null, sd: q ? q.sd : null }));
    this.stan.temperatura = T;
  }
  rozpoznaj() {
    const [a, b] = this.k.pasmo;
    const r = Oma.rozpoznaj(
      this.pierwsze.map((p) => p.W),
      { fmin: a, fmax: b },
    );
    if (r.tony.length < 2) {
      // cisza albo zły montaż: zostawiamy nowszą połowę i próbujemy dalej
      this.pierwsze = this.pierwsze.slice(this.pierwsze.length >> 1);
      this.zdarzenie(
        'uwaga',
        `Po ${this.stan.zapisow} zapisach widać ${r.tony.length} tonów, potrzebne są co najmniej 2. Sprawdź, czy czujnik jest sztywno zamocowany i czy konstrukcja w ogóle drga.`,
        this.pierwsze[0].ms,
        'malo-tonow',
      );
      return;
    }
    this.wzor = { ...r, od: this.pierwsze[0].ms };
    this.zapisz('wzor.json', this.wzor);
    this.stan.etap = 'nauka';
    for (const p of this.pierwsze) this.zapamietaj(p.ms, p.T, Oma.tony(p.W, this.wzor.tony, this.ostatnie));
    this.pierwsze = [];
    this.log(
      `Rozpoznane tony: ${this.wzor.tony.map((t) => t.f.toFixed(2)).join(', ')} Hz` +
        (r.maszyny.length ? `; pominięte maszyny: ${r.maszyny.map((t) => t.f.toFixed(2)).join(', ')} Hz` : ''),
    );
  }
  /* Kierunek grawitacji mówi, czy czujnik się nie przekręcił. Odklejony czujnik zmienia tony tak samo jak uszkodzenie,
     więc trzeba to rozróżnić, zanim ktoś zamknie most. */
  ustawienie(K, ms) {
    const g = K.map((x) => sr(x));
    const l = hypot(...g);
    if (l < 3e5) return; // bez składowej stałej nie ma czego porównać
    const n = g.map((v) => v / l);
    if (!this.stan.czujnik) this.stan.czujnik = { n, kat: 0 };
    const c = this.stan.czujnik.n;
    const kat = (acos(max(-1, min(1, n[0] * c[0] + n[1] * c[1] + n[2] * c[2]))) * 180) / PI;
    this.stan.czujnik.kat = kat;
    if (kat > 1.5)
      this.zdarzenie(
        'czujnik',
        `Czujnik przekręcił się o ${kat.toFixed(1)}°. Sprawdź mocowanie, zanim uwierzysz w zmianę tonów.`,
        ms,
        'przekrecony',
      );
  }
  zdroweDo() {
    if (this.k.zdrowe_do !== null) return Csv.czas(this.k.zdrowe_do, false);
    return this.wzor.od / 36e5 + this.k.nauka_dni * 24;
  }
  // ocena raz na dobę
  moznaOcenic(ms) {
    const g = this.zdroweDo();
    if (ms / 36e5 < g + 24) return;
    this.stan.etap = 'pilnuje';
    const dzien = Math.floor(ms / 864e5);
    if (this.stan.ocena && this.stan.ocena.dzien === dzien) return;
    this.ocen(ms, g, dzien);
  }
  ocen(ms, g, dzien) {
    let r;
    try {
      const dane = Csv.wczytaj([this.naglowek(), ...this.wiersze].join('\n'));
      r = Monitor.raport(dane, g);
      this.stan.ocena = {
        dzien,
        ms,
        zdroweDo: g * 36e5,
        prog: r.prog ?? null,
        nadzor: r.nadzor
          .filter((w) => w.S !== null)
          .map((w) => [Math.round(w.koniec), +w.S.toFixed(2), w.alarm ? 1 : 0])
          .slice(-400),
        trwaly: r.trwaly,
        zmiana:
          r.trwaly === null
            ? null
            : { dzien: r.zmiana.dzien * 36e5, delta: r.zmiana.delta.map((d) => d && { d: d.d, sd: d.sd }) },
        blad: null,
      };
    } catch (e) {
      this.stan.ocena = { dzien, ms, blad: e.message };
      this.zdarzenie('uwaga', 'Ocena się nie udała: ' + e.message, ms, 'ocena');
      return;
    }
    if (r.trwaly !== null && !this.stan.alarm) {
      this.stan.alarm = { od: ms };
      const D = r.zmiana.delta
        .map((d, i) => d && `${this.wzor.tony[i].f.toFixed(2)} Hz: ${d.d > 0 ? '+' : ''}${(d.d * 100).toFixed(2)}%`)
        .filter(Boolean);
      this.zdarzenie(
        'alarm',
        `Tony zmieniły się trwale i pogoda tego nie tłumaczy. Zmiana zaczęła się około ${iso(r.zmiana.dzien * 36e5).slice(0, 10)}.${D.length ? ' ' + D.join(', ') + '.' : ''} To prototyp: obejrzyj konstrukcję i wezwij kogoś z uprawnieniami.`,
        ms,
        'zmiana',
      );
    }
    if (r.trwaly === null && this.stan.alarm) {
      this.stan.alarm = null;
      this.zdarzenie('uwaga', 'Tony wróciły do normy i alarm wygasł.', ms, 'koniec');
    }
  }
  // wołane co kilka minut także wtedy, gdy zapisów nie ma: milczący czujnik to też wiadomość
  async sprawdzCisze(ms) {
    const od = this.stan.ostatni ?? this.stan.start ?? (this.stan.start = ms);
    if (ms - od > this.k.alarm.cisza_h * 36e5) {
      this.zdarzenie('czujnik', `Brak pomiarów od ${iso(od)}.`, ms, 'cisza-' + od);
      this.zapiszStan();
    }
    await this.wyslijZalegle();
  }
  // to samo zdarzenie najwyżej raz na 7 dni
  zdarzenie(rodzaj, tekst, ms, klucz) {
    const O = (this.stan.ostrzezenia ??= {});
    if (O[klucz] && ms - O[klucz] < 7 * 864e5) return;
    O[klucz] = ms;
    for (const k of Object.keys(O)) if (ms - O[k] > 30 * 864e5) delete O[k];
    const z = { ms, czas: iso(ms), rodzaj, nazwa: this.k.nazwa, tekst };
    fs.appendFileSync(this.plik('zdarzenia.jsonl'), JSON.stringify(z) + '\n');
    this.log(`[${rodzaj}] ${tekst}`);
    this.stan.zdarzenia = [...(this.stan.zdarzenia || []), z].slice(-20);
    if (this.k.alarm.adres) this.stan.doWyslania = [...this.stan.doWyslania, z].slice(-50);
  }
  // brak internetu nie gubi alarmu: czeka w stan.json, także po restarcie
  async wyslijZalegle() {
    if (this.wysylam) return;
    this.wysylam = true;
    try {
      while (this.stan.doWyslania.length) {
        await this.wyslij(this.stan.doWyslania[0]);
        this.stan.doWyslania.shift();
        this.zapiszStan();
      }
    } catch (e) {
      this.log('Nie udało się wysłać powiadomienia, spróbuję później: ' + e.message);
    } finally {
      this.wysylam = false;
    }
  }
  zapiszStan() {
    this.zapisz('stan.json', this.stan);
  }
  // to, co pokazuje strona stanu
  widok() {
    const s = this.stan;
    return {
      nazwa: this.k.nazwa,
      etap: s.etap,
      postep:
        s.etap === 'rozpoznanie'
          ? this.pierwsze.length / this.k.rozpoznanie
          : s.etap === 'nauka' && this.wzor && s.ostatni
            ? min(1, (s.ostatni / 36e5 - this.wzor.od / 36e5) / (this.zdroweDo() - this.wzor.od / 36e5))
            : 1,
      zdroweDo: this.wzor ? this.zdroweDo() * 36e5 : null,
      ostatni: s.ostatni,
      temperatura: s.temperatura ?? null,
      tony: s.tony || [],
      maszyny: this.wzor ? this.wzor.maszyny.map((m) => m.f) : [],
      alarm: s.alarm,
      ocena: s.ocena,
      zdarzenia: [...(s.zdarzenia || [])].reverse(),
      pomiarow: this.wiersze.length,
      odrzuconych: s.odrzuconych,
      kat: s.czujnik ? s.czujnik.kat : null,
      historia: this.wiersze
        .slice(-24 * 90)
        .filter((_, i, a) => i % Math.ceil(a.length / 360) === 0)
        .map((w) => w.split(';').map((v, i) => (i ? (v === '' ? null : +v) : Date.parse(v.replace(' ', 'T') + 'Z')))),
    };
  }
}
module.exports = { Pudelko, DOMYSLNE, sprawdzKonfiguracje, iso };
