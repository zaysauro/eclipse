"""ECLIPSE character pipeline.

Input  : MakeHuman base mesh / targets / rig weights (CC0) and KayKit Adventurers animations (CC0).
Output : assets/characters.bin  (custom container: u32 json length, json, raw buffers; gzip)
         Original costumes, armour, masks, hair and painted skin are generated here.

Run: python3 tools/build_characters.py   (set MH_DATA / KAYKIT to the cloned source repos)
"""
import os, sys, json, struct, gzip, io, collections
import numpy as np
from scipy.spatial import cKDTree
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.modules["build_characters"] = sys.modules[__name__]
from cast import CAST
import finish

MH = os.environ.get('MH_DATA', '/home/user/makehumancommunity/makehuman/makehuman/data')
KK = os.environ.get('KAYKIT', '/home/user/kaykit-game-assets/kaykit-character-pack-adventures-1.0/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb')
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- base mesh
def load_base():
    V, T, G = [], [], collections.defaultdict(list); g = None
    for l in open(f'{MH}/3dobjs/base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt'): T.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f '): G[g].append([[int(a)-1 for a in p.split('/')[:2]] for p in l.split()[1:]])
    return np.array(V), np.array(T), {k: np.array(v) for k, v in G.items()}
BV, BT, BG = load_base()
RIG = json.load(open(f'{MH}/rigs/default.mhskel'))
RW = json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
_tc = {}
def target(name):
    if name not in _tc:
        d = np.zeros_like(BV)
        for l in open(f'{MH}/targets/{name}.target'):
            if l[0] == '#' or not l.strip(): continue
            p = l.split(); d[int(p[0])] = [float(x) for x in p[1:4]]
        _tc[name] = d
    return _tc[name]

def macro(c):
    s, age = c['sex'], c.get('age', 0.0)
    out = np.zeros_like(BV)
    mus, wei = c.get('muscle', 0.5), c.get('weight', 0.5)
    def tri(x, a, b, d): # weights for min/average/max
        return {a: max(0, 1-2*x), b: 1-abs(2*x-1), d: max(0, 2*x-1)}
    for ag, aw in (('young', 1-age), ('old', age)):
        if aw <= 0: continue
        for r, w in c['race'].items(): out += target(f'macrodetails/{r}-{s}-{ag}')*w*aw
        for m, mw in tri(mus, 'minmuscle', 'averagemuscle', 'maxmuscle').items():
            for q, qw in tri(wei, 'minweight', 'averageweight', 'maxweight').items():
                w = mw*qw*aw
                if w <= 0: continue
                out += target(f'macrodetails/universal-{s}-{ag}-{m}-{q}')*w
                out += target(f'macrodetails/proportions/{s}-{ag}-{m}-{q}-idealproportions')*w*c.get('ideal', .8)
                h = c.get('height', 0.0)
                if h: out += target(f'macrodetails/height/{s}-{ag}-{m}-{q}-{"max" if h>0 else "min"}height')*w*abs(h)
    for t, w in c.get('shape', {}).items():
        if '~' in t:   # left/right pair
            for lr in 'lr': out += target(t.replace('~', lr))*w
        else: out += target(t)*w
    return out

# ---------------------------------------------------------------- skeleton
S2 = ['L', 'R']
BONES = [('hips', None, 'root', ['root', 'pelvis.L', 'pelvis.R']),
         ('spine', 'hips', 'spine04', ['spine05', 'spine04']),
         ('chest', 'spine', 'spine02', ['spine03', 'spine02', 'spine01', 'breast.L', 'breast.R']),
         ('neck', 'chest', 'neck01', ['neck01', 'neck02', 'neck03']),
         ('head', 'neck', 'head', ['*'])]
for s in S2:
    BONES += [(f'eye.{s}', 'head', f'eye.{s}', [f'eye.{s}']),
      (f'clav.{s}', 'chest', f'clavicle.{s}', [f'clavicle.{s}', f'shoulder01.{s}']),
      (f'uarm.{s}', f'clav.{s}', f'upperarm01.{s}', [f'upperarm01.{s}', f'upperarm02.{s}']),
      (f'larm.{s}', f'uarm.{s}', f'lowerarm01.{s}', [f'lowerarm01.{s}', f'lowerarm02.{s}']),
      (f'hand.{s}', f'larm.{s}', f'wrist.{s}', [f'wrist.{s}']+[f'metacarpal{i}.{s}' for i in range(1, 5)]),
      (f'f1.{s}', f'hand.{s}', f'finger3-1.{s}', [f'finger{i}-1.{s}' for i in range(2, 6)]),
      (f'f2.{s}', f'f1.{s}', f'finger3-2.{s}', [f'finger{i}-2.{s}' for i in range(2, 6)]),
      (f'f3.{s}', f'f2.{s}', f'finger3-3.{s}', [f'finger{i}-3.{s}' for i in range(2, 6)]),
      (f't1.{s}', f'hand.{s}', f'finger1-1.{s}', [f'finger1-1.{s}']),
      (f't2.{s}', f't1.{s}', f'finger1-2.{s}', [f'finger1-2.{s}', f'finger1-3.{s}']),
      (f'uleg.{s}', 'hips', f'upperleg01.{s}', [f'upperleg01.{s}', f'upperleg02.{s}']),
      (f'lleg.{s}', f'uleg.{s}', f'lowerleg01.{s}', [f'lowerleg01.{s}', f'lowerleg02.{s}']),
      (f'foot.{s}', f'lleg.{s}', f'foot.{s}', [f'foot.{s}']),
      (f'toes.{s}', f'foot.{s}', f'toe3-1.{s}', [f'toe{i}-{j}.{s}' for i in range(1, 6) for j in range(1, 4) if not (i == 1 and j == 3)])]
BN = [b[0] for b in BONES]; BI = {n: i for i, n in enumerate(BN)}; NB = len(BN)
def base_weights():
    W = np.zeros((len(BV), NB)); used = set()
    for n, _, _, src in BONES:
        for q in src:
            if q != '*': used.add(q)
    for n, _, _, src in BONES:
        for q in (src if src != ['*'] else [k for k in RW if k not in used]):
            for i, w in RW.get(q, []): W[i, BI[n]] += w
    bad = np.where(W.sum(1) < 1e-4)[0]
    good = np.unique(BG['body'][:, :, 0])
    good = good[W[good].sum(1) > 1e-4]
    if len(bad): W[bad] = W[good[cKDTree(BV[good]).query(BV[bad])[1]]]
    for s in S2:   # eyeballs rotate with their own bones; everything on the lids stays on the head
        idx = np.unique(BG[f'helper-{s.lower()}-eye'][:, :, 0]); W[idx] = 0; W[idx, BI[f'eye.{s}']] = 1
    for k in ('helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'):
        idx = np.unique(BG[k][:, :, 0]); W[idx] = 0; W[idx, BI['head']] = 1
    b = np.unique(BG['body'][:, :, 0]); 
    for s in S2: W[b, BI['head']] += W[b, BI[f'eye.{s}']]; W[b, BI[f'eye.{s}']] = 0
    return W/W.sum(1, keepdims=True)
BW = base_weights()

def joints(V):
    J = {}
    for n, _, src, _ in BONES:
        J[n] = V[RIG['joints'][RIG['bones'][src]['head']]].mean(0)
    J['hips'] = (J['uleg.L']+J['uleg.R'])/2 + [0, .15, 0]
    for s in S2:
        J[f'handtip.{s}'] = V[RIG['joints'][RIG['bones'][f'finger3-3.{s}']['tail']]].mean(0)
        J[f'toetip.{s}'] = V[RIG['joints'][RIG['bones'][f'toe3-3.{s}']['tail']]].mean(0)
    J['headtop'] = V[RIG['joints'][RIG['bones']['head']['tail']]].mean(0)
    return J

# ---------------------------------------------------------------- mesh helpers
def tris(q):
    q = np.asarray(q); return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def normals(V, F):
    n = np.zeros_like(V); a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b-a, c-a)
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def subdiv(V, Q, W):
    """one Catmull-Clark style split of a quad mesh (positions smoothed afterwards)"""
    Q = np.asarray(Q); E = np.concatenate([Q[:, [i, (i+1) % 4]] for i in range(4)])
    Es = np.sort(E, 1); u, inv = np.unique(Es, axis=0, return_inverse=True); inv = inv.reshape(-1)
    n, m = len(V), len(Q)
    fp = V[Q].mean(1); ep = V[u].mean(1)
    NV = np.concatenate([V, ep, fp]); NW = np.concatenate([W, W[u].mean(1), W[Q].mean(1)])
    e = inv.reshape(4, m).T + n; f = np.arange(m)+n+len(u)
    NQ = np.concatenate([np.stack([Q[:, i], e[:, i], f, e[:, (i+3) % 4]], 1) for i in range(4)])
    return NV, NQ, NW
def lap(V, Q, it, lam=.5, pin=None):
    Q = np.asarray(Q); E = np.concatenate([Q[:, [i, (i+1) % Q.shape[1]]] for i in range(Q.shape[1])]); E = np.concatenate([E, E[:, ::-1]])
    cnt = np.bincount(E[:, 0], minlength=len(V))[:, None].astype(float); V = V.copy()
    for _ in range(it):
        s = np.zeros_like(V); np.add.at(s, E[:, 0], V[E[:, 1]])
        d = np.where(cnt > 0, s/np.maximum(cnt, 1)-V, 0)
        if pin is not None: d[pin] = 0
        V += lam*d
    return V
def noise3(P, f, seed=0):
    """cheap smooth value noise"""
    P = P*f + seed*17.13; i = np.floor(P).astype(np.int64); f_ = P-i; u = f_*f_*(3-2*f_); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = (i[..., 0]+dx)*374761393 + (i[..., 1]+dy)*668265263 + (i[..., 2]+dz)*2147483647
                h = (h ^ (h >> 13))*1274126177; h = ((h ^ (h >> 16)) & 0xffff)/65535.
                r = r + h*(u[..., 0] if dx else 1-u[..., 0])*(u[..., 1] if dy else 1-u[..., 1])*(u[..., 2] if dz else 1-u[..., 2])
    return r
def fbm(P, f, o=4, seed=0): return sum(noise3(P, f*2**i, seed+i)*.5**i for i in range(o))/sum(.5**i for i in range(o))
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

class Mesh:
    def __init__(s, name, mat, V, F, W, uv=None, trim=None, N=None, morph=None, color=None):
        s.name, s.mat, s.V, s.F, s.W = name, mat, np.asarray(V, float), np.asarray(F, int), W
        s.uv = uv if uv is not None else np.zeros((len(V), 2)); s.trim = trim if trim is not None else np.full(len(V), 1.)
        s.N = N; s.morph = morph or {}; s.color = color

class Builder:
    def __init__(s, cfg):
        s.c = cfg; s.V = BV + macro(cfg)
        gy = s.V[np.unique(BG['joint-ground'][:, :, 0])].mean(0)[1]; s.V = s.V - [0, gy, 0]
        cfg.setdefault('head', .955)
        if cfg.get('head'):   # heroic proportion: the head is scaled about the top of the neck
            c0 = joints(s.V)['head']; hw = BW[:, [BI['head'], BI['eye.L'], BI['eye.R']]].sum(1)[:, None]; s.V = s.V+(s.V-c0)*(cfg['head']-1)*hw
        s.J = joints(s.V); s.W = BW; s.extra = []; s.meshes = []; s.chains = []
        q = BG['helper-tights'][:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(q.shape)
        tv, tq, tw = subdiv(s.V[u], q, s.W[u]); tv = lap(tv, tq, 3, .5)
        s.tv, s.tq, s.tw = tv, tq, tw; s.tn = normals(tv, tris(tq)); s.dom = tw.argmax(1)
        s.tt = s.along(tv, s.dom)
        torso = np.isin(s.dom, [BI[b] for b in ('hips', 'spine', 'chest', 'uleg.L', 'uleg.R')])
        s.torso = np.where(torso)[0]; s.tree = cKDTree(tv); s.ttree = cKDTree(tv[s.torso])
    def bone(s, n, par, pos): s.extra.append((n, par, np.asarray(pos, float))); return NB+len(s.extra)-1
    CH = {'uarm': 'larm', 'larm': 'hand', 'uleg': 'lleg', 'lleg': 'foot', 'foot': 'toes', 'hand': 'handtip', 'clav': 'uarm', 'toes': 'toetip'}
    def along(s, P, dom):
        t = np.zeros(len(P))
        for i in np.unique(dom):
            n = BN[i].split('.')
            if n[0] in s.CH:
                a, b = s.J[BN[i]], s.J[f'{s.CH[n[0]]}.{n[1]}']; d = b-a
                m = dom == i; t[m] = ((P[m]-a)@d)/(d@d)
        return t
    # cloth piece cut from the body suit ------------------------------------------------
    def piece(s, name, mat, sel, off=.1, smooth=2, folds=0., rim=.05, shape=None, thick=True, drape=None, sleeve=0.):
        fc = s.tv[s.tq].mean(1); fw = s.tw[s.tq].mean(1); fd = fw.argmax(1); ft = s.along(fc, fd)
        bn = np.array([BN[i].split('.')[0] for i in fd])
        q = s.tq[sel(fc, bn, ft)]
        if not len(q): raise ValueError('empty piece '+name)
        u, inv = np.unique(q, return_inverse=True); q = inv.reshape(q.shape)
        V, W, N, T = s.tv[u], s.tw[u], s.tn[u], s.tt[u]; d = np.array([BN[i].split('.')[0] for i in s.dom[u]])
        E = np.sort(np.concatenate([q[:, [i, (i+1) % 4]] for i in range(4)]), 1); ue, c = np.unique(E, axis=0, return_counts=True)
        be = ue[c == 1]; border = np.unique(be)
        # smooth the ragged cut
        if len(border):
            nb = collections.defaultdict(list)
            for a, b in be: nb[a].append(b); nb[b].append(a)
            for _ in range(6):
                nv = V.copy()
                for b in border: nv[b] = .5*V[b]+.5*V[nb[b]].mean(0)
                V = nv
        o = np.full(len(V), float(off))
        if shape is not None: o = o + shape(V, d, T)
        if sleeve:   # room in the arm: full above the elbow and at the forearm, gathered at the joints
            o = o+sleeve*np.isin(d, ['uarm', 'larm'])*(np.where(d == 'uarm', np.sin(np.clip(T, 0, 1)*np.pi)**.7*ss(.05, .5, T), .35+.65*np.sin(np.clip(T*1.15, 0, 1)*np.pi)))
        V = V + N*o[:, None]
        if drape: import finish; V = V+finish.drape(s, V, W, *drape)
        V = lap(V, q, smooth, .5, border)
        if folds:
            import tailor; V = V+normals(V, tris(q))*(folds*tailor.wrinkle(s, V, s.dom[u], T, q))[:, None]
        bd = cKDTree(V[border]).query(V)[0] if len(border) else np.full(len(V), 9.)
        F = tris(q)
        if thick and len(border) and rim:
            NN = normals(V, F); base = len(V); idx = {b: base+i for i, b in enumerate(border)}
            V = np.concatenate([V, V[border]-NN[border]*rim*1.6]); W = np.concatenate([W, W[border]]); bd = np.concatenate([bd, bd[border]])
            de = {(a, b) for f in F for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0]))}
            ex = []
            for a, b in be:
                if (a, b) not in de: a, b = b, a
                ex += [[b, a, idx[a]], [b, idx[a], idx[b]]]
            F = np.concatenate([F, np.array(ex)])
        ang = np.arctan2(V[:, 0], V[:, 2]); uv = np.stack([V[:, 0]+V[:, 2]*.7, V[:, 1]], 1)
        s.meshes.append(Mesh(name, mat, V, F, W, uv, bd*.1))
    def contour(s, y, n=48, idx=None, band=.22):
        idx = s.torso if idx is None else idx; P = s.tv[idx]; m = np.abs(P[:, 1]-y) < band; P = P[m]
        c = np.array([0, (P[:, 2].max()+P[:, 2].min())/2]); a = np.arctan2(P[:, 0], P[:, 2]-c[1]); r = np.hypot(P[:, 0], P[:, 2]-c[1])
        th = np.linspace(-np.pi, np.pi, n, endpoint=False); R = np.zeros(n)
        for i, t in enumerate(th):
            d = np.abs((a-t+np.pi) % (2*np.pi)-np.pi); w = d < .22; R[i] = np.percentile(r[w], 90) if w.any() else np.nan
        R = np.where(np.isnan(R), np.nanmean(R), R); k = np.array([1, 2, 3, 2, 1])/9
        R = np.convolve(np.concatenate([R[-2:], R, R[:2]]), k, 'valid'); return th, R, c
    def lathe(s, name, mat, rows, a0=-np.pi, a1=np.pi, n=48, weights='torso', idx=None, uvs=(6, 1)):
        """rows: list of (y, contour_y, scale, add, zshift)"""
        closed = abs((a1-a0)-2*np.pi) < 1e-6; th = np.linspace(a0, a1, n+1); V = []; cs = {}
        for y, cy, sc, ad, zs in rows:
            if cy not in cs: cs[cy] = s.contour(cy, idx=idx)
            t, R, c = cs[cy]; r = np.interp(th, np.concatenate([t, [np.pi]]), np.concatenate([R, R[:1]]))*sc+ad
            V.append(np.stack([np.sin(th)*r, np.full(n+1, y) if np.isscalar(y) else y(th), c[1]+np.cos(th)*r+zs], 1))
        V = np.array(V); m = len(rows); F = []
        for j in range(m-1):
            for i in range(n):
                a, b, c_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, c_], [a, c_, b]]
        pr = np.stack([np.hypot(V[:, n//2, 0], V[:, n//2, 2]-c[1]), V[:, n//2, 1]], 1); q_ = np.roll(pr, -1, 0)
        if (pr[:, 0]*q_[:, 1]-q_[:, 0]*pr[:, 1]).sum() > 0: F = [[f[0], f[2], f[1]] for f in F]   # the outside is always the front
        P = V.reshape(-1, 3); uv = np.stack([np.tile(np.linspace(0, uvs[0], n+1), m), np.repeat(np.linspace(0, uvs[1], m), n+1)], 1)
        I = s.torso if weights == 'torso' else np.arange(len(s.tv)); tr = s.ttree if weights == 'torso' else s.tree
        W = s.tw[I[tr.query(P)[1]]]
        L = np.repeat(np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(V[:, 0], axis=0), axis=1))]), n+1)
        trim = np.minimum(L, L.max()-L)*.1
        if not closed: trim = np.minimum(trim, np.minimum(np.tile(np.arange(n+1), m), np.tile(n-np.arange(n+1), m))*.012)
        N = normals(P, np.array(F))
        if closed:
            for j in range(m): a, b = j*(n+1), j*(n+1)+n; N[a] = N[b] = (N[a]+N[b])/np.linalg.norm(N[a]+N[b])
        M = Mesh(name, mat, P, F, W, uv, trim, N); M.ring = n+1; M.closed = closed; s.meshes.append(M); return M, V
    # simulated cloth: panel hanging from hips / shoulders, skinned to bone chains ------------
    def skirt(s, name, mat, y0, y1, a0, a1, flare=.9, chains=8, segs=3, rows=16, n=56, ragged=0., parent='hips', top_add=.2, gather=.06, hem=None, share=None, over=.09, under=None):
        th = np.linspace(a0, a1, n+1); t, R, c = s.contour(y0)
        r0 = np.interp(th, np.concatenate([t, [np.pi]]), np.concatenate([R, R[:1]]))+top_add
        tt, R2, c2 = s.contour(s.J['hips'][1]); r2 = np.interp(th, np.concatenate([tt, [np.pi]]), np.concatenate([R2, R2[:1]]))+top_add+.05
        yl = y1 + (hem(th) if hem else 0) + ragged*(noise3(np.stack([th*9, th*0, th*0], 1), 1, 5)-.4)*2
        V = np.zeros((rows+1, n+1, 3)); hy = s.J['hips'][1]
        for j in range(rows+1):
            v = j/rows; y = y0+(yl-y0)*v
            k = ss(y0, hy, y) if False else np.clip((y0-y)/max(y0-hy, 1e-3), 0, 1); r = r0*(1-k)+np.maximum(r2, r0)*k
            below = np.clip((hy-y)/8., 0, 2); r = r+flare*below*3+gather*np.sin(th*chains*2.0+.6)*ss(0, .8, v)*(1+v*1.5)
            if share is not None:   # cut over the first layer, never through it
                b = s.skirts[share]; vb = np.clip((b[4]-y)/(b[4]-b[5]), 0, 1); tb = ((th-b[1]) % (2*np.pi+1e-6)); g = b[6]; fi = vb*(len(g)-1); i0 = np.minimum(fi.astype(int), len(g)-2); fj = np.clip(tb/b[2], 0, 1)*(g.shape[1]-1); j0 = np.minimum(fj.astype(int), g.shape[1]-2); fi, fj = fi-i0, fj-j0
                r = np.maximum(r, (g[i0, j0]*(1-fi)+g[i0+1, j0]*fi)*(1-fj)+(g[i0, j0+1]*(1-fi)+g[i0+1, j0+1]*fi)*fj+over)
            V[j] = np.stack([np.sin(th)*r, y, c[1]+np.cos(th)*r], 1)
        P = V.reshape(-1, 3); W = np.zeros((len(P), NB+len(s.extra)+chains*segs+8))
        closed = abs(a1-a0-2*np.pi) < 1e-3
        ca = np.linspace(a0, a1, chains, endpoint=not closed); ids = np.zeros((chains, segs), int); base = NB+len(s.extra); xa = a0; xs = a1-a0; cl = closed
        if share is not None:  # a second layer cut over the first moves on the same bones, so it can never swim through it
            ids, xa, xs, cl, sy0, sy1 = s.skirts[share][:6]; chains, segs = ids.shape
        for k, a in enumerate(ca if share is None else []):
            col = int(round((a-a0)/(a1-a0)*n)); par = parent; names = []
            for g in range(segs):
                p = V[int(round(rows*(.12+.88*g/segs))), col]; nm = f'{name}_{k}_{g}'; ids[k, g] = s.bone(nm, par, p); par = nm; names.append(nm)
            s.chains.append({'bones': names, 'tip': (V[rows, col]*.1).tolist(), 'kind': 'skirt'})
        if share is None: s.__dict__.setdefault('skirts', {})[name] = (ids, a0, a1-a0, closed, y0, y1, np.hypot(V[..., 0], V[..., 2]-c[1])); sy0, sy1 = y0, y1
        top = s.tw[s.torso[s.ttree.query(P)[1]]]
        for j in range(rows+1):
            for i in range(n+1):
                v = j/rows if share is None else float(np.clip((sy0-V[j, i, 1])/(sy0-sy1), 0, 1)); g = np.clip((v-.12)/.88*segs-.0, 0, segs-1e-3); gi = int(g); gf = g-gi; blend = ss(.02, .2, v)
                q = j*(n+1)+i; x = ((th[i]-xa) % (2*np.pi+1e-6))/xs*(chains if cl else chains-1); k0 = int(x) % chains; k1 = (k0+1) % chains if cl else min(k0+1, chains-1); f = x-int(x)
                W[q, :NB] = top[q]*(1-blend)
                g1 = max(gi-1, 0); m = ss(0, .6, gf)
                for kk, w in ((k0, 1-f), (k1, f)):
                    W[q, ids[kk, gi]] += blend*w*m; W[q, ids[kk, g1]] += blend*w*(1-m)
        F = []
        for j in range(rows):
            for i in range(n):
                if under and abs(th[i]+th[i+1])*.5 > under and j < rows*.8: continue   # hidden for good beneath the layer above
                a, b, c_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, c_], [a, c_, b]]
        uv = np.stack([np.tile(np.linspace(0, (a1-a0)*1.6, n+1), rows+1), np.repeat(np.linspace(0, 3, rows+1), n+1)], 1)
        e = np.repeat(np.arange(rows, -1, -1), n+1)*(y0-y1)/rows*.1; side = np.minimum(np.tile(np.arange(n+1), rows+1), np.tile(n-np.arange(n+1), rows+1))*.014 if not closed else 9
        s.meshes.append(Mesh(name, mat, P, F, W, uv, np.minimum(e, side)))
    def cape(s, name, mat, y1, half=1.35, chains=5, segs=4, rows=18, n=24, x0=0., spread=.35, ragged=0., back=.35, clear=0.):
        ys = s.J['uarm.L'][1]+.35; t = np.linspace(-1, 1, n+1); V = np.zeros((rows+1, n+1, 3))
        bz = s.tv[s.torso][np.abs(s.tv[s.torso][:, 1]-(ys-1.)) < .4][:, 2].min()
        yl = y1+ragged*(noise3(np.stack([t*7, t*0, t*0], 1), 1, 2)-.4)*2
        for j in range(rows+1):
            v = j/rows; w = half*(1+spread*v); top = ys-.28*t**2-.05
            V[j] = np.stack([x0+t*w, top+(yl-top)*v, bz-.18-clear-back*np.sqrt(v)-.12*np.cos(t*9)*v+.62*t**2*(1-v)*(1)+(.18 if clear > .3 else .55)*(1-ss(0, .12, v))], 1)
        P = V.reshape(-1, 3); W = np.zeros((len(P), NB+len(s.extra)+chains*segs+8)); ids = np.zeros((chains, segs), int)
        for k in range(chains):
            col = int(round(k/(chains-1)*n)); par = 'chest'; names = []
            for g in range(segs):
                nm = f'{name}_{k}_{g}'; ids[k, g] = s.bone(nm, par, V[int(round(rows*(.1+.9*g/segs))), col]); par = nm; names.append(nm)
            s.chains.append({'bones': names, 'tip': (V[rows, col]*.1).tolist(), 'kind': 'cape'})
        for j in range(rows+1):
            v = j/rows; g = np.clip((v-.1)/.9*segs, 0, segs-1e-3); gi = int(g); gf = g-gi; blend = ss(.02, .16, v)
            for i in range(n+1):
                q = j*(n+1)+i; x = i/n*(chains-1); k0 = min(int(x), chains-2); f = x-k0; W[q, BI['chest']] = 1-blend; g1 = max(gi-1, 0); m = ss(0, .6, gf)
                for kk, w in ((k0, 1-f), (k0+1, f)): W[q, ids[kk, gi]] += blend*w*m; W[q, ids[kk, g1]] += blend*w*(1-m)
        F = []
        for j in range(rows):
            for i in range(n):
                a, b, c_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, c_, d], [a, b, c_]]
        uv = np.stack([np.tile(np.linspace(0, 3, n+1), rows+1), np.repeat(np.linspace(0, 4, rows+1), n+1)], 1)
        e = np.minimum(np.repeat(np.arange(rows, -1, -1), n+1)*.045, np.minimum(np.tile(np.arange(n+1), rows+1), np.tile(n-np.arange(n+1), rows+1))*.022)
        s.meshes.append(Mesh(name, mat, P, F, W, uv, e))
    # rigid parts -----------------------------------------------------------------------
    def rigid(s, name, mat, V, F, bone, trim=None, uv=None):
        W = np.zeros((len(V), NB)); W[:, BI[bone]] = 1; s.meshes.append(Mesh(name, mat, V, F, W, uv, trim))
    def dome(s, name, mat, center, axis, r, h, bone, lames=1, squash=1., n=40, m=12, cover=1.5, fwd=(0, 0, 1)):
        """pauldron / knee style layered dome plate"""
        ax = np.asarray(axis, float); ax /= np.linalg.norm(ax); f = np.asarray(fwd, float); f -= ax*(f@ax); f /= np.linalg.norm(f); sd = np.cross(ax, f)
        for L in range(lames):
            V = []; F = []; rr = r*(1+.10*L); cc = np.asarray(center)-ax*h*.36*L
            t0 = 0 if L == 0 else .55*np.pi/2*1.05; t1 = (cover if L == 0 else cover+.08)*np.pi/4*1.15
            for j in range(m+1):
                p = t0+(t1-t0)*j/m; lip = .06*r*ss(.8, 1, j/m)
                for i in range(n+1):
                    a = 2*np.pi*i/n; V.append(cc+ax*np.cos(p)*h+(f*np.cos(a)*squash+sd*np.sin(a))*(np.sin(p)*rr+lip))
            for j in range(m):
                for i in range(n):
                    a, b, c, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, c], [a, c, b]]
            V = np.array(V); tr = np.repeat(np.arange(m, -1, -1), n+1)*r*(t1-t0)/m*.1
            uv = np.stack([np.tile(np.linspace(0, 4, n+1), m+1), np.repeat(np.linspace(0, 1, m+1), n+1)], 1)
            s.rigid(f'{name}{L}', mat, V, F, bone, tr, uv)
    def shell(s, name, mat, keep, off=.04, smooth=1):
        """tight layer over the real body mesh (gloves, wraps)"""
        q = s.skin(keep)[:, :, 0]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(q.shape); N = normals(s.V, tris(BG['body'][:, :, 0]))[u]
        V = lap(s.V[u]+N*off, q, smooth, .4); E = np.sort(np.concatenate([q[:, [i, (i+1) % 4]] for i in range(4)]), 1); ue, cn = np.unique(E, axis=0, return_counts=True); b = np.unique(ue[cn == 1])
        s.meshes.append(Mesh(name, mat, V, tris(q), s.W[u], np.stack([V[:, 0]+V[:, 2], V[:, 1]], 1), cKDTree(V[b]).query(V)[0]*.1 if len(b) else None))
    # body skin -------------------------------------------------------------------------
    def skin(s, keep):
        q = BG['body']; fc = s.V[q[:, :, 0]].mean(1); fw = s.W[q[:, :, 0]].mean(1); bn = np.array([BN[i].split('.')[0] for i in fw.argmax(1)]); ft = s.along(fc, fw.argmax(1))
        return q[keep(fc, bn, ft)]
    def split_uv(s, q):
        fl = q.reshape(-1, 2); u, inv = np.unique(fl, axis=0, return_inverse=True); return u[:, 0], BT[u[:, 1]], tris(inv.reshape(-1, 4))
MORPHS = {'blink': [('eye-left-closure', 1), ('eye-right-closure', 1)], 'wide': [('eye-left-opened-up', 1), ('eye-right-opened-up', 1)],
          'browDown': [('eyebrows-left-down', 1), ('eyebrows-right-down', 1)], 'browUp': [('eyebrows-left-inner-up', 1), ('eyebrows-right-inner-up', 1)],
          'smile': [('mouth-corner-puller', 1)], 'open': [('mouth-open', .8)], 'sad': [('mouth-depression', 1)], 'purse': [('mouth-pursing', 1)]}
def morph(n, race): return sum(target(f'expression/units/{race}/{t}')*w for t, w in MORPHS[n])

# ---------------------------------------------------------------- skin painting in UV space
def raster(uv, F, attrs, size):
    img = np.zeros((size, size, attrs.shape[1])); mask = np.zeros((size, size), bool); P = uv*[size, -size]+[0, size]
    for f in F:
        a, b, c = P[f]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size-1), min(y1, size-1)
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1+1)+.5, np.arange(y0, y1+1)+.5); d = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d) < 1e-9: continue
        w1 = ((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/d; w2 = ((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/d; w0 = 1-w1-w2; m = (w0 > -.05) & (w1 > -.05) & (w2 > -.05)
        yy, xx = np.where(m); v = w0[m][:, None]*attrs[f[0]]+w1[m][:, None]*attrs[f[1]]+w2[m][:, None]*attrs[f[2]]
        img[yy+y0, xx+x0] = v; mask[yy+y0, xx+x0] = True
    return img, mask
def rgb(h): return np.array([int(h[i:i+2], 16) for i in (1, 3, 5)])/255.
def hairline(B, P):
    """>0 inside the hair-covered scalp. P in dm."""
    eye = B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0); top = B.J['headtop'][1]; hc = np.array([0, eye[1]+.25, eye[2]-.95])
    d = P-hc; az = np.abs(np.arctan2(d[..., 0], d[..., 2])); h = P[..., 1]-eye[1]; H = 1.28
    front = .74+B.c.get('forehead', 0); side = .18; back = -.62
    line = np.where(az < .75, front-(az/.75)**3*.22, np.where(az < 1.75, (front-.22)+(side-(front-.22))*ss(.75, 1.35, az)+.10*np.exp(-((az-1.62)/.16)**2), side+(back-side)*ss(1.75, 2.35, az)))
    return h-line*H*.82
def paint_skin(B, vi, uv, F, size=1024):
    c = B.c; sk = c['skin']; V = B.V[vi]; N = normals(B.V, tris(BG['body'][:, :, 0]))[vi]
    mag = lambda n: np.linalg.norm(target(n), axis=1)
    lip = mag('mouth/mouth-upperlip-volume-incr')+mag('mouth/mouth-lowerlip-volume-incr'); lip = np.clip(lip/np.percentile(lip[lip > 0], 85), 0, 1)
    lid = mag('expression/units/caucasian/eye-left-closure')+mag('expression/units/caucasian/eye-right-closure'); lid = np.clip(lid/lid.max(), 0, 1)
    A = np.concatenate([V, N, lip[vi][:, None], lid[vi][:, None]], 1); img, mask = raster(uv, F, A, size)
    P, Nn, lp, ld = img[..., :3], img[..., 3:6], img[..., 6], img[..., 7]
    eye = B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0); base = rgb(sk['base']); red = rgb(sk['red']); dark = rgb(sk['dark'])
    n1, n2, n3 = fbm(P, 1.3, 4, 1), fbm(P, 9, 3, 2), fbm(P, 38, 2, 9); col = np.ones(P.shape)*base
    col = col*(1+(n1-.5)*.22+(n2-.5)*.14+(n3-.5)*.10)[..., None]
    def mix(col, k, m): m = np.clip(m, 0, 1)[..., None]; return col*(1-m)+k*m
    ax = np.abs(P[..., 0]); dy = P[..., 1]-eye[1]; fr = ss(eye[2]-.55, eye[2]-.1, P[..., 2]); hd = ss(eye[1]-2.4, eye[1]-1.6, P[..., 1])
    col = mix(col, red, fr*np.exp(-((ax-.52)/.26)**2-((dy+.42)/.28)**2)*sk.get('blush', .45))
    col = mix(col, red, fr*np.exp(-((ax)/.16)**2-((dy+.45)/.16)**2)*sk.get('blush', .45)*.9)
    col = mix(col, dark, fr*np.exp(-((ax-abs(eye[0]))/.23)**2-((dy+.13)/.10)**2)*sk.get('bags', .3))
    col = mix(col, dark, ld*.35*fr); col = mix(col, dark*.45, fr*np.exp(-((dy-.02)/.13)**2-((ax-abs(eye[0]))/.21)**2)*sk.get('liner', .35)*ld)
    lipc = rgb(sk['lip']); col = mix(col, lipc*(1+(n2[..., None]-.5)*.3), ss(.25, .75, lp)*sk.get('lipk', .7)*fr)
    col = mix(col, dark, np.clip(-Nn[..., 1], 0, 1)*.25*hd)
    col = col*(1-.22*np.clip(fbm(P*[1, .35, 1], 7, 2, 4)-.62, 0, 1)[..., None]*3*sk.get('age', 0))
    if sk.get('freckles'): col = mix(col, dark, ss(.74, .80, noise3(P, 44, 4))*fr*np.exp(-((dy+.32)/.3)**2)*sk['freckles'])
    if sk.get('stubble'): col = mix(col, rgb(c['hairc'])*.8, hd*ss(.25, -.35, dy+.62)*ss(-2.2, -1.7, dy)*ss(-.6, .4, Nn[..., 2]+.5)*(.6+.8*n3)*sk['stubble']*(1-ss(.3, .7, lp)))
    # brows: individually jittered strokes in front projection
    hc = rgb(c['hairc'])*.75 if 'browc' not in c else rgb(c['browc']); bx = (ax-(abs(eye[0])-.17))/.48; arc = .285+.085*np.sin(np.clip(bx, 0, 1)*np.pi*.62)-.05*np.clip(bx, 0, 1)**3+c.get('brow_y', 0)
    thick = .052*(1.05-.75*np.clip(bx, 0, 1))*c.get('brow', 1); st = noise3(np.stack([ax*30+dy*22, dy*12, P[..., 2]*0], -1), 1, 3)
    bm = ss(-.06, .08, bx)*ss(1.05, .85, bx)*np.clip(1.35-np.abs(dy-arc)/thick, 0, 1)*(.45+.75*st)*ss(eye[2]-.5, eye[2]-.2, P[..., 2]); col = mix(col, hc, bm*1.25)
    # scalp shadow
    if c.get('hair', 'none') != 'none': col = mix(col, rgb(c['hairc'])*.55, ss(-.05, .14, hairline(B, P)+(n2-.5)*.16)*c.get('scalp', .95))
    for sc in sk.get('scars', []):  # polyline scars, dm relative to eye mid
        p = np.stack([P[..., 0], dy], -1); a, b = np.array(sc[:2]), np.array(sc[2:4]); d = b-a; t = np.clip(((p-a)@d)/(d@d), 0, 1); D = np.linalg.norm(p-(a+t[..., None]*d), axis=-1)+(n2-.5)*.012
        k = rgb(sc[4]) if len(sc) > 4 else base*.6+red*.5; col = mix(col, k, fr*ss(.034, .012, D)*.8)
    if sk.get('gold'):  # kintsugi fractures
        cr = np.abs(fbm(P, 1.6, 3, 21)-.5); col = mix(col, rgb('#e8b04a'), ss(.014, .004, cr)*sk['gold'])
    im = Image.fromarray((np.clip(col, 0, 1)*255).astype(np.uint8)); m = Image.fromarray((mask*255).astype(np.uint8))
    out = im
    for r in (3, 5, 9, 17):  # dilate past UV seams
        bl = im.filter(ImageFilter.MaxFilter(r)); out = Image.composite(out, bl, m); 
    b = io.BytesIO(); out.save(b, 'JPEG', quality=88); return b.getvalue()

# ---------------------------------------------------------------- hair
def grow_hair(B):
    c = B.c; H = c.get('hair', 'none')
    if H == 'none': return
    st = c['hairstyle']; nrm3 = lambda v: v/(np.linalg.norm(v)+1e-9)
    def crom(C, n):
        from scipy.interpolate import CubicSpline; u_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]); return CubicSpline(u_/u_[-1], C)(np.linspace(0, 1, n))
    q = BG['body'][:, :, 0]; hv = B.W[:, BI['head']] > .5; F = tris(q[hv[q].all(1)]); FC = B.V[F].mean(1); sel = hairline(B, FC) > .02
    if 'under' in st: sel &= FC[:, 1] < B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0)[1]+st['under']   # nothing grows through a hat
    F = F[sel]; N = normals(B.V, tris(q)); A = np.linalg.norm(np.cross(B.V[F[:, 1]]-B.V[F[:, 0]], B.V[F[:, 2]]-B.V[F[:, 0]]), axis=1)
    headv = np.where(hv)[0]; headv = headv[headv < 13380]; T = cKDTree(B.V[headv]); nv = np.where((BW[:, BI['neck']]+BW[:, BI['chest']]+BW[:, BI['clav.L']]+BW[:, BI['clav.R']] > .5))[0]; nv = nv[nv < 13380]; TN = cKDTree(B.V[nv])
    eye = B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0); hc = np.array([0, eye[1]+.3, eye[2]-.95]); top = B.J['headtop'][1]
    P, Ns, UV, FF, WW, CO = [], [], [], [], [], []; tie = np.array([0, eye[1]+st.get('tie_y', -.25), eye[2]-2.0+st.get('tie_z', 0)])
    chain = []
    if st.get('tail', 0):
        par = 'head'; k = 5
        for g in range(k):
            p = tie+np.array([0, -.1-st['tail']*g/k, -.12*g]); nm = f'hair_0_{g}'; chain.append(B.bone(nm, par, p)); par = nm
        B.chains.append({'bones': [f'hair_0_{g}' for g in range(k)], 'tip': ((tie+[0, -st['tail']-.1, -.6])*.1).tolist(), 'kind': 'hair'})
    def push(pt, off):
        d, i = T.query(pt); n = N[headv[i]]; h = (pt-B.V[headv[i]])@n
        if d < 1.2 and h < off: pt = pt+n*(off-h)
        d, i = TN.query(pt); n = N[nv[i]]; h = (pt-B.V[nv[i]])@n
        if d < 1.0 and h < off+.12: pt = pt+n*(off+.12-h)
        return pt
    def ribbon(pts, w, shade, wf=None, tw=0.):
        n = len(pts); base = sum(map(len, P)); pts = np.array(pts); d = np.gradient(pts, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-9
        o = pts-hc; o /= np.linalg.norm(o, axis=1, keepdims=True)+1e-9
        sd = np.cross(d, o); sd /= np.linalg.norm(sd, axis=1, keepdims=True)+1e-9; nn = np.cross(sd, d); ca, sa = np.cos(tw), np.sin(tw); sd2 = sd*ca+nn*sa
        t = np.linspace(0, 1, n); ww = w*(ss(-.10, .25, t)*(1-ss(.55, 1.02, t)*.85))[:, None]
        P.append(np.stack([pts-sd2*ww, pts+nn*ww*.35, pts+sd2*ww], 1).reshape(-1, 3)); Ns.append(np.stack([nn-sd*.75, nn, nn+sd*.75], 1).reshape(-1, 3))
        u = rng.random()*4; UV.append(np.stack([np.tile([u, u+.5, u+1], n), np.repeat(t, 3)], 1)); CO.append(np.full(n*3, shade))
        W = np.zeros((n, NB+len(B.extra)))
        for i in range(n):
            if wf is None: W[i, BI['head']] = 1
            else:
                for b, x in wf(pts[i], t[i]): W[i, b] += x
        WW.append(np.repeat(W, 3, 0))
        for i in range(n-1):
            for k in (0, 1): a = base+i*3+k; FF.extend([[a, a+3, a+4], [a, a+4, a+1]])
    def longw(p, t):
        low = ss(eye[1]-.9, eye[1]-1.9, p[1]); return [(BI['head'], 1-low), (BI['chest'], low*.6), (BI['neck'], low*.4)]
    n = st['count']; idx = rng.choice(len(F), max(n, 1), p=A[:][...]/A.sum()); bc = rng.dirichlet([1, 1, 1], n)
    for k in range(n):
        f = F[idx[k]]; p = (B.V[f]*bc[k][:, None]).sum(0); nn = (N[f]*bc[k][:, None]).sum(0); L = st['len']*(.75+.5*rng.random()); seg = st.get('seg', 9); step = L/seg; pts = [p-nn*.03]; d = nn*st.get('lift', .5)
        part = st.get('part', .25); side = 1 if p[0] > part else -1; layer = rng.random()*st.get('vol', .16)+.03; curl = st.get('curl', 0); ph = rng.random()*6.28
        if H == 'tied':
            if st.get('part_', 0) and p[2] > hc[2]+.2: p = p+nn*0
            goal = tie; path = [p-nn*.05]; m = 11
            for i in range(1, m+1):
                t = i/m; q_ = p*(1-t)+goal*t; o = q_-hc; r0 = np.linalg.norm(p-hc)*(1-t)+np.linalg.norm(goal-hc)*t; q_ = hc+o/np.linalg.norm(o)*(r0+np.sin(t**1.25*np.pi)*(.05+layer)); q_ = push(q_, .03+layer*np.sin(t**1.25*np.pi)) if i < m else q_; path.append(q_+rng.normal(0, .005, 3))
            ribbon(path, st['w']*(.8+.5*rng.random()), .75+.5*rng.random()); continue
        for i in range(seg):
            t = i/seg; o = pts[-1]-hc; comb = np.array([side*.55*(1-t), -.35-t*.9, -.55 if p[2] > hc[2]-.2 else -.1]) if H != 'crop' else np.array([side*.1, .1, -.25])
            comb = comb+np.array(st.get('comb', [0, 0, 0])); d = d*.55+comb*.45; d = d/np.linalg.norm(d); q_ = pts[-1]+d*step
            if curl: q_ = q_+curl*np.array([np.sin(ph+i*1.3), np.cos(ph+i*1.9)*.5, np.cos(ph+i*1.3)])
            pts.append(push(q_, .04+layer*min(1, t*2+.3)))
        ribbon(pts, st['w']*(.7+.6*rng.random()), .72+.55*rng.random(), longw if st['len'] > 1.6 else None, rng.normal(0, .35))
    if st.get('tail', 0):   # ponytail / braid
        TL = st['tail']; 
        for k in range(st.get('tailn', 90)):
            a = rng.random()*6.28; r = np.sqrt(rng.random())*st.get('tailr', .24); ln = TL*(.7+.35*rng.random()); pts = []
            for i in range(11):
                t = i/10; rr = r*(1+1.1*np.sin(t*2.6))*(1-.55*t**3); br = .10*np.sin(t*22+(k % 3)*2.09) if st.get('braid') else st.get('wave', 0)*np.sin(t*9+a)*t
                pts.append(tie+np.array([np.cos(a)*rr+br, -.05-ln*t, np.sin(a)*rr*.7-.25*np.sin(t*2.2)-.12]))
            def tw(p_, t):
                x = np.clip((tie[1]-p_[1])/TL*5-.2, 0, 4.0); i0 = int(min(x, 3)); f_ = min(x-i0, 1); return [(chain[i0], 1-f_), (chain[i0+1], f_)]
            ribbon(pts, st['w']*1.25*(.7+.6*rng.random()), .72+.55*rng.random(), tw, rng.normal(0, .8))
    if st.get('bun', 0):
        for k in range(170):
            a = rng.random()*6.28; tilt = rng.normal(0, .55); r = st['bun']*(.75+.3*rng.random()); u = np.array([np.cos(a), np.sin(a), 0]); v = np.cross([np.sin(tilt), 0, np.cos(tilt)], u); v /= np.linalg.norm(v)
            pts = [tie+np.array([0, .12, -.12])+(u*np.cos(t)+v*np.sin(t))*r*np.array([1, 1, .8]) for t in np.linspace(0, 2.4, 9)]; ribbon(pts, st['w']*1.1, .75+.5*rng.random())
    lk = {}
    if st.get('locks', 0):   # face-framing locks, each side on its own spring chain
        LL = st.get('lockl', 1.7)
        for sd in (-1, 1): p0 = np.array([sd*.86, eye[1]+.12, eye[2]-.34]); lk[sd] = __import__('tailor').chain(B, f"lock{'R' if sd < 0 else 'L'}", 'head', p0, LL, 3, (sd*.03, -1, .06), 'hair')
        for k in range(st['locks']):
            sd = 1 if rng.random() < st.get('lockside', .5) else -1; f_ = rng.random(); r1 = rng.random(); px = st.get('part', .25); p = np.array([px+sd*(.04+.42*f_), eye[1]+.93-.14*f_-.05*r1, eye[2]-.34-.22*r1-.18*f_]); nn = nrm3(p-hc); ln = LL*(.55+.5*rng.random()); lift = st.get('lockv', .14)*(.5+.9*rng.random()); inn = .12*rng.random()
            c = [p, p+nn*lift+np.array([sd*.16, .03, .02]), np.array([sd*(.60+.12*r1), eye[1]+.48+.10*rng.normal(), eye[2]-.10-.12*r1])+nn*lift*.5, np.array([sd*(.87+.10*r1-inn), eye[1]-.12, eye[2]-.30-.22*r1]), np.array([sd*(.90+.10*r1-inn*1.6), eye[1]-.12-ln*.5, eye[2]-.32-.24*r1]), np.array([sd*(.80+.18*r1-inn*2.0), eye[1]-.12-ln, eye[2]-.18-.26*r1])]
            pts = crom(np.array(c), 13); pts += np.array([np.sin(ph_ := rng.random()*6), 0, np.cos(ph_)])*(.035*np.sin(np.linspace(0, 7, 13)))[:, None]; pts = [push(q_, .05+.05*r1) for q_ in pts]
            def lw(p_, t, ids=lk[sd]):
                x = np.clip((eye[1]+.12-p_[1])/LL*3, 0, 2.999); i0 = int(x); m_ = ss(0, .5, x-i0); lo = ss(eye[1]+.35, eye[1]-.05, p_[1]); return [(BI['head'], 1-lo), (ids[i0], lo*m_), (ids[max(i0-1, 0)], lo*(1-m_))]
            ribbon(pts, st.get('lw', st['w'])*(.7+.7*rng.random()), .75+.5*rng.random(), lw, rng.normal(0, .4))
    if st.get('locs', 0):   # rope-like locs: tapered tubes, weighted to chains below the ear line
        import tailor; az = [-2.5, -1.9, np.pi, 1.9, 2.5]; ys = eye[1]-.35; LC = {}
        for a in az: p0 = hc+np.array([np.sin(a)*1.0, 0, np.cos(a)*1.0]); p0[1] = ys; LC[a] = tailor.chain(B, f'loc{int(a*10)}', 'head', p0, 1.7, 3, (np.sin(a)*.12, -1, -.05), 'hair')
        order = rng.permutation(len(F)); roots = []; 
        for i in order:
            p = B.V[F[i]].mean(0)
            if all(np.linalg.norm(p-q_) > st.get('locgap', .17) for q_ in roots): roots.append(p)
            if len(roots) >= st['locs']: break
        for p in roots:
            nn = nrm3(p-hc); sd = np.sign(p[0]+1e-3); back = np.array([p[0]*.25+sd*.18, 0, -1.]); a0 = np.arctan2(p[0]*1.1+sd*.5, p[2]-hc[2]-.65); L_ = st.get('locl', 2.2)*(.75+.4*rng.random()); q_ = p-nn*.04; d = nn*.9+back*.35; pts = [q_]
            for i in range(13):
                t = i/13; d = nrm3(d*.62+(back*(1-t)*.5+np.array([sd*.10*(1-t), -.25-t*1.1, 0]))*.38); q_ = push(q_+d*L_/13, .07+.05*np.sin(t*3)); pts.append(q_)
            pts = np.array(pts); r_ = .052*(.85+.4*rng.random()); rr = r_*np.where(np.arange(14) > 12, .6, 1)*(1+.10*np.sin(np.arange(14)*2.3+rng.random()*6)); V_, F_ = tailor.tube(pts, rr, 6); ang = np.arctan2(pts[-1][0], pts[-1][2]-hc[2]); ca = min(az, key=lambda z: abs((z-ang+np.pi) % (2*np.pi)-np.pi)); ids = LC[ca]
            def wloc(Vx):
                W = np.zeros((len(Vx), NB+len(B.extra))); x = np.clip((ys-Vx[:, 1])/1.7*3, 0, 2.999); i0 = x.astype(int); m_ = ss(0, .5, x-i0); lo = ss(ys+.3, ys-.1, Vx[:, 1]); I_ = np.arange(len(Vx)); W[I_, BI['head']] = 1-lo; W[I_, np.array(ids)[i0]] += lo*m_; W[I_, np.array(ids)[np.maximum(i0-1, 0)]] += lo*(1-m_); return W
            b_ = sum(map(len, P)); ti = np.minimum(np.arange(len(V_))//7, 13)/13; P.append(V_); Ns.append(normals(V_, F_)); UV.append(np.stack([.5+.12*np.sin(np.arange(len(V_)) % 7/7*6.28)+0*ti, .10+.30*ti], 1)); CO.append((.62+.35*rng.random())*(.8+.35*np.sin(np.arange(len(V_))//7*2.1+1)**2)); WW.append(wloc(V_)); FF.extend((F_+b_).tolist())
            if rng.random() < st.get('beads', .3):
                i_ = rng.integers(7, 12); Vb, Fb = tailor.revolve([(r_*1.05, .055), (r_*1.45, .04), (r_*1.45, -.04), (r_*1.05, -.055)], 10, pts[i_], pts[i_]-pts[i_+1]); B.meshes.append(Mesh('bead', 'gold', Vb, Fb, wloc(np.repeat(pts[i_:i_+1], len(Vb), 0)), None, np.full(len(Vb), .01)))
    for k in range(st.get('wisps', 0)):
        sd = -1 if k % 2 else 1; p = np.array([sd*(.35+.5*rng.random()), eye[1]+.75+.15*rng.random(), eye[2]-.18-.35*rng.random()]); pts = [push(p, .05)]; L = st.get('wispl', 1.5)*(.6+.5*rng.random())
        for i in range(9): t = i/8; pts.append(push(pts[-1]+np.array([sd*(.16-.16*t), -L/9, .05-.05*t+.02*np.sin(i)]), .1))
        ribbon(pts, st['w']*.6, .8+.5*rng.random(), None, rng.normal(0, .5))
    if st.get('beard', 0):
        BF = tris(q[hv[q].all(1)]); C = B.V[BF].mean(1); lipm = np.linalg.norm(target('mouth/mouth-upperlip-volume-incr'), axis=1)+np.linalg.norm(target('mouth/mouth-lowerlip-volume-incr'), axis=1)
        dy = C[:, 1]-eye[1]; NC = N[BF].mean(1); m = (dy < -.72) & (dy > -1.65) & (C[:, 2] > eye[2]-1.05) & (lipm[BF].mean(1) < .01) & (dy < -.72-.0*C[:, 0]) & (NC[:, 1] < .5); m &= ~((dy > -1.1) & (np.abs(C[:, 0]) < .28) & (dy < -.86)); BF = BF[m]
        ii = rng.integers(0, len(BF), st['beard'])
        for k in ii:
            f = BF[k]; b = rng.dirichlet([1, 1, 1]); p = (B.V[f]*b[:, None]).sum(0); nn = (N[f]*b[:, None]).sum(0); pts = [p]; d = nn*.7+np.array([0, -.6, .1])
            for i in range(4): d = d+rng.normal(0, .5, 3)*.5+[0, -.15, 0]; pts.append(pts[-1]+d/np.linalg.norm(d)*st.get('beardl', .06))
            ribbon(pts, .035, .7+.6*rng.random())
    n = NB+len(B.extra); W = np.concatenate([np.pad(w, ((0, 0), (0, n-w.shape[1]))) for w in WW]); NN = np.concatenate(Ns); NN /= np.linalg.norm(NN, axis=1, keepdims=True)
    B.meshes.append(Mesh('hair', 'hair', np.concatenate(P), np.array(FF), W, np.concatenate(UV), np.concatenate(CO), NN))

# ---------------------------------------------------------------- assemble one character
def build(cfg):
    B = Builder(cfg); face = cfg.get('face', 'skin'); race = max(cfg['race'], key=cfg['race'].get)
    keep = cfg['skin_keep']; q = B.skin(keep); vi, uv, F = B.split_uv(q); tex = None
    allN = normals(B.V, tris(BG['body'][:, :, 0]))
    M = Mesh('skin', 'skin', B.V[vi], F, B.W[vi], uv, None, allN[vi]); 
    if face == 'skin': M.morph = {k: morph(k, race)[vi] for k in MORPHS}
    tex = paint_skin(B, vi, uv, F, cfg.get('tex', 1024)); B.meshes.append(M)
    if face == 'skin':
        for s in 'lr':
            q = BG[f'helper-{s}-eye'][:, :, 0]; u, inv = np.unique(q, return_inverse=True); V = B.V[u]; c = (V.max(0)+V.min(0))/2; r = (V.max(0)-V.min(0)).max()/2*1.0
            # replace helper by a clean sphere so the iris is crisp
            n, m = 24, 16; sv, sf = [], []
            for j in range(m+1):
                for i in range(n+1): p, a = np.pi*j/m, 2*np.pi*i/n; d = np.array([np.sin(p)*np.cos(a), np.sin(p)*np.sin(a), np.cos(p)]); sv.append(c+d*r*(1+.05*ss(.93, 1, d[2])))
            for j in range(m):
                for i in range(n): a, b, c_, d_ = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; sf += [[a, d_, c_], [a, c_, b]]
            sv = np.array(sv); W = np.zeros((len(sv), NB)); W[:, BI[f'eye.{s.upper()}']] = 1; B.meshes.append(Mesh(f'eye_{s}', 'eye', sv, sf, W, (sv[:, :2]-c[:2])/r, None, (sv-c)/r))
        for nm, mat, keys in (('lash', 'lash', [f'helper-{s}-eyelashes-{i}' for s in 'lr' for i in (2,)]), ('teeth', 'teeth', ['helper-upper-teeth', 'helper-lower-teeth']), ('tongue', 'tongue', ['helper-tongue'])):
            v2, uv2, f2 = B.split_uv(np.concatenate([BG[k] for k in keys])); B.meshes.append(Mesh(nm, mat, B.V[v2], f2, B.W[v2], uv2, None, None, {k: morph(k, race)[v2] for k in MORPHS}))
    cfg['outfit'](B, np, ss, noise3); grow_hair(B)
    if face == 'mask':   # porcelain mask: heavily smoothed face shell
        q = BG['body'][:, :, 0]; eye = B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0); fc = B.V[q].mean(1); hd = B.W[q].mean(1).argmax(1) == BI['head']; N = normals(B.V, tris(q)); fn = N[q].mean(1)
        sel = hd & (fc[:, 2] > eye[2]-.42) & (fc[:, 1] > eye[1]-1.32) & (fc[:, 1] < eye[1]+.95) & (fn[:, 2] > -.15) & (np.abs(fc[:, 0]) < .78); q = q[sel]; u, inv = np.unique(q, return_inverse=True); q = inv.reshape(q.shape)
        V = B.V[u].copy(); 
        for s_ in (1, -1):  # flatten sockets & mouth cavity
            m = np.hypot(V[:, 0]-s_*eye[0], V[:, 1]-eye[1]) < .3; V[m, 2] = np.maximum(V[m, 2], eye[2]+.18)
        m = np.hypot(V[:, 0]*.7, V[:, 1]-eye[1]+.95) < .28; V[m, 2] = np.maximum(V[m, 2], np.percentile(V[m, 2], 80)); V = lap(V, q, 14, .5)*.4+lap(V, q, 90, .5, np.unique(q[(fc[sel][:, 2] < eye[2]-.2)]))*.6; V = V+normals(V, tris(q))*.12+[0, 0, .05]
        E = np.sort(np.concatenate([q[:, [i, (i+1) % 4]] for i in range(4)]), 1); ue, cn = np.unique(E, axis=0, return_counts=True); bd = cKDTree(V[np.unique(ue[cn == 1])]).query(V)[0]
        W = np.zeros((len(V), NB)); W[:, BI['head']] = 1; B.meshes.append(Mesh('mask', 'mask', V, tris(q), W, (V[:, :2]-[0, eye[1]]), bd*.1))
    return B, tex

# ---------------------------------------------------------------- animation retargeting
def quat_mul(a, b): x, y, z, w = np.moveaxis(a, -1, 0); X, Y, Z, U = np.moveaxis(b, -1, 0); return np.stack([w*X+x*U+y*Z-z*Y, w*Y-x*Z+y*U+z*X, w*Z+x*Y-y*X+z*U, w*U-x*X-y*Y-z*Z], -1)
def conj(q): return q*[-1, -1, -1, 1]
def qrot(q, v): u = np.broadcast_to(np.concatenate([v, np.zeros(v.shape[:-1]+(1,))], -1), np.broadcast_shapes(q.shape, v.shape[:-1]+(4,))); return quat_mul(quat_mul(q, u), conj(q))[..., :3]
def qfrom(a, b): a, b = a/np.linalg.norm(a), b/np.linalg.norm(b); q = np.concatenate([np.cross(a, b), [1+a@b]]); return q/np.linalg.norm(q)
class Glb:
    def __init__(s, p):
        d = open(p, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; s.j = json.loads(d[20:20+n]); s.b = d[28+n:]; s.nodes = s.j['nodes']; s.par = {}
        for i, x in enumerate(s.nodes):
            for c in x.get('children', []): s.par[c] = i
        s.id = {x['name']: i for i, x in enumerate(s.nodes)}
    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; assert a['componentType'] == 5126
        return np.frombuffer(s.b, '<f4', a['count']*n, v.get('byteOffset', 0)+a.get('byteOffset', 0)).reshape(-1, n).astype(float)
    def sample(s, name, fps=30):
        an = next(a for a in s.j['animations'] if a['name'] == name); ch = {}; T = 0
        for c in an['channels']:
            sm = an['samplers'][c['sampler']]; t = s.acc(sm['input'])[:, 0]; T = max(T, t[-1]); ch[(c['target']['node'], c['target']['path'])] = (t, s.acc(sm['output']), sm.get('interpolation', 'LINEAR'))
        n = max(int(round(T*fps))+1, 1); ts = np.minimum(np.arange(n)/fps, T); R = {}; Tr = {}
        for i, x in enumerate(s.nodes):
            for path, dst, df in (('rotation', R, [0, 0, 0, 1]), ('translation', Tr, [0, 0, 0])):
                if (i, path) in ch:
                    t, v, ip = ch[(i, path)]
                    if path == 'rotation':
                        v = v.copy()
                        for k in range(1, len(v)):
                            if v[k]@v[k-1] < 0: v[k] = -v[k]
                    if ip == 'STEP': o = v[np.clip(np.searchsorted(t, ts+1e-6)-1, 0, len(t)-1)]
                    else: o = np.stack([np.interp(ts, t, v[:, k]) for k in range(v.shape[1])], 1)
                    if path == 'rotation': o = o/np.linalg.norm(o, axis=1, keepdims=True)
                    dst[i] = o
                else: dst[i] = np.tile(np.array(x.get(path, df), float), (n, 1))
        WR, WT = {}, {}
        def world(i):
            if i in WR: return
            if i in s.par: world(s.par[i]); p = s.par[i]; WR[i] = quat_mul(WR[p], R[i]); WT[i] = WT[p]+qrot(WR[p], Tr[i])
            else: WR[i], WT[i] = R[i], Tr[i]
        for i in range(len(s.nodes)): world(i)
        return T, WR, WT
MAP = {'hips': 'hips', 'spine': 'spine', 'chest': 'chest', 'head': 'head'}
for s in S2: l = s.lower(); MAP.update({f'uarm.{s}': f'upperarm.{l}', f'larm.{s}': f'lowerarm.{l}', f'hand.{s}': f'hand.{l}', f'uleg.{s}': f'upperleg.{l}', f'lleg.{s}': f'lowerleg.{l}', f'foot.{s}': f'foot.{l}', f'toes.{s}': f'toes.{l}'})
CLIPS = ['Idle', 'Unarmed_Idle', '2H_Melee_Idle', 'Walking_A', 'Walking_B', 'Walking_C', 'Walking_Backwards', 'Running_A', 'Running_B', 'Running_Strafe_Left', 'Running_Strafe_Right',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Stab', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spin', '2H_Melee_Attack_Spinning', '2H_Melee_Attack_Stab',
  'Block', 'Blocking', 'Block_Hit', 'Block_Attack', 'Death_A', 'Death_B', 'Dodge_Backward', 'Dodge_Forward', 'Dodge_Left', 'Dodge_Right', 'Dualwield_Melee_Attack_Chop', 'Dualwield_Melee_Attack_Slice', 'Hit_A', 'Hit_B', 'Interact', 'Jump_Idle', 'Jump_Land',
  'Lie_Idle', 'Lie_StandUp', 'PickUp', 'Sit_Floor_Idle', 'Sit_Floor_StandUp', 'Spellcast_Long', 'Spellcast_Raise', 'Spellcast_Shoot', 'Spellcasting', 'Throw', 'Unarmed_Melee_Attack_Kick', 'Unarmed_Melee_Attack_Punch_A', 'Cheer', 'Use_Item']
# name: (kind, take, options). The cast's own ways of standing and walking, all from recorded people
MOTION = {'walk': ('cycle', '16_15'), 'walk_ilse': ('cycle', '07_12'), 'walk_teo': ('cycle', '137_42'), 'walk_oriel': ('cycle', '137_24'), 'walk_old': ('cycle', '35_01'), 'walk_sad': ('cycle', '91_13'), 'walk_bold': ('cycle', '91_23'), 'walk_husk': ('cycle', '120_22'),
  'run': ('cycle', '09_02'), 'jog': ('cycle', '35_17'), 'back': ('cycle', '143_39'), 'back2': ('cycle', '136_25'), 'crouch': ('cycle', '136_09'), 'side': ('cycle', '143_40'),
  'stand': ('still', '82_08'), 'stand_f': ('still', '111_28'), 'stand_strong': ('still', '77_02'), 'stand_old': ('still', '40_10'), 'stand_shift': ('still', '113_21'), 'ready': ('still', '77_03')}
def motion(clips, TB, par, bod):
    import mocap
    PA = {}
    for k, (kind, take) in MOTION.items():
        c = getattr(mocap, kind)(bod, take); W = c['W']; sj = take[:3]; PA[sj] = PA.get(sj) or mocap.palms(W, None, bod); W = mocap.roll(W, bod, PA[sj]); Q = [mocap.cont(W[b] if par[b] is None else quat_mul(conj(W[par[b]]), W[b])) for b in TB]
        clips[k] = (c['T'], len(c['h']), np.stack(Q, 1), c['h']-bod.J['hips'], c['C'], (c['foot']*[1, 0, 1]*(kind == 'cycle')).tolist()); print(f"  {k}: {c['T']:.2f}s {np.linalg.norm(c['foot'][[0, 2]]):.2f} m/s")
def retarget(J):
    G = Glb(KK); _, RR, RT = G.sample('T-Pose'); A = {}; J = {k: v*.1 for k, v in J.items()}
    ch = {'uarm': 'larm', 'larm': 'hand', 'hand': 'handtip', 'uleg': 'lleg', 'lleg': 'foot'}; order = [b[0] for b in BONES]; par = {b[0]: b[1] for b in BONES}
    for n in order:
        b = n.split('.'); A[n] = np.array([0, 0, 0, 1.])
        if b[0] in ('uarm', 'larm', 'hand'): A[n] = qfrom(J[f'{ch[b[0]]}.{b[1]}']-J[n], np.array([1. if b[1] == 'L' else -1., 0, 0]))
        if b[0] in ('uleg', 'lleg'): A[n] = qfrom(J[f'{ch[b[0]]}.{b[1]}']-J[n], np.array([.02 if b[1] == 'L' else -.02, -1., 0.0]))
    leg = J['hips'][1]/RT[G.id['hips']][0][1]; clips = {}
    TB = [n for n in order if n in MAP or n.split('.')[0] in ('neck', 'clav')]
    def fk_low(W, hip):  # lowest foot point
        lo = np.full(len(hip), 9.); 
        for s in S2:
            p = hip+qrot(W['hips'], J[f'uleg.{s}']-J['hips']); p = p+qrot(W[f'uleg.{s}'], J[f'lleg.{s}']-J[f'uleg.{s}']); p = p+qrot(W[f'lleg.{s}'], J[f'foot.{s}']-J[f'lleg.{s}'])
            heel = p+qrot(W[f'foot.{s}'], np.array([0, -J[f'foot.{s}'][1], -.05])); t = p+qrot(W[f'foot.{s}'], J[f'toes.{s}']-J[f'foot.{s}']); toe = t+qrot(W[f'toes.{s}'], np.array([0, -J[f'toes.{s}'][1], .06])); lo = np.minimum(lo, np.minimum(heel[:, 1], toe[:, 1]))
        return lo
    def src_low(WR, WT):
        lo = np.full(len(WT[0]), 9.)
        for s in 'lr':
            f = G.id[f'foot.{s}']; h0 = RT[f][0]; t = G.id[f'toes.{s}']; t0 = RT[t][0]; D = quat_mul(WR[f], conj(RR[f][:1])); Dt = quat_mul(WR[t], conj(RR[t][:1]))
            lo = np.minimum(lo, np.minimum((WT[f]+qrot(D, np.array([0, -h0[1], -.08])))[:, 1], (WT[t]+qrot(Dt, np.array([0, -t0[1], .1])))[:, 1]))
        return lo
    import mocap; bod = mocap.Body({k: v*10 for k, v in J.items()}, par)
    def contacts(W, hip, T):   # which foot is on the floor, and still
        F = bod.feet(W, hip); C = np.zeros((len(hip), 2))
        for i, s in enumerate(S2): lo = np.min([x[:, 1] for x in F[s]], 0); C[:, i] = 1-np.clip((lo-.02)/.04, 0, 1)
        return C
    for c in CLIPS:
        T, WR, WT = G.sample(c); n = len(WT[0]); W = {}
        for b in order:
            if b in MAP: k = G.id[MAP[b]]; W[b] = quat_mul(quat_mul(WR[k], conj(RR[k][:1])), A[b])
            elif b.startswith('neck'): W[b] = None
            elif b.startswith('clav'): W[b] = None
        hd, cs = quat_mul(W['head'], conj(A['head'])), W['chest']; m = hd+cs*np.sign((hd*cs).sum(1, keepdims=True)); W['neck'] = m/np.linalg.norm(m, axis=1, keepdims=True)
        for s in S2:  # clavicle follows a quarter of the shoulder raise
            u = quat_mul(conj(cs), quat_mul(W[f'uarm.{s}'], conj(A[f'uarm.{s}']))); u = u*np.sign(u[:, 3:4]+1e-9); r = u*.16; r[:, 3] = .84+.16*u[:, 3]; r /= np.linalg.norm(r, axis=1, keepdims=True); W[f'clav.{s}'] = quat_mul(cs, r)
        hip = J['hips']+(WT[G.id['hips']]-RT[G.id['hips']][0])*leg; lo, sl = fk_low(W, hip), src_low(WR, WT)
        if not any(x in c for x in ('Death', 'Lie', 'Sit')): hip[:, 1] += np.maximum(sl*leg, 0)-lo
        else: hip[:, 1] = np.maximum(hip[:, 1], .12)
        Q = []
        for b in TB:
            p = par[b]; q_ = W[b] if p is None else quat_mul(conj(W[p]), W[b]); q_ = q_.copy()
            for k in range(1, n):
                if q_[k]@q_[k-1] < 0: q_[k] = -q_[k]
            Q.append(q_)
        clips[c] = (T, n, np.stack(Q, 1), hip-J['hips'], contacts(W, hip, T), [0, 0, 0])
    motion(clips, TB, par, bod)
    cons = {}
    for s in S2:
        slot = RR[G.id[f'handslot.{s.lower()}']][0]; cons[f'grip.{s}'] = quat_mul(conj(A[f'hand.{s}']), slot).tolist(); cons[f'curl.{s}'] = qrot(conj(A[f'hand.{s}']), np.array([0, 0, 1.])).tolist(); cons[f'palm.{s}'] = qrot(conj(A[f'hand.{s}']), np.array([0, -1., 0])).tolist()
    return TB, clips, cons

# ---------------------------------------------------------------- container
class Pack:
    def __init__(s): s.buf = bytearray(); s.n = 0
    def add(s, a):
        while len(s.buf) % 4: s.buf += b'\0'
        o = len(s.buf); b = a if isinstance(a, (bytes, bytearray)) else a.tobytes(); s.buf += b; return [o, len(b)]
def planes(a, bits=16):
    """neighbouring vertices are alike: store the differences, low bytes and high bytes apart, and let gzip see it"""
    a = np.asarray(a).reshape(len(a), -1); t = np.uint16 if bits == 16 else np.uint8; d = np.diff(a.astype(np.int64), axis=0, prepend=0).astype(t); 
    if bits == 8: return d.T.copy().tobytes()
    z = np.where(d < 32768, d.astype(np.uint32)*2, (65536-d.astype(np.uint32))*2-1).astype(np.uint16).T; return (z & 255).astype(np.uint8).tobytes()+(z >> 8).astype(np.uint8).tobytes()
def _job(name):
    B, tex = build(CAST[name]); st = finish.settle(B); finish.occlude(B); print(name, [x for x in st if x[1]], flush=True); B.c = None; B.tree = B.ttree = None; return B, tex
def write(doc, pk, name):
    j = json.dumps(doc, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); raw = struct.pack('<I', len(j))+j+bytes(pk.buf); os.makedirs(OUT, exist_ok=True)
    gz = gzip.compress(raw, 9, mtime=0); open(f'{OUT}/{name}.bin', 'wb').write(gz); print(f'{name}: raw {len(raw)/1e6:.1f} MB  gz {len(gz)/1e6:.1f} MB')
def write_motion(ref):
    pk = Pack(); TB, clips, cons = retarget(ref); write({'bones': TB, 'fps': 30, 'cons': cons, 'hip': float(ref['hips'][1]*.1), 'clips': {k: {'t': T, 'n': n, 'v': np.round(v, 3).tolist(), 'q': pk.add(np.round(Q*32767).astype('<i2')), 'h': pk.add(h.astype('<f4')), 'c': pk.add(np.round(np.clip(C, 0, 1)*255).astype(np.uint8))} for k, (T, n, Q, h, C, v) in clips.items()}}, pk, 'motion')
def main():
    if '--motion' in sys.argv: return write_motion(Builder(CAST['ilse']).J)
    pk = Pack(); doc = {'chars': {}, 'bones': BN}; only = sys.argv[1:]; ref = None
    if only:
        for k in [k for k in CAST if k not in only]: del CAST[k]   # quick partial build while designing
    import multiprocessing as mp
    with mp.get_context('fork').Pool(4) as pool: built = dict(zip(CAST, pool.map(_job, CAST, chunksize=1)))
    for name, cfg in CAST.items():
        B, tex = built[name]
        if ref is None: ref = B.J
        nb0 = NB+len(B.extra); HP = finish.helpers(B.J); nb = nb0+len(HP); bones = [[b[0], b[1], (B.J[b[0]]*.1).round(5).tolist()] for b in BONES]+[[n, p, (q*.1).round(5).tolist()] for n, p, q in B.extra]+[[h[0], h[1], (h[2]*.1).round(5).tolist()] for h in HP]
        ms = []; tot = 0
        for m in B.meshes:
            V = m.V*.1; F = m.F; N = m.N if m.N is not None else normals(V, F); W = np.pad(m.W, ((0, 0), (0, max(0, nb0-m.W.shape[1]))))[:, :nb0]; W = finish.spread(W/W.sum(1, keepdims=True), m.V, B.J, BI, nb0); I = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, I, 1); w /= w.sum(1, keepdims=True); wi = np.round(w*255).astype(int); wi[:, 0] += 255-wi.sum(1)
            lo, hi = V.min(0), V.max(0); sc = np.maximum(hi-lo, 1e-6); e = {'name': m.name, 'mat': m.mat, 'n': len(V), 'lo': lo.round(6).tolist(), 'sc': sc.round(6).tolist(), 'pos': pk.add(planes(np.round((V-lo)/sc*16383))), 'nor': pk.add(planes(np.round(np.clip(N, -1, 1)*127), 8)), 'ul': m.uv.min(0).round(6).tolist(), 'us': np.maximum(np.ptp(m.uv, axis=0), 1e-6).round(6).tolist(),
                 'uv': pk.add(planes(np.round((m.uv-m.uv.min(0))/np.maximum(np.ptp(m.uv, axis=0), 1e-6)*16383))), 'trim': pk.add(planes(np.round(np.clip(m.trim, 0, 2)*8191))), 'si': pk.add(planes(I, 8)), 'sw': pk.add(planes(wi, 8)), 'ax': pk.add(planes(np.round(m.ax*255).astype(int), 8)), 'idx': pk.add(planes(F)), 'nt': len(F)*3}
            assert len(V) < 65536
            if m.morph: e['morph'] = {k: pk.add(np.round(np.clip(d*.1/.04, -1, 1)*32767).astype('<i2')) for k, d in m.morph.items()}
            ms.append(e); tot += len(F)
        eye = (B.V[np.unique(BG['helper-l-eye'][:, :, 0])].mean(0)*.1).tolist()
        doc['chars'][name] = {'bones': bones, 'meshes': ms, 'tex': pk.add(tex), 'chains': B.chains, 'eye': eye, 'height': float(B.J['headtop'][1]*.1), 'mats': cfg['mats'], 'palm': {s: float(np.linalg.norm(B.J[f'f1.{s}']-B.J[f'hand.{s}'])*.1) for s in S2}}
        print(f'{name}: {tot} tris, {nb} bones, h={B.J["headtop"][1]*.1:.2f}m')
    if not only or 'ilse' in only: write_motion(ref)
    write(doc, pk, 'characters')
if __name__ == '__main__': main()
