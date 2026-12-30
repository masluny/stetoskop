"""Solver PRAWDY: trójwymiarowa sprężystość na elementach hex20.

Niezależny od solvera wnioskującego (powłoki w JavaScripcie): inny język, inna teoria,
inna siatka, inny model pęknięcia. Pęknięcie jest tu rzeczywistą nieciągłością: ściany
elementów po obu stronach szczeliny po prostu nie są ze sobą sklejone.
"""
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sla
from scipy.sparse.csgraph import connected_components

# węzły hex20: 8 narożników, potem 12 środków krawędzi
CORN = np.array([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]], float)
EDGE = [(0,1),(1,2),(2,3),(3,0),(4,5),(5,6),(6,7),(7,4),(0,4),(1,5),(2,6),(3,7)]
XI = np.vstack([CORN] + [(CORN[a]+CORN[b])/2 for a, b in EDGE])
_e = {frozenset(e): 8+i for i, e in enumerate(EDGE)}
FACES = []
for c in [(0,3,7,4),(1,2,6,5),(0,1,5,4),(3,2,6,7),(0,1,2,3),(4,5,6,7)]:   # -x +x -y +y -z +z
    FACES.append(list(c)+[_e[frozenset((c[i], c[(i+1) % 4]))] for i in range(4)])
FACES = np.array(FACES)
MIRROR = np.array([int(np.argmin(np.abs(XI-v*[1, 1, -1]).sum(1))) for v in XI])

def shape(p):
    """funkcje kształtu i pochodne w punktach p (q,3)"""
    q = len(p); N = np.zeros((q, 20)); D = np.zeros((q, 20, 3))
    x, y, z = p.T
    for i, (a, b, c) in enumerate(XI):
        if a and b and c:
            s = a*x+b*y+c*z-2; X, Y, Z = 1+a*x, 1+b*y, 1+c*z
            N[:, i] = X*Y*Z*s/8
            D[:, i, 0] = Y*Z*(a*s+X*a)/8; D[:, i, 1] = X*Z*(b*s+Y*b)/8; D[:, i, 2] = X*Y*(c*s+Z*c)/8
        elif a == 0:
            N[:, i] = (1-x*x)*(1+b*y)*(1+c*z)/4
            D[:, i, 0] = -2*x*(1+b*y)*(1+c*z)/4; D[:, i, 1] = (1-x*x)*b*(1+c*z)/4; D[:, i, 2] = (1-x*x)*(1+b*y)*c/4
        elif b == 0:
            N[:, i] = (1-y*y)*(1+a*x)*(1+c*z)/4
            D[:, i, 1] = -2*y*(1+a*x)*(1+c*z)/4; D[:, i, 0] = (1-y*y)*a*(1+c*z)/4; D[:, i, 2] = (1-y*y)*(1+a*x)*c/4
        else:
            N[:, i] = (1-z*z)*(1+a*x)*(1+b*y)/4
            D[:, i, 2] = -2*z*(1+a*x)*(1+b*y)/4; D[:, i, 0] = (1-z*z)*a*(1+b*y)/4; D[:, i, 1] = (1-z*z)*(1+a*x)*b/4
    return N, D

def gauss(n):
    g, w = np.polynomial.legendre.leggauss(n)
    P = np.array([[a, b, c] for a in g for b in g for c in g]); W = np.array([a*b*c for a in w for b in w for c in w])
    return P, W

class Mesh:
    """X (n,3): węzły geometryczne, E (m,20): elementy. mat: numer materiału elementu."""
    def __init__(s, X, E, mat=None):
        s.X = np.asarray(X, float); s.E = np.asarray(E); s.mat = np.zeros(len(E), int) if mat is None else np.asarray(mat)
        m = len(s.E)
        J = np.einsum('ai,eaj->eij', shape(np.zeros((1, 3)))[1][0], s.X[s.E]); neg = np.linalg.det(J) < 0
        s.E = s.E.copy(); s.E[neg] = s.E[neg][:, MIRROR]                  # odbicie lokalnej osi z
        c = np.sort(s.E[:, FACES[:, :4]].reshape(-1, 4), axis=1)
        order = np.lexsort(c.T[::-1]); cs = c[order]
        same = np.all(cs[1:] == cs[:-1], axis=1); i = np.nonzero(same)[0]
        f1, f2 = order[i], order[i+1]
        s.pair = np.stack([f1//6, f1 % 6, f2//6, f2 % 6], 1)              # wnętrzne ściany
        ins = np.zeros(m*6, bool); ins[f1] = ins[f2] = True
        bf = np.nonzero(~ins)[0]; s.bnd = np.stack([bf//6, bf % 6], 1)     # ściany zewnętrzne
        s.fc = s.X[s.E[s.pair[:, 0:1], FACES[s.pair[:, 1]][:, :4]]].mean(1) # środki ścian wewn.
        s.bc = s.X[s.E[s.bnd[:, 0:1], FACES[s.bnd[:, 1]][:, :4]]].mean(1)

    def glue(s, cracked=None):
        """numeracja węzłów po rozcięciu wskazanych ścian wewnętrznych (maska)"""
        keep = np.ones(len(s.pair), bool) if cracked is None else ~cracked
        p = s.pair[keep]; m = len(s.E)
        n1 = s.E[p[:, 0:1], FACES[p[:, 1]]]; n2 = s.E[p[:, 2:3], FACES[p[:, 3]]]
        i1 = p[:, 0:1]*20+FACES[p[:, 1]]; i2 = p[:, 2:3]*20+FACES[p[:, 3]]
        o1, o2 = np.argsort(n1, 1), np.argsort(n2, 1)
        a = np.take_along_axis(i1, o1, 1).ravel(); b = np.take_along_axis(i2, o2, 1).ravel()
        g = sp.coo_matrix((np.ones(len(a)), (a, b)), shape=(m*20, m*20))
        n, lab = connected_components(g, directed=False)
        return n, lab.reshape(m, 20)

def elasticity(E, nu):
    l = E*nu/(1+nu)/(1-2*nu); G = E/2/(1+nu); C = np.zeros((6, 6)); C[:3, :3] = l
    C[range(3), range(3)] += 2*G; C[range(3, 6), range(3, 6)] = G
    return C

def assemble(mesh, mats, cracked=None, X=None, eScale=None, order=2):
    """mats: [(E,nu,rho),...]; eScale: mnożnik modułu na element. Zwraca K,M,(n,E')"""
    X = mesh.X if X is None else X
    n, E = mesh.glue(cracked); m = len(E); xe = X[mesh.E]
    P, W = gauss(order); N, D = shape(P)
    P3, W3 = gauss(3); N3, D3 = shape(P3)
    Ke = np.zeros((m, 60, 60)); me = np.zeros((m, 20, 20))
    C = np.array([elasticity(e, v) for e, v, r in mats])[mesh.mat]
    if eScale is not None: C = C*np.asarray(eScale)[:, None, None]
    rho = np.array([r for e, v, r in mats])[mesh.mat]
    for q in range(len(W)):
        J = np.einsum('ai,eaj->eij', D[q], xe); det = np.linalg.det(J)
        assert det.min() > 0, 'odwrócony element'
        d = np.einsum('ai,eij->eaj', D[q], np.linalg.inv(J).transpose(0, 2, 1))
        B = np.zeros((m, 6, 60)); dx, dy, dz = d[:, :, 0], d[:, :, 1], d[:, :, 2]
        B[:, 0, 0::3] = dx; B[:, 1, 1::3] = dy; B[:, 2, 2::3] = dz
        B[:, 3, 0::3] = dy; B[:, 3, 1::3] = dx; B[:, 4, 1::3] = dz; B[:, 4, 2::3] = dy; B[:, 5, 0::3] = dz; B[:, 5, 2::3] = dx
        Ke += np.einsum('eki,ekl,elj->eij', B, C, B, optimize=True)*(W[q]*det)[:, None, None]
    for q in range(len(W3)):
        J = np.einsum('ai,eaj->eij', D3[q], xe); det = np.linalg.det(J)
        me += np.einsum('a,b,e->eab', N3[q], N3[q], W3[q]*det*rho)
    dof = (E[:, :, None]*3+np.arange(3)).reshape(m, 60)
    I = np.repeat(dof, 60, 1).ravel(); Jc = np.tile(dof, (1, 60)).ravel()
    K = sp.csc_matrix((Ke.ravel(), (I, Jc)), shape=(3*n, 3*n))
    I = np.repeat(E, 20, 1).ravel(); Jc = np.tile(E, (1, 20)).ravel()
    M1 = sp.csc_matrix((me.ravel(), (I, Jc)), shape=(n, n))
    M = sp.kron(M1, sp.identity(3), format='csc')
    return K, M, E

def foundation(mesh, E, mask, k, X=None, n=None):
    """sprężyste podłoże na ścianach zewnętrznych (maska), k=(kx,ky,kz) [N/m3] lub funkcja punktu"""
    X = mesh.X if X is None else X
    f = mesh.bnd[mask]; g, w = np.polynomial.legendre.leggauss(3); rows = []; cols = []; val = []
    for e, fc in f:
        loc = FACES[fc]; xe = X[mesh.E[e]]; ax = fc//2; sgn = -1 if fc % 2 == 0 else 1; ids = E[e][loc]; ke = np.zeros((8, 8, 3))
        for a, wa in zip(g, w):
            for b, wb in zip(g, w):
                p = np.insert([a, b], ax, sgn)[None]; N, D = shape(p); T = D[0].T @ xe; t = np.delete(T, ax, 0)
                A = np.linalg.norm(np.cross(t[0], t[1])); kk = k(N[0] @ xe) if callable(k) else k
                ke += np.einsum('i,j,c->ijc', N[0][loc], N[0][loc], np.asarray(kk, float))*(A*wa*wb)
        for c in range(3):
            rows += list(np.repeat(ids*3+c, 8)); cols += list(np.tile(ids*3+c, 8)); val += list(ke[:, :, c].ravel())
    return sp.csc_matrix((val, (rows, cols)), shape=(3*n, 3*n))

def modes(K, M, k, fs=30.0, vec=False, v0=None):
    """k najniższych częstotliwości [Hz]; fs [Hz] ustala przesunięcie widma (rząd pierwszej częstotliwości)"""
    sigma = -(2*np.pi*fs)**2
    A = (K-sigma*M).tocsc()
    lu = sla.splu(A, permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0, options=dict(SymmetricMode=True))
    op = sla.LinearOperator(A.shape, matvec=lu.solve, dtype=float)
    lam, V = sla.eigsh(K, k=k, M=M, sigma=sigma, OPinv=op, which='LM', tol=1e-11, ncv=max(2*k+10, 40), v0=np.ones(A.shape[0]) if v0 is None else v0)
    o = np.argsort(lam); lam = lam[o]; f = np.sqrt(np.maximum(lam, 0))/2/np.pi
    return (f, V[:, o]) if vec else f

def block(gx, gy, gz, fmap=None, keep=None):
    """siatka strukturalna o liniach gx,gy,gz (granice elementów); fmap: (n,3)->(n,3); keep(i,j,k)->bool"""
    def fine(g):
        g = np.asarray(g, float); r = np.empty(2*len(g)-1); r[0::2] = g; r[1::2] = (g[1:]+g[:-1])/2; return r
    x, y, z = fine(gx), fine(gy), fine(gz); nx, ny, nz = len(gx)-1, len(gy)-1, len(gz)-1
    sx, sy, sz = len(x), len(y), len(z)
    id_ = lambda a, b, c: (a*sy+b)*sz+c
    I, J, K = np.meshgrid(range(nx), range(ny), range(nz), indexing='ij'); I, J, K = I.ravel(), J.ravel(), K.ravel()
    if keep is not None:
        m = np.array([keep(i, j, k) for i, j, k in zip(I, J, K)]); I, J, K = I[m], J[m], K[m]
    o = ((XI+1)).astype(int)
    E = id_(2*I[:, None]+o[:, 0], 2*J[:, None]+o[:, 1], 2*K[:, None]+o[:, 2])
    used, inv = np.unique(E, return_inverse=True); E = inv.reshape(E.shape)
    X = np.stack([x[used//(sy*sz)], y[(used//sz) % sy], z[used % sz]], 1)
    return Mesh(X if fmap is None else fmap(X), E), np.stack([I, J, K], 1)
