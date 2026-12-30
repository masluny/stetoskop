"""Pobiera darmowe solwery do sprawdzania importu (conda-forge, bez instalacji w systemie). Sprawdza SHA-256."""
import hashlib, json, os, subprocess, urllib.request
for k in ('paczki', 'solwery'): os.makedirs(k, exist_ok=True)
from concurrent.futures import ThreadPoolExecutor
P = [('calculix', '2.24', ''), ('mystran', '16.0.0', ''), ('arpack', '3.9.1', 'nompi'), ('libopenblas', None, 'openmp'), ('libgfortran', '15.', ''), ('libgfortran5', '15.', ''),
     ('llvm-openmp', '21.', ''), ('libblas', None, 'openblas'), ('liblapack', None, 'openblas'), ('libgcc', '15.', '')]
def znajdz(p, wer, zaw):
    d = json.load(urllib.request.urlopen(f'https://api.anaconda.org/package/conda-forge/{p}', timeout=60))
    F = [f for f in d['files'] if f['attrs']['subdir'] == 'osx-arm64' and zaw in f['basename'] and f['basename'].endswith('.conda') and (not wer or f['version'].startswith(wer)) and not any(z in f['version'] for z in ('dev', 'rc'))]
    return max(F, key=lambda f: f['upload_time'])
def pobierz(a):
    f = znajdz(*a); n = f['basename'].split('/')[1]; url = 'https://conda.anaconda.org/conda-forge/' + f['basename']
    b = urllib.request.urlopen(url, timeout=120).read(); h = hashlib.sha256(b).hexdigest()
    assert h == f['sha256'], n
    open('paczki/' + n, 'wb').write(b); return n, len(b), h
with ThreadPoolExecutor(5) as ex:
    R = list(ex.map(pobierz, P))
for n, b, h in R:
    print(f'{b/1e6:6.2f} MB  {h[:16]}  {n}')
    subprocess.run(f'cd paczki && rm -rf t && mkdir t && unzip -q {n} -d t && tar -xf t/pkg-*.tar.zst -C ../solwery && rm -rf t', shell=True, check=True)
print('razem', round(sum(r[1] for r in R)/1e6, 2), 'MB')
