"""Tailoring helpers: tension folds, straps and buckles, hanging gear on simulated chains, small turned/forged parts. Units: decimetres."""
import numpy as np
def bc():
    import sys; m = sys.modules.get('__main__')
    if hasattr(m, 'Builder'): return m
    import build_characters; return build_characters
nrm = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-9)
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# ------------------------------------------------------------------ folds
def wrinkle(B, V, dom, T, q):
    """cloth relief that follows how garments really load: rings bunching at joints, spirals down the limb, gathers at the belt, rays from the armpit"""
    M = bc(); J = B.J; h = np.zeros(len(V)); w = J['spine'][1]; n3 = M.noise3
    for i in np.unique(dom):
        nm = M.BN[i]; k = nm.split('.')[0]; m = dom == i; P = V[m]
        if k in ('uarm', 'larm', 'uleg', 'lleg'):
            a, b = J[nm], J[f'{B.CH[k]}.{nm[-1]}']; d = b-a; L = np.linalg.norm(d); d = d/L; u = np.array([0, 0, 1.])-d*d[2]; u /= np.linalg.norm(u); v = np.cross(d, u); r = P-a
            ang = np.arctan2(r@v, r@u); t = T[m]; s = t*L; c, sn = np.cos(ang), np.sin(ang); n = n3(np.stack([c*1.3+i*5, s*.9, sn*1.3], 1), 1, 3); n2 = n3(np.stack([c*2+i*3, s*1.7+4, sn*2], 1), 1, 5)
            jt = np.clip(np.exp(-((t-1)/.24)**2)+.8*np.exp(-(t/.18)**2), 0, 1); ring = (.5+.5*np.cos(s*12.2+1.3*np.sin(ang+i)+n*5))**1.4*(.25+1.1*n2); sp = (.5+.5*np.cos(ang*2+s*1.5+n*5))**2.4
            h[m] = jt*ring+.60*sp*(1-.55*jt)*(.5+.7*n2)
        else:
            ang = np.arctan2(P[:, 0], P[:, 2]); y = P[:, 1]; n = n3(P*[.9, .55, .9], 1, 3); n2 = n3(P*[1.6, 1, 1.6]+7, 1, 5)
            g = (.5+.5*np.cos(ang*12+n*8))**1.5*np.exp(-((y-w)/1.0)**2); r = np.zeros(len(P))
            for sg in 'LR':
                p = J[f'uarm.{sg}']+np.array([0, -.75, 0]); q_ = P-p; dd = np.linalg.norm(q_, axis=1); aa = np.arctan2(q_[:, 1], np.hypot(q_[:, 0], q_[:, 2])); r += (.5+.5*np.cos(aa*7+n*6))**1.8*np.exp(-(dd/1.5)**2)
            dr = (.5+.5*np.cos(y*2.1+np.abs(P[:, 0])*1.7+n*7))**2.2*.4*(.4+n2); h[m] = np.clip(g*.9+r*.9+dr, 0, 1.4)
    E = np.concatenate([q[:, [i, (i+1) % 4]] for i in range(4)]); E = np.concatenate([E, E[:, ::-1]]); cn = np.maximum(np.bincount(E[:, 0], minlength=len(V)), 1)
    for _ in range(2): h = .5*h+.5*np.bincount(E[:, 0], h[E[:, 1]], minlength=len(V))/cn
    return h-.35
def quilt(per=.42, depth=.09):
    """stitched channels of a gambeson"""
    return lambda V, d, T: depth*(np.abs(np.sin(np.where(np.isin(d, ['uarm', 'larm']), T*2.9, V[:, 1])*np.pi/per))**.45-.6)

# ------------------------------------------------------------------ small solids -> (V, F)
def revolve(prof, n=20, c=(0, 0, 0), ax=(0, 1, 0), sx=1., sz=1.):
    prof = np.array(prof, float); m = len(prof); th = np.linspace(0, 2*np.pi, n+1); V = np.stack([np.outer(prof[:, 0], np.sin(th))*sx, np.repeat(prof[:, 1:2], n+1, 1), np.outer(prof[:, 0], np.cos(th))*sz], -1).reshape(-1, 3); F = []
    for j in range(m-1):
        for i in range(n): a, b, c_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, c_], [a, c_, b]]
    return orient(V, ax)+np.array(c, float), np.array(F)
def orient(V, ax):
    ax = np.array(ax, float); ax /= np.linalg.norm(ax); M = bc(); q = M.qfrom(np.array([0, 1., 0]), ax) if ax[1] > -.999 else np.array([1., 0, 0, 0]); return M.qrot(q, V)
def torus(R, r, n=22, m=8, c=(0, 0, 0), ax=(0, 1, 0), arc=2*np.pi):
    V, F = [], []
    for i in range(n+1):
        a = arc*i/n
        for j in range(m+1): b = 2*np.pi*j/m; V.append([(R+r*np.cos(b))*np.sin(a), r*np.sin(b), (R+r*np.cos(b))*np.cos(a)])
    for i in range(n):
        for j in range(m): a, b, c_, d = i*(m+1)+j, i*(m+1)+j+1, (i+1)*(m+1)+j+1, (i+1)*(m+1)+j; F += [[a, d, c_], [a, c_, b]]
    return orient(np.array(V), ax)+np.array(c, float), np.array(F)
def tube(pts, r, m=8, cap=True):
    P = np.array(pts, float); n = len(P); r = np.broadcast_to(np.asarray(r, float), (n,)); d = nrm(np.gradient(P, axis=0)); u = np.cross(d[0], [0, 0, 1.] if abs(d[0][2]) < .9 else [1., 0, 0]); u /= np.linalg.norm(u); V, F = [], []
    for i in range(n):
        u = u-d[i]*(u@d[i]); u /= np.linalg.norm(u); v = np.cross(d[i], u)
        for j in range(m+1): a = 2*np.pi*j/m; V.append(P[i]+(u*np.cos(a)+v*np.sin(a))*r[i])
    for i in range(n-1):
        for j in range(m): a, b, c, e = i*(m+1)+j, i*(m+1)+j+1, (i+1)*(m+1)+j+1, (i+1)*(m+1)+j; F += [[a, b, c], [a, c, e]]
    if cap:
        for i, fl in ((0, 0), (n-1, 1)):
            k = len(V); V.append(P[i])
            for j in range(m): a, b = i*(m+1)+j, i*(m+1)+j+1; F.append([k, a, b] if fl else [k, b, a])
    return np.array(V), np.array(F)
def join(*g):
    V, F, o = [], [], 0
    for v, f in g: V.append(v); F.append(np.asarray(f)+o); o += len(v)
    return np.concatenate(V), np.concatenate(F)
def frame(w, h, t, d, c=(0, 0, 0)):
    """open rectangular buckle frame with a tongue, facing +z"""
    x, y = w/2, h/2; P = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x, -y, 0]]; g = [tube([P[i], P[i+1]], t, 6) for i in range(4)]; g.append(tube([[-x, 0, t*.6], [0, 0, t*1.6], [x*1.05, 0, t*.9]], t*.6, 5)); V, F = join(*g); V[:, 2] *= d; return V+np.array(c, float), F

# ------------------------------------------------------------------ placement
def surf(B, y, ang, add=.2):
    t, R, c = B.contour(y); r = np.interp(ang, np.concatenate([t, [np.pi]]), np.concatenate([R, R[:1]]))+add; n = np.array([np.sin(ang), 0, np.cos(ang)]); return np.array([n[0]*r, y, c[1]+n[2]*r]), n
def face(V, n):
    """turn a part modelled facing +z so that it faces n (horizontal)"""
    a = np.arctan2(n[0], n[2]); c, s = np.cos(a), np.sin(a); return V@np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
def buckle2(B, y, ang, add=.34, w=.5, h=.46, mat='gold', bone='hips'):
    p, n = surf(B, y, ang, add); V, F = frame(w, h, .045, 1.); B.rigid('buckle', mat, face(V, n)+p, F, bone)
def studs(B, y, angs, add=.32, r=.05, mat='gold', bone='hips'):
    g = []
    for a in angs: p, n = surf(B, y, a, add); V, F = revolve([(0, .6*r), (r*.6, .5*r), (r, 0)], 10, ax=(0, 0, 1)); g.append((face(V, n)+p, F))
    V, F = join(*g); B.rigid('studs', mat, V, F, bone)
def limb_ring(B, bone, t0, h=.24, add=.16, mat='belt', name='strap', tilt=0., thick=.05, bk=None, n=28):
    """a strap fitted round an arm or leg, optionally buckled"""
    M = bc(); k, s = bone.split('.'); a, b = B.J[bone], B.J[f'{B.CH[k]}.{s}']; d = b-a; L = np.linalg.norm(d); d = d/L; I = np.where(np.isin(B.dom, [M.BI[bone], M.BI[f'{B.CH[k]}.{s}']] if t0 > .85 else [M.BI[bone]]))[0]; P = B.tv[I]; t = ((P-a)@d)/L; m = np.abs(t-t0) < .30/L; P = P[m]; c = P.mean(0); c = c-d*((c-a)@d-t0*L)
    u = np.array([0, 0, 1.])-d*d[2]; u /= np.linalg.norm(u); v = np.cross(d, u); q = P-c; an = np.arctan2(q@v, q@u); r = np.hypot(q@v, q@u); th = np.linspace(-np.pi, np.pi, n+1); R = np.zeros(n+1)
    for i, x in enumerate(th): w = np.abs((an-x+np.pi) % (2*np.pi)-np.pi) < .45; R[i] = np.percentile(r[w], 88) if w.any() else np.nan
    R = np.where(np.isnan(R), np.nanmean(R), R); R[-1] = R[0]; V, F, tr = [], [], []
    for o, ad, e in ((h/2-.01, add-thick, 0), (h/2, add, .0), (h/2-.03, add+thick*.4, .03), (-h/2+.03, add+thick*.4, .03), (-h/2, add, 0), (-h/2+.01, add-thick, 0)): V.append(c-d*(o+tilt*np.sin(th)[:, None])+(np.cos(th)[:, None]*u+np.sin(th)[:, None]*v)*(R+ad)[:, None]); tr += [e*.1]*(n+1)
    V = np.concatenate(V)
    for j in range(5):
        for i in range(n): a_, b_, c_, e = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a_, b_, c_], [a_, c_, e]]
    F = np.array(F); N = np.cross(V[F[:, 1]]-V[F[:, 0]], V[F[:, 2]]-V[F[:, 0]]); out = V[F].mean(1)-c; out = out-(out@d)[:, None]*d
    if (N*out).sum() < 0: F = F[:, ::-1]
    W = B.tw[I[m]][M.cKDTree(P).query(V)[1]]; B.meshes.append(M.Mesh(name, mat, V, F, W, np.stack([np.tile(th, 6), np.repeat(np.arange(6)*.1, n+1)], 1), np.array(tr)))
    if bk:
        n_ = u*np.cos(bk)+v*np.sin(bk); p = c+n_*(np.interp(bk, th, R)+add+thick*.6); G, Fg = frame(h*1.15, h*1.25, .032, 1.); ex = np.cross(-d, n_); G = G[:, :1]*ex+G[:, 1:2]*(-d)+G[:, 2:3]*n_; B.rigid('buckle', 'gold', G+p, Fg, bone)
    return c, d, u, v, R

# ------------------------------------------------------------------ hanging things (spring chains solved at run time)
def chain(B, name, bone, p0, L, segs=3, d=(0, -1, 0), kind='dangle'):
    p0 = np.array(p0, float); d = np.array(d, float); d /= np.linalg.norm(d); par = bone; ids, nm = [], []
    for g in range(segs): k = f'{name}_{g}'; ids.append(B.bone(k, par, p0+d*L*g/segs)); nm.append(k); par = k
    B.chains.append({'bones': nm, 'tip': ((p0+d*L)*.1).tolist(), 'kind': kind}); return ids
def cw(B, ids, t):
    """weights along a chain, t in 0..1"""
    n = len(ids); M = bc(); W = np.zeros((len(t), M.NB+len(B.extra))); x = np.clip(t*n, 0, n-1e-3); i = x.astype(int); f = x-i
    for k in range(len(t)): a = ids[i[k]]; b = ids[max(i[k]-1, 0)]; m = ss(0, .5, f[k]); W[k, a] += m; W[k, b] += 1-m
    return W
def strip(B, name, mat, bone, p0, L, w0, w1, n=(0, 0, 1), segs=3, rows=14, cols=4, tail=.0, wave=.03, kind='dangle', d=(0, -1, 0), bulge=0.):
    """a strap end, sash, scarf tail or veil: flat cloth on its own chain"""
    n = np.array(n, float); n /= np.linalg.norm(n); d = np.array(d, float); d /= np.linalg.norm(d); sd = np.cross(d, n); sd /= np.linalg.norm(sd); ids = chain(B, name, bone, p0, L, segs, d, kind); M = bc(); V, F, T, tr = [], [], [], []
    for j in range(rows+1):
        t = j/rows; w = w0+(w1-w0)*t
        for i in range(cols+1): x = i/cols*2-1; V.append(np.array(p0)+d*L*(t+tail*t**6*(1-abs(x)))+sd*x*w/2+n*(wave*np.sin(t*9+x*2)*t+bulge*(1-x*x))); T.append(t); tr.append(min((1-abs(x))*w/2, (1-t)*L)*.1)
    for j in range(rows):
        for i in range(cols): a, b, c, e = j*(cols+1)+i, j*(cols+1)+i+1, (j+1)*(cols+1)+i+1, (j+1)*(cols+1)+i; F += [[a, e, c], [a, c, b]]
    V = np.array(V); F = np.array(F); T = np.array(T); N = np.cross(V[F[0, 1]]-V[F[0, 0]], V[F[0, 2]]-V[F[0, 0]]); F = F if N@n > 0 else F[:, ::-1]
    B.meshes.append(M.Mesh(name, mat, V, F, cw(B, ids, T), np.stack([np.tile(np.linspace(0, w0, cols+1), rows+1), np.repeat(np.linspace(0, L, rows+1), cols+1)], 1), np.array(tr))); return ids
def hang(B, name, parts, ids, k=-1):
    """parts: [(mat, V, F)] fixed to one link of a chain"""
    M = bc()
    for mat, V, F in parts: W = np.zeros((len(V), M.NB+len(B.extra))); W[:, ids[k]] = 1; B.meshes.append(M.Mesh(name, mat, V, F, W, None, np.full(len(V), .01)))
def cord(B, name, mat, bone, p0, L, r=.03, segs=2, kind='dangle'):
    ids = chain(B, name, bone, p0, L, segs, kind=kind); t = np.linspace(0, 1, 9); V, F = tube(np.array(p0)+np.outer(t, [0, -L, 0]), r, 6); B.meshes.append(bc().Mesh(name, mat, V, F, cw(B, ids, np.clip((p0[1]-V[:, 1])/L, 0, 1)))); return ids
def fur(B, rows, mat='fur', L=.55, w=.075, n=700, a0=-np.pi, a1=np.pi, lay=.45, seed=5):
    """a pelt collar: tufts rooted on a band round the shoulders. rows: (y, add) top to bottom"""
    M = bc(); rg = np.random.default_rng(seed); P, F, UV, N, CO, R = [], [], [], [], [], []
    for k in range(n):
        a = a0+(a1-a0)*rg.random(); f = rg.random(); y = rows[0][0]+(rows[1][0]-rows[0][0])*f; ad = rows[0][1]+(rows[1][1]-rows[0][1])*f; p, nn = surf(B, y, a, ad); top = 1.0*np.exp(-((abs(p[0])-0)/1.0)**2); d = nrm(nn*(.9-lay*f)+np.array([0, -.35-lay*f, 0])+rg.normal(0, .28, 3)); sd = nrm(np.cross(d, nn+rg.normal(0, .3, 3))); l = L*(.6+.6*rg.random()); o = len(P)*1; pts = [p, p+d*l*.4, p+d*l*.75+[0, -.05*l, 0], p+d*l+[0, -.16*l, 0]]; b = sum(map(len, P)); u = rg.random()*4; sh = .6+.6*rg.random()
        P.append(np.concatenate([[q-sd*w*s_, q+sd*w*s_] for q, s_ in zip(pts, (.8, 1, .7, .15))])); N.append(np.tile(nrm(nn*.8+d*.4+[0, .3, 0]), (8, 1))); UV.append([[u+x, t] for t in (0.06, .3, .55, .85) for x in (.1, .9)]); CO.append(np.full(8, sh)); R += [p]*8
        for i in range(3): F += [[b+i*2, b+i*2+2, b+i*2+3], [b+i*2, b+i*2+3, b+i*2+1]]
    P = np.concatenate(P); I = B.torso; W = B.tw[I[B.ttree.query(np.array(R))[1]]]; B.meshes.append(M.Mesh('fur', mat, P, np.array(F), W, np.concatenate([np.array(u) for u in UV]), np.concatenate(CO), np.concatenate(N)))
