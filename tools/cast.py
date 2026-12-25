"""Cast definitions: body recipe, painted skin, hair and tailoring for every humanoid. Units: decimetres."""
import numpy as np
import tailor as T_
from tailor import surf, face, revolve, torus, tube, frame, join, strip, cord, hang, chain, limb_ring, buckle2, studs, fur, quilt
isin = np.isin
TORSO = ['hips', 'spine', 'chest']; ARM = ['uarm', 'larm']; HAND = ['hand', 'f1', 'f2', 'f3', 't1', 't2']

def keep_head_hands(neck=True, hands=True):
    def k(fc, bn, ft):
        m = isin(bn, ['head', 'neck', 'eye'])
        if neck: m |= (bn == 'chest') | (bn == 'clav')
        if hands: m |= isin(bn, HAND) | ((bn == 'larm') & (ft > .8))
        return m
    return k
def trousers(B, ss, mat='trousers', off=.09, folds=.05, to=.95, frm=None):
    """frm: start this far down the thigh, for figures whose robe never shows more"""
    B.piece('trousers', mat, lambda c, b, t: ((frm is None) & ((b == 'hips') | ((b == 'spine') & (c[:, 1] < B.J['spine'][1]+.4)))) | ((b == 'uleg') & (t > (frm or -9))) | ((b == 'lleg') & (t < to)), off, 2, folds)
def boots(B, ss, mat='boots', cuff=.18, off=.13, flare=.16, sole=.16):
    def shp(V, d, T): return np.where(d == 'lleg', flare*(1-ss(cuff, cuff+.3, T))+.05, 0)
    B.piece('boots', mat, lambda c, b, t: ((b == 'lleg') & (t > cuff)) | isin(b, ['foot', 'toes']), off, 3, .03, .06, shp)
    for s in 'LR':   # sole
        f = B.tv[isin(B.dom, [B_I(f'foot.{s}'), B_I(f'toes.{s}')])]; z0, z1 = f[:, 2].min()-.16, f[:, 2].max()+.14; n = 26; ring = []
        for i in range(n):
            a = 2*np.pi*i/n; u = (np.cos(a)+1)/2; z = z0+(z1-z0)*u; near = f[np.abs(f[:, 2]-np.clip(z, z0+.3, z1-.3)) < .25]; cx = (near[:, 0].min()+near[:, 0].max())/2; w = (near[:, 0].max()-near[:, 0].min())/2+.13; ring.append([cx+np.sin(a)*w, z])
        ring = np.array(ring); V = []; F = []
        for y, k in ((.2, 1.), (.02, 1.04), (.0, .98)): V += [[ring[:, 0].mean()+(r[0]-ring[:, 0].mean())*k, y, r[1]] for r in ring]
        for j in range(2):
            for i in range(n): a, b, c, d = j*n+i, j*n+(i+1) % n, (j+1)*n+(i+1) % n, (j+1)*n+i; F += [[a, d, c], [a, c, b]]
        V.append([ring[:, 0].mean(), 0, ring[:, 1].mean()]); F += [[2*n+i, 3*n, 2*n+(i+1) % n] for i in range(n)]
        # heel
        V = np.array(V); flex(B, 'sole', 'sole', V, np.array(F), s)
def flex(B, name, mat, V, F, s):
    """a sole bends where the foot bends"""
    import build_characters as bc
    W = np.zeros((len(V), bc.NB)); t = B.J[f'toes.{s}'][2]; k = T_.ss(t-.35, t+.30, V[:, 2]); W[:, B_I(f'foot.{s}')] = 1-k; W[:, B_I(f'toes.{s}')] = k; m = bc.Mesh(name, mat, V, F, W); m.loose = True; B.meshes.append(m)
_names = None
def B_I(n):
    import build_characters as bc
    return bc.BI[n]
def baldric(B, name, side, add, mat='belt', w=.15, low=-1.35):
    """a strap from one hip over the other shoulder: it follows the ribs up, climbs beside the neck and comes down the back"""
    J = B.J; sh = J['uarm.L'][1]; tv = B.tv[B.torso]; xs = side*.60*abs(J['uarm.L'][0]); y0 = J['chest'][1]+low; near = tv[(np.abs(tv[:, 0]-xs) < .18) & (tv[:, 1] > sh-.8)]; top = near[:, 1].max()+add*.8; zt = near[near[:, 1].argmax(), 2]
    th = np.linspace(-np.pi, np.pi, 361)
    def at(y, x, front):   # the point on the figure's outline at this height and this far to the side
        t, R, c = B.contour(y); r = np.interp(th, np.concatenate([t, [np.pi]]), np.concatenate([R, R[:1]]))+add; m = np.cos(th) > 0 if front else np.cos(th) < 0; X, Z = np.sin(th)*r, c[1]+np.cos(th)*r; k = np.where(m)[0][np.abs(X[m]-x).argmin()]; return np.array([X[k], y, Z[k]])
    t0, R0, c0 = B.contour(y0); hip = at(y0, -side*9, True); ys = np.linspace(y0+.12, sh-.35, 11); f = (ys-y0)/(sh-.35-y0); xx = hip[0]*(1-f)+xs*f
    P = [hip]+[at(y, x, True) for y, x in zip(ys, xx)]; back = [at(y, x, False) for y, x in zip(ys, xx)]
    zf, zb = P[-1][2], back[-1][2]; P += [np.array([xs, top-.42*abs(u)**2.2*(top-sh+.35), zt+(zf-zt)*u if u > 0 else zt+(zt-zb)*u]) for u in (.66, .33, 0, -.33, -.66)]+back[::-1]
    P = np.array(P); n = len(P)
    for _ in range(3): P = P*.5+(np.roll(P, 1, 0)+np.roll(P, -1, 0))*.25
    q = np.concatenate([P, P[:1]]); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); m = 72; u = np.linspace(0, s[-1], m+1); C = np.stack([np.interp(u, s, q[:, k]) for k in range(3)], 1)
    T = np.roll(C[:-1], -1, 0)-np.roll(C[:-1], 1, 0); T = np.concatenate([T, T[:1]]); T /= np.linalg.norm(T, axis=1, keepdims=True); mid = np.array([xs*.35, J['chest'][1]+.3, c0[1]]); N = C-mid; N -= T*(N*T).sum(1, keepdims=True); N /= np.linalg.norm(N, axis=1, keepdims=True); D = np.cross(T, N)
    V = np.concatenate([C+D*a+N*b for a, b in ((w, -.05), (w*.9, .03), (-w*.9, .03), (-w, -.05))]); F = []; k1 = m+1
    for r in range(3):
        for i in range(m): a, b, c, d = r*k1+i, r*k1+i+1, (r+1)*k1+i+1, (r+1)*k1+i; F += [[a, d, c], [a, c, b]]
    F = np.array(F); g = np.cross(V[F[:, 1]]-V[F[:, 0]], V[F[:, 2]]-V[F[:, 0]]); nn = np.tile(N, (4, 1))[F[:, 0]]
    if (g*nn).sum() < 0: F = F[:, ::-1]
    W = B.tw[B.torso[B.ttree.query(V)[1]]]; B.meshes.append(T_.bc().Mesh(name, mat, V, F, W, np.stack([np.tile(u*2, 4), np.repeat([0, .1, .9, 1], k1)], 1), np.repeat([0, .02, .02, 0], k1)))
def belt(B, y, mat='belt', h=.34, add=.12, name='belt', cy=None):
    cy = y if cy is None else cy
    B.lathe(name, mat, [(y+h/2-.02, cy, 1, add-.05, 0), (y+h/2, cy, 1, add, 0), (y+h/2-.05, cy, 1, add+.05, 0), (y-h/2+.05, cy, 1, add+.05, 0), (y-h/2, cy, 1, add, 0), (y-h/2+.02, cy, 1, add-.05, 0)], n=56, uvs=(12, 1))
def box(c, s, bev=.25):
    x, y, z = np.array(s)/2; V = []; F = []
    pts = [(x*(1-bev), y), (x, y*(1-bev)), (x, -y*(1-bev)), (x*(1-bev), -y), (-x*(1-bev), -y), (-x, -y*(1-bev)), (-x, y*(1-bev)), (-x*(1-bev), y)]
    for zz, k in ((-z, 1), (z*.6, 1), (z, .82)): V += [[p[0]*k, p[1]*k, zz] for p in pts]
    for j in range(2):
        for i in range(8): a, b, cc, d = j*8+i, j*8+(i+1) % 8, (j+1)*8+(i+1) % 8, (j+1)*8+i; F += [[a, d, cc], [a, cc, b]]
    V.append([0, 0, z]); F += [[16+i, 24, 16+(i+1) % 8] for i in range(8)]
    # split vertices for crisp facets
    V = np.array(V, float)+c; F = np.array(F)[:, ::-1]; return V[F].reshape(-1, 3), np.arange(len(F)*3).reshape(-1, 3)
def buckle(B, y, bone='hips', mat='gold', s=(.42, .42, .12), x=0, add=.2):
    t, R, c = B.contour(y); a = np.arcsin(np.clip(x/R.max(), -1, 1)); r = np.interp(a, t, R)+add; V, F = box([0, 0, 0], s); ca, sa = np.cos(a), np.sin(a); V = V@np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]]); B.rigid('buckle', mat, V+[np.sin(a)*r, y, c[1]+np.cos(a)*r], F, bone)
def pouch(B, y, ang, mat='leather', s=(.7, .75, .38), add=.32):
    t, R, c = B.contour(y); r = np.interp(ang, t, R)+add; V, F = box([0, 0, 0], s); ca, sa = np.cos(ang), np.sin(ang); V = V@np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]]); B.rigid('pouch', mat, V+[np.sin(ang)*r, y, c[1]+np.cos(ang)*r], F, 'hips')
def collar(B, mat='coat', h=1.0, open_=.5, flare=.18, base=-.05, add=.2, name='collar'):
    y = B.J['neck'][1]; idx = np.where(isin(B.dom, [B_I('neck')]))[0]; cy = B.tv[idx][:, 1].mean()
    rows = [(y+base-.25, cy, 1, add+.28, .02), (y+base, cy, 1, add+.10, 0), (y+base+h*.5, cy, 1, add+.10+flare*.4, -.03), (y+base+h, cy, 1, add+.12+flare, -.08), (y+base+h-.03, cy, 1, add+.06+flare, -.08), (y+base+h*.4, cy, 1, add+.03, 0)]
    B.lathe(name, mat, rows, open_, 2*np.pi-open_, 40, 'torso', idx)
def gloves(B, mat='gloves', to=.72, off=.035): B.shell('gloves', mat, lambda c, b, t: isin(b, HAND) | ((b == 'larm') & (t > to)), off)
def hood(B, mat, off=.3):
    e = B.V[14598:14670].mean(0)
    B.shell('hood', mat, lambda c, b, t: (isin(b, ['head', 'neck'])) & ~((c[:, 2] > e[2]-.52) & (c[:, 1] < e[1]+.98) & (np.abs(c[:, 0]) < .86)) & (c[:, 1] > e[1]-1.9) & ~((c[:, 2] > e[2]-.9) & (c[:, 1] < e[1]-1.0)), off, 26)
def cuff(B, mat, t0=.6, t1=.95, off=.2, fl=.14, name='cuff'):
    B.piece(name, mat, lambda c, b, t: (b == 'larm') & (t > t0) & (t < t1), off, 2, 0, .07, lambda V, d, T: fl*np.abs((T-(t0+t1)/2)/((t1-t0)/2))**3)

# ------------------------------------------------------------------ playable cast
def boots2(B, ss, top=.2, mat='boots', off=.10, fold=0., foldmat=None, welt=.15):
    """fitted boots: shaft with ankle creases, optional turned-down top, stacked sole and heel, buckled straps are added by the caller"""
    def shp(V, d, T): return np.where(d == 'lleg', .05+.10*(1-ss(top, top+.4, T)), np.where(d == 'foot', .015, 0.))
    B.piece('boots', mat, lambda c, b, t: ((b == 'lleg') & (t > top)) | isin(b, ['foot', 'toes']), off, 2, .10, .06, shp); bt = B.meshes[-1]; bt.V[:, 1] = np.maximum(bt.V[:, 1], .20)   # the foot rests in the boot, the boot on its sole
    if fold: B.piece('bootfold', foldmat or mat, lambda c, b, t: (b == 'lleg') & (t > top-.02) & (t < top+fold), off+.09, 2, .03, .07, lambda V, d, T: .16*(1-ss(top, top+fold, T))+.02)
    for s in 'LR':
        f = B.tv[isin(B.dom, [B_I(f'foot.{s}'), B_I(f'toes.{s}')])]; z0, z1 = f[:, 2].min()-.10, f[:, 2].max()+.10; n = 30; ring = []
        for i in range(n):
            a = 2*np.pi*i/n; z = z0+(z1-z0)*(np.cos(a)+1)/2; near = f[(np.abs(f[:, 2]-np.clip(z, z0+.3, z1-.3)) < .25) & (f[:, 1] < 1.0)]; cx = (near[:, 0].min()+near[:, 0].max())/2; w = (near[:, 0].max()-near[:, 0].min())/2+welt*.7; ring.append([cx+np.sin(a)*w, z])
        ring = np.array(ring); c = ring.mean(0)
        def slab(rg, ys):
            V = []; F = []; m = len(rg)
            for y, k in ys: V += [[c[0]+(r[0]-c[0])*k, y, r[1] if k > .9 else r[1]] for r in rg]
            for j in range(len(ys)-1):
                for i in range(m): a_, b_, c_, d_ = j*m+i, j*m+(i+1) % m, (j+1)*m+(i+1) % m, (j+1)*m+i; F += [[a_, d_, c_], [a_, c_, b_]]
            for lay, fl in ((0, 0), (len(ys)-1, 1)):
                k = len(V); V.append([rg[:, 0].mean(), ys[lay][0], rg[:, 1].mean()]); F += [[lay*m+i, lay*m+(i+1) % m, k] if not fl else [lay*m+i, k, lay*m+(i+1) % m] for i in range(m)]
            return np.array(V, float), np.array(F)
        V, F = slab(ring, ((.26, .97), (.24, 1.05), (.13, 1.05), (.10, .98))); B.rigid('sole', 'sole', V, F, f'foot.{s}')
        hz = z0+(z1-z0)*.30; hr = ring.copy(); hr[:, 1] = np.minimum(hr[:, 1], hz); V, F = slab(hr, ((.16, .98), (.0, .93))); B.rigid('heel', 'sole', V, F, f'foot.{s}')
def ilse(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.08, folds=.16); boots2(B, ss, .02, fold=.20, foldmat='bootcuff')
    for s in 'LR':
        limb_ring(B, f'lleg.{s}', .40, .17, .15, 'belt', bk=1.2 if s == 'L' else -1.2); limb_ring(B, f'lleg.{s}', .62, .17, .15, 'belt', bk=1.2 if s == 'L' else -1.2); limb_ring(B, f'lleg.{s}', .93, .18, .15, 'belt', tilt=.05, bk=1.4 if s == 'L' else -1.4)
    limb_ring(B, 'uleg.R', .42, .20, .17, 'belt', tilt=.05, bk=-.5); limb_ring(B, 'uleg.R', .58, .13, .17, 'belt', tilt=.04)
    # shirt, high cravat, laced waistcoat
    B.piece('blouse', 'blouse', lambda c, b, t: (isin(b, TORSO+['clav']) & (c[:, 1] > w-.1) & (c[:, 2] > 0) & (np.abs(c[:, 0]) < .62+.62*ss(w+1.0, nk, c[:, 1]))) | ((b == 'neck') & (c[:, 1] < nk+.35)), .05, 2, .10, drape=(.8, .0))
    def op(c): return (c[:, 2] > 0) & (np.abs(c[:, 0]) < .34+.62*ss(w+1.0, nk, c[:, 1]))
    B.piece('corset', 'corset', lambda c, b, t: isin(b, TORSO) & (c[:, 1] > w-.75) & (c[:, 1] < w+2.35) & ~((c[:, 2] > 0) & (np.abs(c[:, 0]) < .10+.35*ss(w+1.5, w+2.4, c[:, 1]))), .11, 2, 0, .05, lambda V, d, T: .035*np.abs(np.sin(np.arctan2(V[:, 0], V[:, 2])*9))**.5)
    g = []
    for i in range(6):
        y = w-.35+i*.36; a0, a1 = (-.14, .14) if i % 2 else (.14, -.14); p, n = surf(B, y, a0, .17); q, _ = surf(B, y+.36, a1, .17); g.append(tube([p, (p+q)/2+n*.05, q], .022, 5))
    V, F = join(*g); B.rigid('lace', 'leather', V, F, 'spine')
    studs(B, w+2.0, [-.33, .33], .20, .05, 'gold', 'chest'); studs(B, w+1.55, [-.30, .30], .20, .05, 'gold', 'spine'); studs(B, w+1.1, [-.28, .28], .20, .05, 'gold', 'spine')
    B.lathe('cravat', 'cravat', [(nk+.42, J['neck'][1]+.5, 1, .06, 0), (nk+.40, J['neck'][1]+.5, 1, .17, .02), (nk+.24, J['neck'][1]+.4, 1, .15, .02), (nk+.10, J['neck'][1]+.3, 1, .20, .04), (nk-.02, J['neck'][1]+.25, 1, .13, .04)], n=40, idx=np.where(isin(B.dom, [B_I('neck')]))[0])
    p, n = surf(B, nk-.35, 0, .10); 
    for k, (x, L, wd) in enumerate(((-.10, 1.05, .42), (.09, .85, .40), (0, .55, .34))): strip(B, f'jabot{k}', 'cravat', 'chest', p+[x, .42, .04+.05*k], L, wd*.55, wd, (0, .12, 1), 2, 9, 4, .12, .05, bulge=.05)
    # long survey coat: wide lapels, turned cuffs, split tails
    B.piece('coat', 'coat', lambda c, b, t: (isin(b, ['spine', 'chest', 'clav', 'uarm']) | ((b == 'larm') & (t < .8)) | ((b == 'hips') & (c[:, 1] > w-.6))) & ~op(c), .15, 2, .24, .07, drape=(1., .30), sleeve=.10)
    for sg in (-1, 1):   # lapels
        V, F = [], []; n_ = 12
        for i in range(n_+1):
            t = i/n_; y = nk-.10-t*2.35; x0 = (.34+.62*ss(w+1.0, nk, np.array(y)))+.02; wd = .52*np.sin(np.clip(t*1.15+.12, 0, 1)*np.pi)**.6*(1-t*.45)+.03
            for j in range(4): u = j/3; x = x0+wd*u; a = np.arcsin(np.clip(x/1.75, -1, 1)); p, nn = surf(B, y+.10*u*(1 if t < .25 else 0), sg*a, .27+.07*np.sin(u*np.pi)); V.append(p)
        for i in range(n_):
            for j in range(3): a, b, c, d = i*4+j, i*4+j+1, (i+1)*4+j+1, (i+1)*4+j; F += [[a, c, b], [a, d, c]] if sg < 0 else [[a, b, c], [a, c, d]]
        V = np.array(V); tr = np.array([min(j, 3-j, i*2, (n_-i)*2)*.04 for i in range(n_+1) for j in range(4)]); M = T_.bc(); B.meshes.append(M.Mesh('lapel', 'coatlining', V, np.array(F), B.tw[B.torso[B.ttree.query(V)[1]]], V[:, :2], tr))
    for a0, a1, nm in ((.46, np.pi-.05, 'tailL'), (-np.pi+.05, -.46, 'tailR')): B.skirt(nm, 'coat', w+.15, J['lleg.L'][1]-1.9, a0, a1, .08, 5, 4, 20, 40, 0, 'hips', .24, .13, lambda th: -1.0*np.exp(-((np.abs(th)-2.7)/.7)**2)+.75*np.exp(-((np.abs(th)-.5)/.5)**2))
    collar(B, 'coat', 1.05, .66, .36); cuff(B, 'coatlining', .50, .82, .30, .13); gloves(B)
    for s, sg in (('L', 1), ('R', -1)):
        a, b = J[f'larm.{s}'], J[f'hand.{s}']; 
    # belts and the tools of a surveyor
    belt(B, w+.1, h=.36, add=.26); buckle2(B, w+.1, 0, .40, .56, .50); studs(B, w+.1, [a for a in np.linspace(-2.6, 2.6, 15) if abs(a) > .4], .34, .035)
    B.lathe('belt2', 'belt', [(y0, w-.35, 1, a, 0) for y0, a in ((lambda t: w-.14+.40*np.sin(t), .27), (lambda t: w-.16+.40*np.sin(t), .33), (lambda t: w-.38+.40*np.sin(t), .33), (lambda t: w-.40+.40*np.sin(t), .27))], n=48)
    pouch(B, w-.62, -1.25, s=(.62, .66, .36)); pouch(B, w-.55, -1.85, s=(.48, .58, .30)); studs(B, w-.56, [-1.25, -1.85], .56, .05)
    # brass sextant on a short chain at the right hip
    p, n = surf(B, w-.35, -.72, .72); ids = cord(B, 'sexcord', 'gold', 'hips', p, .42, .018, 2); c = p-[0, .72, 0]; g = [torus(.30, .028, 20, 6, c, (0, 0, 1)), torus(.19, .016, 16, 5, c, (0, 0, 1)), tube([c+[-.29, 0, 0], c+[.29, 0, 0]], .018, 5), tube([c, c+[.17, -.33, 0]], .022, 5), revolve([(0, .05), (.055, .03), (.055, -.03), (0, -.05)], 12, c, (0, 0, 1))]; V, F = join(*g); hang(B, 'sextant', [('gold', face(V-c, n)+c, F)], ids)
    # map case slung across the small of the back
    p, _ = surf(B, w+.35, np.pi, .62); g0 = revolve([(0, 1.32), (.25, 1.32), (.27, 1.28), (.27, .98), (.24, .97), (.24, -.97), (.27, -.98), (.27, -1.28), (.25, -1.32), (0, -1.32)], 18, p, (1, .22, 0)); B.rigid('mapcase', 'leather', *g0, 'spine')
    ax = np.array([1, .22, 0])/np.hypot(1, .22)
    for k in (-1.28, -.98, .98, 1.28): B.rigid('maprim', 'gold', *torus(.268, .022, 20, 6, p+ax*k, ax), 'spine')
    for k in (-.5, .5): B.rigid('mapstrap', 'belt', *revolve([(.24, .09), (.275, .08), (.275, -.08), (.24, -.09)], 18, p+ax*k, ax), 'spine')
    # shoulder: engraved brass plates over a short half-cape
    s = J['uarm.L']; B.dome('pauldron', 'brass', s+[.12, .18, 0], [.66, .74, .02], .92, .64, 'uarm.L', 3); limb_ring(B, 'uarm.L', .52, .16, .26, 'belt', bk=1.2)
    halfcape(B, 'capelet', 'cape', 1, .2, J['spine'][1]-.6)
    baldric(B, 'strap', -1, .34)
    # the pendant her brother left
    p, n = surf(B, nk-.9, .16, .20); 
def halfcape(B, name, mat, side, x0, y1, chains=4, segs=3):
    """short cape over one shoulder, hanging down the back and arm"""
    J = B.J; ys = J['uarm.L'][1]+.42; M = T_.bc(); rows, n = 16, 22; a0, a1 = (.95, 3.05) if side > 0 else (-3.05, -.95); th = np.linspace(a0, a1, n+1); c = np.array([side*.35, 0, J['uarm.L'][2]]); V = np.zeros((rows+1, n+1, 3))
    for j in range(rows+1):
        v = j/rows; r = np.interp(v, [0, .12, .26, .5, 1], [.42, .98, 1.42, 1.66, 1.95])+.05*np.sin(th*8+1)*ss_(.15, 1, v)*(1+v); y = ys+.30-np.interp(v, [0, .12, .26, 1], [0, .12, .55, ys+.30-y1]); V[j] = np.stack([c[0]+np.sin(th)*r*1.06, np.full(n+1, y)+.25*np.cos(th-1.7)*v, c[2]+np.cos(th)*r*.92-.06], 1)
    P = V.reshape(-1, 3); ids = np.zeros((chains, segs), int); W = np.zeros((len(P), M.NB+len(B.extra)+chains*segs+4))
    for k in range(chains):
        col = int(round(k/(chains-1)*n)); par = 'chest' if side*np.sin(th[col]) < .9 or True else 'clav.L'; nm = []
        for g in range(segs): q = f'{name}_{k}_{g}'; ids[k, g] = B.bone(q, par, V[int(round(rows*(.28+.72*g/segs))), col]); par = q; nm.append(q)
        B.chains.append({'bones': nm, 'tip': (V[rows, col]*.1).tolist(), 'kind': 'mantle'})
    top = B.tw[B.tree.query(P)[1]]; cl = np.zeros(M.NB); cl[M.BI['clav.L' if side > 0 else 'clav.R']] = .5; cl[M.BI['chest']] = .5
    for j in range(rows+1):
        v = j/rows; g = np.clip((v-.28)/.72*segs, 0, segs-1e-3); gi = int(g); m = ss_(0, .6, g-gi); bl = ss_(.18, .36, v)
        for i in range(n+1):
            q = j*(n+1)+i; x = i/n*(chains-1); k0 = min(int(x), chains-2); f = x-k0; W[q, :M.NB] = cl*(1-bl)
            for kk, w in ((k0, 1-f), (k0+1, f)): W[q, ids[kk, gi]] += bl*w*m; W[q, ids[kk, max(gi-1, 0)]] += bl*w*(1-m)
    F = []
    for j in range(rows):
        for i in range(n): a, b, c_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, c_], [a, c_, b]]
    uv = np.stack([np.tile(np.linspace(0, 3, n+1), rows+1), np.repeat(np.linspace(0, 2.4, rows+1), n+1)], 1); e = np.minimum(np.repeat(np.minimum(np.arange(rows, -1, -1), np.arange(rows+1)+1), n+1)*.022, np.minimum(np.tile(np.arange(n+1), rows+1), np.tile(n-np.arange(n+1), rows+1))*.018); B.meshes.append(M.Mesh(name, mat, P, F, W, uv, e))
ss_ = T_.ss
def teo(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.12, folds=.24); boots2(B, ss, .55, off=.10)
    q = quilt(.40, .10); B.piece('gambeson', 'tunic', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .6)) | ((b == 'neck') & (c[:, 1] < nk+.3)), .13, 1, .07, .07, q)
    B.piece('mail', 'mail', lambda c, b, t: (isin(b, ['chest', 'clav']) & (c[:, 1] > nk-1.0)) | ((b == 'uarm') & (t < .42)), .23, 2, .03, .05)
    B.skirt('mailskirt', 'mail', w+.1, J['hips'][1]-1.75, -np.pi, np.pi, .05, 8, 2, 12, 64, 0, 'hips', .24, .06)
    def cu(V, d, T): return .12*np.exp(-(V[:, 0]/.30)**2)*(V[:, 2] > 0)*ss(w, w+1.5, V[:, 1])+.05*np.abs(np.sin(V[:, 1]*5))*(V[:, 1] < w+1.5)
    B.piece('cuirass', 'iron', lambda c, b, t: (isin(b, ['spine', 'chest']) | ((b == 'clav') & (np.abs(c[:, 0]) < 1.15))) & (c[:, 1] < nk-.12-.45*np.exp(-(c[:, 0]/.7)**2)*(c[:, 2] > 0)) & (c[:, 1] > w+.95), .32, 4, 0, .10, cu)
    for k, (y0, ad) in enumerate(((w+1.12, .33), (w+.78, .37), (w+.44, .41))): B.lathe(f'fauld{k}', 'iron', [(y0+.18, y0, 1, ad-.09, 0), (y0+.16, y0, 1, ad-.02, 0), (y0-.18, y0-.2, 1, ad+.05, 0), (y0-.24, y0-.2, 1, ad+.09, 0), (y0-.25, y0-.2, 1, ad+.03, 0)], n=56)
    # gate-ward's emblem on the breast, riveted
    p, n = surf(B, J['chest'][1]+.95, 0, .50); g = [torus(.36, .045, 28, 8, (0, 0, 0), (0, 0, 1)), torus(.22, .02, 22, 6, (0, 0, .01), (0, 0, 1))]+[tube([[0, 0, .02], [.40*np.sin(a), .40*np.cos(a), .02]], [.05, .008], 6) for a in np.arange(8)*np.pi/4]; V, F = join(*g); B.rigid('emblem', 'gold', V+p, F, 'chest')
    B.skirt('surcoat_f', 'surcoat', w+.05, J['lleg.L'][1]-.9, -.42, .42, .05, 3, 3, 16, 18, .35, 'hips', .46, .05); B.skirt('surcoat_b', 'surcoat', w+.05, J['lleg.L'][1]-.9, np.pi-.75, np.pi+.75, .05, 4, 3, 16, 24, .35, 'hips', .42, .06)
    # hinged thigh plates
    for sg, nm in ((1, 'tasL'), (-1, 'tasR')): B.skirt(nm, 'iron', w-.05, J['hips'][1]-2.1, min(sg*.55, sg*1.75), max(sg*.55, sg*1.75), .05, 2, 2, 10, 14, 0, 'hips', .48, 0, None, 'mailskirt', .13)
    belt(B, w+.10, h=.5, add=.42); buckle2(B, w+.10, 0, .58, .74, .62); studs(B, w+.10, [a for a in np.linspace(-2.8, 2.8, 17) if abs(a) > .45], .50, .05, 'brass')
    bt = np.linspace(-np.pi, np.pi, 53); y0 = J['chest'][1]+.2; hs = np.linspace(-1.45, .9, 10)
    def ring(h): t, R, _ = B.contour(y0+h); return np.interp(bt, np.concatenate([t, [np.pi]]), np.concatenate([R, R[:1]]))
    RR = np.array([ring(h) for h in hs]); by = np.clip((1.45*np.sin(bt)-hs[0])/(hs[-1]-hs[0]), 0, 1)*9; bi = np.minimum(by.astype(int), 8); bk_ = np.arange(53); bs = np.minimum((RR[bi, bk_]*(1-by+bi)+RR[bi+1, bk_]*(by-bi))/ring(0), 1.02)   # the strap lies on the ribs it crosses, not on a hoop round the chest
    B.lathe('baldric', 'belt', [(lambda t, e=e: J['chest'][1]+.2+e+1.45*np.sin(t), J['chest'][1]+.2, bs, a, 0) for e, a in ((.20, .40), (.18, .47), (-.18, .47), (-.20, .40))], n=52); buckle2(B, J['chest'][1]+.62, .30, .56, .48, .46, bone='chest')
    # the keys of a gate that is gone
    p, n = surf(B, w-.15, .95, .86); ids = cord(B, 'keycord', 'belt', 'hips', p, .34, .03, 2); c = p-[0, .52, 0]; g = [torus(.20, .025, 20, 6, c, (0, 0, 1))]
    for k, (a, L) in enumerate(((-.42, .92), (0, 1.15), (.40, .78))):
        d = np.array([np.sin(a), -np.cos(a), .06*(k-1)]); b = c+d*.20; e = b+d*L; sd = np.array([np.cos(a), np.sin(a), 0]); g += [torus(.09, .025, 14, 6, b+d*.09, (0, 0, 1)), tube([b+d*.18, e], .030, 6), tube([e-d*.06, e-d*.06+sd*.19], .030, 5), tube([e-d*.20, e-d*.20+sd*.14], .030, 5)]
    V, F = join(*g); hang(B, 'keys', [('iron', face(V-c, n)+c, F)], ids)
    # asymmetrical shoulders: the gate side carries a slab
    s = J['uarm.L']; B.dome('pauldronL', 'iron', s+[.12, .26, 0], [.66, .75, 0], 1.20, .88, 'uarm.L', 4); s = J['uarm.R']; B.dome('pauldronR', 'iron', s+[-.1, .16, 0], [-.7, .72, 0], 1.04, .76, 'uarm.R', 3)
    c = J['uarm.L']+[.42, .95, 0]; V, F = [], []
    for i in range(13):   # haute-piece: an upright plate that guards the neck
        t = i/12; a = -1.35+2.7*t; b = J['clav.L']+[1.15+.35*np.cos(a), .72, np.sin(a)*1.0]; H = .75*np.sin(np.pi*(t*.9+.05))**.7+.04
        for h_, o in ((0, 0), (H*.5, .05), (H, .16)): V.append(b+[o, h_, 0])
    for i in range(12):
        for j in range(2): a, b, c_, d = i*3+j, i*3+j+1, (i+1)*3+j+1, (i+1)*3+j; F += [[a, b, c_], [a, c_, d]]
    B.rigid('haute', 'iron', np.array(V), np.array(F), 'clav.L', np.tile([.05, .03, 0.], 13))
    cuff(B, 'iron', .12, .90, .22, .12, 'bracer'); gloves(B, off=.05, to=.85)
    for s, sg in (('L', 1), ('R', -1)): limb_ring(B, f'larm.{s}', .30, .13, .34, 'belt'); limb_ring(B, f'larm.{s}', .66, .13, .31, 'belt'); B.dome('elbow', 'iron', J[f'larm.{s}']+[0, 0, -.28], [0, 0, -1], .52, .34, f'larm.{s}', 1, fwd=(0, 1, 0)); limb_ring(B, f'uleg.{s}', .50, .2, .22, 'belt', bk=.9*sg)
    B.piece('greave', 'iron', lambda c, b, t: (b == 'lleg') & (t > .14) & (t < .88), .15, 2, 0, .06, lambda V, d, T: .10*(1-ss(.05, .3, T))+.07*ss(.75, .95, T)+.09*np.exp(-((V[:, 0]-np.sign(V[:, 0])*np.abs(J['lleg.L'][0]))/.16)**2)*(V[:, 2] > 0))
    for k, sg in (('L', 1), ('R', -1)): B.dome('knee', 'iron', J[f'lleg.{k}']+[0, .1, .42], [0, .1, 1], .66, .46, f'lleg.{k}', 2, fwd=(0, 1, 0)); limb_ring(B, f'lleg.{k}', .72, .15, .24, 'belt', bk=1.3*sg); sabaton(B, ss, k)
    B.cape('cape', 'cape', J['foot.L'][1]+2.2, 1.62, 7, 5, 24, 36, 0, .42, .7, .9, .42); collar(B, 'iron', .55, 1.0, .25, -.05, .34, 'gorget'); fur(B, ((nk+.10, .28), (nk-.62, .46)), L=.62, w=.10, n=900, a0=.95, a1=2*np.pi-.95)
    for sg in (-1, 1): p, n = surf(B, nk-.55, sg*.80, .62); V, F = join(torus(.17, .035, 18, 6, (0, 0, 0), (0, 0, 1)), revolve([(0, .07), (.10, .05), (.13, 0)], 14, ax=(0, 0, 1))); B.rigid('cloakpin', 'gold', face(V, n)+p, F, 'chest')
def sabaton(B, ss, s, mat='iron', n=5):
    """articulated plates over the instep"""
    J = B.J; f = B.tv[isin(B.dom, [B_I(f'foot.{s}'), B_I(f'toes.{s}')])]; a, b = J[f'foot.{s}'][2]+.45, J[f'toes.{s}'][2]+.42
    for k in range(n):
        z0 = a+(b-a)*k/n; z1 = z0+(b-a)/n*1.45; V = []; m = 14; tr = []
        for j in range(4):
            z = z0+(z1-z0)*j/3; q = f[np.abs(f[:, 2]-z) < .22]; cx = (q[:, 0].min()+q[:, 0].max())/2; w = (q[:, 0].max()-q[:, 0].min())/2+.17; h = q[:, 1].max()+.17+.045*(j/3)+.03*(n-k)/n
            for i in range(m+1): t = (i/m-.5)*np.pi*1.08; V.append([cx+np.sin(t)*w, .16+max(np.cos(t), 0)**.72*(h-.16)*(1+.05*np.exp(-(t/.25)**2)), z]); tr.append(min(3-j, 3)*.035 if j else .05)
        F = [];
        for j in range(3):
            for i in range(m): p = j*(m+1)+i; F += [[p, p+m+1, p+m+2], [p, p+m+2, p+1]]
        V = np.array(V); F = np.array(F)[:, ::-1]; flex(B, f'sab{k}', mat, V, F, s); B.meshes[-1].trim = np.array(tr)*.5
def oriel(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, 'underrobe', .06, .04, frm=.6); boots2(B, ss, .72, off=.06, welt=.10)
    B.piece('robe', 'robe', lambda c, b, t: (isin(b, TORSO+['clav', 'uarm']) & ((c[:, 1] > w-.15) | isin(b, ['clav', 'uarm']))) | ((b == 'larm') & (t < .3)) | ((b == 'neck') & (c[:, 1] < nk+.55)), .11, 2, .16, drape=(1., .25))
    B.piece('undersleeve', 'underrobe', lambda c, b, t: (b == 'larm') & (t < .97) & (t > .1), .08, 2, .07)
    B.skirt('robe_skirt', 'robe', w+.35, .62, -np.pi, np.pi, .09, 14, 4, 26, 126, 0, 'hips', .18, .05, under=1.15)
    # open over-mantle that trails behind, and bell sleeves that fall past the hand
    B.skirt('overrobe', 'over', w+.65, .38, .55, 2*np.pi-.55, .16, 11, 4, 24, 90, 0, 'hips', .32, .07, lambda th: .9*np.exp(-((np.abs(th-np.pi)-2.5)/.5)**2), 'robe_skirt', .15)
    def op(c): return (c[:, 2] > 0) & (np.abs(c[:, 0]) < .42+.25*ss(w+1, nk, c[:, 1]))
    B.piece('overtop', 'over', lambda c, b, t: (isin(b, ['spine', 'chest', 'clav']) | (b == 'uarm') | ((b == 'larm') & (t < .30))) & ~op(c) & (c[:, 1] > w+.3), .20, 2, .22, .06, drape=(1., .35), sleeve=.10)
    for s, sg in (('L', 1), ('R', -1)): bell_sleeve(B, s, 'over')
    B.skirt('stole', 'stole', w+.55, 1.5, -.30, .30, .10, 3, 4, 20, 14, 0, 'hips', .40, .01, None, 'robe_skirt')
    B.piece('mantle', 'stole', lambda c, b, t: (isin(b, ['chest', 'clav']) | ((b == 'uarm') & (t < .20))) & (c[:, 1] > J['chest'][1]+1.05+.35*np.abs(np.clip(c[:, 0], -1.4, 1.4))*(c[:, 2] > 0)), .24, 4, .03, .08)
    collar(B, 'stole', 1.35, .72, .55, 0, .20); collar(B, 'lace', .62, .62, .16, .02, .12, 'ruff'); gloves(B, 'lace', .8, .02)
    belt(B, w+.42, 'stole', .55, .24, 'sash'); belt(B, w+.42, 'gold', .10, .31); buckle2(B, w+.42, 0, .44, .5, .5)
    # breast chain with a tuning fork: her instrument, her pendant
    for k, (dy, dr) in enumerate(((.62, 1.05), (.86, .75))):
        P = [surf(B, nk-.55-dy*np.cos(a*np.pi/2)**2*dr, a*.62, .52)[0] for a in np.linspace(-1, 1, 25)]; g = []
        for i in range(24): m = (P[i]+P[i+1])/2; g.append(torus(.036, .012, 8, 5, m, (0, 1, .2) if i % 2 else (1, 0, .3)))
        V, F = join(*g); B.rigid('chain', 'gold', V, F, 'chest')
    p, n = surf(B, nk-1.25, 0, .56); ids = cord(B, 'forkcord', 'gold', 'chest', p, .18, .014, 2); c = p-[0, .2, 0]; g = [torus(.05, .014, 12, 5, c, (0, 0, 1)), tube([c-[0, .05, 0], c-[0, .34, 0]], .028, 6)]+[tube([c-[0, .34, 0], c+[x*.6, -.40, 0], c+[x, -.50, 0], c+[x, -.92, 0]], .024, 6) for x in (-.085, .085)]; V, F = join(*g); hang(B, 'fork', [('gold', V, F)], ids)
    for sg in (-1, 1):
        p, n = surf(B, nk-.52, sg*.60, .46); V, F = join(torus(.20, .03, 20, 6, (0, 0, 0), (0, 0, 1)), revolve([(0, .10), (.08, .085), (.14, .03), (.15, 0)], 16, ax=(0, 0, 1)), *[tube([[0, 0, .01], [.27*np.sin(a), .27*np.cos(a), 0]], [.03, .004], 5) for a in np.arange(12)*np.pi/6]); B.rigid('clasp', 'gold', face(V, n)+p, F, 'chest')
    # hand-bells and prayer ribbons at the sash
    for k, a in enumerate((.62, .86, 1.10)):
        p, n = surf(B, w+.22, a, .40); ids = cord(B, f'bell{k}', 'stole', 'hips', p, .55+.28*k, .022, 2); c = p-[0, .60+.28*k, 0]; g = revolve([(.03, .10), (.06, .09), (.09, .02), (.115, -.12), (.155, -.20), (.15, -.21), (.10, -.12)], 16, c); hang(B, 'bell', [('gold', *g), ('gold', *revolve([(0, .035), (.035, 0), (0, -.035)], 10, c-[0, .19, 0]))], ids)
    for k, a in enumerate((-.60, -.80)): p, n = surf(B, w+.25, a, .36); strip(B, f'ribbon{k}', 'ribbon', 'hips', p, 2.9-.5*k, .26, .30, n, 3, 16, 4, .08, .05)
    # hair ornaments: pins through the bun and the mourning veil behind it
    e = B.V[14598:14670].mean(0); tie = np.array([0, e[1]+.62, e[2]-1.65])
    for a in (-.5, .45, .05):
        d = np.array([np.cos(a*1.0)*1, np.sin(a)*.9+.25, -.15]); d /= np.linalg.norm(d); V, F = join(tube([tie-d*.85, tie+d*.95], [.014, .024], 6), revolve([(0, .09), (.05, .05), (.065, 0), (.03, -.07)], 12, tie+d*.98, d)); B.rigid('hairpin', 'gold', V, F, 'head')
    for sg in (-1, 1): strip(B, 'veilL' if sg > 0 else 'veilR', 'veil', 'head', tie+[sg*.22, .10, -.32], 5.6, .55, 1.05, (sg*.25, .1, -1), 5, 26, 6, .05, .07, 'veil', (sg*.05, -1, -.08), .08)
def bell_sleeve(B, s, mat, drop=2.3, t0=.05):
    """a hanging sleeve: tube round the forearm whose underside falls away on its own chains"""
    M = T_.bc(); J = B.J; a, b = J[f'larm.{s}'], J[f'hand.{s}']; a = a+(a-b)*.10; d = b-a; L = np.linalg.norm(d); d /= L; dn = np.array([0, -1., 0]); dn = dn-d*(dn@d); dn /= np.linalg.norm(dn); sd = np.cross(d, dn); rows, n = 14, 28; V = np.zeros((rows+1, n+1, 3)); th = np.linspace(-np.pi, np.pi, n+1); W = np.zeros(((rows+1)*(n+1), M.NB+len(B.extra)+16)); ids = []
    for k, t in enumerate((.45, .75, .98)): p0 = a+d*L*t; ids.append(chain(B, f'slv{s}{k}', f'larm.{s}', p0+np.array([0, -.35, 0]), .3+drop*ss_(.2, 1, t), 2, (0, -1, 0), 'sleeve'))
    W = np.zeros(((rows+1)*(n+1), M.NB+len(B.extra)))
    for j in range(rows+1):
        v = j/rows; t = t0+(1.02-t0)*v; c = a+d*L*t; r = .50+.32*v; sag = drop*ss_(.15, 1, v)
        for i in range(n+1):
            x = th[i]; low = max(0, np.cos(x))**1.6; p = c+dn*np.cos(x)*r*(.95 if np.cos(x) > 0 else .80)+sd*np.sin(x)*r*(1-.45*low*v)+np.array([0, -1, 0])*sag*low+d*(.10*np.sin(x*3)*v+.35*low*v); V[j, i] = p; q = j*(n+1)+i; h = ss_(.08, .5, low*v); kx = np.clip((t-.45)/.30, 0, 1.999); k0 = int(kx); f = kx-k0; W[q, M.BI[f'larm.{s}']] = 1-h; lo = ss_(.3, .8, low)
            for kk, ww in ((k0, 1-f), (min(k0+1, 2), f)): W[q, ids[kk][0]] += h*ww*(1-lo); W[q, ids[kk][1]] += h*ww*lo
    F = []
    for j in range(rows):
        for i in range(n): a_, b_, c_, e = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a_, b_, c_], [a_, c_, e]]
    P = V.reshape(-1, 3); B.meshes.append(M.Mesh('bell_sleeve', mat, P, F, W, np.stack([np.tile(np.linspace(0, 3, n+1), rows+1), np.repeat(np.linspace(0, 3, rows+1), n+1)], 1), np.repeat(np.arange(rows, -1, -1), n+1)*.03))
def vane(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss); boots(B, ss, cuff=.08)
    B.piece('coat', 'coat', lambda c, b, t: isin(b, TORSO+['clav', 'uarm', 'larm']) & (t < .9) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.3)), .16, 3, .04)
    B.skirt('coat_tail', 'coat', w+.2, J['lleg.L'][1]-2.2, .16, 2*np.pi-.16, .07, 9, 3, 18, 72, 0, 'hips', .22, .07); collar(B, 'coat', 1.15, .4, .22); belt(B, w+.15, h=.42, add=.26); buckle(B, w+.15, add=.36)
    for k, sg in (('L', 1), ('R', -1)): B.dome('ep', 'gold', J[f'uarm.{k}']+[0, .3, 0], [sg*.25, 1, 0], .8, .3, f'clav.{k}', 1)
    gloves(B, off=.04); cuff(B, 'coatlining', .6, .9, .24, .1); B.cape('cape', 'cape', J['foot.L'][1]+1.6, 1.35, 6, 4, 20, 28, 0, .3, 0., .18)
# ------------------------------------------------------------------ the Hollow and their betters
def hollow(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; rag = lambda c, k: nz(c*[1, .6, 1], k, 3) > .2
    trousers(B, ss, 'rags', .09, .1, .75)
    B.piece('wrap', 'rags', lambda c, b, t: (isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .75)) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.4))) & rag(c, 1.7), .11, 2, .11)
    B.skirt('tatters', 'rags', w+.3, J['lleg.L'][1]-1.7, -np.pi, np.pi, .07, 7, 3, 14, 84, 1.5, 'hips', .2, .1); belt(B, w+.25, 'rope', .2, .24)
    B.cape('shawl', 'shawl', J['spine'][1]-1.0, 1.25, 4, 3, 12, 26, 0, .2, 1.3); collar(B, 'shawl', .75, .5, .5, -.25, .36); hood(B, 'shawl', .42)
def chorister(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss, 'robe', .06)
    B.piece('robe', 'robe', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .3)) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.5)), .13, 3, .07)
    B.piece('sleeve', 'robe', lambda c, b, t: (b == 'larm') & (t < .95), .18, 3, .03, .04, lambda V, d, T: -.04+.85*ss(.3, 1, T))
    B.skirt('robe_skirt', 'robe', w+.35, .25, -np.pi, np.pi, .12, 9, 3, 18, 84, .5, 'hips', .18, .18); collar(B, 'stole', 1.7, .7, .75, -.1, .3); belt(B, w+.35, 'gold', .3, .24)
    B.skirt('stole', 'stole', w+.55, 1.6, -.4, .4, .16, 3, 3, 12, 14, .3, 'hips', .33, .02); hood(B, 'robe', .36)
def plates(B, ss, mat='plate', big=1.):
    J = B.J; w = J['spine'][1]
    B.piece('cuirass', mat, lambda c, b, t: (isin(b, ['spine', 'chest']) | ((b == 'clav') & (np.abs(c[:, 0]) < 1.4))) & (c[:, 1] < J['neck'][1]) & (c[:, 1] > w+.1), .30*big, 4, 0, .1, lambda V, d, T: .16*np.exp(-(V[:, 0]/.3)**2)*(V[:, 2] > 0)+.05*np.sin(V[:, 1]*4.5)*(V[:, 1] < w+1.8))
    B.piece('cuisse', mat, lambda c, b, t: (b == 'uleg') & (t > .3) & (t < .88), .24*big, 3, 0, .08); B.piece('greave', mat, lambda c, b, t: (b == 'lleg') & (t > .14) & (t < .9), .28*big, 3, 0, .08, lambda V, d, T: .12*(1-ss(.1, .4, T)))
    cuff(B, mat, .15, .93, .27*big, .14, 'bracer'); B.piece('rerebrace', mat, lambda c, b, t: (b == 'uarm') & (t > .35) & (t < .9), .22*big, 3, 0, .07)
    for k, sg in (('L', 1), ('R', -1)):
        B.dome('knee', mat, J[f'lleg.{k}']+[0, .1, .45*big], [0, .1, 1], .68*big, .5, f'lleg.{k}', 1, fwd=(0, 1, 0)); B.dome('pauldron', mat, J[f'uarm.{k}']+[sg*.12, .22, 0], [sg*.7, .72, 0], 1.24*big, .96*big, f'uarm.{k}', 3); B.dome('elbow', mat, J[f'larm.{k}']+[0, 0, -.3], [0, 0, -1], .5*big, .35, f'larm.{k}', 1, fwd=(0, 1, 0))
def helm(B, mat='plate', crest=True):
    e = B.J['headtop'][1]; c = np.array([0, e-1.05, .28]); V = []; F = []; n, m = 36, 18
    for j in range(m+1):
        v = j/m; y = c[1]+1.35-3.0*v
        for i in range(n+1):
            a = 2*np.pi*i/n; r = 1.0*np.sin(np.clip(v*2.1, 0, np.pi/2))*(1-.06*np.cos(v*6)) ; z = np.cos(a); prow = .30*np.exp(-(np.sin(a)/.3)**2)*(z > 0)*np.sin(np.clip(v*1.3, 0, 1)*np.pi*.75)
            slit = (.16 if (z > .1 and .42 < v < .52 and abs(np.sin(a)) < .72) else 0); V.append([np.sin(a)*r*.92, y, c[2]+z*(r+prow-slit)*1.04])
    for j in range(m):
        for i in range(n): a, b, d_, d = j*(n+1)+i, j*(n+1)+i+1, (j+1)*(n+1)+i+1, (j+1)*(n+1)+i; F += [[a, d, d_], [a, d_, b]]
    V = np.array(V); tr = np.repeat(np.minimum(np.arange(m+1), np.arange(m, -1, -1)), n+1)*.017; B.rigid('helm', mat, V, F, 'head', tr)
    if crest:
        for sg in (-1, 0, 1):
            P = []; Q = []; k = 14; H = 1.7 if sg == 0 else 1.25
            for i in range(k+1):
                t = i/k; a = -.5+t*2.4; r0 = 1.2; r1 = r0+H*np.sin(np.pi*min(t*1.05, 1))**.7; 
                for r in (r0, r1): P.append([sg*(.35+.35*(r-r0)), c[1]+np.cos(a)*r*1.05+.1, c[2]-np.sin(a)*r])
            P = np.array(P)
            for i in range(k): a = i*2; Q += [[a, a+1, a+3], [a, a+3, a+2]]
            nn = len(P); P = np.concatenate([P+[.03, 0, 0], P-[.03, 0, 0]]); Q = np.array(Q); Q = np.concatenate([Q, Q[:, ::-1]+nn]); B.rigid('crest', 'gold', P, Q, 'head', np.tile([.2, 0.], nn))
def knight(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; B.piece('mail', 'mail', lambda c, b, t: ~isin(b, ['foot', 'toes', 'head']), .12, 2, .03); boots(B, ss, 'plate', .7, .2, 0)
    plates(B, ss); helm(B); collar(B, 'plate', .7, .9, .3, -.05, .34, 'gorget'); belt(B, w+.12, 'gold', .4, .42); gloves(B, 'mail', .8, .08)
    B.skirt('surcoat', 'surcoat', w+.15, J['lleg.L'][1]-2.2, -np.pi, np.pi, .08, 8, 3, 16, 80, .6, 'hips', .36, .1); B.cape('cape', 'cape', J['foot.L'][1]+1.2, 1.75, 6, 4, 20, 30, 0, .3, .9, .66)
def warden(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; B.piece('under', 'marble', lambda c, b, t: ~isin(b, ['head', 'foot', 'toes']), .06, 3, .02); boots(B, ss, 'gold', .55, .16, 0)
    plates(B, ss, 'marbleplate', 1.1); collar(B, 'gold', 1.5, .95, .8, -.1, .4); belt(B, w+.2, 'gold', .6, .42); gloves(B, 'marble', .8, .05)
    B.skirt('vestment', 'vest', w+.3, .5, .3, 2*np.pi-.3, .12, 9, 3, 20, 90, 1.2, 'hips', .36, .15); B.skirt('stole', 'stole', w+.4, 1.4, -.42, .42, .2, 3, 3, 14, 16, .4, 'hips', .5, .02); B.cape('cape', 'vest', 0.6, 2.0, 7, 4, 22, 36, 0, .5, 1.6, .7, .45)

FACE_F = {'mouth/mouth-scale-horiz-decr': .25}
G = lambda **k: k
gold = G(kind='metal', color='#d8a955', rough=.32, metal=1.)
CAST = {
 'ilse': G(sex='female', age=.10, race={'caucasian': .55, 'asian': .3, 'african': .15}, muscle=.58, weight=.42, height=.18, ideal=1., head=.945,
   shape={'measure/measure-upperleg-height-incr': .45, 'measure/measure-lowerleg-height-incr': .45, 'measure/measure-shoulder-dist-incr': .35, 'measure/measure-waist-circ-decr': .25, 'cheek/~-cheek-bones-incr': .55, 'cheek/~-cheek-volume-decr': .3, 'nose/nose-hump-incr': .28, 'nose/nose-scale-horiz-decr': .25, 'eyes/~-eye-scale-incr': .62, 'eyes/~-eye-corner2-up': .35, 'mouth/mouth-lowerlip-volume-incr': .4, 'mouth/mouth-upperlip-volume-incr': .35, 'nose/nose-scale-vert-decr': .25, 'nose/nose-point-width-decr': .4, 'chin/chin-jaw-drop-decr': .15, 'chin/chin-width-decr': .35, 'head/head-oval': .4, 'neck/neck-scale-horiz-decr': .25},
   skin=G(base='#d9a585', red='#c05b4c', dark='#7d4a3c', lip='#a94a48', lipk=.62, blush=.42, bags=.22, liner=1.0, freckles=.35, scars=[[-.62, -.30, -.36, -.62]]), hairc='#3a1d17', browc='#2c1712', brow=1.0,
   hair='tied', hairstyle=G(count=1250, len=2, w=.040, tie_y=.12, tie_z=.05, tail=4.4, tailn=230, tailr=.30, wave=.10, wisps=0, vol=.12, part=.28, locks=54, lockl=1.7, lockside=.45, lockv=.06, lw=.030), scalp=1.,
   skin_keep=keep_head_hands(True, False), outfit=ilse, mats=G(
    coat=G(kind='cloth', color='#1c2f45', trim='#c9974a', rough=.82, pattern='brocade', trimw=.016), coatlining=G(kind='cloth', color='#7a2632', trim='#c9974a', rough=.6, layer='satin', k=9, trimw=.010), cape=G(kind='cloth', color='#6a1f2b', trim='#c9974a', rough=.82, layer='twill', k=9, trimw=.016), cravat=G(kind='cloth', color='#efe6d3', trim='#d8c9a4', rough=.8, layer='linen', k=14), bootcuff=G(kind='leather', color='#7a4a2c', trim='#c9974a', rough=.6, trimw=.012), blouse=G(kind='cloth', color='#e6dac2', rough=.9, layer='linen', k=13),
    corset=G(kind='leather', color='#5a2f21', trim='#c9974a', rough=.55, trimw=.007), trousers=G(kind='cloth', color='#37343b', rough=.92, layer='twill', k=10), boots=G(kind='leather', color='#4a2a1c', trim='#8d6a3a', rough=.5, trimw=.01), sole=G(kind='leather', color='#1d1411', rough=.8), belt=G(kind='leather', color='#6b3a22', rough=.5), leather=G(kind='leather', color='#5e3420', trim='#c9974a', rough=.55, trimw=.01), gloves=G(kind='leather', color='#3b2219', rough=.55), brass=G(kind='metal', color='#b98a45', trim='#f0d08a', rough=.34, metal=1., trimw=.008, engrave=1.), gold=gold)),
 'teo': G(sex='male', age=.42, race={'african': 1.}, muscle=.88, weight=.62, height=0.20, ideal=.9, head=.93,
   shape={'measure/measure-upperleg-height-incr': .5, 'measure/measure-lowerleg-height-incr': .5, 'torso/torso-vshape-incr': .5, 'measure/measure-shoulder-dist-incr': .4, 'chin/chin-width-incr': .4, 'chin/chin-prominent-incr': .3, 'eyebrows/eyebrows-trans-forward': .4, 'cheek/~-cheek-bones-incr': .3, 'nose/nose-hump-incr': .35, 'head/head-rectangular': .35, 'neck/neck-scale-horiz-incr': .5, 'eyes/~-eye-bag-incr': .3},
   skin=G(base='#6d4431', red='#7b3527', dark='#36201a', lip='#7a4138', lipk=.4, blush=.2, bags=.5, liner=.25, age=1., stubble=.7, scars=[[.18, .62, .52, -.12, '#a5715a']]), hairc='#2a2523', browc='#17110f', brow=1.35,
   hair='crop', hairstyle=G(count=1, len=.16, w=.04, seg=3, curl=.03, vol=.03, lift=.4, locs=84, locl=2.5, beads=.22, beard=1500, beardl=.085), scalp=1.,
   skin_keep=keep_head_hands(True, False), outfit=teo, mats=G(
    tunic=G(kind='cloth', color='#6a4f38', rough=.95, layer='linen', k=9), trousers=G(kind='cloth', color='#3a302b', rough=.95, layer='twill', k=9), mail=G(kind='metal', color='#8d8880', rough=.45, metal=1., pattern='mail'), fur=G(kind='hair', color='#6b5a48'), brass=G(kind='metal', color='#b98a45', rough=.38, metal=1.), boots=G(kind='leather', color='#33231b', trim='#6b665e', rough=.6, trimw=.012), sole=G(kind='leather', color='#161110', rough=.8), iron=G(kind='metal', color='#8b8783', trim='#b98a45', rough=.40, metal=1., trimw=.007, wear=.8, engrave=.8), surcoat=G(kind='cloth', color='#7a3322', trim='#b98a45', rough=.88, layer='linen', k=9, trimw=.02), cape=G(kind='cloth', color='#6b2419', trim='#8f6a3a', rough=.95, layer='twill', k=7, trimw=.03, wear=.35, fuzz=.35), belt=G(kind='leather', color='#3f281c', rough=.6), gloves=G(kind='leather', color='#2a1c16', rough=.6), gold=gold)),
 'oriel': G(sex='female', age=.80, race={'asian': .75, 'caucasian': .25}, muscle=.42, weight=.42, height=0.14, ideal=.9, head=.95,
   shape={'measure/measure-upperleg-height-incr': .3, 'measure/measure-lowerleg-height-incr': .3, 'measure/measure-shoulder-dist-incr': .2, 'cheek/~-cheek-bones-incr': .55, 'cheek/~-cheek-volume-decr': .3, 'mouth/mouth-angles-up': .4, 'nose/nose-scale-horiz-decr': .15, 'eyes/~-eye-scale-incr': .5, 'neck/neck-scale-horiz-decr': .3, 'nose/nose-point-width-decr': .3, 'mouth/mouth-laugh-lines-in': .4},
   skin=G(base='#dfb795', red='#bd6a58', dark='#8a5b4a', lip='#8f3b44', lipk=.8, blush=.3, bags=.42, liner=.55, age=1.), hairc='#dcd6cf', browc='#a9a29b', brow=.8,
   hair='tied', hairstyle=G(count=1250, len=2, w=.040, tie_y=.62, tie_z=.35, bun=.60, wisps=0, vol=.26, part=0., locks=70, lockl=2.0, lockv=.10, lw=.04), scalp=.8,
   skin_keep=keep_head_hands(True, True), outfit=oriel, mats=G(
    robe=G(kind='cloth', color='#d5c8b0', trim='#c49a52', rough=.8, layer='linen', k=11, trimw=.03), over=G(kind='cloth', color='#5b4673', trim='#d9b264', rough=.72, pattern='brocade', trimw=.020, motif=5.), underrobe=G(kind='cloth', color='#a99c86', rough=.9, layer='linen', k=11), stole=G(kind='cloth', color='#2e2140', trim='#e0b867', rough=.6, pattern='brocade', trimw=.018, motif=9.), ribbon=G(kind='cloth', color='#8e2f3c', trim='#e0b867', rough=.55, layer='satin', k=9, trimw=.008), veil=G(kind='cloth', color='#8d84a6', trim='#d9b264', rough=.7, layer='linen', k=16, trimw=.008, fuzz=1.2), lace=G(kind='cloth', color='#e9e0d2', rough=.8, layer='knit', k=9), boots=G(kind='leather', color='#3a2a30', rough=.55), sole=G(kind='leather', color='#1a1416', rough=.8), gold=gold)),
 'vane': G(sex='male', age=.35, race={'caucasian': 1.}, muscle=.5, weight=.34, height=0.06, ideal=.9,
   shape={'cheek/~-cheek-bones-incr': .8, 'cheek/~-cheek-volume-decr': .7, 'nose/nose-hump-incr': .5, 'chin/chin-prominent-incr': .35, 'nose/nose-scale-horiz-decr': .3, 'head/head-oval': .3},
   skin=G(base='#dcb8a2', red='#b86a5a', dark='#7a564c', lip='#a5625a', lipk=.4, blush=.2, bags=.6, liner=.3, age=.6), hairc='#8d8a88', browc='#4a4441', brow=1.1,
   hair='loose', hairstyle=G(count=620, len=1.5, w=.085, seg=8, vol=.12, lift=.35, part=-9., comb=[0, .25, -.75]),
   skin_keep=keep_head_hands(True, False), outfit=vane, tex=512, mats=G(
    coat=G(kind='cloth', color='#17161a', trim='#a8322b', rough=.75, pattern='brocade', trimw=.016), coatlining=G(kind='cloth', color='#7a1d1d', trim='#d0a25a', rough=.7, trimw=.012), trousers=G(kind='cloth', color='#1a191c', rough=.9), boots=G(kind='leather', color='#121113', rough=.35), sole=G(kind='leather', color='#0c0b0c', rough=.8), belt=G(kind='leather', color='#2a1b1a', rough=.5), gloves=G(kind='leather', color='#e0d8cb', rough=.7), cape=G(kind='cloth', color='#5b1519', trim='#d0a25a', rough=.85, pattern='weave', trimw=.02), gold=gold)),
 'hollow': G(sex='male', age=.3, race={'caucasian': .5, 'african': .5}, muscle=.25, weight=.02, height=0.05, ideal=.6, face='mask', shape={}, hair='none', hairc='#222222',
   skin=G(base='#8b8580', red='#6d5f5c', dark='#3c3634', lip='#6d5f5c', gold=.95), skin_keep=lambda c, b, t: ~isin(b, ['hips', 'eye']) & ~((b == 'uleg') & (t < .5)), outfit=hollow, tex=512, mats=G(
    rags=G(kind='cloth', color='#5d564c', trim='#37312b', rough=1., pattern='weave', trimw=.02, wear=1.), shawl=G(kind='cloth', color='#3b4a55', trim='#6d6350', rough=1., pattern='weave', trimw=.025, wear=1.), rope=G(kind='cloth', color='#8a7650', rough=1.), mask=G(kind='porcelain', color='#e9e2d6', rough=.25))),
 'chorister': G(sex='female', age=.3, race={'caucasian': 1.}, muscle=.3, weight=.15, height=0.4, ideal=.9, face='mask', shape={'neck/neck-scale-vert-incr': .8}, hair='none', hairc='#222222',
   skin=G(base='#a39c97', red='#7d6f6c', dark='#4a4341', lip='#7d6f6c', gold=.8), skin_keep=keep_head_hands(True, True), outfit=chorister, tex=512, mats=G(
    robe=G(kind='cloth', color='#5a1720', trim='#d0a25a', rough=.85, pattern='brocade', trimw=.03), stole=G(kind='cloth', color='#1d1a22', trim='#e0b867', rough=.7, pattern='brocade', trimw=.02), gold=gold, mask=G(kind='porcelain', color='#f0e8da', rough=.2))),
 'knight': G(sex='male', age=.2, race={'caucasian': 1.}, muscle=.95, weight=.6, height=0.4, ideal=.6, face='none', shape={}, hair='none', hairc='#222222', skin=G(base='#3a3634', red='#3a3634', dark='#1c1a19', lip='#3a3634'), skin_keep=lambda c, b, t: b == 'neck', outfit=knight, tex=128, mats=G(
    plate=G(kind='metal', color='#c9c0ae', trim='#d8a955', rough=.36, metal=.85, trimw=.014, wear=.8, crack=1.), mail=G(kind='metal', color='#4a4642', rough=.6, metal=.9, pattern='mail'), sole=G(kind='leather', color='#161110', rough=.8), surcoat=G(kind='cloth', color='#26384f', trim='#c9974a', rough=.9, pattern='brocade', trimw=.03, wear=1.), cape=G(kind='cloth', color='#1d2a3c', trim='#c9974a', rough=.92, pattern='weave', trimw=.03, wear=1.), gold=gold)),
 'warden': G(sex='male', age=.3, race={'caucasian': 1.}, muscle=.9, weight=.35, height=0.5, ideal=1., face='mask', shape={}, hair='none', hairc='#222222', skin=G(base='#d8d0c4', red='#c8bfb2', dark='#8d8579', lip='#c8bfb2', gold=1.), skin_keep=keep_head_hands(True, True), outfit=warden, tex=512, mats=G(
    marble=G(kind='porcelain', color='#cfc7ba', rough=.35, crack=1.), marbleplate=G(kind='porcelain', color='#e6ded0', trim='#e0b050', rough=.28, trimw=.018, crack=1.), sole=gold, vest=G(kind='cloth', color='#241c33', trim='#e0b867', rough=.85, pattern='brocade', trimw=.04, wear=1.), stole=G(kind='cloth', color='#8a1f26', trim='#e0b867', rough=.8, pattern='brocade', trimw=.03), gold=gold, mask=G(kind='porcelain', color='#fff6e4', rough=.15))),
}

import folk
CAST.update(folk.FOLK)
