"""Uszkodzenia nowych części liczone solverem prawdy. Użycie: generuj_nowe.py zestaw część ile ziarno [procesy]
Każdy przypadek to inna sztuka: wymiary odchylone o ok. 1%, moduł Younga o ok. 1,5%.
Zestaw z „magnes” w nazwie liczy też tony z ciężarkami w punktach z dane/magnes-<część>.json (wiersz 0: bez, 1: z pierwszym, 2: z oboma)."""
import sys, json, os, time, numpy as np
from multiprocessing import Pool
os.environ.setdefault('OMP_NUM_THREADS', '1')
import nowe, blachy, ramy
DANE = os.path.dirname(os.path.abspath(__file__))+'/../dane'; SIGMA = 7e-4     # jak dokładnie człowiek trafi w miejsce wskazane przez program [m]
def przypadek(a):
    n, z, mg = a; N = next(q for q in (blachy, ramy, nowe) if n in q.CZESCI); bryla = N is nowe; C = N.CZESCI[n]; r = np.random.default_rng(z); o = np.clip(r.normal(0, .01, 3), -.02, .02); E = 1+float(np.clip(r.normal(0, .015), -.03, .03)); typ = 'pekniecie' if r.random() < .64 or N is ramy else 'ubytek'
    for _ in range(40):
        try:
            u = N.losuj(C, r, typ, N.SKALA(C, typ)); w = N.z_uszkodzeniem(C, u, o, C.h, E, None if mg is None else ([q['p'] for q in mg['punkty']], mg['kg'], SIGMA, np.random.default_rng(z+7*10**8)))
        except AssertionError: continue                                        # siatka nie wyszła, losujemy inne miejsce
        if w is None: continue
        f0, f1, op = w; Q = C.ksztalt(np.array(u['q'])[None], np.zeros(3))[0]
        return dict(czesc=n, ziarno=z, typ=typ, E=E, o=o.tolist(), miejsce=Q.tolist() if bryla else op['srodek'], a=float(u['a'] if bryla else u['c']), zdrowy=f0.tolist(), uszkodzony=f1.tolist(), **op)
if __name__ == '__main__':
    zest, n, ile, z0 = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); t = time.time()
    mg = json.load(open(sys.argv[6] if len(sys.argv) > 6 else f'{DANE}/magnes-{n}.json')) if 'magnes' in zest else None
    with Pool(int(sys.argv[5]) if len(sys.argv) > 5 else 4) as p: R = p.map(przypadek, [(n, z0+i, mg) for i in range(ile)], chunksize=2)
    R = [r for r in R if r]; json.dump(R, open(f'{DANE}/obce-{n}-{zest}.json', 'w')); print(n, zest, len(R), 'z', ile, round(time.time()-t), 's')
