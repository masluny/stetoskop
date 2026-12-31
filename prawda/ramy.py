"""Ramy z prętów do sprawdzenia importu belek. Prawdę liczą bryły (węzły ramy z prawdziwą objętością, szczelina od jednego boku przez całą szerokość),
a Stetoskop dostaje z Nastrana same osie prętów z przekrojami (CBAR)."""
import numpy as np
from bryla import FACES
import nowe as N
from nowe import STAL, ALU, linie, siatka, tony
class Pret:
    """oś, od–do wzdłuż osi, zakresy przekroju w dwóch pozostałych osiach"""
    def __init__(s, os, od, do, **z): s.os, s.od, s.do = os, od, do; s.z = {'xyz'.index(k): v for k, v in z.items()}; s.inne = [a for a in range(3) if a != os]
    def w(s, Q, e=1e-9):
        m = (Q[:, s.os] > s.od-e) & (Q[:, s.os] < s.do+e)
        for a in s.inne: m &= (Q[:, a] > s.z[a][0]-e) & (Q[:, a] < s.z[a][1]+e)
        return m
class RamaB:
    zamocowanie = None; fs = 300.; hs = .02; rzad = 3;       # pełne całkowanie: słupek z pojedynczych elementów ma przy zredukowanym ruchy bez energii
    przekroj = 'PBAR'
    @classmethod
    def maska(C, x, y, z): Q = np.stack([x, y, z], 1); return np.logical_or.reduce([a.w(Q) for a in C.prety])
    @classmethod
    def przygotuj(C): C.linie = [sorted({0.}|{float(v) for a in C.prety for v in ((a.od, a.do) if a.os == k else a.z[k])}) for k in range(3)]
    @staticmethod
    def ksztalt(Q, o): return Q*(1+np.array([.3, .3, 1.])*o)
class Rama(RamaB):                        # kalibracja: płaska rama z poprzeczką poza środkiem, swobodna
    mat = STAL; h = .02
    prety = [Pret(0, 0, .4, y=(0, .014), z=(0, .009)), Pret(0, 0, .4, y=(.236, .25), z=(0, .009)), Pret(1, 0, .25, x=(0, .014), z=(0, .009)), Pret(1, 0, .25, x=(.386, .4), z=(0, .009)), Pret(1, 0, .25, x=(.15, .16), z=(0, .009))]
class Stojak(RamaB):                      # test: przestrzenny stojak z wysięgnikiem, przykręcony dwiema nogami
    mat = ALU; h = .02; przekroj = 'PBARL'
    prety = [Pret(2, 0, .3, x=(0, .012), y=(0, .016)), Pret(2, 0, .3, x=(.238, .25), y=(0, .016)), Pret(0, 0, .25, y=(0, .016), z=(.288, .3)), Pret(0, 0, .25, y=(0, .016), z=(.12, .128)), Pret(1, 0, .2, x=(.09, .102), z=(.288, .3))]
    @staticmethod
    def zamocowanie(Q): return Q[:, 2] < 1e-9
CZESCI = {'rama': Rama, 'stojak': Stojak}
for _C in CZESCI.values(): _C.przygotuj()
def SKALA(C, typ): return (.08, .55)      # głębokość jako ułamek wysokości przekroju
def losuj(C, r, typ, skala):
    dl = np.array([a.do-a.od for a in C.prety]); a = C.prety[r.choice(len(C.prety), p=dl/dl.sum())]; zaj = [b.z[a.os] for b in C.prety if b is not a and b.os != a.os and all(b.z[k][0] < a.z[k][1]+1e-9 and b.z[k][1] > a.z[k][0]-1e-9 if k != b.os else b.od < a.z[k][1]+1e-9 and b.do > a.z[k][0]-1e-9 for k in a.inne)]
    while True:
        s = r.uniform(a.od, a.do); hp = max(a.z[k][1]-a.z[k][0] for k in a.inne)
        if s-a.od < .4*hp or (a.do-s < .4*hp) or any(z[0]-.3*hp < s < z[1]+.3*hp for z in zaj): continue        # nie w samym węźle ramy
        if C.zamocowanie is not None and s-a.od < .01 and a.os == 2: continue
        d = a.inne[r.integers(2)]; q = np.array([sum(a.z.get(k, (0, 0)))/2 for k in range(3)]); q[a.os] = s; return dict(a=a, d=d, s=s, xi=np.exp(r.uniform(*np.log(skala))), bok=int(r.integers(2)), q=q, c=0.)
def z_uszkodzeniem(C, u, o, h, E_, magnes=None):
    a, d = u['a'], u['d']; lo, hi = a.z[d]; hh = hi-lo; g = lo+u['xi']*hh if u['bok'] == 0 else hi-u['xi']*hh; wst = [[], [], []]; drob = [h, h, h]; wst[a.os] = [u['s']]; drob[a.os] = hh*.2; wst[d] = [g]; drob[d] = hh*.25
    m = siatka(C, linie(C, h, wst, drob), o); p = m.pair; os = p[:, 1]//2; QF = m.QE[p[:, 0:1], FACES[p[:, 1]][:, :4]]; cq = QF.mean(1); x, y = (lo, g) if u['bok'] == 0 else (g, hi)
    s = (os == a.os) & (abs(cq[:, a.os]-u['s']) < 1e-9) & (cq[:, d] > x-1e-9) & (cq[:, d] < y+1e-9) & a.w(cq)
    if s.sum() == 0: return None
    kr = np.zeros(3); kr[d] = -1 if u['bok'] == 0 else 1                                     # z której strony weszła szczelina
    f0, f1 = N.oba(C, m, m, E_, magnes, s); return f0, f1, dict(xi=float(u['xi']), glebokosc=float(u['xi']*hh), srodek=C.ksztalt(u['q'][None], np.zeros(3))[0].tolist(), normalna=kr.tolist())
def bdf(plik, C, h, ile=26, jedn=1e3):
    """same osie: węzły na środkach przekrojów, węzły ramy tam, gdzie osie się spotykają"""
    sr = [np.array([sum(a.z.get(k, (0, 0)))/2 for k in range(3)]) for a in C.prety]; W = {}; E = []; r16 = N.r16
    def w(p): return W.setdefault(tuple(np.round(p, 7)), len(W))
    for i, a in enumerate(C.prety):
        k = a.os; ps = []; konce = [a.od, a.do]
        for j, b in enumerate(C.prety):                                                  # oś dochodzi do osi sąsiada
            if i == j or b.os == k: continue
            if all((b.z[q][0]-1e-9 < sr[i][q] < b.z[q][1]+1e-9) if q != b.os else (b.od-1e-9 < sr[i][q] < b.do+1e-9) for q in a.inne) and b.z[k][1] > a.od-1e-9 and b.z[k][0] < a.do+1e-9:
                v = sr[j][k]; ps.append(v)
                if b.z[k][0] <= a.od+1e-9: konce[0] = v
                if b.z[k][1] >= a.do-1e-9: konce[1] = v
        ps = sorted(set(np.round([v for v in ps+konce if konce[0]-1e-9 <= v <= konce[1]+1e-9], 9))); s = [ps[0]]
        for x, y in zip(ps[:-1], ps[1:]): s += list(np.linspace(x, y, max(1, int(round((y-x)/h)))+1)[1:])
        P = np.repeat(sr[i][None], len(s), 0); P[:, k] = s; nr = [w(p) for p in P]; E += [(i, x, y) for x, y in zip(nr[:-1], nr[1:])]
    X = np.array(sorted(W, key=W.get)); X = C.ksztalt(X, np.zeros(3))*jedn; fx = [i for p, i in W.items() if C.zamocowanie is not None and C.zamocowanie(np.array([p]))[0]]; e, v, ro = C.mat
    L = ['SOL 103', 'CEND', 'TITLE = Stetoskop', 'ECHO = NONE', 'METHOD = 1', 'DISPLACEMENT(PRINT,PLOT) = ALL']+(['SPC = 1'] if fx else [])+['BEGIN BULK', 'PARAM,POST,-1', 'PARAM,GRDPNT,0', 'EIGRL,1,,,%d,0,,%s,MASS' % (ile, '' if fx else '-1.+5'), 'MAT1*   %16d%16s%16s%16s*' % (7, r16(e/jedn**2), '', r16(v)), '*       %16s' % r16(ro*1e-3/jedn**3)]
    for i, a in enumerate(C.prety):
        k1, k2 = a.inne; h1, h2 = [(a.z[k][1]-a.z[k][0])*jedn for k in (k1, k2)]; b, d = min(h1, h2), max(h1, h2); J = d*b**3*(1/3-.21*b/d*(1-(b/d)**4/12))     # płaszczyzna 1 leży wzdłuż osi k1
        if C.przekroj == 'PBAR': L.append('PBAR,%d,7,%s' % (i+1, ','.join('%.2f' % q for q in (h1*h2, h2*h1**3/12, h1*h2**3/12, J))))
        else: L += ['PBARL,%d,7,,BAR' % (i+1), ',%.4f,%.4f' % (h2, h1)]
    nr = lambda i: 1+2*i
    for i, x in enumerate(X): L += ['GRID*   %16d%16s%16s%16s*' % (nr(i), '', r16(x[0]), r16(x[1])), '*       %16s' % r16(x[2])]
    for k, (i, x, y) in enumerate(E): v = np.zeros(3); v[C.prety[i].inne[0]] = 1; L.append('CBAR,%d,%d,%d,%d,%.1f,%.1f,%.1f' % (k+1, i+1, nr(x), nr(y), *v))
    if fx: L.append('SPC1,1,123456,'+','.join(str(nr(q)) for q in fx))
    L.append('ENDDATA'); open(plik, 'w').write('\n'.join(L)+'\n'); return len(X), len(E)
MODELE = ['rama', 'stojak']
if __name__ == '__main__':
    import os, shutil, subprocess, tempfile
    for n in MODELE:
        C = CZESCI[n]; pl = f'dane/modele/{n}-bar.bdf'; ile = bdf(pl, C, C.hs)
        with tempfile.TemporaryDirectory() as d:
            shutil.copy(pl, f'{d}/m.bdf'); subprocess.run([os.path.abspath('narzedzia/solwery/bin/mystran'), 'm.bdf'], cwd=d, capture_output=True); ok = os.path.exists(f'{d}/m.OP2') and os.path.getsize(f'{d}/m.OP2') > 5000
            if ok: shutil.copy(f'{d}/m.OP2', f'dane/modele/{n}-bar.op2')
            else: print(open(f'{d}/m.F06', errors='replace').read()[-1500:])
        m = siatka(C, linie(C, C.h)); print(n, ile, ok, len(m.E), np.round(tony(C, m, 12), 1).tolist())
