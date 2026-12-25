"""Finishing passes for the cast. Units: decimetres.
 drape   : a garment spans the hollows of the body instead of being painted on it
 settle  : outer layers are pushed clear of whatever is worn underneath
 occlude : light that reaches every vertex in the bind pose, and how sharp the surface is there
 helpers : half-rotation and twist bones, so that joints keep their volume
"""
import numpy as np
from scipy.spatial import cKDTree, ConvexHull
def nrm(v): return v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# ------------------------------------------------------------------ cut of a garment
def _rings(B, n=64):
    if hasattr(B, '_drape'): return B._drape
    P = B.tv[B.torso]; y0, y1 = B.J['hips'][1]-1.6, B.J['neck'][1]+.1; ys = np.arange(y0, y1, .12); th = np.linspace(-np.pi, np.pi, n, endpoint=False); R1, R2, C = [], [], []
    for y in ys:
        q = P[(np.abs(P[:, 1]-y) < .14) & (np.abs(P[:, 0]) < 1.9)]; c = np.array([0, (q[:, 2].max()+q[:, 2].min())/2]); xz = q[:, [0, 2]]; a = np.arctan2(xz[:, 0], xz[:, 1]-c[1]); r = np.hypot(xz[:, 0], xz[:, 1]-c[1]); R = np.full(n, np.nan)
        for i, t in enumerate(th):
            w = np.abs((a-t+np.pi) % (2*np.pi)-np.pi) < .10
            if w.any(): R[i] = np.percentile(r[w], 85)
        k = ~np.isnan(R); R = np.interp(th, np.concatenate([th[k]-2*np.pi, th[k], th[k]+2*np.pi]), np.tile(R[k], 3)); h = xz[ConvexHull(xz).vertices]; h = np.concatenate([h, h[:1]]); H = np.zeros(n)
        for i, t in enumerate(th):   # where the ray meets the taut outline
            d = np.array([np.sin(t), np.cos(t)]); a_, b_ = h[:-1]-c, h[1:]-c; e = b_-a_; den = d[0]*e[:, 1]-d[1]*e[:, 0]; den = np.where(np.abs(den) < 1e-9, 1e-9, den); s = (a_[:, 0]*e[:, 1]-a_[:, 1]*e[:, 0])/den; u = (a_[:, 0]*d[1]-a_[:, 1]*d[0])/den; ok = (u >= -.01) & (u <= 1.01) & (s > 0); H[i] = s[ok].max() if ok.any() else R[i]
        R1.append(R); R2.append(np.maximum(H, R)); C.append(c[1])
    R1, R2 = np.array(R1), np.array(R2); L = R2.copy()
    for i in range(n):   # and falls from chest to hip without following the waist all the way in
        h = np.array(ConvexHull(np.stack([np.concatenate([[0, 0], R2[:, i]]), np.concatenate([[ys[0], ys[-1]], ys])], 1)).vertices); h = h[h >= 2]-2; h = np.sort(h); L[:, i] = np.maximum(np.interp(ys, ys[h], R2[h, i]), R2[:, i])
    B._drape = (ys, th, R1, R2, L, np.array(C)); return B._drape
def drape(B, V, W, across=1., down=.35):
    """radial push for every vertex, from body outline to garment outline"""
    ys, th, R1, R2, L, C = _rings(B); n = len(th); y = np.clip((V[:, 1]-ys[0])/(ys[1]-ys[0]), 0, len(ys)-1.001); j = y.astype(int); f = y-j; cz = C[j]*(1-f)+C[j+1]*f; a = np.arctan2(V[:, 0], V[:, 2]-cz); x = (a+np.pi)/(2*np.pi)*n; i = x.astype(int) % n; g = x-np.floor(x); D = (R2-R1)*across+(L-R2)*down; k = np.array([1, 2, 3, 2, 1.])/9
    D = np.apply_along_axis(lambda c: np.convolve(np.concatenate([c[-2:], c, c[:2]]), k, 'valid'), 1, D); D = np.apply_along_axis(lambda c: np.convolve(np.concatenate([c[:1]]*2+[c]+[c[-1:]]*2), k, 'valid'), 0, D); i2 = (i+1) % n
    d = (D[j, i]*(1-f)+D[j+1, i]*f)*(1-g)+(D[j, i2]*(1-f)+D[j+1, i2]*f)*g; import build_characters as bc; t = W[:, [bc.BI[b] for b in ('hips', 'spine', 'chest')]].sum(1); top = B.J['neck'][1]; t = ss(.55, .95, t)*ss(top-.2, top-1.1, V[:, 1])*ss(B.J['uarm.L'][0]*1.02, B.J['uarm.L'][0]*.72, np.abs(V[:, 0])); r = np.stack([np.sin(a), np.zeros(len(a)), np.cos(a)], 1); return r*(np.clip(d, 0, .9)*t)[:, None]

# ------------------------------------------------------------------ layering
SHEET = 'piece skirt lathe'
def settle(B, gap=.035):
    """worn in the order they were cut: each layer clears the ones below it"""
    from build_characters import normals
    done = []; stats = []
    for m in B.meshes:
        if m.mat in ('eye', 'lash', 'teeth', 'tongue', 'hair', 'fur', 'mask') or getattr(m, 'loose', False) or m.name.startswith('gloves') or m.name in ('collar', 'ruff', 'gorget', 'cravat'): continue
        N = normals(m.V, m.F); rigid = (np.asarray(m.W) > .999).any(1).all() and not getattr(m, 'sheet', False)
        if done and not rigid:
            P = np.concatenate([d[0] for d in done]); Q = np.concatenate([d[1] for d in done]); T = cKDTree(P); V = m.V.copy(); tot = 0
            for it in range(3):
                d, i = T.query(V, k=6, distance_upper_bound=.55); ok = np.isfinite(d); i = np.where(ok, i, 0); s = ((V[:, None]-P[i])*Q[i]).sum(-1); lat = np.sqrt(np.maximum(d**2-s**2, 0)); face = (N[:, None]*Q[i]).sum(-1); w = ok & (lat < .11) & (face > .25); need = np.where(w, gap-s, 0); j = need.argmax(1); push = np.clip(need[np.arange(len(V)), j], 0, .5); dirn = Q[i[np.arange(len(V)), j]]
                if not (push > 1e-4).any(): break
                if getattr(m, 'ring', 0):   # bands and collars move as a whole column, so that their section survives
                    k = m.ring; pc = push.reshape(-1, k).max(0)
                    if m.closed: pc[0] = pc[-1] = max(pc[0], pc[-1])
                    pad = 5; g = np.array([1, 3, 6, 9, 10, 10, 10, 9, 6, 3, 1.]); g /= g.sum(); x = np.concatenate([pc[-pad-1:-1], pc, pc[1:pad+1]]) if m.closed else np.pad(pc, pad, 'edge'); mx = np.max([x[i:len(x)-4+i] for i in range(5)], 0); mx = np.pad(mx, 2, 'edge'); pc = np.convolve(mx, g, 'valid'); c = V.reshape(-1, k, 3); a = c-np.array([0, 0, c[..., 2].mean()]); a[..., 1] = 0; a = nrm(a); V = (c+a*pc[None, :, None]).reshape(-1, 3); tot += (push > 1e-4).sum(); continue
                D = dirn*push[:, None]; E = np.concatenate([m.F[:, [0, 1]], m.F[:, [1, 2]], m.F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); cn = np.maximum(np.bincount(E[:, 0], minlength=len(V)), 1)[:, None]
                for _ in range(2): A = np.zeros_like(D); np.add.at(A, E[:, 0], D[E[:, 1]]); A /= cn; D = np.where((np.linalg.norm(A, axis=1) > np.linalg.norm(D, axis=1))[:, None], A, D)
                V = V+D; tot += (push > 1e-4).sum()
            if m.N is not None and tot: m.N = None
            m.V = V; stats.append((m.name, int(tot)))
        if not rigid or m.mat in ('iron', 'plate', 'marbleplate'): c = m.V[m.F].mean(1); N = normals(m.V, m.F); fn = nrm(np.cross(m.V[m.F[:, 1]]-m.V[m.F[:, 0]], m.V[m.F[:, 2]]-m.V[m.F[:, 0]])); done.append((np.concatenate([m.V, c]), np.concatenate([N, fn])))
    return stats

# ------------------------------------------------------------------ light and wear
def occlude(B, dirs=56, res=.055):
    """sky visibility per vertex, from depth maps of the dressed figure"""
    from build_characters import normals, NB as NBASE
    rg = np.random.default_rng(4); pts = []
    for m in B.meshes:
        if m.mat in ('lash', 'teeth', 'tongue') or m.name.startswith(('veil', 'ribbon', 'bell', 'sextant', 'keys', 'cape', 'lock')): continue
        a, b, c = m.V[m.F[:, 0]], m.V[m.F[:, 1]], m.V[m.F[:, 2]]; ar = np.linalg.norm(np.cross(b-a, c-a), axis=1)/2; n = np.clip(np.ceil(ar/(res*res)*2.2), 1, 60).astype(int)
        if m.mat in ('hair', 'fur'): n = np.maximum(n//3, 1)
        if m.mat == 'hair': n = np.where(m.W[m.F[:, 0]][:, NBASE:].sum(1) > .3, 0, n)   # what swings about casts no fixed shadow
        k = np.repeat(np.arange(len(n)), n); u = np.sqrt(rg.random(len(k)))[:, None]; v = rg.random(len(k))[:, None]; pts.append(a[k]*(1-u)+b[k]*(u*(1-v))+c[k]*(u*v))
    P = np.concatenate(pts); i = np.arange(dirs)+.5; y = 1-2*i/dirs; ph = np.pi*(1+5**.5)*i; D = np.stack([np.sqrt(1-y*y)*np.cos(ph), y, np.sqrt(1-y*y)*np.sin(ph)], 1); D = D[D[:, 1] > -.55]; Vs = [m.V for m in B.meshes]; Ns = [m.N if m.N is not None else normals(m.V, m.F) for m in B.meshes]; V = np.concatenate(Vs); N = nrm(np.concatenate(Ns)); ds = np.concatenate([np.full(len(m.V), m.mat in ('cloth', 'hair', 'fur')) for m in B.meshes]); num = np.zeros((len(V), 2)); den = np.zeros((len(V), 2)); O = V+N*.05
    for d in D:
        u = nrm(np.cross(d, [0, 1., 0] if abs(d[1]) < .9 else [1., 0, 0])); w = np.cross(d, u); X = np.stack([P@u, P@w], 1); lo = X.min(0)-.2; g = np.floor((X-lo)/res).astype(int); W_ = g[:, 0].max()+4; H = g[:, 1].max()+4; z = P@d; buf = np.full(W_*H, -99.); np.maximum.at(buf, g[:, 0]*H+g[:, 1], z); c0 = N@d; c = np.abs(c0); f = (c0 > .12) | (ds & (c > .12)); k_ = np.where(c0 > 0, 0, 1)[f]; O_ = np.where((c0 > 0)[:, None], O, V-N*.05); Y = np.stack([O_[f]@u, O_[f]@w], 1); Y = (Y-lo)/res-.5; j = np.clip(np.floor(Y).astype(int), 0, [W_-2, H-2]); t = np.clip(Y-j, 0, 1); zz = O_[f]@d+.08+res*np.clip(np.sqrt(np.maximum(1-c[f]**2, 0))/np.maximum(c[f], .1), 0, 5); q = j[:, 0]*H+j[:, 1]
        vis = ((buf[q] < zz)*(1-t[:, 0])*(1-t[:, 1])+(buf[q+H] < zz)*t[:, 0]*(1-t[:, 1])+(buf[q+1] < zz)*(1-t[:, 0])*t[:, 1]+(buf[q+H+1] < zz)*t[:, 0]*t[:, 1]); k = c[f]*(1.25+.55*d[1]); num[np.where(f)[0], k_] += vis*k; den[np.where(f)[0], k_] += k
    ao = num/np.maximum(den, 1e-6); ao = np.where(ds, ao.max(1), ao[:, 0]); o = 0
    for m, v, n in zip(B.meshes, Vs, Ns):
        a = ao[o:o+len(v)]; o += len(v); E = np.concatenate([m.F[:, [0, 1]], m.F[:, [1, 2]], m.F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); cn = np.maximum(np.bincount(E[:, 0], minlength=len(v)), 1); a = .5*a+.5*np.bincount(E[:, 0], a[E[:, 1]], minlength=len(v))/cn
        e = v[E[:, 1]]-v[E[:, 0]]; L = np.maximum(np.linalg.norm(e, axis=1), 1e-6); cu = -np.bincount(E[:, 0], (e*nrm(n)[E[:, 0]]).sum(1)/L, minlength=len(v))/cn; cu = .5*cu+.5*np.bincount(E[:, 0], cu[E[:, 1]], minlength=len(v))/cn; m.ax = np.stack([np.clip(a, 0, 1), np.clip(cu*1.6+.5, 0, 1)], 1)

# ------------------------------------------------------------------ joints
def helpers(J):
    H = []
    for s in 'LR': H += [(f'j_elb.{s}', f'uarm.{s}', J[f'larm.{s}'], f'uarm.{s}', f'larm.{s}'), (f'j_kne.{s}', f'uleg.{s}', J[f'lleg.{s}'], f'uleg.{s}', f'lleg.{s}'), (f'j_sho.{s}', f'clav.{s}', J[f'uarm.{s}'], None, f'uarm.{s}'), (f'j_hip.{s}', 'hips', J[f'uleg.{s}'], 'hips', f'uleg.{s}'), (f'j_wri.{s}', f'larm.{s}', J[f'hand.{s}'], f'larm.{s}', f'hand.{s}'), (f'j_twf.{s}', f'larm.{s}', J[f'larm.{s}'], 'twist', f'larm.{s}')]
    return H
def spread(W, V, J, BI, base):
    """hand the shared part of a joint to the bone that turns half as far"""
    H = helpers(J); W = np.concatenate([W, np.zeros((len(W), len(H)))], 1)
    for k, (n, p, c, a, b) in enumerate(H):
        col = base+k; s = n[-1]
        if a == 'twist':
            q, r = J[f'larm.{s}'], J[f'hand.{s}']; d = r-q; t = ((V-q)@d)/(d@d); m = W[:, BI[b]]*ss(.15, .95, t); m = np.where(W[:, BI[b]] > .999, np.where((W > .999).any(1) & False, 0, m), m); W[:, BI[b]] -= m; W[:, col] += m; continue
        A = W[:, BI[a]] if a else W[:, BI[f'clav.{s}']]+W[:, BI['chest']]; m = np.minimum(A, W[:, BI[b]]); 
        if a: W[:, BI[a]] -= m
        else: f = m/np.maximum(A, 1e-6); W[:, BI[f'clav.{s}']] *= 1-f; W[:, BI['chest']] *= 1-f
        W[:, BI[b]] -= m; W[:, col] += 2*m
    return W
