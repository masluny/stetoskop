"""Części z blachy do sprawdzenia importu powłok. Prawdę liczą bryły (hex20, jedna warstwa w grubości, prawdziwa szczelina na wylot),
a Stetoskop dostaje model powłokowy z Nastrana: inne elementy, inna siatka, powierzchnia środkowa zamiast blachy z grubością.

Każda część to arkusze w układzie odniesienia i odwzorowanie na kształt. Arkusz: oś grubości, od–do w tej osi, zakresy w dwóch pozostałych, okna.
"""
import numpy as np
from bryla import FACES, gauss, shape
import nowe as N
from nowe import STAL, ALU, gladko, linie, siatka, tony, zlep
TYTAN = (1.14e11, .32, 4430.)
class Ark:
    def __init__(s, os, od, do, **z): s.os, s.od, s.do = os, od, do; s.okna = z.pop('okna', []); s.z = {'xyz'.index(k): v for k, v in z.items()}; s.inne = [a for a in range(3) if a != os]
    def w(s, Q, e=1e-9):
        m = (Q[:, s.os] > s.od-e) & (Q[:, s.os] < s.do+e)
        for a in s.inne: m &= (Q[:, a] > s.z[a][0]-e) & (Q[:, a] < s.z[a][1]+e)
        for o in s.okna: m &= ~np.logical_and.reduce([(Q[:, 'xyz'.index(k)] > v[0]) & (Q[:, 'xyz'.index(k)] < v[1]) for k, v in o.items()])
        return m
class Blacha:
    zamocowanie = None; fs = 60.; hs = .012                                              # hs: rozmiar elementu powłoki dla Nastrana
    @classmethod
    def maska(C, x, y, z): Q = np.stack([x, y, z], 1); return np.logical_or.reduce([a.w(Q) for a in C.arkusze])
    @classmethod
    def przygotuj(C):
        C.linie = [sorted({0.}|{float(v) for a in C.arkusze for v in ((a.od, a.do) if a.os == k else a.z[k])}|{float(v) for a in C.arkusze for o in a.okna for v in o.get('xyz'[k], ())}) for k in range(3)]
class Panel(Blacha):                      # kalibracja: lekko wygięty panel z jednym żebrem, swobodny
    mat = ALU; h = .024; t = .002
    arkusze = [Ark(2, 0, .002, x=(0, .4), y=(0, .3)), Ark(1, .11, .1125, x=(0, .4), z=(0, .027))]
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; R = .7; a = y*(1+.3*o[0])/R; r = R+z*(1+o[1]); return np.stack([x*(1+.3*o[2]), r*np.sin(a), r*np.cos(a)-R], 1)
class Ceownik(Blacha):                    # kalibracja: ceownik z oknem w środniku, przykręcony jednym końcem
    mat = STAL; h = .018; fs = 120.; hs = .009
    arkusze = [Ark(2, 0, .003, x=(0, .26), y=(0, .1), okna=[dict(x=(.09, .15), y=(.03, .065))]), Ark(1, 0, .003, x=(0, .26), z=(0, .04)), Ark(1, .097, .1, x=(0, .26), z=(0, .032))]
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; return np.stack([x*(1+.3*o[0]), (y-.05)*(1+.3*o[1])*(1-.25*x/.26), z*(1+o[2])], 1)
    @staticmethod
    def zamocowanie(Q): return Q[:, 0] < 1e-9
class Kadlub(Blacha):                     # test: fragment kadłuba z dwiema podłużnicami i oknem, swobodny
    mat = ALU; h = .024
    arkusze = [Ark(2, 0, .0016, x=(0, .45), y=(0, .36), okna=[dict(x=(.16, .27), y=(.13, .22))]), Ark(1, .07, .0718, x=(0, .45), z=(0, .022)), Ark(1, .27, .2718, x=(0, .45), z=(0, .022))]
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; R = .5; a = y*(1+.3*o[0])/R; r = R-z*(1+o[1]); return np.stack([x*(1+.3*o[2]), r*np.sin(a), r*np.cos(a)-R], 1)
class Skrzynka(Blacha):                   # test: zwężający się dźwigar skrzynkowy z wycięciem, swobodny
    mat = STAL; h = .018; fs = 150.; hs = .009
    arkusze = [Ark(2, 0, .002, x=(0, .36), y=(0, .07)), Ark(2, .043, .045, x=(0, .36), y=(0, .07), okna=[dict(x=(.06, .13), y=(.02, .05))]), Ark(1, 0, .002, x=(0, .36), z=(0, .045)), Ark(1, .068, .07, x=(0, .36), z=(0, .045))]
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; return np.stack([x*(1+.3*o[0]), (y-.035)*(1+.3*o[1])*(1-.3*x/.36), z*(1+.3*o[2])*(1-.15*x/.36)], 1)
class Wirnik(Blacha):                     # test: skręcona łopata wentylatora o zmiennej grubości, utwierdzona u nasady
    mat = TYTAN; h = .014; fs = 60.; hs = .009
    arkusze = [Ark(2, 0, 1, x=(0, .28), y=(0, 1))]
    @staticmethod
    def ksztalt(Q, o):
        x, y, z = Q.T; c = (.11-.035*x/.28)*(1+.3*o[0]); t = (.0065-.0038*gladko(x, 0, .28))*(1+o[1]); k = .75*x/.28; u = (y-.42)*c; v = (z-.5)*t+.1*c*(1-4*(y-.5)**2)
        return np.stack([x*(1+.3*o[2]), u*np.cos(k)-v*np.sin(k), u*np.sin(k)+v*np.cos(k)], 1)
    @staticmethod
    def zamocowanie(Q): return Q[:, 0] < 1e-9
class Plaskownik(Blacha):                 # próba w domu: zwykły płaskownik 300 × 30 × 5 mm ze stali
    mat = (2.06e11, .29, 7850.); h = .010; fs = 200.
    arkusze = [Ark(2, 0, .005, x=(0, .3), y=(0, .03))]
    @staticmethod
    def ksztalt(Q, o): return Q*(1+np.array([.1, .3, 1.])*o)
CZESCI = {'plaskownik': Plaskownik, 'panel': Panel, 'ceownik': Ceownik, 'kadlub': Kadlub, 'skrzynka': Skrzynka, 'wirnik': Wirnik}
for _C in CZESCI.values(): _C.przygotuj()

def bok(C): return np.sqrt(sum(np.prod([(a.z[k][1]-a.z[k][0])*N.dlugosci(C, k) for k in a.inne]) for a in C.arkusze))     # bok kwadratu o polu wszystkich arkuszy
def SKALA(C, typ): return (.012*bok(C), .12*bok(C)) if typ == 'pekniecie' else (.018*bok(C), .1*bok(C))                   # połowa długości szczeliny, połowa boku ubytku

# ───────── model powłokowy ─────────
def powloki(C, h, o=np.zeros(3)):
    """powierzchnie środkowe arkuszy → (X, czworokąty, grubość na element, współrzędne odniesienia węzłów)"""
    sr = [(a.od+a.do)/2 for a in C.arkusze]; P = [[], [], []]                             # wspólne linie: brzegi arkuszy, okna i styki
    zak = []
    for a, s in zip(C.arkusze, sr):
        z = {}
        for k in a.inne:
            lo, hi = a.z[k]
            for b, s2 in zip(C.arkusze, sr):                                             # arkusz dochodzi do powierzchni środkowej sąsiada, nie do jego lica
                if b.os == k and b.od-1e-9 <= lo <= b.do+1e-9 and lo in (b.od, b.do): lo = s2
                if b.os == k and b.od-1e-9 <= hi <= b.do+1e-9 and hi in (b.od, b.do): hi = s2
            z[k] = (lo, hi); P[k] += [lo, hi]
        for w in a.okna:
            for k, v in w.items(): P['xyz'.index(k)] += list(v)
        P[a.os].append(s); zak.append(z)
    G = []
    for k in range(3):
        p = np.unique(np.round(P[k], 9)); m = N.dlugosci(C, k); g = [p[0]] if len(p) else []
        for a, b in zip(p[:-1], p[1:]): g += list(np.linspace(a, b, max(1, int(round((b-a)*m/h)))+1)[1:])
        G.append(np.array(g))
    Q, E, T, ile = [], [], [], 0
    for a, s, z in zip(C.arkusze, sr, zak):
        u, v = a.inne; gu, gv = [G[k][(G[k] > z[k][0]-1e-9) & (G[k] < z[k][1]+1e-9)] for k in (u, v)]; U, V = np.meshgrid(gu, gv, indexing='ij'); q = np.zeros((U.size, 3)); q[:, u], q[:, v], q[:, a.os] = U.ravel(), V.ravel(), s
        i = np.arange(U.size).reshape(U.shape); e = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); c = q[e].mean(1); m = np.ones(len(e), bool)
        for w in a.okna: m &= ~np.logical_and.reduce([(c[:, 'xyz'.index(k)] > x[0]) & (c[:, 'xyz'.index(k)] < x[1]) for k, x in w.items()])
        e, c = e[m], c[m]; d = np.zeros(3); d[a.os] = (a.do-a.od)/2; T.append(np.linalg.norm(C.ksztalt(c+d, o)-C.ksztalt(c-d, o), axis=1)); Q.append(q); E.append(e+ile); ile += len(q)
    Q = np.concatenate(Q); E = np.concatenate(E); X, E, i = zlep(C.ksztalt(Q, o), E); uz, E2 = np.unique(E, return_inverse=True)
    return X[uz], E2.reshape(-1, 4), np.concatenate(T), Q[i][uz]
def bdf(plik, C, h, typ='quad', ile=26, jedn=1e3):
    """typ: quad (CQUAD4) | tri (CTRIA3). Milimetry, tony, MPa"""
    X, E, T, Q = powloki(C, h); X = X*jedn; T = T*jedn; e, v, r = C.mat; fx = np.nonzero(C.zamocowanie(Q))[0] if C.zamocowanie else []; nr = lambda i: 11+2*np.asarray(i); r16 = N.r16
    L = ['SOL 103', 'CEND', 'TITLE = Stetoskop', 'ECHO = NONE', 'METHOD = 1', 'DISPLACEMENT(PRINT,PLOT) = ALL']+(['SPC = 1'] if len(fx) else [])+['BEGIN BULK', 'PARAM,POST,-1', 'PARAM,GRDPNT,0', 'EIGRL,1,,,%d,0,,%s,MASS' % (ile, '' if len(fx) else '-1.+5')]
    L += ['MAT1*   %16d%16s%16s%16s*' % (7, r16(e/jedn**2), '', r16(v)), '*       %16s' % r16(r*1e-3/jedn**3)]
    gr = np.round(T, 2); ug = np.unique(gr); L += ['PSHELL,%d,7,%s,7' % (i+1, N.r16(t)[:8]) for i, t in enumerate(ug)]
    for i, x in enumerate(X): L += ['GRID*   %16d%16s%16s%16s*' % (nr(i), '', r16(x[0]), r16(x[1])), '*       %16s' % r16(x[2])]
    k = 0
    for w, g in zip(E, gr):
        p = np.searchsorted(ug, g)+1
        for q in ([w] if typ == 'quad' else [w[[0, 1, 2]], w[[0, 2, 3]]] if (w[0]+w[1]) % 2 else [w[[0, 1, 3]], w[[1, 2, 3]]]):
            k += 1; q = q[::-1] if k % 7 == 0 else q                                     # co siódmy element ma normalną w drugą stronę, jak w życiu
            L.append('%-8s%8d%8d' % ('CQUAD4' if len(q) == 4 else 'CTRIA3', k, p)+''.join('%8d' % z for z in nr(q)))
    for i in range(0, len(fx), 6): L.append('SPC1,1,123456,'+','.join(str(q) for q in nr(fx[i:i+6])))
    L.append('ENDDATA'); open(plik, 'w').write('\n'.join(L)+'\n'); return len(X), k

def inp(plik, C, h, typ='S8R', ile=26):
    """ten sam arkusz dla CalculiX-a: S8R z węzłami na środkach krawędzi, metry"""
    X, E, T, Q = powloki(C, h); kr = {}; X = list(X); E8 = []; Q = list(Q)
    for w in E:
        s = []
        for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
            k = (min(w[a], w[b]), max(w[a], w[b]))
            if k not in kr: kr[k] = len(X); q = (Q[k[0]]+Q[k[1]])/2; Q.append(q); X.append(C.ksztalt(q[None], np.zeros(3))[0])
            s.append(kr[k])
        E8.append(list(w)+s)
    e, v, r = C.mat; gr = np.round(T, 5); ug = np.unique(gr); L = ['*HEADING', 'Stetoskop', '*NODE, NSET=NALL']+['%d, %.10E, %.10E, %.10E' % (i+1, *x) for i, x in enumerate(X)]
    for k, t in enumerate(ug): L += ['*ELEMENT, TYPE=%s, ELSET=E%d' % (typ, k)]+[', '.join(str(z) for z in [i+1]+[q+1 for q in w]) for i, w in enumerate(E8) if gr[i] == t]
    L += ['*MATERIAL, NAME=M1', '*ELASTIC', '%.8E, %.6f' % (e, v), '*DENSITY', '%.8E' % r]
    for k, t in enumerate(ug): L += ['*SHELL SECTION, ELSET=E%d, MATERIAL=M1' % k, '%.6E' % t]
    if C.zamocowanie: L += ['*NSET, NSET=FIX']+['%d,' % (i+1) for i in np.nonzero(C.zamocowanie(np.array(Q)))[0]]+['*BOUNDARY', 'FIX, 1, 6']
    L += ['*STEP', '*FREQUENCY', '%d' % ile, '*NODE FILE', 'U', '*END STEP']; open(plik, 'w').write('\n'.join(L)+'\n'); return len(X), len(E8)

# ───────── uszkodzenia ─────────
def losuj(C, r, typ, skala):
    pola = np.array([np.prod([(a.z[k][1]-a.z[k][0])*N.dlugosci(C, k) for k in a.inne]) for a in C.arkusze])
    while True:
        a = C.arkusze[r.choice(len(C.arkusze), p=pola/pola.sum())]; q = np.zeros(3); dl = [N.dlugosci(C, k) for k in range(3)]
        for k in a.inne: q[k] = r.uniform(*a.z[k])
        q[a.os] = (a.od+a.do)/2; c = np.exp(r.uniform(*np.log(skala))); n = a.inne[r.integers(2)]; b = [k for k in a.inne if k != n][0]
        if not a.w(q[None])[0] or (C.zamocowanie is not None and C.zamocowanie((q-np.eye(3)[0]*.01)[None]*(np.array([1, 0, 0])))[0]): continue
        zap = min(q[n]-a.z[n][0], a.z[n][1]-q[n])*dl[n]
        if zap < .006: continue                                                          # szczelina nie biegnie tuż wzdłuż krawędzi
        if r.random() < .45:                                                             # prawie połowa pęknięć zaczyna się od krawędzi blachy albo okna
            kr = [v for v in a.z[b]]+[v for o in a.okna if all('xyz'.index(k) == b or v[0] < q['xyz'.index(k)] < v[1] for k, v in o.items()) for v in o['xyz'[b]]]; v = kr[np.argmin(np.abs(np.array(kr)-q[b]))]; s = 1 if q[b] > v else -1; q[b] = v+s*c/dl[b]*.999
        u = dict(typ=typ, a=a, n=n, b=b, q=q, c=c, dl=dl, ub=r.uniform(.3, .7), strona=int(r.integers(2)), w=r.uniform(.7, 1.4))
        if typ == 'ubytek':                                                              # blacha ubywa po stronie, do której nic nie jest przyspawane; inaczej ubytek odciąłby sąsiednią blachę
            zaj = [False, False]
            for z in C.arkusze:
                if z is a or z.os == a.os: continue
                k = z.os; m = [i for i in a.inne if i != k][0]; ck, cm = [c*(u['w'] if i == n else 1)/dl[i] for i in (k, m)]
                if z.do < q[k]-ck or z.od > q[k]+ck or z.z[m][1] < q[m]-cm or z.z[m][0] > q[m]+cm: continue
                if z.z[a.os][1] > a.do+1e-9: zaj[0] = True                               # sąsiad po stronie „do”
                if z.z[a.os][0] < a.od-1e-9: zaj[1] = True
                if abs(z.z[a.os][0]-a.od) < 1e-9 and abs(z.z[a.os][1]-a.do) < 1e-9: zaj = [True, True]
            if all(zaj): continue
            if zaj[u['strona']]: u['strona'] = 1-u['strona']
        return u
def z_uszkodzeniem(C, u, o, h, E_, magnes=None):
    a, n, b, q, c, dl = u['a'], u['n'], u['b'], u['q'], u['c'], u['dl']; ob = lambda k, v: np.clip(v, *a.z[k]); wst = [[], [], []]; drob = [h, h, h]
    wst[b] = [ob(b, q[b]-c/dl[b]), ob(b, q[b]+c/dl[b])]; drob[b] = max(c/2.5, .003)
    if u['typ'] == 'pekniecie': wst[n] = [q[n]]; drob[n] = max(c/2.5, .003)
    else:
        wst[n] = [ob(n, q[n]-c*u['w']/dl[n]), ob(n, q[n]+c*u['w']/dl[n])]; drob[n] = max(c/2, .003); wst[a.os] = [a.od+(a.do-a.od)*(u['ub'] if u['strona'] else 1-u['ub'])]; drob[a.os] = 1.
    g = [np.asarray(l, float) for l in C.linie]
    for k in range(3):
        if k == a.os: continue
        for i, v in enumerate(wst[k]):
            j = np.argmin(abs(g[k]-v))
            if 1e-9 < abs(g[k][j]-v)*dl[k] < .3*c: wst[k][i] = g[k][j]
        wst[k] = sorted(set(np.round(wst[k], 9)))
    G = linie(C, h, wst, drob); lb, hb = min(wst[b]), max(wst[b]); wb = lambda v, x, y: (v > x-1e-9) & (v < y+1e-9)
    if hb-lb < 1e-6: return None
    if u['typ'] == 'pekniecie':
        m = siatka(C, G, o); p = m.pair; os = p[:, 1]//2; QF = m.QE[p[:, 0:1], FACES[p[:, 1]][:, :4]]; cq = QF.mean(1); s = (os == n) & (abs(cq[:, n]-wst[n][0]) < 1e-9) & wb(cq[:, a.os], a.od, a.do) & wb(cq[:, b], lb, hb) & a.w(cq)
        if s.sum() == 0: return None
        XF = m.X[m.E[p[s, 0:1], FACES[p[s, 1]][:, :4]]]; v = np.cross(XF[:, 2]-XF[:, 0], XF[:, 3]-XF[:, 1])/2; A = np.linalg.norm(v, axis=1); sr = (XF.mean(1)*A[:, None]).sum(0)/A.sum(); nn = v[0]/A[0]; d = np.zeros(3); d[a.os] = (a.do-a.od)/2; t = np.linalg.norm(C.ksztalt((q+d)[None], o)-C.ksztalt((q-d)[None], o))
        wol = lambda v: any(abs(v-x) < 1e-8 for x in [*a.z[b]]+[y for w in a.okna for y in w['xyz'[b]]]) and not any(z.os == b and (abs(v-z.od) < 1e-8 or abs(v-z.do) < 1e-8) for z in C.arkusze)
        if wol(lb) and wol(hb): return None                                              # przecięta na wskroś
        f0, f1 = N.oba(C, m, m, E_, magnes, s); return f0, f1, dict(A=float(A.sum()), dlugosc=float(A.sum()/t), brzeg=bool(wol(lb) or wol(hb)), srodek=sr.tolist(), normalna=(nn/np.linalg.norm(nn)).tolist())
    ln, hn = min(wst[n]), max(wst[n]); g0 = wst[a.os][0]
    lo, hi = (a.od, g0) if u['strona'] else (g0, a.do)
    def bez(x, y, z): V = (x, y, z); Q = np.stack([np.ravel(k) for k in V], 1); return (wb(V[a.os], lo, hi) & wb(V[b], lb, hb) & wb(V[n], ln, hn)) & a.w(Q).reshape(np.shape(x))
    m = siatka(C, G, o); m1 = siatka(C, G, o, bez); w = bez(*m.qc.T)
    if not w.any() or w.mean() > .2 or len(m1.E) == 0: return None
    P, W = gauss(2); D = shape(P)[1]; vv = sum(Wq*np.linalg.det(np.einsum('ai,eaj->eij', Dq, m.X[m.E[w]])) for Wq, Dq in zip(W, D)); sr = (m.X[m.E[w]].mean(1)*vv[:, None]).sum(0)/vv.sum(); d = np.zeros(3); d[a.os] = (a.do-a.od)/2; t = np.linalg.norm(C.ksztalt((q+d)[None], o)-C.ksztalt((q-d)[None], o))
    kt = np.full(len(m.E), -1); kt[~w] = np.arange((~w).sum()); f0, f1 = N.oba(C, m, m1, E_, magnes, ktore=kt)
    if f1 is None: return None
    return f0, f1, dict(V=float(vv.sum()), h=float(t), ubylo=float(u['ub']), srodek=sr.tolist())
MODELE = [('panel', 'quad', 1), ('ceownik', 'tri', .8), ('kadlub', 'quad', 1), ('skrzynka', 'quad', 1), ('wirnik', 'tri', .6)]
def policz(a, kat='dane/modele', bin_='narzedzia/solwery/bin'):
    import os, shutil, subprocess, tempfile
    n, t, k = a; C = CZESCI[n]; nm = f'{n}-{t}'; pl = f'{kat}/{nm}.bdf'; ile = bdf(pl, C, C.hs*k, t); b = os.path.abspath(bin_)
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(pl, f'{d}/m.bdf'); subprocess.run([b+'/mystran', 'm.bdf'], cwd=d, env=dict(os.environ, OMP_NUM_THREADS='2'), capture_output=True); jest = os.path.exists(f'{d}/m.OP2')
        if jest: shutil.copy(f'{d}/m.OP2', f'{kat}/{nm}.op2')
        else: print(open(f'{d}/m.F06', errors='replace').read()[-1500:])
    return nm, ile, jest
if __name__ == '__main__':
    import sys, time
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(policz, [m for m in MODELE if len(sys.argv) < 2 or m[0] in sys.argv[1:]]): print(*r)
