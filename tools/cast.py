"""Cast definitions: body recipe, painted skin, hair and tailoring for every humanoid. Units: decimetres."""
import numpy as np
isin = np.isin
TORSO = ['hips', 'spine', 'chest']; ARM = ['uarm', 'larm']; HAND = ['hand', 'f1', 'f2', 'f3', 't1', 't2']

def keep_head_hands(neck=True, hands=True):
    def k(fc, bn, ft):
        m = isin(bn, ['head', 'neck', 'eye'])
        if neck: m |= (bn == 'chest') | (bn == 'clav')
        if hands: m |= isin(bn, HAND) | ((bn == 'larm') & (ft > .8))
        return m
    return k
def trousers(B, ss, mat='trousers', off=.09, folds=.05, to=.95):
    B.piece('trousers', mat, lambda c, b, t: (b == 'hips') | (b == 'uleg') | ((b == 'lleg') & (t < to)), off, 2, folds)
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
        V = np.array(V); B.rigid('sole', 'sole', V, np.array(F), f'foot.{s}')
_names = None
def B_I(n):
    import build_characters as bc
    return bc.BI[n]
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
def ilse(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss); boots(B, ss, cuff=.12)
    B.piece('blouse', 'blouse', lambda c, b, t: (isin(b, TORSO+['clav']) & (c[:, 1] > w-.1)) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.35)), .05, 2, .03)
    def op(c): return (c[:, 2] > 0) & (np.abs(c[:, 0]) < .30+.42*ss(w+1.0, J['neck'][1], c[:, 1]))
    B.piece('corset', 'corset', lambda c, b, t: isin(b, TORSO) & (c[:, 1] > w-.7) & (c[:, 1] < w+2.1), .11, 2, 0, .05)
    B.piece('coat', 'coat', lambda c, b, t: (isin(b, ['spine', 'chest', 'clav', 'uarm']) | ((b == 'larm') & (t < .8)) | ((b == 'hips') & (c[:, 1] > w-.6))) & ~op(c), .19, 3, .07, .07)
    B.skirt('coat_tail', 'coat', w+.15, J['lleg.L'][1]-1.6, .42, 2*np.pi-.42, .06, 9, 3, 18, 72, 0, 'hips', .24, .10, lambda th: -.9*np.exp(-((th-np.pi)/1.1)**2)+.5)
    collar(B, 'coat', 1.05, .62, .3); belt(B, w+.1, h=.36, add=.26); buckle(B, w+.1, add=.36)
    B.lathe('belt2', 'belt', [(y0, w-.35, 1, a, 0) for y0, a in ((lambda t: w-.18+.35*np.sin(t), .28), (lambda t: w-.42+.35*np.sin(t), .30))], n=48)
    pouch(B, w-.55, -1.2); pouch(B, w-.5, -1.85, s=(.5, .6, .3)); cuff(B, 'coatlining', .56, .82, .27, .10); gloves(B)
    s = J['uarm.L']; B.dome('pauldron', 'brass', s+[.12, .16, 0], [.62, .78, .02], 1.0, .78, 'uarm.L', 2)
    # satchel strap
    B.lathe('strap', 'belt', [(lambda t: J['chest'][1]+.4-1.55*np.sin(t), J['chest'][1]+.3, 1, .26, 0), (lambda t: J['chest'][1]+.12-1.55*np.sin(t), J['chest'][1]+.3, 1, .28, 0)], n=48)
def teo(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss, off=.14, folds=.09); boots(B, ss, 'boots', .3, .17, .12)
    B.piece('tunic', 'tunic', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .5)) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.3)), .10, 2, .08)
    def cu(V, d, T): return .10*np.exp(-(V[:, 0]/.35)**2)*(V[:, 2] > 0)+.05*np.sin(V[:, 1]*5)*(V[:, 1] < w+1.5)
    B.piece('cuirass', 'iron', lambda c, b, t: (isin(b, ['spine', 'chest']) | ((b == 'clav') & (np.abs(c[:, 0]) < 1.25))) & (c[:, 1] < J['neck'][1]-.05) & (c[:, 1] > w+.2), .27, 4, 0, .09, cu)
    B.skirt('tassets', 'surcoat', w+.2, J['lleg.L'][1]+.4, .25, 2*np.pi-.25, .09, 8, 2, 12, 64, .25, 'hips', .30, .08); belt(B, w+.12, h=.5, add=.34); buckle(B, w+.12, s=(.7, .6, .16), add=.44)
    s = J['uarm.L']; B.dome('pauldronL', 'iron', s+[.1, .2, 0], [.7, .72, 0], 1.42, 1.15, 'uarm.L', 3); s = J['uarm.R']; B.dome('pauldronR', 'iron', s+[-.1, .12, 0], [-.7, .72, 0], 1.12, .85, 'uarm.R', 2)
    cuff(B, 'iron', .22, .92, .24, .12, 'bracer'); gloves(B, off=.05, to=.85)
    B.piece('greave', 'iron', lambda c, b, t: (b == 'lleg') & (t > .16) & (t < .86), .27, 3, 0, .08, lambda V, d, T: .10*(1-ss(.1, .4, T)))
    for k, sg in (('L', 1), ('R', -1)): B.dome('knee', 'iron', J[f'lleg.{k}']+[0, .1, .42], [0, .1, 1], .62, .42, f'lleg.{k}', 1, fwd=(0, 1, 0))
    B.cape('cape', 'cape', J['foot.L'][1]+2.6, 1.55, 6, 4, 20, 30, 0, .35, .7); collar(B, 'iron', .55, 1.0, .25, -.05, .30, 'gorget')
def oriel(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss, 'underrobe', .08); boots(B, ss, 'boots', .7)
    B.piece('robe', 'robe', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .3)) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.5)), .13, 3, .06)
    B.piece('sleeve', 'robe', lambda c, b, t: (b == 'larm') & (t < .93), .17, 3, .03, .04, lambda V, d, T: -.04+.62*ss(.35, 1, T))
    B.skirt('robe_skirt', 'robe', w+.35, .75, -np.pi, np.pi, .10, 10, 3, 20, 96, 0, 'hips', .18, .17)
    B.skirt('stole', 'stole', w+.55, J['lleg.L'][1]-1.9, -.36, .36, .16, 3, 3, 14, 14, 0, 'hips', .33, .02)
    B.piece('mantle', 'stole', lambda c, b, t: (isin(b, ['chest', 'clav']) | ((b == 'uarm') & (t < .16))) & (c[:, 1] > J['chest'][1]+1.25), .30, 4, 0, .08)
    collar(B, 'stole', 1.0, .55, .34, 0, .20); belt(B, w+.35, 'gold', .26, .24); gloves(B, 'lace', .8, .02)
    for k, sg in (('L', 1), ('R', -1)): B.dome('clasp', 'gold', J[f'clav.{k}']+[sg*.55, .0, 1.02], [0, .2, 1], .26, .14, 'chest', 1, fwd=(0, 1, 0))
def vane(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; trousers(B, ss); boots(B, ss, cuff=.08)
    B.piece('coat', 'coat', lambda c, b, t: isin(b, TORSO+['clav', 'uarm', 'larm']) & (t < .9) | ((b == 'neck') & (c[:, 1] < J['neck'][1]+.3)), .16, 3, .04)
    B.skirt('coat_tail', 'coat', w+.2, J['lleg.L'][1]-2.2, .16, 2*np.pi-.16, .07, 9, 3, 18, 72, 0, 'hips', .22, .07); collar(B, 'coat', 1.15, .4, .22); belt(B, w+.15, h=.42, add=.26); buckle(B, w+.15, add=.36)
    for k, sg in (('L', 1), ('R', -1)): B.dome('ep', 'gold', J[f'uarm.{k}']+[0, .3, 0], [sg*.25, 1, 0], .8, .3, f'clav.{k}', 1)
    gloves(B, off=.04); cuff(B, 'coatlining', .6, .9, .24, .1); B.cape('cape', 'cape', J['foot.L'][1]+1.6, 1.35, 6, 4, 20, 28, 0, .3)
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
        B.dome('knee', mat, J[f'lleg.{k}']+[0, .1, .45*big], [0, .1, 1], .68*big, .5, f'lleg.{k}', 1, fwd=(0, 1, 0)); B.dome('pauldron', mat, J[f'uarm.{k}']+[sg*.12, .22, 0], [sg*.7, .72, 0], 1.45*big, 1.15*big, f'uarm.{k}', 3); B.dome('elbow', mat, J[f'larm.{k}']+[0, 0, -.3], [0, 0, -1], .5*big, .35, f'larm.{k}', 1, fwd=(0, 1, 0))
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
    B.skirt('surcoat', 'surcoat', w+.15, J['lleg.L'][1]-2.2, -np.pi, np.pi, .08, 8, 3, 16, 80, .6, 'hips', .36, .1); B.cape('cape', 'cape', J['foot.L'][1]+1.2, 1.75, 6, 4, 20, 30, 0, .3, .9)
def warden(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; B.piece('under', 'marble', lambda c, b, t: ~isin(b, ['head', 'foot', 'toes']), .06, 3, .02); boots(B, ss, 'gold', .55, .16, 0)
    plates(B, ss, 'marbleplate', 1.1); collar(B, 'gold', 1.5, .95, .8, -.1, .4); belt(B, w+.2, 'gold', .6, .42); gloves(B, 'marble', .8, .05)
    B.skirt('vestment', 'vest', w+.3, .5, .3, 2*np.pi-.3, .12, 9, 3, 20, 90, 1.2, 'hips', .36, .15); B.skirt('stole', 'stole', w+.4, 1.4, -.42, .42, .2, 3, 3, 14, 16, .4, 'hips', .5, .02); B.cape('cape', 'vest', 0.6, 2.0, 7, 4, 22, 36, 0, .5, 1.6, .7)

FACE_F = {'mouth/mouth-scale-horiz-decr': .25}
G = lambda **k: k
gold = G(kind='metal', color='#d8a955', rough=.32, metal=1.)
CAST = {
 'ilse': G(sex='female', age=.10, race={'caucasian': .55, 'asian': .3, 'african': .15}, muscle=.58, weight=.42, height=.18, ideal=.9,
   shape={'cheek/~-cheek-bones-incr': .55, 'cheek/~-cheek-volume-decr': .3, 'nose/nose-hump-incr': .28, 'nose/nose-scale-horiz-decr': .25, 'eyes/~-eye-scale-incr': .28, 'mouth/mouth-lowerlip-volume-incr': .25, 'mouth/mouth-upperlip-volume-incr': .2, 'chin/chin-jaw-drop-decr': .15, 'chin/chin-width-decr': .35, 'head/head-oval': .4, 'neck/neck-scale-horiz-decr': .25},
   skin=G(base='#d9a585', red='#c05b4c', dark='#7d4a3c', lip='#a94a48', lipk=.62, blush=.38, bags=.32, liner=.7, freckles=.35, scars=[[-.62, -.30, -.36, -.62]]), hairc='#3a1d17', browc='#2c1712', brow=1.0,
   hair='tied', hairstyle=G(count=520, len=2, w=.085, tie_y=-.12, tie_z=.05, tail=4.6, tailn=120, tailr=.26, braid=1, wisps=16, wispl=1.9, vol=.13, part=.3),
   skin_keep=keep_head_hands(True, False), outfit=ilse, mats=G(
    coat=G(kind='cloth', color='#1c2f45', trim='#c9974a', rough=.82, pattern='brocade', trimw=.016), coatlining=G(kind='cloth', color='#6d2430', trim='#c9974a', rough=.7, pattern='weave', trimw=.012), blouse=G(kind='cloth', color='#e6dac2', rough=.9, pattern='weave'),
    corset=G(kind='leather', color='#5a2f21', trim='#c9974a', rough=.55, trimw=.007), trousers=G(kind='cloth', color='#2b2a30', rough=.9, pattern='weave'), boots=G(kind='leather', color='#4a2a1c', trim='#8d6a3a', rough=.5, trimw=.01), sole=G(kind='leather', color='#1d1411', rough=.8), belt=G(kind='leather', color='#6b3a22', rough=.5), leather=G(kind='leather', color='#5e3420', trim='#c9974a', rough=.55, trimw=.01), gloves=G(kind='leather', color='#3b2219', rough=.55), brass=G(kind='metal', color='#b98a45', trim='#f0d08a', rough=.34, metal=1., trimw=.008), gold=gold)),
 'teo': G(sex='male', age=.42, race={'african': 1.}, muscle=.88, weight=.62, height=0.16, ideal=.7,
   shape={'chin/chin-width-incr': .4, 'chin/chin-prominent-incr': .3, 'eyebrows/eyebrows-trans-forward': .4, 'cheek/~-cheek-bones-incr': .3, 'nose/nose-hump-incr': .35, 'head/head-rectangular': .35, 'neck/neck-scale-horiz-incr': .5, 'eyes/~-eye-bag-incr': .3},
   skin=G(base='#6d4431', red='#7b3527', dark='#36201a', lip='#7a4138', lipk=.4, blush=.2, bags=.5, liner=.25, age=1., stubble=.7, scars=[[.18, .62, .52, -.12, '#a5715a']]), hairc='#2a2523', browc='#17110f', brow=1.35,
   hair='crop', hairstyle=G(count=1500, len=.26, w=.05, seg=4, curl=.05, vol=.06, lift=1., beard=1100, beardl=.075), scalp=1.,
   skin_keep=keep_head_hands(True, False), outfit=teo, mats=G(
    tunic=G(kind='cloth', color='#4b3a30', rough=.95, pattern='weave'), trousers=G(kind='cloth', color='#2d2623', rough=.95, pattern='weave'), boots=G(kind='leather', color='#33231b', trim='#6b665e', rough=.6, trimw=.012), sole=G(kind='leather', color='#161110', rough=.8), iron=G(kind='metal', color='#6f6a66', trim='#b98a45', rough=.42, metal=1., trimw=.012, wear=1.), surcoat=G(kind='cloth', color='#6a2f22', trim='#b98a45', rough=.88, pattern='weave', trimw=.02), cape=G(kind='cloth', color='#6b2419', trim='#8f6a3a', rough=.92, pattern='weave', trimw=.02), belt=G(kind='leather', color='#3f281c', rough=.6), gloves=G(kind='leather', color='#2a1c16', rough=.6), gold=gold)),
 'oriel': G(sex='female', age=.80, race={'asian': .75, 'caucasian': .25}, muscle=.42, weight=.42, height=0.12, ideal=.8,
   shape={'cheek/~-cheek-bones-incr': .55, 'cheek/~-cheek-volume-decr': .3, 'mouth/mouth-angles-up': .4, 'nose/nose-scale-horiz-decr': .15, 'eyes/~-eye-scale-incr': .2, 'neck/neck-scale-horiz-decr': .3, 'mouth/mouth-laugh-lines-in': .4},
   skin=G(base='#dfb795', red='#bd6a58', dark='#8a5b4a', lip='#8f3b44', lipk=.8, blush=.3, bags=.42, liner=.55, age=1.), hairc='#dcd6cf', browc='#a9a29b', brow=.8,
   hair='tied', hairstyle=G(count=520, len=2, w=.08, tie_y=.62, tie_z=.35, bun=.55, wisps=10, wispl=1.5, vol=.16, part=0.), scalp=.55,
   skin_keep=keep_head_hands(True, True), outfit=oriel, mats=G(
    robe=G(kind='cloth', color='#c9bba2', trim='#c49a52', rough=.85, pattern='brocade', trimw=.03), underrobe=G(kind='cloth', color='#463a55', rough=.9), stole=G(kind='cloth', color='#43304f', trim='#e0b867', rough=.7, pattern='brocade', trimw=.022), lace=G(kind='cloth', color='#3a2b4b', rough=.8, pattern='weave'), boots=G(kind='leather', color='#3a2a30', rough=.55), sole=G(kind='leather', color='#1a1416', rough=.8), gold=gold)),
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
