"""Wpływ otoczenia na ZDROWY obiekt, policzony bryłowo: podparcie, nierówny nagrzew, zamarznięta nawierzchnia.
   Wynik: log(f/f0) dla kolejnych poziomów. Zapis: ../dane/srodowisko.json"""
import os, sys, json
for v in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'): os.environ[v] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from obiekty import *
p = P['most']; m = most(); c = m.X[m.E].mean(1); gora = c[:, 2] > p['h']-p['tg']; N = 14
f = lambda **k: modes(*most_KM(m, **k)[:2], N, fs=1)
f0 = f(); R = {'most': {'f0': f0.tolist()}}
def seria(nazwa, poz, fn): R['most'][nazwa] = {'poziom': poz, 'dlog': [np.log(fn(q)/f0).round(7).tolist() for q in poz]}
seria('plyta', [.9, .95, 1.1, 1.25, 1.5], lambda q: f(eScale=np.where(gora, q, 1.)))
seria('grunt', [.6, .8, 1.25, 1.6], lambda q: f(filar=(q, q), przyczolek=(q, q)))
seria('przyczolki', [.6, .8, 1.25, 1.6], lambda q: f(przyczolek=(q, q)))
seria('slonce', [-.03, -.015, .015, .03], lambda q: f(eScale=1+q*(c[:, 1]-p['B']/2)/(p['B']/2)))   # nasłoneczniony jeden bok
m = lopatka(); g = lambda z: modes(*lopatka_KM(m, zamek=z)[:2], 16, fs=100); g0 = g(1.)
z = [.5, .7, .85, 1.15, 1.5, 2.]; R['lopatka'] = {'f0': g0.tolist(), 'zamek': {'poziom': z, 'dlog': [np.log(g(q)/g0).round(8).tolist() for q in z]}}
json.dump(R, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dane', 'srodowisko.json'), 'w'), indent=0)
for o in R:
    for k in R[o]:
        if k != 'f0':
            for q, d in zip(R[o][k]['poziom'], R[o][k]['dlog']): print(o, k, q, ' '.join(f'{x*100:.3f}' for x in d[:12]))
