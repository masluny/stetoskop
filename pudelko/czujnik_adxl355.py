#!/usr/bin/env python3
"""Odczyt akcelerometru ADXL355 przez SPI na Raspberry Pi. Wypisuje próbki na standardowe wyjście.

Format (binarny, little-endian), porcjami po każdym opróżnieniu kolejki czujnika:
  'P' (1 bajt), liczba próbek (uint8), zgubione (uint8), temperatura układu [°C] (float32), czas monotoniczny [s] (float64), próbki 3 × int32 (x, y, z)
Jedna jednostka próbki to 3,9 µg w zakresie ±2 g. Rejestry według karty katalogowej ADXL354/ADXL355 (Analog Devices).

Użycie: python3 czujnik_adxl355.py --hz 125 [--szyna 0] [--uklad 0] [--sprawdz]
"""
import argparse, struct, sys, time

DEVID_AD, PARTID, STATUS, FIFO_ENTRIES, TEMP2, FIFO_DATA = 0x00, 0x02, 0x04, 0x05, 0x06, 0x11
FILTER, RANGE, POWER_CTL, RESET = 0x28, 0x2C, 0x2D, 0x2F
ODR = {4000: 0, 2000: 1, 1000: 2, 500: 3, 250: 4, 125: 5, 62.5: 6, 31.25: 7}


class Adxl355:
    def __init__(self, spi, hz=125):
        self.spi = spi
        if hz not in ODR:
            raise ValueError('Dozwolone próbkowanie: ' + ', '.join(str(k) for k in ODR))
        self.hz = hz
        self.reszta = b''

    def czytaj(self, rej, n=1):
        # pierwszy bajt: adres przesunięty o 1, najmłodszy bit = odczyt
        return bytes(self.spi.xfer2([(rej << 1) | 1] + [0] * n)[1:])

    def pisz(self, rej, v):
        self.spi.xfer2([rej << 1, v])

    def start(self):
        ident = self.czytaj(DEVID_AD, 3)
        if ident[0] != 0xAD or ident[2] != 0xED:
            raise RuntimeError('Nie widzę ADXL355 (odczytane identyfikatory: %s). Sprawdź przewody i czy SPI jest włączone.' % ident.hex(' '))
        self.pisz(POWER_CTL, 0x01)                       # czuwanie: tylko wtedy wolno zmieniać ustawienia; zeruje też kolejkę
        self.pisz(FILTER, ODR[self.hz])                  # bez filtra górnoprzepustowego
        self.pisz(RANGE, (self.czytaj(RANGE)[0] & 0xFC) | 0x01)   # ±2 g
        self.pisz(POWER_CTL, 0x00)                       # pomiar, czujnik temperatury włączony
        time.sleep(0.05)
        self.czytaj(STATUS)                              # odczyt kasuje znacznik przepełnienia
        self.reszta = b''

    def temperatura(self):
        a = self.czytaj(TEMP2, 2)
        # rejestry nie są buforowane parami: jeśli starsza część zmieniła się w trakcie, czytamy jeszcze raz
        b = self.czytaj(TEMP2, 2)
        r = b if (a[0] & 15) != (b[0] & 15) else a
        return 25.0 + (((r[0] & 15) << 8 | r[1]) - 1885) / -9.05

    def porcja(self):
        """wszystkie pełne trójki z kolejki: ([(x, y, z), ...], czy coś przepadło)"""
        przepelnienie = bool(self.czytaj(STATUS)[0] & 0x04)
        n = self.czytaj(FIFO_ENTRIES)[0] & 0x7F
        d = self.reszta + (self.czytaj(FIFO_DATA, 3 * n) if n else b'')
        W = [d[i:i + 3] for i in range(0, len(d) - len(d) % 3, 3)]
        P, i = [], 0
        while i < len(W):
            if W[i][2] & 2:                              # pusty odczyt
                i += 1
                continue
            if not W[i][2] & 1:                          # trójka musi zaczynać się od osi X (znacznik w bicie 0)
                i += 1
                continue
            if i + 3 > len(W):
                break
            t = W[i:i + 3]
            if any(q[2] & 2 for q in t) or t[1][2] & 1 or t[2][2] & 1:
                i += 1
                continue
            P.append(tuple(int.from_bytes(q, 'big', signed=True) >> 4 for q in t))
            i += 3
        self.reszta = b''.join(W[i:])
        return P, przepelnienie


def otworz(szyna, uklad):
    import spidev
    s = spidev.SpiDev()
    s.open(szyna, uklad)
    s.max_speed_hz = 4000000
    s.mode = 0
    return s


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--hz', type=float, default=125)
    a.add_argument('--szyna', type=int, default=0)
    a.add_argument('--uklad', type=int, default=0)
    a.add_argument('--sprawdz', action='store_true', help='wypisz kilka odczytów czytelnie i zakończ')
    o = a.parse_args()
    c = Adxl355(otworz(o.szyna, o.uklad), int(o.hz) if o.hz == int(o.hz) else o.hz)
    c.start()
    if o.sprawdz:
        time.sleep(0.2)
        P, _ = c.porcja()
        print('Układ działa. Temperatura: %.1f °C, próbek: %d' % (c.temperatura(), len(P)))
        for x, y, z in P[:5]:
            print('  x %+.4f g   y %+.4f g   z %+.4f g' % tuple(v * 3.9e-6 for v in (x, y, z)))
        print('Leżący nieruchomo czujnik powinien pokazać ok. 1 g na jednej osi i ok. 0 na pozostałych.')
        return
    wyj = sys.stdout.buffer
    co = min(0.1, 16 / o.hz)                             # kolejka mieści 32 trójki, opróżniamy ją najpóźniej w połowie
    temp, licznik = c.temperatura(), 0
    nast = time.monotonic()
    while True:
        P, zgub = c.porcja()
        t = time.monotonic()
        licznik += 1
        if licznik % 50 == 0:
            temp = c.temperatura()
        if P or zgub:
            wyj.write(b'P' + struct.pack('<BBfd', len(P), int(zgub), temp, t) + b''.join(struct.pack('<3i', *p) for p in P))
            wyj.flush()
        nast += co
        s = nast - time.monotonic()
        if s > 0:
            time.sleep(s)
        else:
            nast = time.monotonic()


if __name__ == '__main__':
    try:
        main()
    except (BrokenPipeError, KeyboardInterrupt):
        pass
    except Exception as e:
        print(e, file=sys.stderr)
        sys.exit(1)
