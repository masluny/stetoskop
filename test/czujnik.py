"""Sterownik ADXL355 na udawanym układzie: rejestry, kolejka, znaczniki, przepełnienie. Udawany układ napisany według karty katalogowej."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'pudelko'))
import czujnik_adxl355 as C
bad = 0
def ok(n, w, s=''):
    global bad; print(('  ok   ' if w else '  ŹLE  ')+n, s); bad += not w
class Uklad:
    """96 pozycji po 21 bitów; odczyt wielobajtowy zdejmuje pozycję co trzy bajty; pusta kolejka ustawia bit 1"""
    def __init__(s): s.R = {0x00: 0xAD, 0x01: 0x1D, 0x02: 0xED, 0x03: 1, 0x2C: 0x81, 0x2D: 1, 0x28: 0}; s.q = []; s.ovr = False; s.temp = 1885; s.zapisy = []
    def probka(s, x, y, z):
        if s.R[0x2D] & 1: return
        for i, v in enumerate((x, y, z)): s.q.append((v & 0xFFFFF, i == 0))
        while len(s.q) > 96: s.q = s.q[3:]; s.ovr = True
    def xfer2(s, b):
        rej, rd = b[0] >> 1, b[0] & 1; o = [0]
        if not rd:
            assert len(b) == 2; s.zapisy.append((rej, b[1])); assert rej == 0x2D or s.R[0x2D] & 1, 'zmiana ustawień poza czuwaniem'
            s.R[rej] = b[1]
            if rej == 0x2D and b[1] & 1: s.q = []
            return [0, 0]
        n = len(b)-1
        if rej == 0x11:
            assert n % 3 == 0
            for _ in range(n//3):
                if s.q: v, x = s.q.pop(0); w = v << 4 | (1 if x else 0)
                else: w = 2
                o += [w >> 16 & 255, w >> 8 & 255, w & 255]
            return o
        for k in range(n):
            r = rej+k; v = s.R.get(r, 0)
            if r == 0x04: v = 4 if s.ovr else 0; s.ovr = False
            if r == 0x05: v = len(s.q)
            if r == 0x06: v = s.temp >> 8
            if r == 0x07: v = s.temp & 255
            o.append(v)
        return o
u = Uklad(); c = C.Adxl355(u, 125); c.start()
ok('ustawienia: 125 Hz, ±2 g, pomiar', u.R[0x28] == 5 and u.R[0x2C] & 3 == 1 and u.R[0x2C] & 0x80 and u.R[0x2D] == 0)
D = [(1, -1, 256410), (-524288, 524287, 0), (123, -456, 789)]
for d in D: u.probka(*d)
P, z = c.porcja(); ok('znak i kolejność osi', P == D and not z, P[1])
ok('pusta kolejka', c.porcja() == ([], False))
for i in range(5): u.probka(i, i, i)
u.q = u.q[1:]; P, _ = c.porcja(); ok('po zgubieniu osi X wraca do rytmu', P == [(i, i, i) for i in range(1, 5)], P)
for i in range(3): u.probka(i, 10+i, 20+i)
ucieta = u.q[7:]; u.q = u.q[:7]; P, _ = c.porcja(); u.q = ucieta; P2, _ = c.porcja(); ok('trójka rozcięta między odczytami', P+P2 == [(i, 10+i, 20+i) for i in range(3)], P+P2)
for i in range(40): u.probka(i, 0, 0)
P, z = c.porcja(); ok('przepełnienie zgłoszone', z and len(P) == 32 and P[0][0] == 8)
u.temp = 1885-91; ok('temperatura', abs(c.temperatura()-35.06) < .02, round(c.temperatura(), 2))
u.R[0] = 0
try: C.Adxl355(u, 125).start(); ok('zły układ: czytelny błąd', False)
except RuntimeError as e: ok('zły układ: czytelny błąd', 'Nie widzę ADXL355' in str(e))
try: C.Adxl355(u, 100); ok('niedozwolone próbkowanie', False)
except ValueError: ok('niedozwolone próbkowanie', True)
print('BŁĘDY: %d' % bad if bad else 'czujnik: wszystko w porządku'); sys.exit(bool(bad))
