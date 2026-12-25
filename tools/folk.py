"""The people of the camp and the road: bodies, clothes and the tools they work with. Units: decimetres."""
import numpy as np
from tailor import surf, face, revolve, torus, tube, join, strip, cord, hang, limb_ring, buckle2, studs, fur, quilt
from cast import isin, TORSO, HAND, keep_head_hands, trousers, boots2, belt, pouch, collar, gloves, cuff, box, G, gold, B_I, ss_
EYE = slice(14598, 14670)
def eye(B): return B.V[EYE].mean(0)
def arms_too(c, b, t): return isin(b, ['head', 'neck', 'eye', 'clav', 'uarm', 'larm']+HAND) | ((b == 'chest') & (c[:, 1] > 0))
def shirt(B, mat, off=.10, to=.95, folds=.14, up=.3):
    nk = B.J['neck'][1]; B.piece('shirt', mat, lambda c, b, t: (isin(b, TORSO+['clav', 'uarm']) & ((c[:, 1] > B.J['spine'][1]-.15) | isin(b, ['clav', 'uarm']))) | ((b == 'larm') & (t < to)) | ((b == 'neck') & (c[:, 1] < nk+up)), off, 2, folds)
def vest(B, mat, gap=.25, off=.2, low=.3, folds=.06):
    w, nk = B.J['spine'][1], B.J['neck'][1]; B.piece('vest', mat, lambda c, b, t: isin(b, TORSO+['clav']) & (c[:, 1] > w-low) & ~((c[:, 2] > 0) & (np.abs(c[:, 0]) < gap+.5*ss_(w+1.2, nk, c[:, 1]))), off, 3, folds, .06)
def hat(B, mat, band, R=1.75, crown=1.05, tilt=.08, droop=.22):
    """felt hat: pinched crown, brim that has been rained on"""
    e = eye(B); c = np.array([0, e[1]+.62, e[2]-.86]); prof = [(0, crown), (.45, crown+.02), (.82, crown-.10), (.95, crown-.45), (1.02, .06), (1.06, 0), (R*.75, -.02), (R, .05), (R+.03, .02), (R*.75, -.07), (1.0, -.08), (.98, .0)]
    V, F = revolve(prof, 40, (0, 0, 0)); r = np.hypot(V[:, 0], V[:, 2]); a = np.arctan2(V[:, 0], V[:, 2]); out = ss_(1.0, R, r); V[:, 1] += out*(-droop*np.cos(a*2)*1.0+.06*np.sin(a*5+1)); top = V[:, 1] > .5; V[:, 0] *= np.where(top, 1-.22*ss_(.5, crown, V[:, 1])*(V[:, 2] > 0), 1); V[:, 1] -= np.where(top, .16*np.exp(-(V[:, 0]/.22)**2), 0)
    ca, sa = np.cos(tilt), np.sin(tilt); V = V@np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]); B.rigid('hat', mat, V*[.92, 1, 1.02]+c, F, 'head', np.full(len(V), .3)); V, F = revolve([(.99, .30), (1.07, .29), (1.08, .06), (1.02, .05)], 40, (0, 0, 0)); V = V@np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]); B.rigid('hatband', band, V*[.93, 1, 1.03]+c, F, 'head'); return c
def scarf(B, mat, off=.22, tail=True):
    """a cloth tied round the hair"""
    e = eye(B); B.shell('scarf', mat, lambda c, b, t: (b == 'head') & (c[:, 1] > e[1]+.50-.9*ss_(e[2]-.7, e[2]-1.7, c[:, 2])) & (c[:, 1] < e[1]+1.02-.75*ss_(e[2]-.7, e[2]-1.7, c[:, 2])), off, 8)
    if tail:
        for sg in (-1, 1): strip(B, f'knot{"L" if sg > 0 else "R"}', mat, 'head', np.array([sg*.10, e[1]-.25, e[2]-2.05]), 1.5+.3*sg, .30, .42, (sg*.2, .1, -1), 2, 10, 4, .1, .05)
def panel(B, mat, a, add):
    """breast and back of a tabard, cut straight"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; rows = [(y, y, 1, add+.06*k, 0) for y, k in zip(np.linspace(nk-.38, w+.02, 14), [0]+[1]*12+[1])]
    B.lathe('panelf', mat, rows, -a, a, 22); B.lathe('panelb', mat, rows, np.pi-a, np.pi+a, 22)
def satchel(B, side=1, mat='leather', strap='belt', y=None):
    J = B.J; w = J['spine'][1]; y = w-.75 if y is None else y; pouch(B, y, side*1.45, mat, (1.35, 1.15, .50), .42); pouch(B, y+.32, side*1.45, strap, (1.38, .55, .60), .42); e = J['chest'][1]+.35
    B.lathe('satchelstrap', strap, [(lambda t, d=d: e+d-side*1.75*np.sin(t), J['chest'][1]+.2, 1, a, 0) for d, a in ((.13, .36), (.12, .44), (-.12, .44), (-.13, .36))], n=52)
def apron(B, mat, y1, bib=True, a=.95):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; B.skirt('apron', mat, w+.25, y1, -a, a, .07, 5, 3, 20, 30, 0, 'hips', .34, .05, None, next((k for k in ('dress_skirt', 'robe_skirt') if k in getattr(B, 'skirts', {})), None))
    if bib:
        B.piece('bib', mat, lambda c, b, t: isin(b, TORSO) & (c[:, 2] > 0) & (c[:, 1] > w-.1) & (c[:, 1] < nk-.75) & (np.abs(c[:, 0]) < 1.05-.25*ss_(w+1, nk, c[:, 1])), .30, 2, .04, .07)
        for sg in (-1, 1): g = [surf(B, y, sg*x, .34)[0] for y, x in ((nk-.85, .62), (nk-.45, .60), (nk-.12, .75))]; V, F = tube(g, .07, 6); B.rigid('bibstrap', 'belt', V, F, 'chest')
        studs(B, nk-.88, [-.62, .62], .42, .07, 'brass')
def spectacles(B, mat='gold'):
    e = eye(B); x = abs(B.V[EYE][:, 0]).mean(); g = []
    for sg in (-1, 1): c = np.array([sg*x, e[1]-.04, e[2]+.36]); g += [torus(.235, .016, 24, 6, c, (sg*.12, 0, 1)), tube([c+[sg*.23, .03, -.02], [sg*.80, e[1]+.06, e[2]-.25], [sg*.86, e[1]+.02, e[2]-.95]], .013, 5)]
    g.append(tube([[-x+.22, e[1]+.02, e[2]+.38], [0, e[1]+.09, e[2]+.46], [x-.22, e[1]+.02, e[2]+.38]], .014, 5)); V, F = join(*g); B.rigid('spectacles', mat, V, F, 'head')
def scrolls(B, bone, p, n=3, mat='paper', ax=(.1, 1, 0)):
    for i in range(n): q = np.array(p)+[(i-1)*.24, .12*(i % 2), .10*(i % 2)]; V, F = revolve([(0, .85), (.06, .85), (.11, .84), (.12, .80), (.12, -.80), (.11, -.84), (.06, -.85), (0, -.85)], 14, q, (ax[0]*(i-1), 1, .1)); B.rigid('scroll', mat, V, F, bone); V, F = torus(.125, .02, 14, 5, q, (ax[0]*(i-1), 1, .1)); B.rigid('scrolltie', 'ribbon', V, F, bone)
def herbs(B, y, angs, mat='herb'):
    for k, a in enumerate(angs):
        p, n = surf(B, y, a, .40); ids = cord(B, f'herb{k}', 'belt', 'hips', p, .22, .02, 2); g = []
        for i in range(11): x = (i*2.4) % 6.28; g.append(tube([p-[0, .22, 0], p+np.array([np.sin(x)*.12, -.55, np.cos(x)*.12]), p+np.array([np.sin(x)*(.22+.02*i), -.95-.03*i, np.cos(x)*.22])], [.02, .035, .006], 4))
        V, F = join(*g); hang(B, 'herbs', [(mat, V, F)], ids)
# ------------------------------------------------------------------
def maro(B, np_, ss, nz):
    """merchant: everything he owns is on him or on the frame behind him"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.12, folds=.18); boots2(B, ss, .30, fold=.18, foldmat='boots'); shirt(B, 'shirt')
    q = quilt(.46, .07); B.piece('kaftan', 'kaftan', lambda c, b, t: (isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .55))) & ~((c[:, 2] > 0) & (np.abs(c[:, 0]) < .12+.55*ss(w+1.3, nk, c[:, 1]))), .20, 2, .10, .07, q)
    B.skirt('kaftan_skirt', 'kaftan', w+.2, J['lleg.L'][1]-1.2, .10, 2*np.pi-.10, .09, 10, 3, 20, 80, 0, 'hips', .27, .09); cuff(B, 'lining', .40, .62, .28, .10); belt(B, w+.15, 'sash', .75, .36, 'sash'); belt(B, w+.10, 'belt', .22, .43); buckle2(B, w+.10, .2, .52, .5, .44)
    for sg in (-.9, 1.1): strip(B, f'sashend{"a" if sg < 0 else "b"}', 'sash', 'hips', surf(B, w-.1, sg*.9, .45)[0], 1.7, .32, .40, (sg*.5, 0, 1), 3, 12, 4, .05, .06)
    pouch(B, w-.55, -.85, s=(.62, .62, .36)); pouch(B, w-.60, -1.45, s=(.75, .8, .4)); pouch(B, w-.52, 1.75, s=(.6, .6, .36)); fur(B, ((nk+.12, .24), (nk-.45, .40)), L=.42, w=.09, n=700, a0=.7, a1=2*np.pi-.7); hat(B, 'felt', 'sash', 1.85, 1.0, .10)
    # pack frame: two ash poles, a bedroll, a chest of drawers the size of a loaf, a kettle, a lantern
    b = J['chest'][1]; z = -1.75
    for sg in (-1, 1): V, F = tube([[sg*.95, w-1.0, z+.2], [sg*1.0, b, z], [sg*.9, nk+1.6, z-.15]], .07, 7); B.rigid('frame', 'ash', V, F, 'spine'); g = [surf(B, y, sg*x, .30)[0] for y, x in ((w+.7, 1.6), (b+.2, .95), (nk-.35, .70), (nk-.10, 1.6))]; V, F = tube(g, .09, 6); B.rigid('packstrap', 'belt', V, F, 'chest')
    for y in (w-.6, b, nk+1.1): V, F = tube([[-1, y, z], [1, y, z]], .055, 6); B.rigid('rung', 'ash', V, F, 'spine')
    V, F = box([0, b-.55, z-.55], (1.75, 1.7, .85), .12); B.rigid('box', 'box', V, F, 'spine')
    for i in range(3):
        for sg in (-1, 1): V, F = box([sg*.42, b-1.1+i*.52, z-1.02], (.72, .42, .06), .1); B.rigid('drawer', 'ash', V, F, 'spine'); V, F = revolve([(0, .07), (.05, .05), (.05, 0)], 8, [sg*.42, b-1.1+i*.52, z-1.05], (0, 0, -1)); B.rigid('knob', 'brass', V, F, 'spine')
    V, F = revolve([(0, 1.35), (.36, 1.35), (.44, 1.25), (.44, -1.25), (.36, -1.35), (0, -1.35)], 20, [0, nk+.75, z-.45], (1, .04, 0)); B.rigid('bedroll', 'blanket', V, F, 'spine')
    for x in (-.7, .7): V, F = torus(.455, .035, 20, 6, [x, nk+.75+x*.04, z-.45], (1, .04, 0)); B.rigid('rolltie', 'belt', V, F, 'spine')
    ids = cord(B, 'kettlecord', 'belt', 'spine', np.array([1.1, b+.3, z-.3]), .5, .03, 2); c = np.array([1.15, b-.55, z-.35]); hang(B, 'kettle', [('brass', *join(revolve([(0, .28), (.05, .26), (.05, .20), (.26, .17), (.36, 0), (.34, -.22), (.22, -.32), (0, -.32)], 18, c), torus(.30, .02, 18, 5, c+[0, .22, 0], (0, 0, 1), np.pi), tube([c+[.28, -.05, 0], c+[.52, .12, 0]], [.06, .035], 6)))], ids)
    ids = cord(B, 'lampcord', 'belt', 'spine', np.array([-1.1, b+.6, z-.2]), .35, .03, 2); c = np.array([-1.12, b-.10, z-.22]); hang(B, 'lampcase', [('brass', *join(revolve([(0, .34), (.10, .28), (.20, .18), (.20, .15)], 8, c), revolve([(.20, -.22), (.22, -.28), (0, -.29)], 8, c), *[tube([c+[np.cos(a)*.19, .16, np.sin(a)*.19], c+[np.cos(a)*.19, -.24, np.sin(a)*.19]], .015, 4) for a in np.arange(6)*np.pi/3])), ('glow', *revolve([(0, .14), (.13, .08), (.13, -.2), (0, -.22)], 10, c))], ids)
def hesta(B, np_, ss, nz):
    """smith: arms bare, apron scorched, one long glove"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.12, folds=.16); boots2(B, ss, .42, off=.13); 
    B.piece('shirt', 'shirt', lambda c, b, t: (isin(b, TORSO+['clav']) & (c[:, 1] > w-.15)) | ((b == 'uarm') & (t < .42)) | ((b == 'neck') & (c[:, 1] < nk+.05)), .10, 2, .12)
    for s in 'LR': limb_ring(B, f'uarm.{s}', .42, .16, .15, 'shirt'); limb_ring(B, f'larm.{s}', .80, .30, .09, 'belt', bk=.6)
    apron(B, 'leather', J['lleg.L'][1]-1.6); belt(B, w+.12, h=.40, add=.40); buckle2(B, w+.12, 2.6, .5, .5, .44)
    B.shell('longglove', 'leather', lambda c, b, t: (isin(b, HAND) | ((b == 'larm') & (t > .25))) & (c[:, 0] < 0), .07); limb_ring(B, 'larm.R', .28, .16, .18, 'belt', bk=-.6)
    # hammer and tongs through the belt
    p, n = surf(B, w+.05, -1.35, .52); V, F = join(tube([p+[0, .55, 0], p-[0, 1.7, 0]], [.055, .065], 8)); B.rigid('haft', 'ash', V, F, 'hips'); V, F = box([0, 0, 0], (.36, .34, .95), .15); B.rigid('hammerhead', 'iron', V+p+[0, .62, 0], F, 'hips')
    p, n = surf(B, w+.05, 1.45, .52); V, F = join(*[tube([p+[0, -1.8, .12*s], p+[0, -.1, .05*s], p+[0, .30, -.12*s], p+[0, .62, -.02*s]], .032, 6) for s in (-1, 1)]); B.rigid('tongs', 'iron', V, F, 'hips'); scarf(B, 'scarf')
def ambrel(B, np_, ss, nz):
    """a sister of the ring: undyed wool, a white coif, pockets that smell of sage"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; e = eye(B); trousers(B, ss, 'robe', .06); boots2(B, ss, .75, off=.08); shirt(B, 'linen', .07)
    B.piece('robe', 'robe', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .55)), .15, 3, .14); B.skirt('robe_skirt', 'robe', w+.3, .55, -np.pi, np.pi, .09, 13, 3, 22, 110, 0, 'hips', .22, .06)
    B.skirt('scapf', 'scap', w+.35, 1.5, -.55, .55, .06, 3, 3, 18, 18, 0, 'hips', .42, .02, None, 'robe_skirt'); B.skirt('scapb', 'scap', w+.35, 1.3, np.pi-.6, np.pi+.6, .06, 3, 3, 18, 18, 0, 'hips', .42, .02, None, 'robe_skirt')
    panel(B, 'scap', .62, .36); belt(B, w+.32, 'belt', .24, .44); collar(B, 'linen', .55, .0, .06, -.05, .20)
    B.shell('coif', 'linen', lambda c, b, t: isin(b, ['head', 'neck']) & (c[:, 1] > e[1]-1.7) & ~((c[:, 2] > e[2]-.62) & (c[:, 1] < e[1]+.60) & (np.abs(c[:, 0]) < .72)) & ~((c[:, 2] > e[2]-.75) & (c[:, 1] < e[1]-1.05)), .36, 9)
    c = np.array([0, e[1]+.30, e[2]-1.0])
    strip(B, 'veil', 'scap', 'head', c+[0, .72, -.05], 3.9, 2.35, 3.5, (0, .12, -1), 4, 22, 14, .0, .05, 'veil', (0, -1, -.10), 1.28)
    herbs(B, w+.25, (.75, 1.05, -.8)); satchel(B, -1); p, n = surf(B, nk-1.1, 0, .46); V, F = join(torus(.24, .03, 26, 6, (0, 0, 0), (0, 0, 1)), torus(.12, .018, 18, 5, (0, .06, .01), (0, 0, 1))); B.rigid('ring', 'gold', face(V, n)+p, F, 'chest')
def corvin(B, np_, ss, nz):
    """hunter: hides cut by someone who wore them out twice before"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.12, folds=.16); boots2(B, ss, .18, off=.12); shirt(B, 'shirt', .10, .9)
    for s in 'LR':
        for t0 in (.30, .48, .66, .84): limb_ring(B, f'lleg.{s}', t0, .10, .19, 'belt', tilt=.12 if t0 in (.30, .66) else -.12)
        limb_ring(B, f'larm.{s}', .55, .55, .13, 'leather'); limb_ring(B, f'larm.{s}', .40, .07, .17, 'belt'); limb_ring(B, f'larm.{s}', .72, .07, .17, 'belt')
    B.piece('jerkin', 'jerkin', lambda c, b, t: isin(b, TORSO+['clav']) & ~((c[:, 2] > 0) & (np.abs(c[:, 0]) < .08+.4*ss(w+1.4, nk, c[:, 1]))), .20, 3, .10, .07); B.skirt('jerkin_tail', 'jerkin', w+.15, J['hips'][1]-2.3, .12, 2*np.pi-.12, .07, 6, 2, 12, 60, .9, 'hips', .26, .07)
    belt(B, w+.12, h=.36, add=.36); buckle2(B, w+.12, 0, .48, .5, .42); pouch(B, w-.45, -1.2, s=(.6, .66, .36)); p, n = surf(B, w-.2, 1.25, .46); V, F = box([0, 0, 0], (.24, 1.6, .14), .3); B.rigid('sheath', 'leather', V+p-[0, .55, 0], F, 'hips'); V, F = tube([p+[0, .25, 0], p+[.02, .85, 0]], [.08, .10], 8); B.rigid('knife', 'horn', V, F, 'hips')
    fur(B, ((nk+.10, .30), (nk-.40, .50), (nk-1.0, .56)), L=.75, w=.11, n=1500, a0=.55, a1=2*np.pi-.55); collar(B, 'cowl', .55, .3, .55, -.40, .44, 'cowl')
    # quiver
    a, b_ = np.array([.75, w-.4, -1.55]), np.array([-.75, nk+.35, -1.75]); d = (b_-a)/np.linalg.norm(b_-a); m = (a+b_)/2; L = np.linalg.norm(b_-a)/2; B.rigid('quiver', 'leather', *revolve([(0, L), (.30, L), (.36, L-.05), (.34, 0), (.28, -L), (0, -L)], 16, m, d), 'spine'); B.lathe('qstrap', 'belt', [(lambda t, d_=d_: J['chest'][1]+.3+d_-1.5*np.sin(t), J['chest'][1]+.2, 1, ad, 0) for d_, ad in ((.12, .34), (.11, .42), (-.11, .42), (-.12, .34))], n=48); R = np.random.default_rng(4)
    for i in range(7):
        q = b_+np.array([R.uniform(-.18, .18), 0, R.uniform(-.18, .18)]); e = q+d*R.uniform(.45, .75); B.rigid('arrow', 'ash', *tube([q, e], .022, 5), 'spine'); g = []
        for k in range(3): x = np.array([np.cos(k*2.1), 0, np.sin(k*2.1)])*.10; P = np.array([e-d*.02, e-d*.10+x, e-d*.42+x, e-d*.48]); g.append((np.concatenate([P, P]), np.array([[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6]])))
        V, F = join(*g); B.rigid('fletch', 'fletch', V, F, 'spine')
def osk(B, np_, ss, nz):
    """professor: three coats' worth of pockets, ink on the cuffs"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.10, folds=.14); boots2(B, ss, .60, off=.08); shirt(B, 'shirt', .06, .97); vest(B, 'vest', .02, .13)
    B.piece('coat', 'coat', lambda c, b, t: (isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .82))) & ~((c[:, 2] > 0) & (np.abs(c[:, 0]) < .48+.35*ss(w+1, nk, c[:, 1]))), .22, 3, .13, .06); B.skirt('coat_tail', 'coat', w+.2, J['lleg.L'][1]-2.4, .42, 2*np.pi-.42, .09, 8, 3, 20, 70, 0, 'hips', .30, .08); cuff(B, 'vest', .62, .84, .28, .12); collar(B, 'coat', .75, .75, .5, -.05, .26); collar(B, 'cravat', .5, .0, .08, .0, .13, 'cravat')
    studs(B, w+.5, [0], .24, .05); studs(B, w+1.0, [0], .24, .05); studs(B, w+1.5, [0], .24, .05); belt(B, w-.12, 'belt', .26, .30); satchel(B, 1); scrolls(B, 'hips', surf(B, w-.35, 1.45, .62)[0]+[0, .55, 0]); spectacles(B)
    p, _ = surf(B, w-.25, -1.1, .42); V, F = box([0, 0, 0], (.75, .95, .24), .08); B.rigid('notebook', 'leather', V+p-[0, .1, 0], F, 'hips'); B.rigid('notestrap', 'ribbon', *torus(.30, .02, 16, 5, p-[0, .1, 0], (0, 1, 0)), 'hips'); fur(B, ((nk+.05, .32), (nk-.25, .40)), 'scarfwool', .22, .10, 420, .5, 2*np.pi-.5)
def warder(B, np_, ss, nz):
    """gate-ward: Teo's old company, what is left of its livery"""
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; e = eye(B); trousers(B, ss, off=.12, folds=.15); boots2(B, ss, .40, off=.12); q = quilt(.38, .09)
    B.piece('gambeson', 'gambeson', lambda c, b, t: isin(b, TORSO+['clav', 'uarm']) | ((b == 'larm') & (t < .85)) | ((b == 'neck') & (c[:, 1] < nk+.35)), .15, 1, .07, .07, q); B.skirt('gambeson_skirt', 'gambeson', w+.2, J['hips'][1]-2.0, -np.pi, np.pi, .07, 7, 2, 12, 72, 0, 'hips', .20, .06)
    B.piece('mail', 'mail', lambda c, b, t: (isin(b, ['chest', 'clav']) & (c[:, 1] > nk-1.2)) | ((b == 'uarm') & (t < .30)) | ((b == 'neck') & (c[:, 1] < nk+.45)), .26, 2, .03, .05)
    B.skirt('tabf', 'surcoat', w+.15, J['lleg.L'][1]-.2, -.60, .60, .06, 3, 3, 16, 20, .2, 'hips', .38, .04); B.skirt('tabb', 'surcoat', w+.15, J['lleg.L'][1]-.2, np.pi-.7, np.pi+.7, .06, 3, 3, 16, 20, .2, 'hips', .38, .04); panel(B, 'surcoat', .66, .42); belt(B, w+.1, h=.36, add=.44); buckle2(B, w+.1, 0, .56, .5, .42)
    p, n = surf(B, J['chest'][1]+.75, 0, .42); g = [torus(.34, .03, 26, 6, (0, 0, 0), (0, 0, 1))]+[tube([[x, -.26, .01], [x, .26, .01]], .022, 5) for x in (-.15, 0, .15)]+[tube([[-.30, y, .01], [.30, y, .01]], .022, 5) for y in (-.10, .10)]; V, F = join(*g); B.rigid('badge', 'brass', face(V, n)+p, F, 'chest')
    c = np.array([0, e[1]+.52, e[2]-.86]); B.rigid('kettlehat', 'iron', *revolve([(0, 1.12), (.45, 1.04), (.86, .72), (1.03, .22), (1.06, .05), (1.75, -.32), (1.78, -.36), (1.70, -.36), (1.03, -.03), (1.0, .1)], 40, c, (0, 1, .05)), 'head'); B.rigid('hatrim', 'brass', *torus(1.07, .035, 40, 6, c+[0, .10, 0], (0, 1, .05)), 'head'); s = J['uarm.L']; B.dome('pauldron', 'iron', s+[.10, .2, 0], [.66, .75, 0], 1.1, .85, 'uarm.L', 3); cuff(B, 'iron', .2, .85, .20, .10, 'bracer'); gloves(B)
def folkf(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, 'dress', .06); boots2(B, ss, .62, off=.08); shirt(B, 'shirt', .08, .72, .18, .0); B.skirt('dress_skirt', 'dress', w+.3, .95, -np.pi, np.pi, .10, 15, 3, 22, 110, 0, 'hips', .16, .06)
    vest(B, 'vest', .14, .15, .5, .05); g = [tube([surf(B, w-.1+i*.36, (-.12 if i % 2 else .12), .20)[0], surf(B, w+.26+i*.36, (.12 if i % 2 else -.12), .20)[0]], .022, 5) for i in range(5)]; V, F = join(*g); B.rigid('lace', 'belt', V, F, 'spine')
    apron(B, 'apron', 1.9, False, .8); belt(B, w+.24, 'apron', .20, .30); s = lambda t: nk-.55+.30*np.cos(t); B.lathe('shawl', 'shawl', [(lambda t: nk+.12+0*t, nk-.1, 1, .30, 0), (lambda t: nk+.02+0*t, nk-.2, 1, .40, 0), (lambda t: nk-.45+.15*np.cos(t), nk-.6, 1, .48, 0), (lambda t: nk-1.05-.45*np.cos(t)**2, nk-1.0, 1, .50, 0), (lambda t: nk-1.07-.45*np.cos(t)**2, nk-1.0, 1, .42, 0)], .25, 2*np.pi-.25, 48)
def folkm(B, np_, ss, nz):
    J = B.J; w = J['spine'][1]; nk = J['neck'][1]; trousers(B, ss, off=.12, folds=.18); boots2(B, ss, .50, off=.11, fold=.14); shirt(B, 'shirt', .12, .80, .2, .15); B.skirt('shirt_tail', 'shirt', w+.1, J['hips'][1]-1.5, -np.pi, np.pi, .06, 9, 2, 10, 70, 0, 'hips', .16, .08); vest(B, 'vest', .42, .20, .6); belt(B, w+.05, h=.30, add=.30); buckle2(B, w+.05, 0, .42, .42, .38); pouch(B, w-.4, 1.2, s=(.55, .6, .34))
    B.lathe('kerchief', 'shawl', [(nk+.38, J['neck'][1]+.4, 1, .10, 0), (nk+.30, J['neck'][1]+.4, 1, .24, .02), (nk+.05, J['neck'][1]+.3, 1, .28, .04), (nk-.12, J['neck'][1]+.25, 1, .18, .04)], n=40, idx=np.where(isin(B.dom, [B_I('neck')]))[0]); e = eye(B); c = np.array([0, e[1]+.60, e[2]-.88]); V, F = revolve([(0, .72), (.5, .70), (.92, .52), (1.04, .22), (1.02, .02), (.98, -.02), (.96, .1)], 32); V[:, 1] += .10*np.sin(np.arctan2(V[:, 0], V[:, 2])*3)*(V[:, 1] > .3); V[:, 2] -= .12*(V[:, 1] > .4); B.rigid('cap', 'vest', V*[.95, 1, 1.08]+c, F, 'head')
C = lambda color, trim='#6b5636', rough=.9, layer='linen', k=10, **o: G(kind='cloth', color=color, trim=trim, rough=rough, layer=layer, k=k, trimw=o.pop('trimw', .012), **o)
L = lambda color, trim='#8d6a3a', rough=.6, **o: G(kind='leather', color=color, trim=trim, rough=rough, trimw=.01, **o)
M_ = lambda color, rough=.42, **o: G(kind='metal', color=color, rough=rough, metal=1., **o)
sole = L('#17110e', rough=.8); ash = G(kind='wood', color='#a08a66', rough=.75)
HK = keep_head_hands(True, True)
FOLK = {
 'maro': G(sex='male', age=.52, race={'caucasian': .4, 'african': .25, 'asian': .35}, muscle=.4, weight=.86, height=.02, ideal=.5, shape={'nose/nose-hump-incr': .5, 'nose/nose-scale-vert-incr': .3, 'cheek/~-cheek-volume-incr': .6, 'mouth/mouth-angles-up': .5, 'eyes/~-eye-bag-incr': .5, 'chin/chin-width-incr': .3},
   skin=G(base='#c08a64', red='#b2543f', dark='#6b412f', lip='#9a4f44', lipk=.4, blush=.5, bags=.6, liner=.2, age=1., stubble=.5), hairc='#4a3a30', browc='#33271f', brow=1.4, hair='crop', hairstyle=G(count=800, len=.35, w=.065, seg=3, curl=.02, vol=.05, lift=.4, beard=1300, beardl=.17, under=.42), scalp=1., skin_keep=HK, outfit=maro, mats=G(
    shirt=C('#d9cba8'), kaftan=C('#8a4a24', '#e0b867', .8, pattern='brocade', trimw=.02, motif=7.), lining=C('#2f5a58', '#e0b867', .6, 'satin', 9), sash=C('#2f5a58', '#2f5a58', .65, 'satin', 9, trimw=.004), felt=C('#4b3b2c', '#2c221a', 1., 'knit', 12, fuzz=.6), trousers=C('#40382e', layer='twill'), boots=L('#5a3a24'), sole=sole, belt=L('#4a2f1e'), leather=L('#6b4527'), fur=G(kind='hair', color='#8a6a48'), ash=ash, box=G(kind='wood', color='#5e3b22', rough=.5), blanket=C('#7a3a34', '#d8c08a', 1., 'knit', 8, fuzz=.8), brass=M_('#c08d44', .36), gold=gold, glow=G(kind='glowglass', color='#ffc873', rough=.3))),
 'hesta': G(sex='female', age=.42, race={'african': .55, 'caucasian': .45}, muscle=1., weight=.62, height=.32, ideal=.5, shape={'chin/chin-width-incr': .4, 'nose/nose-scale-horiz-incr': .25, 'cheek/~-cheek-bones-incr': .5, 'eyes/~-eye-scale-incr': .3, 'neck/neck-scale-horiz-incr': .4},
   skin=G(base='#8d5a40', red='#97432f', dark='#472a20', lip='#8a4a40', lipk=.4, blush=.4, bags=.4, liner=.3, age=.7, scars=[[.50, -.40, .30, -.70]]), hairc='#7a2f1a', browc='#3a1a12', brow=1.2, hair='tied', hairstyle=G(count=700, len=2, w=.055, tie_y=.05, tie_z=.10, tail=2.2, tailn=200, tailr=.34, wave=.14, wisps=0, vol=.10, part=0., locks=60, lockl=1.0, lockv=.10, lw=.045), scalp=1., skin_keep=arms_too, outfit=hesta, mats=G(
    shirt=C('#b9a78a', '#7a6a50', 1., wear=.8), leather=L('#6a4128', '#3a2417', .65, wear=.9), trousers=C('#33302e', layer='twill'), boots=L('#2e211a'), sole=sole, belt=L('#35231a'), scarf=C('#8e2f24', '#6e2018', .9, trimw=.003), iron=M_('#6f6c69', .5, wear=.8), brass=M_('#b98a45', .4), ash=ash, gold=gold)),
 'ambrel': G(sex='female', age=.55, race={'caucasian': .8, 'asian': .2}, muscle=.35, weight=.5, height=.05, ideal=.7, shape={'mouth/mouth-angles-up': .5, 'eyes/~-eye-scale-incr': .45, 'nose/nose-scale-horiz-decr': .2, 'cheek/~-cheek-volume-incr': .3},
   skin=G(base='#e2b99b', red='#c8705c', dark='#8a5b4a', lip='#b0605a', lipk=.4, blush=.5, bags=.45, liner=.2, age=.9, freckles=.5), hairc='#8a6a4a', browc='#6b4f38', brow=.8, hair='none', skin_keep=HK, outfit=ambrel, mats=G(
    robe=C('#8d8f86', '#5f625c', .95, 'twill', 8), scap=C('#3d5a52', '#c9b27a', .9, 'twill', 9, trimw=.02), linen=C('#ece5d6', '#cfc3a6', .9), belt=L('#5a3d28'), leather=L('#6e4a2e'), boots=L('#3a2a20'), sole=sole, herb=G(kind='cloth', color='#5f7a46', rough=1.), gold=gold)),
 'corvin': G(sex='male', age=.62, race={'caucasian': .85, 'asian': .15}, muscle=.72, weight=.38, height=.28, ideal=.6, shape={'cheek/~-cheek-bones-incr': .7, 'cheek/~-cheek-volume-decr': .6, 'nose/nose-hump-incr': .6, 'chin/chin-prominent-incr': .4, 'eyes/~-eye-bag-incr': .5, 'head/head-rectangular': .3},
   skin=G(base='#c99a7a', red='#b25a44', dark='#6f4a3a', lip='#94564a', lipk=.25, blush=.6, bags=.7, liner=.1, age=1., stubble=.5, scars=[[-.45, .55, -.65, -.45, '#d8ab92'], [-.32, .50, -.50, -.30, '#d8ab92']]), hairc='#7d756a', browc='#5a524a', brow=1.3, hair='loose', hairstyle=G(count=620, len=2.1, w=.075, seg=8, vol=.10, lift=.25, part=0., comb=[0, -.1, -.6], beard=1200, beardl=.19), scalp=1., skin_keep=HK, outfit=corvin, mats=G(
    shirt=C('#5c6048', '#3d4030'), jerkin=L('#5a4028', '#8d6a3a', .7, wear=.9), trousers=L('#6b543a', rough=.8), boots=L('#3b2a1c'), sole=sole, belt=L('#3a281a'), leather=L('#4d3522', wear=.6), cowl=C('#3e4a36', '#2c3426', 1., 'knit', 8, fuzz=.8), fur=G(kind='hair', color='#6e6558'), horn=G(kind='porcelain', color='#cbb58e', rough=.4), ash=ash, fletch=C('#c9c0ae', '#8d2f24', 1.), gold=gold)),
 'osk': G(sex='female', age=.66, race={'african': .7, 'asian': .3}, muscle=.3, weight=.45, height=.10, ideal=.6, shape={'cheek/~-cheek-bones-incr': .4, 'eyes/~-eye-scale-incr': .6, 'nose/nose-scale-horiz-incr': .15, 'head/head-oval': .4, 'neck/neck-scale-horiz-decr': .3},
   skin=G(base='#7a4d36', red='#86402f', dark='#3d251c', lip='#83463c', lipk=.5, blush=.2, bags=.5, liner=.4, age=1.), hairc='#b8b2aa', browc='#8a847c', brow=1., hair='tied', hairstyle=G(count=800, len=2, w=.05, tie_y=.75, tie_z=.45, bun=.72, wisps=0, vol=.34, part=0., locks=90, lockl=.9, lockv=.18, lw=.04), scalp=.9, skin_keep=HK, outfit=osk, mats=G(
    shirt=C('#e4dbc6'), cravat=C('#c9b9d8', '#8a7aa0', .7, 'satin', 9), vest=C('#7a5a24', '#d9b264', .75, pattern='brocade', motif=9.), coat=C('#3a4a3c', '#b99a5a', .9, 'twill', 8, trimw=.016), trousers=C('#4a4038', layer='twill'), boots=L('#4a2e20'), sole=sole, belt=L('#5a3a24'), leather=L('#7a4a2a'), paper=C('#e8dcbc', '#b8a57a', .95), ribbon=C('#8e2f3c', '#8e2f3c', .5, 'satin', 9), scarfwool=G(kind='hair', color='#9a6a4a'), gold=gold)),
 'warder': G(sex='male', age=.25, race={'caucasian': .5, 'african': .3, 'asian': .2}, muscle=.7, weight=.45, height=.16, ideal=.7, shape={'chin/chin-prominent-incr': .3, 'cheek/~-cheek-bones-incr': .3, 'eyes/~-eye-scale-incr': .3},
   skin=G(base='#c4906e', red='#b2573f', dark='#714634', lip='#98564a', lipk=.35, blush=.35, bags=.4, liner=.2, age=.4, stubble=.6), hairc='#33251c', browc='#241a14', brow=1.2, hair='crop', hairstyle=G(count=1100, len=.30, w=.05, seg=3, curl=.02, vol=.04, lift=.3, under=.35), scalp=1., skin_keep=HK, outfit=warder, tex=512, mats=G(
    gambeson=C('#6d5a40', '#4a3c2a', .95), mail=M_('#8a8680', .46, pattern='mail'), surcoat=C('#7a3322', '#b98a45', .9, wear=.8, trimw=.02), trousers=C('#3a342e', layer='twill'), boots=L('#33241a'), sole=sole, belt=L('#3f2a1c'), iron=M_('#8b8783', .44, trim='#b98a45', trimw=.01, wear=.9), brass=M_('#b98a45', .4), gloves=L('#4a3020'), gold=gold)),
 'folkf': G(sex='female', age=.28, race={'caucasian': .45, 'asian': .35, 'african': .2}, muscle=.4, weight=.45, height=.06, ideal=.75, shape={'eyes/~-eye-scale-incr': .45, 'cheek/~-cheek-volume-incr': .2, 'mouth/mouth-angles-up': .2},
   skin=G(base='#d0a080', red='#bd604a', dark='#7a4e3c', lip='#a9584e', lipk=.45, blush=.5, bags=.3, liner=.3, freckles=.3), hairc='#4a3020', browc='#33221a', brow=1., hair='tied', hairstyle=G(count=800, len=2, w=.05, tie_y=-.15, tie_z=.15, tail=2.6, tailn=200, tailr=.26, wave=.08, wisps=0, vol=.14, part=.0, locks=140, lockl=1.3, lockside=.3, lockv=.08, lw=.045), scalp=1., skin_keep=HK, outfit=folkf, tex=512, mats=G(
    shirt=C('#e2d8c0'), dress=C('#6a4a5a', '#c9a86a', .95, 'twill', 9, trimw=.02), vest=C('#4a3024', '#c9974a', .85, 'twill', 9), apron=C('#cfc3a6', '#a89c80', .95, trimw=.006), shawl=C('#7a5a34', '#5a4228', 1., 'knit', 7, fuzz=.9, trimw=.006), boots=L('#3f2b1f'), sole=sole, belt=L('#4a3020'), gold=gold)),
 'folkm': G(sex='male', age=.38, race={'caucasian': .4, 'asian': .3, 'african': .3}, muscle=.5, weight=.5, height=.10, ideal=.55, shape={'nose/nose-scale-horiz-incr': .2, 'cheek/~-cheek-volume-incr': .2, 'chin/chin-width-incr': .2, 'eyes/~-eye-scale-incr': .2},
   skin=G(base='#b98562', red='#ad533c', dark='#6b4331', lip='#93544a', lipk=.3, blush=.45, bags=.5, liner=.1, age=.7, stubble=.8), hairc='#3a2a1e', browc='#2a1e16', brow=1.2, hair='crop', hairstyle=G(count=800, len=.42, w=.065, seg=3, curl=.03, vol=.06, lift=.35, beard=900, beardl=.08, under=.40), scalp=1., skin_keep=HK, outfit=folkm, tex=512, mats=G(
    shirt=C('#cbbd9c'), vest=C('#54603e', '#a08a4a', .95, 'twill', 8), trousers=C('#4a3e32', layer='twill'), boots=L('#4a3020'), bootcuff=L('#5a3c28'), sole=sole, belt=L('#3f2a1c'), leather=L('#6b4527'), shawl=C('#8a3a2a', '#d9b06a', .95), gold=gold)),
}
