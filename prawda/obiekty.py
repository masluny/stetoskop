"""Trzy obiekty jako bryły 3D (siatki hex20). Geometria z ../silnik/parametry.js, reszta niezależna od modelu powłokowego."""
import json, os, re
import numpy as np
from bryla import *

def czytaj_parametry(plik):
    """plik .js z jednym obiektem: klucze bez cudzysłowów i końcowe przecinki zamieniamy na zwykły JSON"""
    with open(plik, encoding='utf8') as f: t = re.search(r'=\s*(\{.*\});\s*\nif', f.read(), re.S).group(1)
    t = re.sub(r'([{,]\s*)(\w+)\s*:', r'\1"\2":', t.replace("'", '"'))
    return json.loads(re.sub(r',(\s*[}\]])', r'\1', t))
P = czytaj_parametry(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'silnik', 'parametry.js'))

def lin(a, b, n): return np.linspace(a, b, n+1)
def przez(a, b, x0, h, w, q=1.6):
    """linie siatki na [a,b] przechodzące przez x0, zagęszczone do rozmiaru w przy x0, najwyżej h dalej"""
    def side(L):
        r = [0.]; s = w
        while r[-1] < L: r.append(r[-1]+s); s = min(s*q, h)
        r = np.array(r)*L/r[-1]; return r
    left = x0-side(x0-a)[::-1] if x0-a > 1e-9 else np.array([x0]); right = x0+side(b-x0) if b-x0 > 1e-9 else np.array([x0])
    return np.concatenate([left, right[1:]])

# ───────────── łopatka: współrzędne (xi∈[-1,1] cięciwa, s∈[0,1] rozpiętość, zeta∈[-1,1] grubość) ─────────────
def lopatka_map(q, wgiecie=0., s0=.75, ubytek=None):
    p = P['lopatka']; xi, s, ze = q.T
    c = p['c0']+(p['c1']-p['c0'])*s; tm = p['t0']+(p['t1']-p['t0'])*s
    t = tm*(p['krawedz']+(1-p['krawedz'])*(1-xi**2))
    zd = 0.
    if ubytek is not None: r = ubytek(xi, s); zd = -(1-r)*t/2; t = t*r          # ubytek z jednej strony: oś przekroju się przesuwa
    b = np.radians(p['skret0']+(p['skret1']-p['skret0'])*s); h = (p['strzalka0']+(p['strzalka1']-p['strzalka0'])*s)*c
    u, w = xi*c/2, h*(1-xi**2)
    a = np.arctan2(-2*h*xi*2/c, 1.)                       # kąt stycznej w przekroju
    u = u-np.sin(a)*(ze*t/2+zd); w = w+np.cos(a)*(ze*t/2+zd)
    d = np.maximum(0, s-s0)*p['H']; w = w+d*np.tan(np.radians(wgiecie))      # zagięcie końcówki o kąt
    return np.stack([u*np.cos(b)-w*np.sin(b), u*np.sin(b)+w*np.cos(b), s*p['H']], 1)
def lopatka(gx=None, gs=None, nz=1, **kw):
    gx = lin(-1, 1, 14) if gx is None else gx; gs = lin(0, 1, 28) if gs is None else gs
    m0, ijk = block(gx, gs, lin(-1, 1, nz)); m = Mesh(lopatka_map(m0.X, **kw), m0.E); m.Q = m0.X
    sr = lambda L: m.Q[m.E[L[:, 0:1], FACES[L[:, 1]][:, :4]]].mean(1)
    m.fq, m.bq = sr(m.pair), sr(m.bnd); return m
def lopatka_KM(m, cracked=None, zamek=1., luz=None):
    p = P['lopatka']; K, M, E = assemble(m, [(p['E'], p['nu'], p['rho'])], cracked)
    root = m.bq[:, 1] < 1e-9; k = p['zamek']*zamek
    if luz is None: K = K+foundation(m, E, root, (k, k, k), n=M.shape[0]//3)
    else:
        for i in np.nonzero(root)[0]:
            kk = k*luz(m.bq[i, 0]); sel = np.zeros(len(root), bool); sel[i] = True; K = K+foundation(m, E, sel, (kk, kk, kk), n=M.shape[0]//3)
    return K, M, E

# ───────────── tarcza: przekrój (r,z) obrócony; element (i,j,k): i kąt, j promień, k wysokość ─────────────
def tarcza(gth=None, gr_ring=None, otwory=True, nth=60, pit=None, faza=0.):
    p = P['tarcza']; g, gk = p['g'], p['gk']; ri, ro = p['Rk']-gk/2, p['Rk']+gk/2
    zt = p['H']                                            # oś płaszczyzny mocowania
    gr = np.concatenate([[p['R0'], .045, p['Rs']-.0063+.0, p['Rs']+.0063, ri, ro], lin(ro, p['R1'], 4)[1:] if gr_ring is None else gr_ring])
    gr = np.unique(np.round(gr, 9)); gz = np.array([-g/2, 0, g/2, (g/2+zt-gk/2)/2, zt-gk/2, zt+gk/2])
    gth = lin(0, 2*np.pi, nth) if gth is None else gth; nt = len(gth)-1
    jw = int(np.searchsorted(gr, ri+1e-9)-1); rc = (gr[1:]+gr[:-1])/2; tc = (gth[1:]+gth[:-1])/2
    def keep(i, j, k):
        if k <= 1: ok = rc[j] > ri                          # pierścień cierny
        elif k <= 3: ok = ri < rc[j] < ro                   # ścianka dzwonu
        else: ok = rc[j] < ro                               # płaszczyzna mocowania
        if ok and otwory and k == 4 and abs(rc[j]-p['Rs']) < .0062:
            a = (tc[i]-faza) % (2*np.pi/p['ns']); a = min(a, 2*np.pi/p['ns']-a); ok = a*p['Rs'] > p['rs']*.95
        return ok
    m, ijk = block(gth, gr, gz, keep=keep)
    # sklejenie θ=0 z θ=2π
    a = np.nonzero(np.abs(m.X[:, 0]-gth[-1]) < 1e-9)[0]; b = np.nonzero(np.abs(m.X[:, 0]-gth[0]) < 1e-9)[0]
    key = lambda i: tuple(np.round(m.X[i, 1:], 8)); d = {key(i): i for i in b}; mp = np.arange(len(m.X)); mp[a] = [d.get(key(i), i) for i in a]     # przy otworze na szwie brakuje pary
    E = mp[m.E]; Q = m.X.copy(); th_e = Q[m.E, 0]
    X = np.stack([Q[:, 1]*np.cos(Q[:, 0]), Q[:, 1]*np.sin(Q[:, 0]), Q[:, 2]], 1)
    if pit is not None: X = pit(Q, X)
    m2 = Mesh(X, E); m2.Q = Q; m2.ijk = ijk
    # współrzędne (θ,r,z) środków ścian wewnętrznych
    fq = np.stack([np.arctan2(m2.fc[:, 1], m2.fc[:, 0]) % (2*np.pi), np.hypot(m2.fc[:, 0], m2.fc[:, 1]), m2.fc[:, 2]], 1); m2.fq = fq
    m2.fdir = np.minimum(m2.pair[:, 1]//2, 2); return m2
def tarcza_KM(m, cracked=None, eScale=None):
    p = P['tarcza']; return assemble(m, [(p['E'], p['nu'], p['rho'])], cracked, eScale=eScale)

# ───────────── most: x wzdłuż, y w poprzek (0..B), z w górę (0 = spód dźwigara) ─────────────
def most(gx=None, filary=True, spod=None, zc0=None, x0=None):
    p = P['most']; a, b, c = p['przesla']; w = p['wspornik']; L = a+b+c; x1, x2 = a, a+b; B, Bs = p['B'], p['Bs']; e = (B-Bs)/2
    if gx is None:
        gx = np.concatenate([lin(-w, 0, 3), lin(0, x1-p['filarT']/2, 13)[1:], [x1+p['filarT']/2], lin(x1+p['filarT']/2, x2-p['filarT']/2, 28)[1:], [x2+p['filarT']/2], lin(x2+p['filarT']/2, L, 13)[1:], lin(L, L+w, 3)[1:]])
    if x0 is not None and np.abs(gx-x0).min() > 1e-9:          # linia siatki przez pęknięcie: dosuwamy najbliższą swobodną
        fr = np.array([i for i in range(1, len(gx)-1) if min(abs(gx[i]-v) for v in (0, L, x1-p['filarT']/2, x1+p['filarT']/2, x2-p['filarT']/2, x2+p['filarT']/2)) > 1e-9])
        i = fr[np.argmin(np.abs(gx[fr]-x0))]; gx = gx.copy(); gx[i] = x0
    fb = (B-p['filarB'])/2; ym = B/2
    gy = np.array([0, e, e+p['ts'], fb, ym-p['tm']/2, ym+p['tm']/2, B-fb, B-e-p['ts'], B-e, B])
    zz = [0, p['td'], (p['td']+p['h']-p['tg'])/2, p['h']-p['tg'], p['h']]
    if zc0 is not None and min(abs(v-zc0) for v in zz) > 1e-3:
        if zc0 < p['td']: zz.insert(1, zc0)
        elif zc0 < p['h']-p['tg']: zz = [0, p['td'], zc0, (zc0+p['h']-p['tg'])/2, p['h']-p['tg'], p['h']] if zc0 < .53 else [0, p['td'], (p['td']+zc0)/2, zc0, p['h']-p['tg'], p['h']]
    gz = np.concatenate([lin(-p['filarH'], 0, 4)[:-1], zz])
    xc, yc, zc = (gx[1:]+gx[:-1])/2, (gy[1:]+gy[:-1])/2, (gz[1:]+gz[:-1])/2
    def keep(i, j, k):
        x, y, z = xc[i], yc[j], zc[k]; onp = min(abs(x-x1), abs(x-x2)) < p['filarT']/2
        if z < 0: return filary and onp and fb < y < B-fb
        if z > p['h']-p['tg']: return True
        if not (e < y < B-e): return False
        if z < p['td']: return True
        web = y < e+p['ts'] or y > B-e-p['ts'] or abs(y-ym) < p['tm']/2
        return web or onp or x < 0 or x > L                   # poprzecznice nad filarami i na przyczółkach
    m, ijk = block(gx, gy, gz, keep=keep); m.Q = m.X.copy()
    if spod is not None: m.X = spod(m.X.copy())
    m.fq = m.fc; return m
def most_KM(m, cracked=None, filar=(1., 1.), przyczolek=(1., 1.), eScale=None):
    p = P['most']; a, b, c = p['przesla']; L = a+b+c
    K, M, E = assemble(m, [(p['E'], p['nu'], p['rho'])], cracked, eScale=eScale); n = M.shape[0]//3
    bot = m.bc[:, 2] < -p['filarH']+1e-6
    for x0, s in ((a, filar[0]), (a+b, filar[1])): K = K+foundation(m, E, bot & (np.abs(m.bc[:, 0]-x0) < 1), np.array(p['kFilar'])*s, n=n)
    und = np.abs(m.bc[:, 2]) < 1e-6
    for sel, s in ((m.bc[:, 0] < 0, przyczolek[0]), (m.bc[:, 0] > L, przyczolek[1])): K = K+foundation(m, E, und & sel, np.array(p['kPrzyczolek'])*s, n=n)
    top = np.abs(m.bc[:, 2]-p['h']) < 1e-6                    # nawierzchnia jako masa
    F = foundation(m, E, top, (p['asfalt'],)*3, n=n); return K, M+F, E
