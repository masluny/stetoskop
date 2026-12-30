"""KW51: z pliku MATLAB robi dwa JSON-y. trening.json (do 28.02.2019) i reszta.json (okres testowy, otwierany raz).
   python -I -B prawda/kw51.py"""
import json, os, datetime as dt, numpy as np, scipy.io as sio
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dane', 'kw51')
m = sio.loadmat(os.path.join(D, 'trackedmodes.mat'), struct_as_record=False, squeeze_me=True)['modes']
godz = np.round((m.sdn-m.sdn[0])*24).astype(int); start = dt.datetime.fromordinal(int(m.sdn[0]))-dt.timedelta(days=366)
E = {n: m.env[:, i] for i, n in enumerate(m.labels_env)}; z = lambda v, d: [None if np.isnan(x) else round(float(x), d) for x in v]
# zgodność kształtu z medianą treningu: wyłapuje godziny, w których śledzony był inny mod
gr = int((dt.datetime(2019, 3, 1)-start).days*24); K = godz < gr; mac = np.full(m.f.shape, np.nan)
for k in range(14):
    P = m.m[:, k, :]; jest = ~np.isnan(m.f[:, k]); br = np.isnan(P[jest & K]).mean(0); kan = br < .2          # kanały działające w okresie treningowym
    if kan.sum() < 3: continue
    P = P[:, kan]; ok = jest & ~np.isnan(P).any(1); Q = P[ok & K]; Q = Q/np.linalg.norm(Q, axis=1, keepdims=True); u = np.linalg.svd(Q, full_matrices=False)[2][0]
    mac[ok, k] = np.abs(P[ok] @ u.conj())**2/(np.abs(P[ok])**2).sum(1)
def zapisz(nazwa, W):
    d = dict(start=start.isoformat(), godzina=godz[W].tolist(), T=z(E['tVL'][W], 2), Tstal=z(E['tBD31A'][W], 2), wilg=z(E['rhVL'][W], 1), slonce=z(E['grVL'][W], 1), f=[z(m.f[W, k], 5) for k in range(14)], mac=[z(mac[W, k], 3) for k in range(14)])
    json.dump(d, open(os.path.join(D, nazwa), 'w'), separators=(',', ':')); print(nazwa, int(W.sum()), 'godzin')
zapisz('trening.json', K); zapisz('reszta.json', ~K)
