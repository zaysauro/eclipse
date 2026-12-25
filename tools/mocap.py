"""Real human motion for the cast.

Source : CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, free for all uses), BVH conversion by B. Hahne.
Each take is retargeted onto the game skeleton by world-space rotation deltas from the take's own T-pose, cut to one
clean stride, loop-closed, and warped so that the left heel always lands at phase 0 and the right one at phase .5: any two gaits can then be blended.
"""
import os
import numpy as np
SRC = os.environ.get('CMU_BVH', '/home/user/ual/bvh')
nrm = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def qm(a, b): x, y, z, w = np.moveaxis(a, -1, 0); X, Y, Z, U = np.moveaxis(b, -1, 0); return np.stack([w*X+x*U+y*Z-z*Y, w*Y-x*Z+y*U+z*X, w*Z+x*Y-y*X+z*U, w*U-x*X-y*Y-z*Z], -1)
def cj(q): return q*[-1, -1, -1, 1]
def qr(q, v): q, v = np.broadcast_arrays(q, np.concatenate([np.broadcast_to(v, q.shape[:-1]+(3,)), np.zeros(q.shape[:-1]+(1,))], -1)); return qm(qm(q, v), cj(q))[..., :3]
def ax(a, i): q = np.zeros(np.shape(a)+(4,)); q[..., i] = np.sin(np.asarray(a)/2); q[..., 3] = np.cos(np.asarray(a)/2); return q
def qf(a, b): a, b = nrm(a), nrm(b); return nrm(np.concatenate([np.cross(a, b), [1+a@b]]))
def cont(q): # one hemisphere along time
    q = q.copy(); s = np.sign((q[1:]*q[:-1]).sum(-1)); s[s == 0] = 1; q[1:] *= np.cumprod(s, 0)[..., None]; return q
def smooth(x, k):
    if k < 1: return x
    w = np.hanning(2*k+3)[1:-1]; w /= w.sum(); p = np.concatenate([np.repeat(x[:1], k, 0), x, np.repeat(x[-1:], k, 0)]); return np.apply_along_axis(lambda c: np.convolve(c, w, 'valid'), 0, p)

class Take:
    def __init__(s, name):
        s.name = name; L = open(f'{SRC}/{name}.bvh').read().split('MOTION'); par, off, nm, st, ch = [], [], [], [], []; cur = -1; end = False
        for l in L[0].splitlines():
            t = l.split()
            if not t: continue
            if t[0] in ('ROOT', 'JOINT'): nm.append(t[1]); par.append(cur); off.append([0, 0, 0]); cur = len(nm)-1; end = False
            elif t[0] == 'End': end = True
            elif t[0] == 'OFFSET' and not end: off[cur] = [float(x) for x in t[1:4]]
            elif t[0] == '{': st.append(cur if not end else -9)
            elif t[0] == '}':
                k = st.pop()
                if k == -9: end = False
                else: cur = par[k]
        rows = L[1].strip().splitlines(); D = np.array([np.fromstring(r, sep=' ') for r in rows[2:]]); s.fps = 60. if name[:3] in ('141', '143') else 1/float(rows[1].split()[-1]); s.id = {n: i for i, n in enumerate(nm)}; R = np.radians(D[:, 3:].reshape(len(D), -1, 3)); W, P = [], []
        for i in range(len(nm)):
            q = qm(qm(ax(R[:, i, 0], 2), ax(R[:, i, 1], 1)), ax(R[:, i, 2], 0))
            if par[i] < 0: W.append(q); P.append(D[:, :3].copy())
            else: W.append(qm(W[par[i]], q)); P.append(P[par[i]]+qr(W[par[i]], np.array(off[i])))
        s.W, s.P, s.n = W, P, len(D)
    def w(s, n): return s.W[s.id[n]]
    def p(s, n): return s.P[s.id[n]]
MAP = {'hips': 'Hips', 'spine': 'LowerBack', 'chest': 'Spine1', 'neck': 'Neck1', 'head': 'Head'}
for l, n in (('L', 'Left'), ('R', 'Right')): MAP.update({f'clav.{l}': n+'Shoulder', f'uarm.{l}': n+'Arm', f'larm.{l}': n+'ForeArm', f'hand.{l}': n+'Hand', f'uleg.{l}': n+'UpLeg', f'lleg.{l}': n+'Leg', f'foot.{l}': n+'Foot', f'toes.{l}': n+'ToeBase'})
NEXT = {'uarm': 'larm', 'larm': 'hand', 'uleg': 'lleg', 'lleg': 'foot'}

class Body:
    """the target skeleton, metres"""
    def __init__(s, J, par): s.J = {k: np.asarray(v)*.1 for k, v in J.items()}; s.par = par; s.leg = s.J['uleg.L'][1]-s.J['foot.L'][1]
    def feet(s, W, hip):
        J = s.J; o = {}
        for k in 'LR':
            p = hip+qr(W['hips'], J[f'uleg.{k}']-J['hips']); kn = p+qr(W[f'uleg.{k}'], J[f'lleg.{k}']-J[f'uleg.{k}']); an = kn+qr(W[f'lleg.{k}'], J[f'foot.{k}']-J[f'lleg.{k}']); f = W[f'foot.{k}']
            heel = an+qr(f, np.array([0, -J[f'foot.{k}'][1], -.045])); t = an+qr(f, J[f'toes.{k}']-J[f'foot.{k}']); ball = t+qr(f, np.array([0, -J[f'toes.{k}'][1], 0])); toe = t+qr(W[f'toes.{k}'], np.array([0, -J[f'toes.{k}'][1], .06])); o[k] = (heel, ball, toe)
        return o
def onto(T, B):
    """world rotations and hip path of a take, on the target body, travelling along its own path"""
    W = {}
    for b, n in MAP.items():
        d = qm(T.w(n), cj(T.w(n)[:1])); k = b.split('.'); A = np.array([0, 0, 0, 1.])
        if k[0] in NEXT: c = f'{NEXT[k[0]]}.{k[1]}'; A = qf(B.J[c]-B.J[b], T.p(MAP[c])[0]-T.p(n)[0])
        elif k[0] == 'hand': A = qf(B.J[f'handtip.{k[1]}']-B.J[b], T.p(MAP[f'hand.{k[1]}'])[0]-T.p(MAP[f'larm.{k[1]}'])[0])
        W[b] = cont(qm(d, A))
    sl = sum(np.linalg.norm(T.p(n+'Leg')[0]-T.p(n+'UpLeg')[0])+np.linalg.norm(T.p(n+'Foot')[0]-T.p(n+'Leg')[0]) for n in ('Left', 'Right'))/2; tl = np.linalg.norm(B.J['lleg.L']-B.J['uleg.L'])+np.linalg.norm(B.J['foot.L']-B.J['lleg.L'])
    k = tl/sl; hc = (T.p('LeftUpLeg')+T.p('RightUpLeg'))/2; up = B.J['hips']-(B.J['uleg.L']+B.J['uleg.R'])/2; hip = hc*k+qr(W['hips'], up); return W, hip
def yaw(W): f = qr(W['hips'], np.array([0, 0, 1.])); return np.unwrap(np.arctan2(f[:, 0], f[:, 2]))
def turn(W, hip, a):
    q = ax(np.full(len(hip), -a) if np.isscalar(a) else -a, 1); return {k: qm(q, v) for k, v in W.items()}, qr(q, hip)
GAZE = {'91_13': -.42, '35_01': -.22, '120_22': -.30, '136_09': -.1, '09_02': -.02}   # who looks at the ground while walking
def ground(B, W, hip, k=6):
    F = B.feet(W, hip); lo = np.min([np.min([x[:, 1] for x in F[s]], 0) for s in 'LR'], 0); hip = hip.copy(); hip[:, 1] -= np.percentile(lo, 12); lo = lo-np.percentile(lo, 12); hip[:, 1] += smooth(np.maximum(-lo, 0)[:, None], k)[:, 0]; return hip
def strikes(B, W, hip, T):
    """frames at which each foot arrives: furthest ahead of the pelvis along the travel"""
    F = B.feet(W, hip); v = hip[-1]-hip[0]; v[1] = 0; v = nrm(v); o = {}
    for s in 'LR':
        r = (F[s][0]*.5+F[s][1]*.5-hip)@v; r = smooth(r[:, None], 4)[:, 0]; o[s] = [i for i in range(8, len(r)-8) if r[i] == r[max(0, i-22):i+23].max()]
    return o
def cut(W, hip, i0, i1): return {k: v[i0:i1] for k, v in W.items()}, hip[i0:i1]
def dist(W, a, b): return sum(1-np.abs((W[k][a]*W[k][b]).sum()) for k in W if not k.startswith(('hand', 'toes')))
def cycle(B, name, rng=None, fps=30, pick=None):
    """one stride, L heel strike to the next"""
    T = Take(name); W, hip = onto(T, B); a, b = rng or (2, T.n); W, hip = cut(W, hip, a, b); hip = ground(B, W, hip); st = strikes(B, W, hip, T); best = None
    for sd, (a, b) in [(s, x) for s in 'LR' for x in zip(st[s], st[s][1:])]:
        m = [r for r in st['LR'['L' == sd]] if a < r < b]
        if len(m) != 1 or (b-a)/T.fps < .6 or np.linalg.norm((hip[b]-hip[a])[[0, 2]]) < .3 or not .3 < (m[0]-a)/(b-a) < .7: continue
        e = dist(W, a, b)+abs(hip[a, 1]-hip[b, 1])*2+abs((m[0]-a)/(b-a)-.5)*.3; y = yaw(W); e += abs(y[b]-y[a])*.5
        if best is None or e < best[0]: best = (e, a, m[0], b, sd)
    if best is None: raise ValueError(f'{name}: no stride {st}')
    e, a, m, b, sd = best; dur = (b-a)/T.fps; W, hip = cut(W, hip, a, b+1); m -= a; L = b-a; W, hip = turn(W, hip, float(yaw(W).mean())); W = level(W, GAZE.get(name, -.06), True); v = (hip[-1]-hip[0])/dur; v[1] = 0
    n = int(round(dur*fps/2))*2+1; u = np.linspace(0, 1, n); f = np.where(u < .5, u*2*m, m+(u-.5)*2*(L-m)); c = pack(B, W, hip, f, dur, v, e, name); return c if sd == 'L' else half(c)
def half(c):
    """the same loop entered on the other foot"""
    n = len(c['h']); i = (np.arange(n)+(n-1)//2) % (n-1); c['W'] = {k: q[i] for k, q in c['W'].items()}; c['h'] = c['h'][i]; c['C'] = c['C'][i]; return c
def lerpq(q, f): i = np.minimum(f.astype(int), len(q)-2); t = (f-i)[:, None]; return nrm(q[i]*(1-t)+q[i+1]*t)
def lerp(x, f): i = np.minimum(f.astype(int), len(x)-2); t = (f-i)[:, None]; return x[i]*(1-t)+x[i+1]*t
def close(W, hip, u):
    """spread the seam error over the loop"""
    for k in W:
        q = W[k]; d = qm(q[0], cj(q[-1])); d = d*(1 if d[3] > 0 else -1); w = u[:, None]*1.; W[k] = nrm(qm(nrm(np.array([0, 0, 0, 1.])*(1-w)+d*w), q))
    return W, hip-(hip[-1]-hip[0])*u[:, None]
def pack(B, W, hip, f, dur, v, e, name):
    u = np.linspace(0, 1, len(f)); W = {k: lerpq(q, f) for k, q in W.items()}; hip = lerp(hip, f); hip = hip-v*u[:, None]*dur; W, hip = close(W, hip, u); hip[:, [0, 2]] -= hip[:-1, [0, 2]].mean(0); F = B.feet(W, hip); C = np.zeros((len(f), 2)); sp = []
    sv = np.linalg.norm(v)
    for i, s in enumerate('LR'):
        lo = np.min([x[:, 1] for x in F[s]], 0); c = 1-np.clip((lo-.012)/.03, 0, 1)
        if sv > .3:   # a foot skimming forward over the ground is not standing on it
            x = F[s][1]; w = np.gradient(np.concatenate([x[-3:-1], x, x[1:3]]), axis=0)[2:-2]*(len(f)-1)/dur+v; w = np.linalg.norm(w[:, [0, 2]], axis=1); c = c*(1-np.clip((w-.30*sv-.25)/(.25*sv+.15), 0, 1)); k = np.concatenate([c[-3:-1], c, c[1:3]]); c = np.convolve(k, [.0, .25, .5, .25, .0], 'valid')
        C[:, i] = c; low = np.argmin([x[:, 1] for x in F[s]], 0)
        for j in range(len(f)-1):
            if c[j] > .9 and c[j+1] > .9: x = F[s][1]; sp.append((x[j+1]-x[j])/(dur/(len(f)-1)))
    g = -np.median(np.array(sp), 0) if len(sp) > 3 else v; return dict(T=dur, W=W, h=hip, C=C, v=v, foot=g, e=e, name=name)
def hands(B, W, hip):
    """height of the higher hand above the pelvis"""
    o = []
    for s in 'LR':
        p = hip
        for a, b in (('hips', 'spine'), ('spine', 'chest'), ('chest', f'uarm.{s}'), (f'uarm.{s}', f'larm.{s}'), (f'larm.{s}', f'hand.{s}')): p = p+qr(W[a], B.J[b]-B.J[a])
        o.append(p[:, 1]-hip[:, 1])
    return np.max(o, 0)
def palms(W, hip, B):
    """how far each hand must roll about the forearm for the palm to face the thigh"""
    o = {}
    for s, sg in (('L', 1), ('R', -1)):
        ax_ = nrm(B.J[f'handtip.{s}']-B.J[f'hand.{s}']); ac = nrm(B.J[f'f3.{s}']-B.J[f'f1.{s}']) if f'f3.{s}' in B.J else np.array([0, 0, -1.]); n = nrm(np.cross(ac, ax_)); n = n if n@np.array([-sg, -.3, 0]) > 0 else -n
        q = W[f'hand.{s}']; d = qr(q, ax_).mean(0); p = qr(q, n).mean(0); d = nrm(d); p = nrm(p-d*(p@d)); t = np.array([-sg, 0, -.35]); t = nrm(t-d*(t@d)); o[s] = np.arctan2(np.cross(p, t)@d, p@t)
    return o
def roll(W, B, a):
    for s in 'LR':
        for b, c, k in ((f'larm.{s}', f'hand.{s}', .45), (f'hand.{s}', f'handtip.{s}', 1.)):
            x = nrm(B.J[c]-B.J[b]); W[b] = qm(W[b], np.append(x*np.sin(a[s]*k/2), np.cos(a[s]*k/2)))
    return W
def level(W, gaze=0., face=False):
    """every take was captured with its own idea of straight ahead: bring the average look to the horizon"""
    f = qr(W['head'], np.array([0, 0, 1.])).mean(0); r = qr(W['head'], np.array([1., 0, 0])).mean(0); p = np.arctan2(f[1], np.hypot(f[0], f[2]))-gaze; y = np.arctan2(f[0], f[2]); R = np.arcsin(np.clip(nrm(r)[1], -1, 1)); fx = nrm(np.array([f[0], 0, f[2]])); rt = np.array([fx[2], 0, -fx[0]])
    def about(a, t): return np.append(a*np.sin(t/2), np.cos(t/2))
    for k, u in (('head', 1.), ('neck', .5)):
        q = qm(about(rt, p*u), about(fx, -R*u))
        if face: q = qm(about(np.array([0, 1., 0]), -y*u), q)
        W[k] = nrm(qm(q, W[k]))
    return W
def still(B, name, secs=6., fps=30, rng=None):
    """a quiet stretch of standing, closed into a loop"""
    T = Take(name); W, hip = onto(T, B); hip = ground(B, W, hip); a, b = rng or (25, T.n-2); n = int(min(secs*T.fps, b-a-40)); H = hands(B, W, hip); FT = B.feet(W, hip); gap = np.linalg.norm((FT['L'][0]-FT['R'][0])[:, [0, 2]], axis=1); P = np.concatenate([smooth(W[k], 6) for k in W], 1); mv = np.linalg.norm(np.diff(P, axis=0), axis=1); cs = np.concatenate([[0], np.cumsum(mv)]); best = None
    for i in range(a, b-n, 10):
        for m in (n, int(n*.85), int(n*.7)):
            e = dist(W, i, i+m)*3+np.linalg.norm(hip[i]-hip[i+m])*4+(cs[i+m]-cs[i])/m*6+max(H[i:i+m].max()+.05, 0)*14+abs(gap[i:i+m].mean()-.22)*4+np.linalg.norm((hip[i:i+m, [0, 2]]).max(0)-hip[i:i+m, [0, 2]].min(0))*10
            if best is None or e < best[0]: best = (e, i, m)
    e, i, m = best; W, hip = cut(W, hip, i, i+m+1); W, hip = turn(W, hip, float(yaw(W).mean())); W = level(W, -.03, True); dur = m/T.fps; f = np.linspace(0, m, int(dur*fps)+1); return pack(B, W, hip, f, dur, np.zeros(3), e, name)
if __name__ == '__main__':
    import sys, build_characters as bc
    B0 = bc.Builder(bc.CAST['ilse']); B = Body(B0.J, {b[0]: b[1] for b in bc.BONES})
    for f in sorted(x for x in os.listdir(SRC) if not sys.argv[1:] or x[:-4].startswith(tuple(sys.argv[1:]))):
        n = f[:-4]
        try:
            c = still(B, n) if n in ('137_28', '137_32', '137_41', '137_23', '77_02', '77_03', '139_02') else cycle(B, n)
            print(n, 'T %.2f' % c['T'], 'v', c['v'].round(2), 'foot', c['foot'].round(2), 'err %.3f' % c['e'], 'contact', (c['C'] > .5).mean(0).round(2), 'hipy %.2f..%.2f' % (c['h'][:, 1].min(), c['h'][:, 1].max()))
        except Exception as ex: print(n, 'FAIL', str(ex)[:150])
