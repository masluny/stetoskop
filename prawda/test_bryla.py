import os
for v in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','VECLIB_MAXIMUM_THREADS'): os.environ[v]='1'
"""Solver bryłowy kontra rozwiązania ścisłe i kontra PRAWDZIWE pomiary naciętych belek."""
import numpy as np, time, sys
from bryla import *
bl = np.array([4.730040745, 7.853204624, 10.99560784, 14.13716549, 17.27875966])
def beam(L, b, h, E, nu, rho, k, nx=60, ny=4, nz=2, crack=None, gx=None, gz=None, gy=None):
    gx = np.linspace(0, L, nx+1) if gx is None else gx
    m, _ = block(gx, np.linspace(0, b, ny+1) if gy is None else gy, np.linspace(0, h, nz+1) if gz is None else gz)
    c = None if crack is None else crack(m.fc) & (np.abs(m.fc[:, 0]-CX) < 1e-9)
    K, M, _ = assemble(m, [(E, nu, rho)], c)
    return modes(K, M, k+6)[6:], K.shape[0]
# 1) smukła belka swobodna: Euler-Bernoulli
CX = None; L, b, h, E, rho = 1.0, .02, .01, 210e9, 7850.
t = time.time(); f, n = beam(L, b, h, E, .3, rho, 12) if __name__ == '__main__' else ([1.], 0)
eb = bl**2/2/np.pi/L**2*np.sqrt(E*h*h/12/rho); eb2 = bl**2/2/np.pi/L**2*np.sqrt(E*b*b/12/rho)
if __name__ == '__main__': assert all(abs(min(f, key=lambda q: abs(q-e))/e-1) < .01 for e in eb), 'belka odbiega od teorii'; print('swobodna belka, zginanie:', [round(float(min(f, key=lambda q: abs(q-e))/e-1)*100, 3) for e in eb], '% od Eulera;', n, 'st.swob.', round(time.time()-t, 2), 's')

# 2) PRAWDZIWA belka: Khatir i in. 2018 (C. R. Mecanique 346:110), stal 750x25x6 mm, swobodna,
#    nacięcie piłą w połowie długości, głębokość 1 i 3 mm. Tabele 2-4.
KH0 = np.array([56.75, 156.39, 306.19, 506.15]); KH = {1: np.array([56.3835, 156.3035, 305.4699, 506.0238]), 3: np.array([54.3088, 156.0788, 296.3372, 505.5442])}
def pick(f, ref): return np.array([min(f, key=lambda q: abs(q-r)) for r in ref])
def grid(L, x0, n, w):       # linie zagęszczone wokół x0
    a = np.concatenate([x0-np.geomspace(w, x0, n)[::-1], [x0], x0+np.geomspace(w, L-x0, n)]); a[0] = 0; a[-1] = L; return a
def khatir(a, nw=2):
    global CX; L, b, h = .75, .025, .006; CX = L/2
    gx = np.concatenate([np.linspace(0, .33, 23), np.array([.35, .362, .369, .3725, .3742]), [.375], .75-np.array([.35, .362, .369, .3725, .3742])[::-1], np.linspace(.42, .75, 23)])
    s = np.array([0, .4, .75, .93, 1, 1.07, 1.3]) ; aa = max(a, 1e-3)
    gz = np.unique(np.round(np.concatenate([aa*s, np.linspace(aa*1.3, h, 4)]), 9))
    return beam(L, b, h, 207.86e9, .3, 7800, 14, gx=gx, gz=gz, ny=nw, crack=None if a == 0 else (lambda c: c[:, 2] < a-1e-9))
def job(a): return a, a[0](*a[1:])
def par(jobs):
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(5) as ex: return [f.result() for f in [ex.submit(j[0], *j[1:]) for j in jobs]]

# 3) PRAWDZIWA belka: Applied Mechanics 2020, 1(2):142, stal 1000x70x10 mm, swobodna, nacięcie z boku
MD0 = np.array([50.83, 140.40, 274.74, 456.94, 678.90]); MD = {1: np.array([50.65, 139.69, 273.77, 456.38, 675.99]), 2: np.array([50.36, 138.64, 273.53, 454.60, 672.58])}
def mdpi(x0, a1, a2):
    global CX; CX = x0; L, b, h = 1., .07, .01
    r = np.array([.0015, .005, .012, .025]); lo = np.linspace(0, x0-.045, 12); hi = np.linspace(x0+.045, L, 24)
    gx = np.concatenate([lo, x0-r[::-1], [x0], x0+r, hi]); s = np.array([0, .35, .7, .92, 1, 1.08, 1.35])
    gy = np.unique(np.round(np.concatenate([.0125*s, np.linspace(.0125*1.35, b-.0133*1.35, 5), b-.0133*s]), 9))
    return beam(L, b, h, 200e9, .3, 7820, 16, gx=gx, gy=gy, nz=2, crack=None if a1 == 0 else (lambda c: (c[:, 1] < a1-1e-9) | (c[:, 1] > b-a2+1e-9)))
if __name__ == '__main__':
    t0 = time.time(); XS = (.30, .325, .35)
    jobs = [(khatir, 0), (khatir, .001), (khatir, .003)]+[(mdpi, x, *a) for x in XS for a in ((0, 0), (.0125, 0), (.0125, .0133))]
    R = [r[0] for r in par(jobs)]
    b0 = pick(R[0], KH0); print('\nKhatir: zdrowa [Hz] pomiar', KH0, ' bryła', b0.round(2))
    for a, f in zip((1, 3), R[1:3]):
        print(f' a={a} mm  pomiar %', ((KH[a]/KH0-1)*100).round(2), ' bryła %', ((pick(f, KH[a])/b0-1)*100).round(2))
    for i, x in enumerate(XS):
        b, f1, f2 = R[3+3*i:6+3*i]
        if i == 0:
            print('\nApplied Mechanics: zdrowa [Hz] pomiar', MD0, ' bryła', pick(b, MD0).round(2), '\n położenie nacięcia podane tylko jako 0.29-0.36 m')
            for sc in (1, 2): print(f' scen. {sc} pomiar %        ', ((MD[sc]/MD0-1)*100).round(2))
        for sc, f in ((1, f1), (2, f2)): print(f'   scen. {sc} bryła x={x:.3f} %', ((pick(f, MD[sc])/pick(b, MD0)-1)*100).round(2))
    # płytkie nacięcia: zmiana z modelu zgodna z pomiarem do 0,45 pkt proc. na każdy ton
    d1 = np.abs((pick(R[1], KH[1])/b0-1)-(KH[1]/KH0-1)).max()*100; d2 = min(np.abs((pick(R[4+3*i], MD[1])/pick(R[3+3*i], MD0)-1)-(MD[1]/MD0-1)).max()*100 for i in range(3)); assert d1 < .45 and d2 < .45, (d1, d2)
    print('bryła: wszystko w porządku', round(d1, 2), round(d2, 2), 'pkt proc.;', round(time.time()-t0, 1), 's')
