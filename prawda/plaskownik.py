"""Prawda do próby na płaskowniku 300 × 30 × 5 mm: nacięcia piłką od wąskiego boku, na wylot, z ciężarkami i bez.
Wymiary i moduł odbiegają od nominalnych tak, jak w kawałku metalu ze sklepu. Zapisuje dane/plaskownik-prawda.json"""
import json, os, numpy as np
import blachy as B
C = B.CZESCI['plaskownik']; A = C.arkusze[0]; o = np.array([.012, -.008, .015]); E = .985; K = os.path.dirname(os.path.abspath(__file__))+'/../dane/'
def nacieta(x, gl, magnes=None):
    u = dict(typ='pekniecie', a=A, n=0, b=1, q=np.array([x, 0., .0025]), c=gl, dl=[1., 1., 1.], ub=.5, strona=0, w=1.); f0, f1, op = B.z_uszkodzeniem(C, u, o, .006, E, magnes)
    return dict(x=x, glebokosc=gl, zdrowy=np.asarray(f0).tolist(), uszkodzony=np.asarray(f1).tolist())
R = [nacieta(.095, g) for g in (.002, .004, .008)]
P = json.load(open(K+'plaskownik-ciezarki.json')); R.append(dict(**nacieta(.21, .006, (P['punkty'], P['kg'], 7e-4, np.random.default_rng(5))), wezly=P['wezly'], kg=P['kg']))
json.dump(R, open(K+'plaskownik-prawda.json', 'w')); [print(r['x'], r['glebokosc'], np.round(100*(np.atleast_2d(r['uszkodzony'])[0][:8]/np.atleast_2d(r['zdrowy'])[0][:8]-1), 3).tolist()) for r in R]
