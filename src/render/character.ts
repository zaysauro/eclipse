import * as THREE from 'three';
import type { AnimSet, CharDef, CharacterLibrary, ClipDef } from './assets';
import { surface } from './materials'; import { Legs } from './legs';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), q3 = Q();
export const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

class Pose {
  q: Float32Array; h = new Float32Array(3); /** ground contact, left and right */ c = new Float32Array(2);
  constructor(public n: number) { this.q = new Float32Array(n * 4); }
  sample(c: ClipDef, time: number, loop: boolean, fps: number) {
    let f = time * fps; const last = c.n - 1; if (last <= 0) f = 0; else if (loop) { f %= last; if (f < 0) f += last; } else f = Math.min(Math.max(f, 0), last);
    const i = Math.min(Math.floor(f), Math.max(last - 1, 0)), j = Math.min(i + 1, last), a = f - i, n = this.n, q = this.q, s = c.q;
    for (let b = 0; b < n; b++) {
      const o = b * 4, A = (i * n + b) * 4, B = (j * n + b) * 4; let l = 0;
      for (let k = 0; k < 4; k++) { const v = s[A + k] * (1 - a) + s[B + k] * a; q[o + k] = v; l += v * v; }
      l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) q[o + k] *= l;
    }
    for (let k = 0; k < 3; k++) this.h[k] = c.h[i * 3 + k] * (1 - a) + c.h[j * 3 + k] * a; for (let k = 0; k < 2; k++) this.c[k] = (c.c[i * 2 + k] * (1 - a) + c.c[j * 2 + k] * a) / 255;
  }
  blend(o: Pose, w: number, mask?: Float32Array) {
    if (w <= 0) return; const q = this.q, p = o.q;
    for (let b = 0; b < this.n; b++) {
      const ww = mask ? w * mask[b] : w; if (ww <= 0) continue; const i = b * 4; const s = q[i] * p[i] + q[i + 1] * p[i + 1] + q[i + 2] * p[i + 2] + q[i + 3] * p[i + 3] < 0 ? -1 : 1; let l = 0;
      for (let k = 0; k < 4; k++) { const v = q[i + k] * (1 - ww) + p[i + k] * ww * s; q[i + k] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) q[i + k] *= l;
    }
    const hw = mask ? w * mask[0] : w; for (let k = 0; k < 3; k++) this.h[k] = this.h[k] * (1 - hw) + o.h[k] * hw; for (let k = 0; k < 2; k++) this.c[k] = this.c[k] * (1 - hw) + o.c[k] * hw;
  }
  copy(o: Pose) { this.q.set(o.q); this.h.set(o.h); this.c.set(o.c); }
}
export interface ActionOpts { speed?: number; fadeIn?: number; fadeOut?: number; loop?: boolean; from?: number; to?: number; upper?: boolean; hold?: boolean }
interface Action { clip: ClipDef; t: number; w: number; o: Required<ActionOpts>; ending: boolean }
export interface LocoStyle { idle: string; walk: string; run: string; combatIdle?: string; stance?: Stance; /** how far the upper arms are carried away from (+) or toward (-) the body, radians: bulk and armour need room */ arms?: number; armsRun?: number }
/** how a body holds itself when nothing is asked of it: added over the shared clips, faded out by movement and by action */
export interface Stance { rest: [string, number, number, number][]; fight: [string, number, number, number][]; sway: number; pace: number }

export class Animator {
  pose: Pose; tmp: Pose; prev: Pose; actions: Action[] = []; phase = 0; idleT = Math.random() * 3; speed = 0; moveX = 0; moveZ = 1; combat = 0; combatW = 0;
  upper: Float32Array; hitT = 0; hitDir = 0; breath = Math.random() * 6; stepSide = 0; onStep?: () => void; /** leg length against the reference body */ hs = 1; move = 0; gait = 0; stretch = 1; theta = 0; back = false; /** 1 when the right foot stands behind */ lead = 0;
  constructor(public set: AnimSet, public style: LocoStyle) {
    const n = set.bones.length; this.pose = new Pose(n); this.tmp = new Pose(n); this.prev = new Pose(n);
    this.upper = new Float32Array(set.bones.map(b => /^(hips|uleg|lleg|foot|toes)/.test(b) ? 0 : b === 'spine' ? .6 : 1));
  }
  play(name: string, o: ActionOpts = {}) {
    const clip = this.set.clips[name]; if (!clip) throw new Error('clip ' + name);
    const oo: Required<ActionOpts> = { speed: 1, fadeIn: .09, fadeOut: .18, loop: false, from: 0, to: clip.t, upper: false, hold: false, ...o };
    for (const a of this.actions) if (a.o.upper === oo.upper || !oo.upper) a.ending = true;
    const a: Action = { clip, t: oo.from, w: 0, o: oo, ending: false }; this.actions.push(a); if (this.actions.length > 5) this.actions.shift(); return a;
  }
  /** travel direction relative to the body: beyond the hips' reach the stride runs backwards instead */
  private heading(dt: number) {
    const want = Math.atan2(this.moveX, this.moveZ), a = Math.abs(want); if (!this.back && a > 1.95) { this.back = true; this.theta = wrapN(this.theta - Math.PI); } else if (this.back && a < 1.25) { this.back = false; this.theta = wrapN(this.theta - Math.PI); }
    const t = this.back ? wrapN(want - Math.PI) : want; this.theta = damp(this.theta, clampN(t, -1.95, 1.95), 11, dt);
  }
  stop(fade = .18) { for (const a of this.actions) { a.ending = true; a.o.fadeOut = fade; } }
  get busy() { return this.actions.some(a => !a.ending && !a.o.loop); }
  current() { return this.actions.length ? this.actions[this.actions.length - 1] : null; }
  update(dt: number) {
    const C = this.set.clips, st = this.style, sp = this.speed, fps = this.set.fps, T = this.tmp; this.idleT += dt; this.combatW = damp(this.combatW, this.combat, 7, dt);
    this.pose.sample(C[st.idle], this.idleT * .55, true, fps);
    if (st.combatIdle && this.combatW > .01) { T.sample(C[st.combatIdle], this.idleT * .8, true, fps); this.pose.blend(T, this.combatW); }
    if (sp > .05) {
      const hs = this.hs, back = this.back, wc = C[back ? 'back' : st.walk], rc = C[back ? 'jog' : st.run], wv = Math.hypot(wc.v[0], wc.v[2]) * hs, rv = Math.hypot(rc.v[0], rc.v[2]) * hs;
      const wr = this.gait = damp(this.gait, clampN((sp - wv * 1.15) / Math.max(rv * .80 - wv * 1.15, .4), 0, 1), 9, dt), ref = wv + (rv - wv) * wr, r = sp / ref, cad = clampN(Math.pow(r, .52), .55, 1.42); this.stretch = clampN(r / cad, .3, 1.7); // half of any extra speed comes from quicker steps, half from longer ones
      if (this.move < .04) { this.phase = this.lead ? .62 : .12; this.stepSide = this.lead ? 1 : 0; } // set off on the foot that is behind
      this.phase = (this.phase + dt * cad / (wc.t * (1 - wr) + rc.t * wr)) % 1; const s = this.phase < .5 ? 0 : 1; if (s !== this.stepSide) { this.stepSide = s; if (sp > .8) this.onStep?.(); }
      const m = new2(this); m.sample(wc, this.phase * wc.t, true, fps); if (wr > .01) { T.sample(rc, (back ? 1 - this.phase : this.phase) * rc.t, true, fps); m.blend(T, wr); }
      this.move = damp(this.move, Math.min(sp / (wv * .5), 1), sp > wv ? 15 : 10, dt); this.pose.blend(m, this.move);
    } else { this.move = damp(this.move, 0, 12, dt); if (this.move < .01) this.move = 0; else { const m = new2(this); this.pose.blend(m, this.move); } this.gait = damp(this.gait, 0, 6, dt); }
    this.heading(dt);
    for (let i = 0; i < this.actions.length; i++) {
      const a = this.actions[i], o = a.o; a.t += dt * o.speed; const fin = a.t >= o.to;
      if (o.loop) { if (a.t > o.to) a.t = o.from + (a.t - o.to) % Math.max(o.to - o.from, .01); } else if (!o.hold && a.t >= o.to - o.fadeOut * o.speed) a.ending = true;
      if (fin && o.hold) a.t = o.to; a.w = a.ending ? Math.max(0, a.w - dt / o.fadeOut) : Math.min(1, a.w + dt / o.fadeIn);
      if (a.ending && a.w <= 0) { this.actions.splice(i--, 1); continue; }
      T.sample(a.clip, a.t, false, fps); const w = a.w * a.w * (3 - 2 * a.w); this.pose.blend(T, w, o.upper ? this.upper : undefined);
    }
  }
}
const scratch = new WeakMap<Animator, Pose>(); function new2(a: Animator) { let p = scratch.get(a); if (!p) scratch.set(a, p = new Pose(a.pose.n)); return p; }

const clampN = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, wrapN = (a: number) => { while (a > Math.PI) a -= 6.2831853; while (a < -Math.PI) a += 6.2831853; return a; };
/** actions whose feet are not meant to be held to the floor */
const LOOSE = /Death|Lie|Sit|Dodge|Jump|Kick|Spin/;
interface Chain { bones: THREE.Bone[]; rest: THREE.Vector3[]; len: number[]; p: THREE.Vector3[]; v: THREE.Vector3[]; kind: string; init: boolean; tr: number; q: THREE.Quaternion[]; /** the chain sewn next to this one, and how far apart they hang */ next: Chain | null; gap: number[]; /** which way is outside for this strand, and how far behind the trunk a cape was cut to hang */ out: THREE.Vector3; dep: number[]; a0: THREE.Vector3; /** how fast the root is carried */ rv: THREE.Vector3; o?: THREE.Vector3[]; ok?: boolean }
export type Expr = Partial<Record<'blink' | 'wide' | 'browDown' | 'browUp' | 'smile' | 'open' | 'sad' | 'purse', number>>;
export const EXPR: Record<string, Expr> = { neutral: {}, warm: { smile: .55, browUp: .15 }, smirk: { smile: .4, browDown: .15 }, stern: { browDown: .7, purse: .1 }, sad: { sad: .6, browUp: .8 }, shock: { wide: .9, open: .35, browUp: .5 }, pain: { browDown: .9, blink: .45, open: .4, sad: .3 }, tender: { browUp: .55, smile: .3 }, grim: { browDown: .45, sad: .45 } };

export class CharacterView {
  root = new THREE.Group(); inner = new THREE.Group(); bones: THREE.Bone[] = []; bone: Record<string, THREE.Bone> = {}; anim: Animator; mats: THREE.MeshStandardMaterial[] = []; meshes: THREE.SkinnedMesh[] = [];
  rest: THREE.Vector3[]; chains: Chain[] = []; morphMesh: THREE.SkinnedMesh[] = []; expr: Expr = {}; face: Record<string, number> = {}; talking = 0; blinkT = 2; lookAt: THREE.Vector3 | null = null; lookW = 0; lookQ = Q();
  lean = new THREE.Vector2(); grip: Record<'L' | 'R', THREE.Group>; fist = { L: .35, R: .35 }; fistCur = { L: .35, R: .35 }; clothOn = true; lod = 0; lodShadow = 1; legs: Legs; /** height of the floor in the world, when the body stands on uneven ground */ ground: ((x: number, z: number) => number) | null = null; feetOn = 1; private li = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, move: 0, theta: 0, stretch: 1, contact: new Float32Array(2), weight: 1, action: 0, ground: null as ((x: number, z: number) => number) | null }; legDamp = 0; still = 0; private legIdx: number[] = []; flash = 0; map: number[]; hipScale: number; wind = new THREE.Vector3(.8, 0, .4); private animIdx: THREE.Bone[]; eyeQ = new THREE.Vector2(); eyeT = 0;
  constructor(public def: CharDef, lib: CharacterLibrary, style: LocoStyle, public scale = 1, matOver: Record<string, any> = {}) {
    const bs = def.bones; this.rest = bs.map(b => b.pos);
    for (const b of bs) { const x = new THREE.Bone(); x.name = b.name; this.bones.push(x); this.bone[b.name] = x; }
    bs.forEach((b, i) => { const x = this.bones[i]; if (b.parent >= 0) { x.position.copy(b.pos).sub(bs[b.parent].pos); this.bones[b.parent].add(x); } else { x.position.copy(b.pos); this.inner.add(x); } });
    const sk = new THREE.Skeleton(this.bones, bs.map(b => new THREE.Matrix4().makeTranslation(-b.pos.x, -b.pos.y, -b.pos.z)));
    const cache: Record<string, THREE.MeshStandardMaterial> = {};
    for (const m of def.meshes) {
      const d = { ...(def.mats[m.mat] ?? {}), ...(matOver[m.mat] ?? {}) };
      const mk = () => { switch (d.kind === 'hair' ? 'hair' : m.mat) {
        case 'skin': return surface({ kind: 'skin', color: '#fff', map: def.texture, rough: .5, ...(matOver.skin ?? {}) }, true); case 'hair': return surface({ kind: 'hair', color: (d.color ?? HAIR[def.id] ?? '#2a2523'), rough: .5 }, true);
        case 'eye': return surface({ kind: 'eye', color: '#fff', irisColor: IRIS[def.id] ?? '#5a4326', rough: .1 }, true); case 'lash': return surface({ kind: 'leather', color: '#120b09', rough: .9, side: THREE.DoubleSide }, true); case 'teeth': return surface({ kind: 'porcelain', color: '#cfc4b2', rough: .3 }, true); case 'tongue': return surface({ kind: 'porcelain', color: '#7d3a38', rough: .4 }, true);
        default: return surface({ kind: d.kind === 'porcelain' && m.mat === 'mask' ? 'mask' : 'cloth', color: '#888', ...d, ...(d.kind === 'porcelain' && m.mat === 'mask' ? { kind: 'mask' } : {}), glow: d.glow ?? 1.6 }, true); } };
      const mat = cache[m.mat] ??= mk(); if (!this.mats.includes(mat)) this.mats.push(mat);
      const sm = new THREE.SkinnedMesh(m.geometry, mat); sm.castShadow = !/lash|teeth|tongue|eye/.test(m.mat); sm.receiveShadow = true; sm.frustumCulled = false; sm.bind(sk, new THREE.Matrix4()); if (m.morphNames.length) { sm.morphTargetInfluences = m.morphNames.map(() => 0); (sm as any).mn = m.morphNames; this.morphMesh.push(sm); } const L = m.lod; sm.onBeforeRender = () => { m.geometry.index = L[Math.min(this.lod, L.length - 1)]; }; sm.onBeforeShadow = () => { m.geometry.index = L[Math.min(Math.max(this.lod, this.lodShadow), L.length - 1)]; }; sm.userData.fine = /lash|teeth|tongue|eye/.test(m.mat); this.meshes.push(sm); this.inner.add(sm);
    }
    const gi = def.girth ??= girth(def); this.caps.forEach((c, i) => { c.r = gi[i < 2 ? 0 : 1]; });
    this.inner.scale.setScalar(scale); this.root.add(this.inner); this.anim = new Animator(lib.anim, style); this.hipScale = this.anim.hs = bs[0].pos.y / lib.anim.hip; this.legs = new Legs(this.bone, this.bones[0]); this.legs.onStep = () => this.anim.onStep?.(); this.animIdx = lib.anim.bones.map(n => this.bone[n]); this.map = []; lib.anim.bones.forEach((b, i) => { if (/^(uleg|lleg)/.test(b)) this.legIdx.push(i); });
    for (const c of def.chains) {
      const B = c.bones.map(n => this.bone[n]), pts = c.bones.map(n => def.bones.find(b => b.name === n)!.pos.clone()); pts.push(new THREE.Vector3(...c.tip)); const rest: THREE.Vector3[] = [], len: number[] = [];
      for (let i = 0; i < B.length; i++) { const d = pts[i + 1].clone().sub(pts[i]); len.push(d.length()); rest.push(d.normalize()); }
      this.chains.push({ bones: B, rest, len, p: pts.map(() => V()), v: pts.map(() => V()), kind: c.kind, init: false, tr: 9, q: B.map(() => Q()), next: null, gap: [], out: V(), dep: [], a0: V(), rv: V() }); const A = def.bones.find(b => b.name === 'hips')!.pos, D = def.bones.find(b => b.name === 'chest')!.pos.clone().lerp(def.bones.find(b => b.name === 'head')!.pos, .55), q = this.chains[this.chains.length - 1]; for (const p of pts.slice(1)) q.tr = Math.min(q.tr, segD(p, A, D)); const kn = def.bones.find(b => b.name === 'lleg.L')!.pos.y; if (c.kind === 'cape') { q.out.set(0, 0, -1); for (const p of pts.slice(1)) { const k = clamp01((p.y - A.y) / (D.y - A.y)); q.dep.push(p.y > kn ? A.z + (D.z - A.z) * k - p.z : -9); } } else { q.out.set(pts[1].x - A.x, 0, pts[1].z - A.z); if (q.out.lengthSq() > 1e-6) q.out.normalize(); else q.out.set(0, 0, 1); } // how close this garment was cut to the torso
    }
    { const by: Record<string, { c: Chain; p: THREE.Vector3[] }[]> = {}; def.chains.forEach((d, i) => { const pts = d.bones.map(n => def.bones.find(b => b.name === n)!.pos); pts.push(new THREE.Vector3(...d.tip)); (by[d.bones[0].replace(/_\d+_\d+$/, '')] ??= []).push({ c: this.chains[i], p: pts }); });
      for (const g of Object.values(by)) for (let i = 0; i < g.length; i++) { const wrap = i === g.length - 1, a = g[i], b = g[(i + 1) % g.length]; if (g.length < 2 || a.c.bones.length !== b.c.bones.length || !/skirt|cape|mantle/.test(a.c.kind)) continue; if (wrap && (g.length < 5 || a.p[1].distanceTo(b.p[1]) > g[0].p[1].distanceTo(g[1].p[1]) * 1.6)) continue; a.c.next = b.c; a.c.gap = a.p.map((p, k) => p.distanceTo(b.p[k])); } }
    const cons = lib.anim.cons; this.grip = {} as any;
    for (const s of ['L', 'R'] as const) { const g = new THREE.Group(), h = def.bones.find(b => b.name === 'hand.' + s)!.pos, f = def.bones.find(b => b.name === 'f1.' + s)!.pos; g.position.copy(f).sub(h).multiplyScalar(.86).addScaledVector(t1.fromArray(cons['palm.' + s]), .032); g.quaternion.fromArray(cons['grip.' + s]); this.bone['hand.' + s].add(g); this.grip[s] = g; (this as any)['curl' + s] = new THREE.Vector3().fromArray(cons['curl.' + s]); }
  }
  /** feed the body the velocity it is really moving at; stride, lean and follow-through come out of it */
  drive(dt: number, vx: number, vz: number, active = true, bow = 0) {
    const A = this.anim, m = this.mo, yaw = this.root.rotation.y, sp = active ? Math.hypot(vx, vz) / this.scale : 0; A.speed = damp(A.speed, sp, sp > A.speed ? 15 : 13, dt); if (dt <= 0) return; const c = Math.cos(yaw), s = Math.sin(yaw), lx = (vx * c - vz * s) / this.scale, lz = (vx * s + vz * c) / this.scale;
    if (sp > .3) { A.moveX = lx / sp; A.moveZ = lz / sp; } else if (A.move < .1) { A.moveX = 0; A.moveZ = 1; }
    m.ax = damp(m.ax, clampN((lx - m.vx) / dt, -40, 40), 16, dt); m.az = damp(m.az, clampN((lz - m.vz) / dt, -40, 40), 16, dt); m.vx = lx; m.vz = lz; m.w = damp(m.w, clampN(wrapN(yaw - m.yaw) / dt, -9, 9), 14, dt); m.yaw = yaw;
    const f = active ? 1 : 0, tx = f * (clampN(m.az * .0085, -.20, .20) + clampN(lz * .012, -.05, .08)) + bow, ty = -f * (clampN(m.w * A.speed * .0052, -.17, .17) + clampN(m.ax * .006, -.12, .12)); // the trunk is a mass on a spring: it lags, arrives late and settles
    for (let i = 0, h = Math.min(dt, .05) / 2; i < 2; i++) { m.lx += ((tx - this.lean.x) * 95 - m.lx * 11.5) * h; m.ly += ((ty - this.lean.y) * 95 - m.ly * 11.5) * h; this.lean.x += m.lx * h; this.lean.y += m.ly * h; }
    m.tw = damp(m.tw, clampN(m.w * .035, -.22, .22), 10, dt);
  }
  private mo = { vx: 0, vz: 0, ax: 0, az: 0, yaw: 0, w: 0, lx: 0, ly: 0, tw: 0 };
  setExpr(e: string) { this.expr = EXPR[e] ?? {}; }
  resetCloth() { for (const c of this.chains) c.init = c.ok = false; }
  dissolve(x: number) { for (const m of this.mats) m.userData.u.uDissolve.value = x; }
  update(dt: number) {
    const A = this.anim; A.update(dt); const P = A.pose, n = P.n; A.breath += dt;
    for (let i = 0; i < n; i++) this.animIdx[i].quaternion.set(P.q[i * 4], P.q[i * 4 + 1], P.q[i * 4 + 2], P.q[i * 4 + 3]);
    if (this.legDamp > 0 && A.speed > .05) for (const i of this.legIdx) this.animIdx[i].quaternion.slerp(q1.identity(), this.legDamp); // long robes shorten the stride
    const hs = this.hipScale, hp = this.rest[0]; this.bones[0].position.set(hp.x + P.h[0] * hs, hp.y + P.h[1] * hs, hp.z + P.h[2] * hs);
    // procedural layers: breathing, lean into acceleration, head tracking
    const br = Math.sin(A.breath * 1.7) * .012, c = this.bone.chest; c.quaternion.multiply(q1.setFromAxisAngle(t1.set(1, 0, 0), -br)); this.bone['clav.L'].quaternion.multiply(q1.setFromAxisAngle(t1.set(0, 0, 1), br)); this.bone['clav.R'].quaternion.multiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -br));
    let aw = 0, loose = LOOSE.test(A.style.idle) ? 1 : 0, full = 0; for (const a of A.actions) { aw = Math.max(aw, a.w); if (!a.o.upper) { full = Math.max(full, a.w); if (LOOSE.test(a.clip.name)) loose = Math.max(loose, a.w); } }
    const arm = ((A.style.arms ?? 0) * (1 - A.gait * A.move) + (A.style.armsRun ?? A.style.arms ?? 0) * A.gait * A.move) * (1 - aw); // broad chests and plates carry the arms further out
    this.bone['uarm.L'].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), arm)); this.bone['uarm.R'].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -arm));
    const th = A.theta * A.move * (1 - full); if (Math.abs(th) > .01) { this.bones[0].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 1, 0), th * .58)); this.bone.spine.quaternion.premultiply(q1.setFromAxisAngle(t1, -th * .30)); c.quaternion.premultiply(q1.setFromAxisAngle(t1, -th * .28)); } // the hips go where the feet go, the shoulders stay on the matter at hand
    const st = A.style.stance; if (st) { this.still = damp(this.still, A.speed < .3 && aw < .5 ? 1 : 0, 5, dt); const kf = A.combatW, w = this.still * (1 - aw), sw = Math.sin(A.breath * st.pace) * .6 + Math.sin(A.breath * st.pace * .37 + 1.3) * .4;
      for (const [b, x, y, z] of st.rest) this.bone[b].quaternion.premultiply(q1.setFromEuler(e1.set(x * w * (1 - kf), y * w * (1 - kf), z * w * (1 - kf)))); for (const [b, x, y, z] of st.fight) this.bone[b].quaternion.premultiply(q1.setFromEuler(e1.set(x * w * kf, y * w * kf, z * w * kf)));
      const s0 = sw * st.sway * w; this.bones[0].position.x += s0 * .35; this.bones[0].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), s0 * .5)); this.bone.spine.quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -s0 * .9)); this.bone.head.quaternion.premultiply(q1.setFromEuler(e1.set(Math.sin(A.breath * st.pace * .61) * st.sway * .5 * w, Math.sin(A.breath * st.pace * .23) * st.sway * 2.4 * w, s0 * .4))); for (const s of ['L', 'R']) this.bone['uleg.' + s].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -s0 * .9)); }
    this.bone.spine.quaternion.premultiply(q1.setFromEuler(e1.set(this.lean.x * .55, this.mo.tw * .5, this.lean.y * .55))); c.quaternion.premultiply(q1.setFromEuler(e1.set(this.lean.x * .45, this.mo.tw, this.lean.y * .45))); this.bone.head.quaternion.premultiply(q1.setFromEuler(e1.set(-this.lean.x * .6, this.mo.tw * .8, -this.lean.y * .7))); // the head stays level and looks into the turn
    if (A.hitT > 0) { A.hitT = Math.max(0, A.hitT - dt * 4.5); const k = Math.sin(A.hitT * Math.PI) * .32; c.quaternion.premultiply(q1.setFromEuler(e1.set(-k * Math.cos(A.hitDir), k * .6 * Math.sin(A.hitDir), 0))); }
    const L = this.li, lg = this.legs; if (this.lod < 2) { const hy = lg.hipYaw; this.bones[0].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 1, 0), hy)); this.bone.spine.quaternion.premultiply(q1.setFromAxisAngle(t1, -hy)); this.feetOn = damp(this.feetOn, loose > .3 ? 0 : 1, loose > .3 ? 30 : 9, dt); L.x = this.root.position.x; L.y = this.root.position.y; L.z = this.root.position.z; L.yaw = this.root.rotation.y; L.scale = this.scale; L.move = A.move * (1 - full); L.theta = A.theta; L.stretch = A.stretch; L.contact = P.c; L.weight = this.feetOn; L.action = full; L.ground = this.ground; if (this.feetOn > .02) lg.solve(L, dt); else lg.reset(); A.lead = lg.feet[1].ank.z < lg.feet[0].ank.z ? 1 : 0; }
    if (this.strain) for (const [b, x, y, z] of this.strain) this.bone[b].quaternion.multiply(q1.setFromEuler(e1.set(x, y, z)));
    this.present(dt, A, aw); this.offhand(dt, A, aw);
    this.joints();
    this.root.updateMatrixWorld(true);
    const wantLook = this.lookAt ? 1 : 0; this.lookW = damp(this.lookW, wantLook, 5, dt);
    if (this.lookW > .01) {
      const hb = this.bone.head; hb.getWorldPosition(t1); if (this.lookAt) t2.copy(this.lookAt).sub(t1); else t2.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(q1)); const inv = this.bone.chest.getWorldQuaternion(q2).invert(); t2.applyQuaternion(inv).normalize();
      const yaw = THREE.MathUtils.clamp(Math.atan2(t2.x, t2.z), -1.1, 1.1), pit = THREE.MathUtils.clamp(-Math.asin(THREE.MathUtils.clamp(t2.y, -1, 1)), -.5, .5); const beh = t2.z < -.35 ? 0 : 1; q3.setFromEuler(e1.set(pit * beh, yaw * beh, 0, 'YXZ')); this.lookQ.slerp(q3, 1 - Math.exp(-7 * dt));
      this.bone.neck.quaternion.slerp(q1.identity().slerp(this.lookQ, .45), this.lookW * .8); hb.quaternion.slerp(q1.identity().slerp(this.lookQ, .55), this.lookW * .8);
    }
    for (const s of ['L', 'R'] as const) { // fingers
      const f = this.fistCur[s] = damp(this.fistCur[s], this.fist[s], 12, dt), sg = s === 'L' ? -1 : 1, ax = (this as any)['curl' + s] as THREE.Vector3;
      this.bone['f1.' + s].quaternion.setFromAxisAngle(ax, sg * f * 1.25); this.bone['f2.' + s].quaternion.setFromAxisAngle(ax, sg * f * 1.5); this.bone['f3.' + s].quaternion.setFromAxisAngle(ax, sg * f * 1.0); this.bone['t1.' + s].quaternion.setFromAxisAngle(ax, sg * f * .35); this.bone['t2.' + s].quaternion.setFromAxisAngle(ax, sg * f * .7);
    }
    for (const m of this.meshes) if (m.userData.fine) m.visible = this.lod < 2; if (this.lod < 2) this.updateFace(dt); this.root.updateMatrixWorld(true); if (this.clothOn && this.lod < 3 && dt > 0) this.updateCloth(Math.min(dt, .033)); this.flash = Math.max(0, this.flash - dt * 5.5); for (const m of this.mats) m.userData.u.uFlash.value = this.flash;
  }
  private updateFace(dt: number) {
    if (!this.morphMesh.length) return; this.blinkT -= dt; let bl = 0; if (this.blinkT < .16) bl = 1 - Math.abs(this.blinkT - .08) / .08; if (this.blinkT < 0) this.blinkT = 1.6 + Math.random() * 3.5; this.talking = Math.max(0, this.talking - dt);
    const tk = this.talking > 0 ? .5 + .5 * Math.sin(A_t(dt) * 17 + Math.sin(tt * 7.3) * 2.) : 0;
    for (const k of ['blink', 'wide', 'browDown', 'browUp', 'smile', 'open', 'sad', 'purse'] as const) { let v = this.expr[k] ?? 0; if (k === 'open') v += tk * .5; if (k === 'purse') v += this.talking > 0 ? .25 * Math.max(0, Math.sin(tt * 9.1)) : 0; this.face[k] = damp(this.face[k] ?? 0, v, k === 'open' ? 22 : 9, dt); }
    for (const m of this.morphMesh) { const mn = (m as any).mn as string[]; for (let i = 0; i < mn.length; i++) m.morphTargetInfluences![i] = mn[i] === 'blink' ? Math.min(1, Math.max(bl, this.face.blink)) : this.face[mn[i]] ?? 0; }
    this.eyeT -= dt; if (this.eyeT < 0) { this.eyeT = .5 + Math.random() * 1.8; this.eyeQ.set((Math.random() - .5) * .16, (Math.random() - .5) * .28); } for (const s of ['L', 'R']) { const b = this.bone['eye.' + s]; b.quaternion.slerp(q1.setFromEuler(e1.set(this.eyeQ.x, this.eyeQ.y, 0)), 1 - Math.exp(-30 * dt)); }
  }
  /** where the weapon in the right hand should point while nothing is being done with it, in body space; still: how much of that applies when standing */
  carry: { dir: THREE.Vector3; run?: THREE.Vector3; still: number } | null = null; private cw = 0;
  private present(dt: number, A: Animator, busy: number) {
    const c = this.carry; if (!c || !this.grip.R) return; this.cw = damp(this.cw, busy > .05 ? 0 : c.still + (1 - c.still) * A.move, busy > .05 ? 26 : 9, dt); if (this.cw < .01) return; const h = this.bone['hand.R'], g = this.grip.R; g.quaternion.copy(this.grip0 ??= g.quaternion.clone()); h.updateWorldMatrix(true, true);
    g.getWorldQuaternion(q2); t2.set(0, 1, 0).applyQuaternion(q2); t3.copy(c.dir); if (c.run) t3.lerp(c.run, A.gait * A.move); t3.normalize().applyQuaternion(this.root.quaternion); q1.setFromUnitVectors(t2, t3); q3.identity().slerp(q1, this.cw); const an = 2 * Math.acos(Math.min(1, Math.abs(q3.w))), k = an > .75 ? .75 / an : 1; // the wrist gives what a wrist can, the grip does the rest
    q1.identity().slerp(q3, k); h.getWorldQuaternion(q4); h.parent!.getWorldQuaternion(q2); h.quaternion.copy(q5.copy(q2).invert()).multiply(q1).multiply(q4); q1.invert().premultiply(q3); q4.copy(h.quaternion).premultiply(q2); g.quaternion.premultiply(q5.copy(q4).invert().multiply(q1).multiply(q4));
  }
  private grip0?: THREE.Quaternion;
  /** how far below the right hand the left one closes round a two-handed weapon; the captured pose brings it near, this puts it there */
  twoHand = 0; private tw2 = 0; /** joints bent past anything the game asks for: only the showcase sets this */ strain: [string, number, number, number][] | null = null;
  private offhand(dt: number, A: Animator, busy: number) {
    if (!this.twoHand || this.lod > 1) return; let w = /^2H/.test(A.style.combatIdle ?? '') ? A.combatW * (1 - A.move) * (1 - busy) : 0; for (const a of A.actions) if (a.clip.name.startsWith('2H_')) w = Math.max(w, a.w); this.tw2 = damp(this.tw2, w, 16, dt); if (this.tw2 < .02) return; const k = this.tw2, u = this.bone['uarm.L'], l = this.bone['larm.L'], h = this.bone['hand.L'], g = this.grip.L; if (k > .5) this.fistCur.L = Math.max(this.fistCur.L, k);
    this.bone.chest.updateWorldMatrix(true, true); this.grip.R.getWorldQuaternion(q2); t1.set(0, 1, 0).applyQuaternion(q2); g.getWorldQuaternion(q3); t2.set(0, 1, 0).applyQuaternion(q3); if (t1.dot(t2) < 0) t2.negate(); q1.setFromUnitVectors(t2, t1); const an = 2 * Math.acos(Math.min(1, Math.abs(q1.w))); h.getWorldQuaternion(q4); q4.premultiply(q3.identity().slerp(q1, Math.min(1, .95 / Math.max(an, .01)) * k)); // the palm turns to the handle
    t3.set(0, this.twoHand, 0).applyMatrix4(this.grip.R.matrixWorld); t2.copy(g.position).multiplyScalar(this.scale).applyQuaternion(q4); t3.sub(t2); const S0 = t4.setFromMatrixPosition(u.matrixWorld), E0 = t5.setFromMatrixPosition(l.matrixWorld), H0 = t6v.setFromMatrixPosition(h.matrixWorld); t3.lerpVectors(H0, t3, k);
    const a = E0.distanceTo(S0), b = H0.distanceTo(E0); t7.copy(t3).sub(S0); let d = t7.length(); const far = (a + b) * .985; t7.multiplyScalar(1 / Math.max(d, 1e-4)); d = Math.min(Math.max(d, Math.abs(a - b) + .02), far); t1.copy(E0).sub(S0); t1.addScaledVector(t7, -t1.dot(t7)); if (t1.lengthSq() < 1e-5) t1.set(0, -1, 0).addScaledVector(t7, t7.y); t1.normalize(); // the elbow stays on the side it was on
    const x = (a * a + d * d - b * b) / (2 * d), y = Math.sqrt(Math.max(a * a - x * x, 0)); t2.copy(t7).multiplyScalar(x).addScaledVector(t1, y); t3.copy(S0).addScaledVector(t7, d); const nx = t2.x + S0.x, ny = t2.y + S0.y, nz = t2.z + S0.z; q1.setFromUnitVectors(t1.copy(E0).sub(S0).normalize(), t2.normalize()); u.getWorldQuaternion(q2).premultiply(q1); l.getWorldQuaternion(q3).premultiply(q1); t1.copy(H0).sub(E0).applyQuaternion(q1).normalize(); t2.set(t3.x - nx, t3.y - ny, t3.z - nz).normalize(); q1.setFromUnitVectors(t1, t2); q3.premultiply(q1);
    h.quaternion.copy(q1.copy(q3).invert()).multiply(q4); l.quaternion.copy(q1.copy(q2).invert()).multiply(q3); u.parent!.getWorldQuaternion(q1); u.quaternion.copy(q1.invert()).multiply(q2);
  }
  /** helper bones turn half as far as the joint they sit in, so elbows, knees, shoulders and hips keep their volume; the forearm twist follows the hand */
  private jn: { o: THREE.Bone; s: THREE.Bone; k: number }[] | null = null;
  private joints() {
    if (!this.jn) { this.jn = []; for (const [n, src, k] of [['elb', 'larm', .5], ['kne', 'lleg', .5], ['sho', 'uarm', .5], ['hip', 'uleg', .5], ['wri', 'hand', .5], ['twf', 'hand', -.75]] as [string, string, number][]) for (const s of ['L', 'R']) { const o = this.bone[`j_${n}.${s}`]; if (o) this.jn.push({ o, s: this.bone[`${src}.${s}`], k }); } }
    for (const j of this.jn) { const q = j.s.quaternion, o = j.o.quaternion; if (j.k > 0) o.identity().slerp(q, j.k); else { t1.copy(j.s.position).normalize(); const d = q.x * t1.x + q.y * t1.y + q.z * t1.z; o.set(t1.x * d, t1.y * d, t1.z * d, q.w); if (o.lengthSq() < 1e-6) o.identity(); else { o.normalize(); q1.copy(o); o.identity().slerp(q1, -j.k); } } }
  }
  private caps = [0, 1, 2, 3].map(i => ({ a: V(), b: V(), r: i < 2 ? .121 : .096 })); private trunk = { a: V(), b: V(), r: .165 };
  private updateCloth(dt: number) {
    const S = this.scale, C = this.caps, B = this.bone, P = (o: THREE.Vector3, n: string) => o.setFromMatrixPosition(B[n].matrixWorld), T = this.trunk, lo = this.root.position.y + .03; let k0 = 0;
    for (const s of ['L', 'R']) { const u = C[k0], l = C[2 + k0]; P(u.a, 'uleg.' + s); P(u.b, 'lleg.' + s); l.a.copy(u.b); P(l.b, 'foot.' + s); l.b.addScaledVector(t1.copy(l.b).sub(l.a).normalize(), .05 * S); k0++; } P(T.a, 'hips'); P(T.b, 'chest'); T.b.lerp(P(t1, 'head'), .55);
    // 1. every strand on its own: carried by its root, pulled by weight and air, springing back to the cut
    for (const c of this.chains) {
      const n = c.bones.length, [stiff, air, inner, wk, grav] = CLOTH[c.kind] ?? CLOTH.hair, pq = c.bones[0].parent!.getWorldQuaternion(q2); t1.setFromMatrixPosition(c.bones[0].matrixWorld);
      if (!c.init || t1.distanceToSquared(c.p[0]) > 4) { c.p[0].copy(t1); c.a0.copy(t1); for (let i = 0; i < n; i++) c.p[i + 1].copy(c.p[i]).addScaledVector(t2.copy(c.rest[i]).applyQuaternion(pq), c.len[i] * S); for (const v of c.v) v.set(0, 0, 0); c.init = true; c.ok = false; }
      const av = t5.copy(t1).sub(c.a0).multiplyScalar(1 / dt); if (av.lengthSq() > 144) av.setLength(12); c.rv.copy(av); c.a0.copy(t1); c.p[0].copy(t1); q3.copy(pq); const ea = Math.exp(-air * dt), ei = 1 - Math.exp(-inner * dt), g = Math.sin(tt * 1.7 + t1.x * .9 + t1.z * .7) * .5 + .6 + .25 * Math.sin(tt * 4.3 + t1.x * 2);
      for (let i = 0; i < n; i++) {
        const a = c.p[i], p = c.p[i + 1], v = c.v[i + 1], L = c.len[i] * S; t2.copy(c.rest[i]).applyQuaternion(q3); v.x += this.wind.x * wk * g * dt; v.z += this.wind.z * wk * g * dt; v.y -= grav * dt; v.multiplyScalar(ea); v.lerp(av, ei); t3.copy(a).addScaledVector(t2, L).sub(p); v.addScaledVector(t3, stiff * dt); p.addScaledVector(v, dt);
        t3.copy(p).sub(a).normalize(); q1.setFromUnitVectors(t2, t3); q3.premultiply(q1);
      }
    }
    // 2. sewn together: neighbours cannot cross, bunch or drift apart
    for (let it = 0; it < 2; it++) for (const c of this.chains) if (c.next) for (let i = 1; i < c.p.length; i++) { const a = c.p[i], b = c.next.p[i], d = t1.copy(b).sub(a).length() || 1e-4, g = c.gap[i] * S, e = d > g * 1.12 ? d - g * 1.12 : d < g * .55 ? d - g * .55 : 0; if (e) { t1.multiplyScalar(e / d * .5); a.add(t1); b.sub(t1); } }
    // 3. off the body, back to length, never past what the cut allows; the bones follow
    for (const c of this.chains) {
      const wrap = c.kind === 'skirt' || c.kind === 'cape', ow = t7.copy(c.out).applyQuaternion(this.root.quaternion);
      const n = c.bones.length, K = CLOTH[c.kind] ?? CLOTH.hair, par = q3.copy(c.bones[0].parent!.getWorldQuaternion(q2)), leg = c.kind !== 'hair' && c.kind !== 'sleeve', tr = Math.min(T.r * (c.kind === 'skirt' ? .8 : 1.05), c.tr * .97) * S;
      for (let i = 0; i < n; i++) {
        const a = c.p[i], p = c.p[i + 1], v = c.v[i + 1], L = c.len[i] * S; t4.copy(c.o?.[i] ?? p); t2.copy(c.rest[i]).applyQuaternion(par);
        if (leg) for (const u of C) { const ur = (c.kind === 'cape' ? u.r + .03 : u.r) * S; if (wrap) pushSide(p, u.a, u.b, ur, ow); else pushOut(p, u.a, u.b, ur); t5.copy(a).lerp(p, .5); t6v.copy(t5); if (wrap) pushSide(t5, u.a, u.b, ur, ow); else pushOut(t5, u.a, u.b, ur); p.addScaledVector(t5.sub(t6v), 1.6); } pushOut(p, T.a, T.b, tr); if (c.dep.length && c.dep[i] > -1) { const k = clamp01((p.y - T.a.y) / Math.max(T.b.y - T.a.y, .05)), e = c.dep[i] * S - ((p.x - T.a.x - (T.b.x - T.a.x) * k) * ow.x + (p.z - T.a.z - (T.b.z - T.a.z) * k) * ow.z); if (e > 0) p.addScaledVector(ow, e); } if (p.y < lo) p.y = lo;
        t3.copy(p).sub(a).normalize(); const m = i ? K[6] : K[5], d = t3.dot(t2); if (d < m) { t1.copy(t3).addScaledVector(t2, -d); const q = t1.length(); if (q > 1e-4) t3.copy(t2).multiplyScalar(m).addScaledVector(t1, Math.sqrt(1 - m * m) / q); else t3.copy(t2); }
        p.copy(a).addScaledVector(t3, L); (c.o ??= c.bones.map(() => p.clone())); if (c.ok) { v.copy(p).sub(t4).multiplyScalar(1 / dt); v.sub(c.rv); if (v.lengthSq() > 12) v.setLength(3.46); v.add(c.rv); } c.o[i].copy(p); // being pushed aside is not being thrown
        q1.setFromUnitVectors(t2, t3); t6.copy(q1).multiply(par); c.bones[i].quaternion.copy(q4.copy(par).invert().multiply(t6)); par.copy(t6);
      } c.ok = true;
    }
    this.bones[0].updateMatrixWorld(true);
  }
}
/** measured on the figure itself: the plate on a knight's thigh needs more room under the surcoat than a scholar's hose */
function girth(d: CharDef): [number, number] {
  const at = (n: string) => d.bones.findIndex(b => b.name === n), out: number[][] = [[], []], T = [[at('uleg.L'), at('lleg.L')], [at('lleg.L'), at('foot.L')]];
  for (const m of d.meshes) { const P = m.geometry.attributes.position, I = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight; for (let i = 0; i < P.count; i++) for (let k = 0; k < 2; k++) if (I.getX(i) === T[k][0] && W.getX(i) > .6) { const a = d.bones[T[k][0]].pos, b = d.bones[T[k][1]].pos; out[k].push(segD(t1.fromBufferAttribute(P, i), a, b)); } }
  return out.map((o, k) => { o.sort((x, y) => x - y); const lo = k ? .085 : .105; return Math.min(Math.max((o[Math.floor(o.length * .96)] ?? 0) + .012, lo), k ? .15 : .19); }) as [number, number];
}
/** per garment: spring back to the cut, air drag, inner damping, wind catch, weight, how far the first and the later links may turn (cosine) */
const CLOTH: Record<string, number[]> = { skirt: [55, 1.1, 5.5, .22, 9.5, .34, .70], cape: [7, 1.5, 2.6, .8, 9.8, .30, .72], mantle: [40, 1.0, 6, .25, 9.8, .80, .84], hair: [18, 1.5, 3.4, .35, 9, .40, .70], dangle: [6, .7, 1.4, .25, 9.8, .1, .3], sleeve: [16, 1.1, 3.4, .4, 9.8, .45, .65], veil: [34, 1.5, 6.5, .12, 9.5, .42, .86] };
const q5 = Q(), t5 = V(), t6v = V(), t6 = Q(), t7 = V(), clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
/** the same, for cloth that hangs on one side of the limb: whatever the leg has swung through comes back on the outside */
function pushSide(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number, o: THREE.Vector3) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, t = clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1)); const x = p.x - a.x - dx * t, y = p.y - a.y - dy * t, z = p.z - a.z - dz * t, s = x * o.x + z * o.z, px = x - o.x * s, pz = z - o.z * s, side = px * px + y * y + pz * pz; if (side >= r * r) return; const want = Math.sqrt(r * r - side); if (s >= want || s < -r * 2.4) return; p.x += o.x * (want - s); p.z += o.z * (want - s); }
const q4 = Q(), e1 = new THREE.Euler(); let tt = 0; const A_t = (_: number) => tt; export const tickCharClock = (dt: number) => { tt += dt; };
function segD(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) { const d = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(d, t)); }
function pushOut(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const t = Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0), 1); const x = p.x - a.x - dx * t, y = p.y - a.y - dy * t, z = p.z - a.z - dz * t, d = Math.sqrt(x * x + y * y + z * z); if (d < r && d > 1e-5) { const k = (r - d) / d; p.x += x * k; p.y += y * k; p.z += z * k; } }
const HAIR: Record<string, string> = { ilse: '#5a2a1e', teo: '#1d1816', oriel: '#cfc7bd', vane: '#8b8681', maro: '#4a3a30', hesta: '#8a3820', corvin: '#8a8276', osk: '#b0aaa2', warder: '#3a2a20', folkf: '#50351f', folkm: '#38291d' }, IRIS: Record<string, string> = { ilse: '#7a9a8a', teo: '#6b3c18', oriel: '#4a3320', vane: '#8fb0c0', maro: '#4a2f1a', hesta: '#7a5a2a', ambrel: '#6a8a9a', corvin: '#7f9a86', osk: '#3a2416', warder: '#5a4a2a', folkf: '#4a5a3a', folkm: '#4a3a24' };

/** CPU-skin a character into a static mesh: used to carve the kingdom's statues from the same figures. */
export function bakeStatue(def: CharDef, lib: CharacterLibrary, clip: string, time: number, skip = /eye|lash|teeth|tongue/): THREE.BufferGeometry {
  const v = new CharacterView(def, lib, { idle: clip, walk: 'Walking_A', run: 'Running_A', }); v.anim.idleT = time / .55; v.fist = { L: .5, R: .8 }; v.fistCur = { L: .5, R: .8 }; v.wind.set(0, 0, 0); v.update(0); for (let i = 0; i < 30; i++) { v.anim.idleT = time / .55; v.update(.0166); }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], p = V(), nn = V(); let o = 0; const nm = new THREE.Matrix3();
  for (const m of v.meshes) {
    if (skip.test(def.meshes[v.meshes.indexOf(m)].mat)) continue; const g = m.geometry; g.index = def.meshes[v.meshes.indexOf(m)].lod[0]; const P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex as any, SW = g.attributes.skinWeight as any; const M = m.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[i]));
    for (let i = 0; i < P.count; i++) { let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (!w) continue; const mt = M[SI.getComponent(i, k)]; p.fromBufferAttribute(P, i).applyMatrix4(mt); nm.setFromMatrix4(mt); nn.fromBufferAttribute(N, i).applyMatrix3(nm); x += p.x * w; y += p.y * w; z += p.z * w; a += nn.x * w; b += nn.y * w; c += nn.z * w; } pos.push(x, y, z); nor.push(a, b, c); }
    const ix = g.index!; for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + o); o += P.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
