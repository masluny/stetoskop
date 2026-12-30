"""Uszkodzenia nowych części liczone solverem prawdy. Użycie: generuj_nowe.py zestaw część ile ziarno [procesy]
Każdy przypadek to inna sztuka: wymiary odchylone o ok. 1%, moduł Younga o ok. 1,5%."""
import sys, json, os, time, numpy as np
from multiprocessing import Pool
os.environ.setdefault('OMP_NUM_THREADS', '1')
import nowe as N
def przypadek(a):
    n, z = a; C = N.CZESCI[n]; r = np.random.default_rng(z); o = np.clip(r.normal(0, .01, 3), -.02, .02); E = 1+float(np.clip(r.normal(0, .015), -.03, .03)); typ = 'pekniecie' if r.random() < .64 else 'ubytek'
    for _ in range(40):
        try:
            u = N.losuj(C, r, typ, (.0015, .0095) if typ == 'pekniecie' else (.0012, .006)); w = N.z_uszkodzeniem(C, u, o, C.h, E)
        except AssertionError: continue                                        # siatka nie wyszła, losujemy inne miejsce
        if w is None: continue
        f0, f1, op = w; Q = C.ksztalt(np.array(u['q'])[None], np.zeros(3))[0]
        return dict(czesc=n, ziarno=z, typ=typ, E=E, o=o.tolist(), miejsce=Q.tolist(), a=float(u['a']), zdrowy=f0.tolist(), uszkodzony=f1.tolist(), **op)
if __name__ == '__main__':
    zest, n, ile, z0 = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); t = time.time()
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 4) as p: R = p.map(przypadek, [(n, z0+i) for i in range(ile)], chunksize=2)
    R = [r for r in R if r]; json.dump(R, open(f'{os.path.dirname(os.path.abspath(__file__))}/../dane/obce-{n}-{zest}.json', 'w')); print(n, zest, len(R), 'z', ile, round(time.time()-t), 's')
