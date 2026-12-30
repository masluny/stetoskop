"""Generator prawdy: losowe uszkodzenia policzone jako bryły 3D z rzeczywistą szczeliną / ubytkiem / luzem.
   python generuj.py lopatka kalibracja 1000 60     (obiekt, zestaw, ziarno, liczba przypadków)"""
import os, sys, json, time
for v in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'): os.environ[v] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from concurrent.futures import ProcessPoolExecutor
from obiekty import *
lu = lambda r, a, b: float(np.exp(r.uniform(np.log(a), np.log(b))))
NM = dict(lopatka=30, tarcza=34, most=26)
# punkty odniesienia (kształty modów, magnesy, ciężarówki, czujniki) w współrzędnych obiektu
PKT = dict(lopatka=[(x, s) for s in (.25, .5, .75, 1.) for x in (-1., 0., 1.)], tarcza=[(2*np.pi*i/24, P['tarcza']['R1']) for i in range(24)],
           most=[(x, y) for x in (-1, 3.5, 7, 10.5, 14, 18, 21.5, 25, 29, 33, 36.5, 40, 44, 47.5, 51, 54.5, 59) for y in (0., P['most']['B'])])

def losuj(ob, r):
    if ob == 'lopatka':
        typ = r.choice(['pekniecie', 'ubytek', 'luz', 'wygiecie'], p=[.4, .2, .2, .2])
        if typ == 'pekniecie': return dict(typ=typ, s=float(r.uniform(.06, .92)), brzeg=int(r.choice([-1, 1])), a=lu(r, .0015, .016))
        if typ == 'ubytek': return dict(typ=typ, xi=float(r.uniform(-.8, .8)), s=float(r.uniform(.1, .92)), R=float(r.uniform(.009, .022)), d=lu(r, .05, .5))
        if typ == 'luz': return dict(typ=typ, q=lu(r, .05, .7), strona=int(r.choice([-1, 0, 1])))
        return dict(typ=typ, s=float(r.uniform(.5, .9)), kat=float(r.choice([-1, 1])*lu(r, .8, 14)))
    if ob == 'tarcza':
        typ = r.choice(['pekniecie', 'ubytek', 'zwichrowanie'], p=[.5, .3, .2]); th = float(r.uniform(0, 2*np.pi))
        if typ == 'pekniecie': return dict(typ=typ, th=th, a=lu(r, .003, .028))
        if typ == 'ubytek': return dict(typ=typ, th=th, r=float(r.uniform(.095, .132)), R=float(r.uniform(.012, .028)), d=lu(r, .04, .4))
        return dict(typ=typ, th=th, n=int(r.choice([0, 2, 3])), A=lu(r, .00005, .001))
    typ = r.choice(['pekniecie', 'ubytek', 'luz'], p=[.55, .2, .25])
    if typ == 'pekniecie':
        while True:
            x = float(r.uniform(.6, 57.4))
            if min(abs(x-14), abs(x-44)) > .55: break
        return dict(typ=typ, x=x, strona=int(r.choice([-1, 0, 1], p=[.25, .5, .25])), a=lu(r, .08, .65))
    if typ == 'ubytek': return dict(typ=typ, x=float(r.uniform(3, 55)), L=float(r.uniform(3, 9)), strona=int(r.choice([-1, 0, 1])), d=lu(r, .1, .6))
    return dict(typ=typ, filar=int(r.choice([0, 1])), q=lu(r, .08, .85))

def punkty(m, E, V, ob):
    """przemieszczenia modów w punktach odniesienia: (mody, punkty, 3)"""
    Q = m.Q; out = []; wolne = np.ones(len(Q), bool); wolne[m.E] = False       # węzły nieużywane (zszyty obwód tarczy)
    for p in PKT[ob]:
        if ob == 'lopatka': d = (Q[:, 0]-p[0])**2+(Q[:, 1]-p[1])**2*4+.01*(Q[:, 2])**2
        elif ob == 'tarcza': a = np.abs((Q[:, 0]-p[0]+np.pi) % (2*np.pi)-np.pi); d = (a*.14)**2+(Q[:, 1]-p[1])**2+.01*(Q[:, 2]-P['tarcza']['g']/2)**2
        else: d = (Q[:, 0]-p[0])**2+(Q[:, 1]-p[1])**2+(Q[:, 2]-P['most']['h'])**2
        d[wolne] = np.inf; g = int(np.argmin(d)); e, l = np.argwhere(m.E == g)[0]; n = E[e, l]; out.append(V[[3*n, 3*n+1, 3*n+2]])
    return np.array(out).transpose(2, 0, 1)

def zbuduj(ob, u, imp):
    """zwraca (KM zdrowy, KM uszkodzony, siatki)"""
    if ob == 'lopatka':
        p = P[ob]; kw = {}; gx = gs = None; ck = None
        if u['typ'] == 'pekniecie':
            c = p['c0']+(p['c1']-p['c0'])*u['s']; tip = u['brzeg']*(1-2*u['a']/c)
            gx = przez(-1, 1, tip, .16, max(2*u['a']/c/4, .012)); gs = przez(0, 1, u['s'], .045, max(u['a']/.18/4, .003))
        m = lopatka(gx, gs); A = lopatka_KM(m); m2 = m
        if u['typ'] == 'pekniecie': ck = (np.abs(m.fq[:, 1]-u['s']) < 1e-9) & (m.fq[:, 0]*u['brzeg'] > 1-2*u['a']/c+1e-9); assert ck.sum(); B = lopatka_KM(m, ck)
        if u['typ'] == 'ubytek':
            def f(xi, s): c = p['c0']+(p['c1']-p['c0'])*s; r2 = (((xi-u['xi'])*c/2)**2+((s-u['s'])*p['H'])**2)/u['R']**2; return 1-u['d']*np.where(r2 < 1, (1-np.minimum(r2, 1))**2, 0)
            m2 = lopatka(gx, gs, ubytek=f); B = lopatka_KM(m2)
        if u['typ'] == 'luz': B = lopatka_KM(m, luz=lambda x: 1-u['q'] if u['strona'] == 0 or x*u['strona'] > 0 else 1.)
        if u['typ'] == 'wygiecie': m2 = lopatka(gx, gs, wgiecie=u['kat'], s0=u['s']); B = lopatka_KM(m2)
        return A, B, m, m2
    if ob == 'tarcza':
        p = P[ob]; ro = p['Rk']+p['gk']/2; gth = gr = None; ck = None
        # niedoskonałość odlewu: gładki losowy rozkład modułu po obwodzie
        esc = lambda m: 1+sum(a*np.cos(k*np.arctan2(c[:, 1], c[:, 0])+f) for (k, a, f) in imp for c in [m.X[m.E].mean(1)])
        if u['typ'] == 'pekniecie': r = p['R1']-u['a']; gr = przez(ro, p['R1'], r, .016, max(u['a']/4, .0012))[1:]; gth = przez(0, 2*np.pi, 2*np.pi*.5, 2*np.pi/52, max(u['a']/4, .0015)/.12)+u['th']-np.pi
        m = tarcza(gth=gth, gr_ring=gr, nth=60); A = tarcza_KM(m, eScale=esc(m)); m2 = m
        if u['typ'] == 'pekniecie': d = np.abs((m.fq[:, 0]-u['th']+np.pi) % (2*np.pi)-np.pi); ck = (d < 1e-6) & (m.fq[:, 1] > r+1e-9) & (m.fdir == 0); assert ck.sum(); B = tarcza_KM(m, ck, esc(m))
        else:
            def f(Q, X):
                X = X.copy(); top = Q[:, 2] < p['g']/2+1e-9; ring = top & (Q[:, 1] > ro-1e-9)
                if u['typ'] == 'ubytek':
                    cx, cy = u['r']*np.cos(u['th']), u['r']*np.sin(u['th']); r2 = ((X[:, 0]-cx)**2+(X[:, 1]-cy)**2)/u['R']**2; w = np.where(r2 < 1, (1-np.minimum(r2, 1))**2, 0); X[ring, 2] += (u['d']*p['g']*w*(1-(Q[:, 2]+p['g']/2)/p['g']))[ring]   # od spodu
                else: X[ring, 2] += (u['A']*np.cos(u['n']*(Q[:, 0]-u['th']))*(Q[:, 1]-ro)/(p['R1']-ro))[ring]
                return X
            m2 = tarcza(gth=gth, gr_ring=gr, nth=60, pit=f); B = tarcza_KM(m2, eScale=esc(m))
        return A, B, m, m2
    p = P[ob]; ck = None
    if u['typ'] == 'pekniecie':
        d = u['a']*p['h']; m = most(x0=u['x'], zc0=d); A = most_KM(m)
        ck = (np.abs(m.fc[:, 0]-u['x']) < 1e-6) & (m.pair[:, 1]//2 == 0) & (m.fc[:, 2] > 0) & (m.fc[:, 2] < d) & (True if not u['strona'] else (m.fc[:, 1]-p['B']/2)*u['strona'] > -1e-6); assert ck.sum()
        return A, most_KM(m, ck), m, m
    m = most(); A = most_KM(m); m2 = m
    if u['typ'] == 'luz': q = [1., 1.]; q[u['filar']] = 1-u['q']; B = most_KM(m, filar=q)
    else:
        e = (p['B']-p['Bs'])/2
        def f(X):
            X = X.copy(); y0 = e if u['strona'] <= 0 else p['B']/2; y1 = p['B']-e if u['strona'] >= 0 else p['B']/2
            w = np.clip((u['L']/2-np.abs(X[:, 0]-u['x']))/.8+.5, 0, 1)*((X[:, 1] > y0-1e-6) & (X[:, 1] < y1+1e-6)) * ((np.abs(X[:, 0]-14) > .4) & (np.abs(X[:, 0]-44) > .4))
            z = X[:, 2]; low = (z > -1e-9) & (z < p['td']-1e-9); X[low, 2] = (z+u['d']*p['td']*w*(1-z/p['td']))[low]; return X
        m2 = most(spod=f); B = most_KM(m2)
    return A, B, m, m2

FS = dict(lopatka=100, tarcza=300, most=1)
NOM = {k: dict(v) for k, v in P.items()}
def przypadek(a):
    ob, ziarno, zest = a; r = np.random.default_rng(ziarno); u = losuj(ob, r); P[ob].update(NOM[ob]); odch = None
    if zest == 'male': u = dict(typ='pekniecie', s=float(r.uniform(.06, .92)), brzeg=int(r.choice([-1, 1])), a=lu(r, .00025, .002))
    if zest == 'odmienna':       # prawdziwa łopatka różni się od rysunku, o czym model nie wie
        odch = dict(t0=1+.04*r.uniform(-1, 1), t1=1+.05*r.uniform(-1, 1), c0=1+.01*r.uniform(-1, 1), c1=1+.015*r.uniform(-1, 1), E=1+.02*r.uniform(-1, 1), krawedz=1+.08*r.uniform(-1, 1), strzalka0=1+.06*r.uniform(-1, 1), strzalka1=1+.1*r.uniform(-1, 1))
        for k, v in odch.items(): P[ob][k] = NOM[ob][k]*v
        P[ob]['skret1'] = NOM[ob]['skret1']+2*float(r.uniform(-1, 1))
    imp = [(k, float(r.normal(0, .0022)), float(r.uniform(0, 2*np.pi))) for k in range(1, 13)] if ob == 'tarcza' else None
    t = time.time()
    try: A, B, m, m2 = zbuduj(ob, u, imp)
    except AssertionError as e: return None
    sk = 6 if ob == 'tarcza' else 0; out = dict(u=u, ziarno=ziarno)
    for n, (K, M, E), mm in (('zdrowy', A, m), ('chory', B, m2)):
        f, V = modes(K, M, NM[ob]+sk, fs=FS[ob], vec=True); ph = punkty(mm, E, V[:, sk:], ob)
        if ob == 'most': ph = ph[:, :, 2:]
        elif ob == 'tarcza': ph = ph
        s = np.abs(ph).max((1, 2)); out[n] = dict(f=[round(float(x), 6 if ob != 'most' else 8) for x in f[sk:]], s=[float(f'{x:.5g}') for x in s], w=np.round(ph/s[:, None, None]*3e4).astype(int).ravel().tolist())
    out['czas'] = round(time.time()-t, 1); return out

if __name__ == '__main__':
    ob, zest, z0, n = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); np_ = int(sys.argv[5]) if len(sys.argv) > 5 else 4; t = time.time()
    with ProcessPoolExecutor(np_) as ex: W = [w for w in ex.map(przypadek, [(ob, z0+i, zest) for i in range(n)]) if w]
    d = dict(obiekt=ob, zestaw=zest, punkty=PKT[ob], skl=1 if ob == 'most' else 3, przypadki=W)
    json.dump(d, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dane', f'{ob}-{zest}.json'), 'w'), separators=(',', ':'))
    print(ob, zest, len(W), 'z', n, round(time.time()-t), 's; średnio', round(np.mean([w['czas'] for w in W]), 1), 's na przypadek')
