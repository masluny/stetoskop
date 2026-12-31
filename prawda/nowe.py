"""Nowe części do sprawdzenia importu: solver prawdy z pęknięciami i ubytkami, a osobno zapis zdrowego modelu
do plików Nastrana (BDF) i CalculiX-a (INP), które liczą obce solwery. Wymiary w metrach.

Każda część to siatka w układzie odniesienia (gx, gy, gz), maska elementów i odwzorowanie na kształt.
Model dla Stetoskopu ma inną, rzadszą siatkę i inne elementy; prawdziwa sztuka różni się od rysunku o 1–2%.
"""
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as sla
from bryla import Mesh, block, assemble, modes, shape, FACES, MIRROR
STAL = (2.05e11, .29, 7850.); ALU = (7.0e10, .33, 2700.); ZELIWO = (1.7e11, .275, 7100.)
L_ = np.linspace
def gladko(x, a, b): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# ───────── części: linie bazowe siatki (obowiązkowe), maska po środkach elementów, odwzorowanie, materiał, utwierdzenie ─────────
class Czesc:
    zamocowanie = None                    # funkcja (Q)->maska węzłów utwierdzonych (układ odniesienia)
    fs = 800.
class Wspornik(Czesc):                    # kalibracja: kątownik z żebrem, przykręcony podstawą na skraju
    mat = ALU; h = .006
    linie = [[0, .008, .034, .08], [0, .021, .029, .05], [0, .008, .036, .07]]
    @staticmethod
    def maska(x, y, z): return (z < .008) | (x < .008) | ((np.abs(y-.025) < .004) & (x < .034) & (z < .036))
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; return np.stack([x*(1+.4*o[0]), y*(1+o[1]), z*(1+.4*o[2])+.0*x], 1)
    @staticmethod
    def zamocowanie(Q): return (Q[:, 2] < 1e-9) & (Q[:, 0] > .0599)
    linie[0] = [0, .008, .034, .06, .08]
class Plyta(Czesc):                       # kalibracja: płyta z oknem poza środkiem, swobodna
    mat = STAL; h = .009
    linie = [[0, .03, .065, .12], [0, .022, .045, .08], [0, .005, .01]]
    @staticmethod
    def maska(x, y, z): return ~((x > .03) & (x < .065) & (y > .022) & (y < .045))
    @staticmethod
    def ksztalt(Q, o): x, y, z = Q.T; return np.stack([x*(1+.3*o[0]), y*(1+.3*o[1]), z*(1+o[2])*(1+.25*x/.12)], 1)
class Korbowod(Czesc):                    # test: dwa ucha o różnej wielkości i przewężony trzon, swobodny
    mat = STAL; h = .009; fs = 1500.
    linie = [[0, .014, .046, .06, .14, .15, .17, .18], [-1, -.5, 0, .5, 1], [-1, 0, 1]]
    @staticmethod
    def maska(x, y, z): return ~(((x > .014) & (x < .046) & (np.abs(y) < .5)) | ((x > .15) & (x < .17) & (np.abs(y) < .5)))
    @staticmethod
    def ksztalt(Q, o):
        x, y, z = Q.T; w = .031-.019*gladko(x, .035, .08)+.008*gladko(x, .12, .155); t = .012-.006*gladko(x, .045, .075)+.004*gladko(x, .125, .15)
        return np.stack([x*(1+.3*o[0]), y*w*(1+o[1])+.25*x*0+.05*np.maximum(0, x-.06)**2/.12, z*t*(1+o[2])], 1)
class Dzwignia(Czesc):                    # test: zakrzywiona dźwignia o zmiennym przekroju, utwierdzona w piaście
    mat = ZELIWO; h = .008
    linie = [[0, .03, .16], [-1, 0, 1], [-1, 0, 1]]
    @staticmethod
    def maska(x, y, z): return np.ones(len(x), bool)
    @staticmethod
    def ksztalt(Q, o):
        s, y, z = Q.T; w = (.022-.012*gladko(s, .01, .16))*(1+o[1]); t = (.014-.008*gladko(s, .02, .06))*(1+o[2]); R = .11; a = s*(1+.3*o[0])/R
        r = R+y*w; return np.stack([r*np.sin(a), R-r*np.cos(a), z*t+.012*gladko(s, .05, .13)], 1)
    @staticmethod
    def zamocowanie(Q): return Q[:, 0] < 1e-9
class Wal(Czesc):                         # test: drążony wał ze stopniem i jednostronnym występem, swobodny; (kąt, promień 0..2, x)
    mat = STAL; h = .012; fs = 1500.; obwod = True
    linie = [[0, 1.05, 2*np.pi], [0, 1, 2], [0, .05, .07, .09, .19]]
    @staticmethod
    def maska(th, r, x): return (r < 1) | ((x > .05) & (x < .09) & ((x < .07) | (th < 1.05)))
    @staticmethod
    def ksztalt(Q, o):
        th, r, x = Q.T; ri = .008; R1 = np.where(x < .0701, .018, .018-.004*gladko(x, .07, .1))*(1+o[1]); R = np.where(r <= 1, ri+(R1-ri)*r, R1+(r-1)*.016*(1+o[2]))
        return np.stack([x*(1+.3*o[0]), R*np.cos(th), R*np.sin(th)], 1)
def SKALA(C, typ): return (.0015, .0095) if typ == 'pekniecie' else (.0012, .006)      # zakres wielkości uszkodzeń [m]
CZESCI = {'wspornik': Wspornik, 'plyta': Plyta, 'korbowod': Korbowod, 'dzwignia': Dzwignia, 'wal': Wal}

# ───────── siatka ─────────
def dlugosci(C, os):
    """ile metrów ma jednostka układu odniesienia wzdłuż osi (do doboru gęstości)"""
    g = [np.asarray(l, float) for l in C.linie]; q = np.array([[a.mean() for a in g]]*2); q[0, os], q[1, os] = g[os][0], g[os][-1]
    if getattr(C, 'obwod', False) and os == 0: return .016
    n = 40; Q = np.repeat(q[:1], n, 0); Q[:, os] = L_(g[os][0], g[os][-1], n); X = C.ksztalt(Q, np.zeros(3)); return np.linalg.norm(np.diff(X, axis=0), axis=1).sum()/(g[os][-1]-g[os][0])
def linie(C, h, wst=((), (), ()), drobne=((), (), ())):
    """linie siatki: bazowe + wstawione, odcinki dzielone na kawałki ~h, a przy wstawkach na ~drobne"""
    G = []
    for os in range(3):
        m = dlugosci(C, os); p = np.unique(np.round(np.concatenate([C.linie[os], wst[os]]), 9)); w = np.asarray(wst[os], float); g = [p[0]]
        for a, b in zip(p[:-1], p[1:]):
            L = (b-a)*m; blisko = [abs(w-a).min() < 1e-8, abs(w-b).min() < 1e-8] if len(w) else [False, False]; d = drobne[os] if len(w) else h
            if not any(blisko) or L <= 1.3*d: k = max(1, int(round(L/h))) if not any(blisko) else 1; g += list(L_(a, b, k+1)[1:]); continue
            r = [0.]; s = d                                                           # odcinek zagęszczony przy wstawce
            half = L/2 if all(blisko) else L
            while r[-1] < half: r.append(r[-1]+s); s = min(s*1.8, h)
            r = np.array(r)*half/r[-1]
            if all(blisko): r = np.concatenate([r, L-r[::-1][1:]])
            elif blisko[1]: r = L-r[::-1]
            g += list(a+(b-a)*r[1:]/L)
        G.append(np.array(g))
    return G
def zlep(X, E, tol=1e-7):
    k = np.round(X/tol).astype(np.int64); _, i, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); return X[i], inv.reshape(-1)[E], i
def siatka(C, G, o=np.zeros(3), bez=None):
    c = [(g[1:]+g[:-1])/2 for g in G]; I, J, K = np.meshgrid(*[range(len(q)) for q in c], indexing='ij')
    M = C.maska(c[0][I.ravel()], c[1][J.ravel()], c[2][K.ravel()]).reshape(I.shape)
    if bez is not None: M &= ~bez(c[0][I], c[1][J], c[2][K])
    m, ijk = block(*G, keep=lambda i, j, k: M[i, j, k]); X = C.ksztalt(m.X, o); qc = np.stack([c[a][ijk[:, a]] for a in range(3)], 1)
    X2, E2, i = zlep(X, m.E); r = Mesh(X2, E2); r.Q = m.X[i]; r.qc = qc; r.ijk = ijk; r.QE = m.X[m.E]; z = (r.E != E2).any(1); r.QE[z] = r.QE[z][:, MIRROR]      # QE: współrzędne odniesienia węzłów w każdym elemencie (szew wału jest dwuznaczny)
    return r
def macierze(C, m, E_=1., cracked=None):
    e, v, r = C.mat; K, M, E = assemble(m, [(e*E_, v, r)], cracked, order=getattr(C, 'rzad', 2))
    if C.zamocowanie is not None:
        w = np.zeros(M.shape[0]//3, bool); w[E.ravel()] = C.zamocowanie(m.QE.reshape(-1, 3)); f = np.nonzero(~np.repeat(w, 3))[0]; return K[f][:, f], M[f][:, f]
    return K, M
def tony(C, m, k=14, **kw):
    K, M = macierze(C, m, **kw); s = 0 if C.zamocowanie is not None else 6; return modes(K.tocsc(), M.tocsc(), k+s, fs=C.fs, v0=np.random.default_rng(1).standard_normal(K.shape[0]))[s:]   # losowy start: jednorodny gubił skręcanie wału

# ───────── ciężarek przyklejony do powierzchni ─────────
def zaczep(C, m, p, kg, blad=None):
    """ciężarek jako walec o promieniu równym wysokości, przyklejony całym denkiem wokół punktu p [m, wymiary z rysunku],
    przesuniętego o blad (dwie składowe wzdłuż powierzchni). Zwraca [(element, wagi 20 węzłów)]: przemieszczenie ciężarka to średnia z siedmiu punktów denka"""
    XN = C.ksztalt(m.QE.reshape(-1, 3), np.zeros(3)).reshape(-1, 20, 3); F = m.bnd; ROG = XN[F[:, 0:1], FACES[F[:, 1]][:, :4]]; kol = np.argsort(np.linalg.norm(ROG.mean(1)-p, axis=1)-np.linalg.norm(ROG[:, 0]-ROG[:, 2], axis=1)*.5)[:16]
    def rzut(q):
        naj = None
        for i in kol:
            e, fc = F[i]; ax = fc//2; st = -1. if fc % 2 == 0 else 1.; X = XN[e]; ab = np.zeros(2)
            for _ in range(12):
                N, D = shape(np.insert(ab, ax, st)[None]); d = q-N[0]@X; T = np.delete(D[0].T@X, ax, 0); k = np.linalg.solve(T@T.T, T@d); ab = np.clip(ab+k, -1, 1)
                if abs(k).max() < 1e-10: break
            N, D = shape(np.insert(ab, ax, st)[None]); o = np.linalg.norm(q-N[0]@X)
            if naj is None or o < naj[0]: naj = (o, e, N[0], np.delete(D[0].T@X, ax, 0))
        return naj
    p = np.asarray(p, float); a, b = np.linalg.qr(rzut(p)[3].T)[0].T; R = (kg/7600/np.pi)**(1/3)
    if blad is not None: p = p+blad[0]*a+blad[1]*b
    return [rzut(p+.7*R*(np.cos(t)*a+np.sin(t)*b)*(i > 0))[1:3] for i, t in enumerate(np.r_[0, np.arange(6)*np.pi/3])]
def tony_z(C, m, k, zaczepy, kg, E_=1., cracked=None, ktore=None):
    """tony bez ciężarka, z pierwszym, z pierwszym i drugim… (jedna faktoryzacja, poprawka Woodbury'ego). ktore: numery elementów siatki m w siatce zaczepów"""
    e, v, ro = C.mat; K, M, E = assemble(m, [(e*E_, v, ro)], cracked, order=getattr(C, 'rzad', 2)); n = K.shape[0]; f = np.arange(n)
    if C.zamocowanie is not None:
        w = np.zeros(n//3, bool); w[E.ravel()] = C.zamocowanie(m.QE.reshape(-1, 3)); f = np.nonzero(~np.repeat(w, 3))[0]; K = K[f][:, f]; M = M[f][:, f]
    s = 0 if C.zamocowanie is not None else 6; sig = -(2*np.pi*C.fs)**2; lu = sla.splu((K-sig*M).tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0, options=dict(SymmetricMode=True)); v0 = np.random.default_rng(1).standard_normal(len(f)); W = []
    def licz(M_, solve): return np.sqrt(np.maximum(np.sort(sla.eigsh(K, k=k+s, M=M_, sigma=sig, OPinv=sla.LinearOperator(K.shape, matvec=solve, dtype=float), which='LM', tol=1e-11, ncv=max(2*(k+s)+10, 40), v0=v0, return_eigenvectors=False)), 0))[s:]/2/np.pi
    W.append(licz(M, lu.solve))
    BB = np.zeros((0, n))
    for denko in zaczepy:
        B = np.zeros((3, n))
        for el, N in denko:
            if ktore is not None: el = ktore[el]
            if el < 0: return None                                                     # ciężarek trafił w ubytek
            np.add.at(B, (np.tile(np.arange(3), 20), (E[el][:, None]*3+np.arange(3)).ravel()), np.repeat(N, 3)/len(denko))
        BB = np.concatenate([BB, B]); B = BB[:, f]; AB = lu.solve(B.T); g = np.linalg.inv(np.eye(len(B))/(kg*-sig)+B@AB); Bs = sp.csr_matrix(B)
        W.append(licz((M+kg*(Bs.T@Bs)).tocsc(), lambda b: (lambda x: x-AB@(g@(B@x)))(lu.solve(b))))
    return np.array(W)

# ───────── uszkodzenia ─────────
def losuj(C, r, typ, skala):
    """miejsce na powierzchni i ustawienie w układzie odniesienia; skala: zakres wielkości [m]"""
    m = C._zgrubna; sc = np.linalg.norm(np.cross(*[m.X[m.E[m.bnd[:, 0], FACES[m.bnd[:, 1]][:, a]]]-m.X[m.E[m.bnd[:, 0], FACES[m.bnd[:, 1]][:, b]]] for a, b in ((0, 2), (1, 3))]), axis=1)
    while True:
        i = r.choice(len(m.bnd), p=sc/sc.sum()); e, fc = m.bnd[i]; d = fc//2; strona = -1 if fc % 2 == 0 else 1     # ściana prostopadła do osi d
        inne = [a for a in range(3) if a != d]; n = inne[r.integers(2)]; b = [a for a in inne if a != n][0]          # n: normalna szczeliny, b: wzdłuż powierzchni
        a = np.exp(r.uniform(*np.log(skala))); c = a*r.uniform(.9, 1.7)
        q0 = m.QE[e][FACES[fc][:4]]; q = q0.mean(0); dl = [dlugosci(C, k) for k in range(3)]
        for k in inne: q[k] += r.uniform(-.35, .35)*np.ptp(q0[:, k])
        g = [np.asarray(l, float) for l in C.linie]
        if any(q[k]-g[k][0] < 1.2*c/dl[k] or g[k][-1]-q[k] < 1.2*c/dl[k] for k in inne) and r.random() < .6: continue   # część zostaje przy krawędziach
        if C.zamocowanie is not None and C.zamocowanie(q[None])[0]: continue
        return dict(typ=typ, d=int(d), strona=strona, n=int(n), b=int(b), q=q, a=a, c=c, dl=dl)
def oba(C, m, m1, E_, magnes=None, cracked=None, ktore=None):
    """tony siatki zdrowej m i uszkodzonej m1, w razie potrzeby także z ciężarkami"""
    if magnes is None: return tony(C, m, E_=E_), tony(C, m1, E_=E_, **({} if cracked is None else dict(cracked=cracked)))
    P, kg, sg, r = magnes; za = [zaczep(C, m, p, kg, sg*r.standard_normal(2)) for p in P]; w = tony_z(C, m, 14, za, kg, E_); w1 = tony_z(C, m1, 14, za, kg, E_, cracked, ktore); return (None, None) if w1 is None else (w, w1)
def z_uszkodzeniem(C, u, o, h, E_, magnes=None):
    """tony zdrowej i uszkodzonej sztuki na tej samej siatce; magnes: (punkty, kg, sigma, generator) dodaje tony z ciężarkami, przyklejonymi raz i niedokładnie tam, gdzie kazał program"""
    d, n, b, q, a, c, dl = u['d'], u['n'], u['b'], u['q'], u['a'], u['c'], u['dl']; g = [np.asarray(l, float) for l in C.linie]
    ob = lambda k, v: np.clip(v, g[k][0], g[k][-1]); wst = [[], [], []]; drob = [h, h, h]
    da = a/dl[d]*u['strona']; wst[d] = [ob(d, q[d]-da)]; drob[d] = a/2; wst[b] = list(np.unique([ob(b, q[b]-c/dl[b]), ob(b, q[b]+c/dl[b])])); drob[b] = c/1.5
    if u['typ'] == 'pekniecie': wst[n] = [q[n]]; drob[n] = a/2
    else: gl = u['c']; wst[n] = list(np.unique([ob(n, q[n]-gl/dl[n]), ob(n, q[n]+gl/dl[n])])); drob[n] = c/1.2
    for k in range(3):                                                                 # nowe linie nie mogą leżeć tuż przy starych
        for i, v in enumerate(wst[k]):
            j = np.argmin(abs(g[k]-v)); 
            if 1e-9 < abs(g[k][j]-v)*dl[k] < .25*min(a, c): wst[k][i] = g[k][j]
    G = linie(C, h, wst, drob); lo, hi = sorted([wst[d][0], q[d]]); lb, hb = min(wst[b]), max(wst[b])
    wb = lambda v, k, x, y: (v > x-1e-9) & (v < y+1e-9)
    if u['typ'] == 'pekniecie':
        m = siatka(C, G, o); p = m.pair; os = p[:, 1]//2; QF = m.QE[p[:, 0:1], FACES[p[:, 1]][:, :4]]; cq = QF.mean(1)
        s = (os == n) & (abs(cq[:, n]-wst[n][0]) < 1e-9) & wb(cq[:, d], d, lo, hi) & wb(cq[:, b], b, lb, hb)
        if s.sum() == 0: return None
        XF = m.X[m.E[p[s, 0:1], FACES[p[s, 1]][:, :4]]]; v = np.cross(XF[:, 2]-XF[:, 0], XF[:, 3]-XF[:, 1])/2; A = np.linalg.norm(v, axis=1); nn = v[0]/A[0]; sr = (XF.mean(1)*A[:, None]).sum(0)/A.sum()
        f0, f1 = oba(C, m, m, E_, magnes, s); return f0, f1, dict(A=float(A.sum()), srodek=sr.tolist(), normalna=(nn/np.linalg.norm(nn)).tolist())
    ln, hn = min(wst[n]), max(wst[n]); bez = lambda x, y, z: np.logical_and.reduce([wb((x, y, z)[d], d, lo, hi), wb((x, y, z)[b], b, lb, hb), wb((x, y, z)[n], n, ln, hn)])
    m = siatka(C, G, o); m1 = siatka(C, G, o, bez); w = bez(*m.qc.T)
    if not w.any() or w.mean() > .2: return None
    from bryla import gauss
    P, W = gauss(2); D = shape(P)[1]; V = lambda mm, s: sum(Wq*np.linalg.det(np.einsum('ai,eaj->eij', Dq, mm.X[mm.E[s]])) for Wq, Dq in zip(W, D))
    vv = V(m, w); sr = (m.X[m.E[w]].mean(1)*vv[:, None]).sum(0)/vv.sum()
    if len(m1.E) == 0: return None
    kt = np.full(len(m.E), -1); kt[~w] = np.arange((~w).sum()); f0, f1 = oba(C, m, m1, E_, magnes, ktore=kt)
    if f1 is None: return None
    return f0, f1, dict(V=float(vv.sum()), srodek=sr.tolist())

# ───────── zapis zdrowego modelu dla obcych solwerów ─────────
KUHN = [(0, 1, 2, 6), (0, 2, 3, 6), (0, 3, 7, 6), (0, 7, 4, 6), (0, 4, 5, 6), (0, 5, 1, 6)]            # sześcian na 6 czworościanów, przekątne zgodne między sąsiadami
def model(C, h, typ, o=np.zeros(3)):
    """typ: hex8 | hex20 | tet10 | penta15 → (X, Q węzłów, elementy w kolejności Nastrana)"""
    m = siatka(C, linie(C, h), o)
    if typ == 'hex20': return m.X, None, m.E, m
    if typ == 'hex8': u, inv = np.unique(m.E[:, :8], return_inverse=True); return m.X[u], None, inv.reshape(-1, 8), m
    QE = m.QE[:, :8]; kr = {'tet10': [(0, 1), (1, 2), (0, 2), (0, 3), (1, 3), (2, 3)], 'penta15': [(0, 1), (1, 2), (0, 2), (0, 3), (1, 4), (2, 5), (3, 4), (4, 5), (3, 5)]}[typ]
    pod = KUHN if typ == 'tet10' else [(0, 1, 2, 4, 5, 6), (0, 2, 3, 4, 6, 7)]; Q = []
    for p in pod: R = QE[:, list(p)]; Q.append(np.concatenate([R]+[(R[:, a]+R[:, b])[:, None]/2 for a, b in kr], 1))
    Q = np.concatenate(Q); X = C.ksztalt(Q.reshape(-1, 3), o); E = np.arange(len(X)).reshape(Q.shape[:2]); X2, E2, i = zlep(X, E)
    v = np.einsum('ij,ij->i', np.cross(X2[E2[:, 1]]-X2[E2[:, 0]], X2[E2[:, 2]]-X2[E2[:, 0]]), X2[E2[:, 3]]-X2[E2[:, 0]]); zle = v < 0
    if typ == 'tet10': E2[zle] = E2[zle][:, [0, 2, 1, 3, 6, 5, 4, 7, 9, 8]]
    else: E2[zle] = E2[zle][:, [0, 2, 1, 3, 5, 4, 8, 7, 6, 9, 11, 10, 14, 13, 12]]
    m.Q2 = Q.reshape(-1, 3)[i]; return X2, None, E2, m
def utwierdzone(C, X, E, m, typ):
    if C.zamocowanie is None: return np.zeros(0, int)
    if typ in ('hex20', 'hex8'):
        QE = m.QE if typ == 'hex20' else m.QE[:, :8]; w = np.zeros(len(X), bool); w[E.ravel()] = C.zamocowanie(QE.reshape(-1, 3)); return np.nonzero(w)[0]
    return np.nonzero(C.zamocowanie(m.Q2))[0]
E8 = lambda v: ('%.9E' % v)
def r16(v):
    s = '%.10E' % v; a, b = s.split('E'); return ('%s%+d' % (a.rstrip('0').rstrip('.')+('.' if '.' not in a.rstrip('0').rstrip('.') else ''), int(b)))[:16]
def bdf(plik, C, h, typ, ile=26, jedn=1e3, post=-1):
    """jedn=1e3: milimetry, tony, MPa — tak zwykle wyglądają prawdziwe modele"""
    X, _, E, m = model(C, h, typ); X = X*jedn; e, v, r = C.mat; fx = utwierdzone(C, X, E, m, typ); L = ['SOL 103', 'CEND', 'TITLE = Stetoskop', 'ECHO = NONE', 'METHOD = 1', 'DISPLACEMENT(PRINT,PLOT) = ALL']
    if len(fx): L.append('SPC = 1')
    nr = lambda i: 101+3*np.asarray(i)                                                 # numery węzłów z dziurami, jak w życiu
    L += ['BEGIN BULK', f'PARAM,POST,{post}', 'PARAM,GRDPNT,0', 'EIGRL,1,,,%d,0,,%s,MASS' % (ile, '' if len(fx) else '-1.+7')]
    L += ['MAT1*   %16d%16s%16s%16s*' % (7, r16(e/jedn**2), '', r16(v)), '*       %16s' % r16(r*1e-3/jedn**3), 'PSOLID,3,7']
    for i, x in enumerate(X): L += ['GRID*   %16d%16s%16s%16s*' % (nr(i), '', r16(x[0]), r16(x[1])), '*       %16s' % r16(x[2])]
    k = {'hex8': 'CHEXA', 'hex20': 'CHEXA', 'tet10': 'CTETRA', 'penta15': 'CPENTA'}[typ]
    if typ == 'hex20': E = E[:, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18, 19, 12, 13, 14, 15]]
    for i, w in enumerate(E):
        p = ['%-8s%8d%8d' % (k, i+1, 3)]+['%8d' % q for q in nr(w)]; l = p[0]+''.join(p[1:7]); L.append(l); p = p[7:]
        while p: L.append('        '+''.join(p[:8])); p = p[8:]
    if len(fx):
        for i in range(0, len(fx), 6): L.append('SPC1,1,123,'+','.join(str(q) for q in nr(fx[i:i+6])))
    L.append('ENDDATA'); open(plik, 'w').write('\n'.join(L)+'\n'); return X, E
def inp(plik, C, h, typ, ile=26, jedn=1.):
    X, _, E, m = model(C, h, typ); X = X*jedn; e, v, r = C.mat; fx = utwierdzone(C, X, E, m, typ); E = E[:, [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 9, 10, 11]] if typ == 'penta15' else E; sk = 1. if jedn == 1 else 1e-3
    L = ['*HEADING', 'Stetoskop', '*NODE, NSET=NALL']+['%d, %.10E, %.10E, %.10E' % (i+1, *x) for i, x in enumerate(X)]
    L += ['*ELEMENT, TYPE=%s, ELSET=EALL' % {'hex8': 'C3D8I', 'hex20': 'C3D20R', 'tet10': 'C3D10', 'penta15': 'C3D15'}[typ]]
    for i, w in enumerate(E): t = [str(i+1)]+[str(q+1) for q in w]; L += [', '.join(t[:12])+(',' if len(t) > 12 else '')]+([', '.join(t[12:])] if len(t) > 12 else [])
    L += ['*MATERIAL, NAME=M1', '*ELASTIC', '%.8E, %.6f' % (e/jedn**2, v), '*DENSITY', '%.8E' % (r*sk/jedn**3), '*SOLID SECTION, ELSET=EALL, MATERIAL=M1']
    if len(fx): L += ['*NSET, NSET=FIX']+['%d,' % (q+1) for q in fx]+['*BOUNDARY', 'FIX, 1, 3']
    L += ['*STEP', '*FREQUENCY', '%d' % ile, '*NODE FILE', 'U', '*END STEP']; open(plik, 'w').write('\n'.join(L)+'\n'); return X, E
for _C in CZESCI.values(): _C._zgrubna = siatka(_C, linie(_C, _C.h))

MODELE = [('wspornik', 'tet10', .007, 'bdf'), ('wspornik', 'hex20', .008, 'inp'), ('plyta', 'hex20', .012, 'inp'), ('plyta', 'tet10', .009, 'bdf'), ('korbowod', 'tet10', .008, 'bdf'), ('korbowod', 'hex20', .009, 'inp'),
          ('dzwignia', 'hex8', .0045, 'bdf'), ('dzwignia', 'tet10', .008, 'inp'), ('wal', 'penta15', .011, 'inp'), ('wal', 'tet10', .011, 'bdf')]
def policz(a, kat='dane/modele', bin_='narzedzia/solwery/bin'):
    """zapisuje model i liczy go obcym solwerem w katalogu roboczym; zostaje plik modelu i plik wyników"""
    import os, shutil, subprocess, tempfile
    n, t, h, f = a; os.makedirs(kat, exist_ok=True); nm = f'{n}-{t}'; b = os.path.abspath(bin_); pl = f'{kat}/{nm}.{f}'; (bdf if f == 'bdf' else inp)(pl, CZESCI[n], h, t)
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(pl, f'{d}/m.{f}'); env = dict(os.environ, OMP_NUM_THREADS='2')
        q = subprocess.run([b+'/mystran', 'm.bdf'] if f == 'bdf' else [b+'/ccx', '-i', 'm'], cwd=d, env=env, capture_output=True, text=True, errors='replace')
        for z, na in (('m.F06', 'f06'), ('m.OP2', 'op2'), ('m.frd', 'frd')):
            if os.path.exists(f'{d}/{z}'): shutil.copy(f'{d}/{z}', f'{kat}/{nm}.{na}')
    return nm, [x for x in ('f06', 'op2', 'frd') if os.path.exists(f'{kat}/{nm}.{x}')]
if __name__ == '__main__':
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(policz, MODELE): print(*r)
