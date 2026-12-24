import * as THREE from 'three';
import type { AnimSet, CharDef, CharacterLibrary, ClipDef } from './assets';
import { surface } from './materials';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), q3 = Q();
export const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

class Pose {
  q: Float32Array; h = new Float32Array(3);
  constructor(public n: number) { this.q = new Float32Array(n * 4); }
  sample(c: ClipDef, time: number, loop: boolean, fps: number) {
    let f = time * fps; const last = c.n - 1; if (last <= 0) f = 0; else if (loop) { f %= last; if (f < 0) f += last; } else f = Math.min(Math.max(f, 0), last);
    const i = Math.min(Math.floor(f), Math.max(last - 1, 0)), j = Math.min(i + 1, last), a = f - i, n = this.n, q = this.q, s = c.q;
    for (let b = 0; b < n; b++) {
      const o = b * 4, A = (i * n + b) * 4, B = (j * n + b) * 4; let l = 0;
      for (let k = 0; k < 4; k++) { const v = s[A + k] * (1 - a) + s[B + k] * a; q[o + k] = v; l += v * v; }
      l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) q[o + k] *= l;
    }
    for (let k = 0; k < 3; k++) this.h[k] = c.h[i * 3 + k] * (1 - a) + c.h[j * 3 + k] * a;
  }
  blend(o: Pose, w: number, mask?: Float32Array) {
    if (w <= 0) return; const q = this.q, p = o.q;
    for (let b = 0; b < this.n; b++) {
      const ww = mask ? w * mask[b] : w; if (ww <= 0) continue; const i = b * 4; const s = q[i] * p[i] + q[i + 1] * p[i + 1] + q[i + 2] * p[i + 2] + q[i + 3] * p[i + 3] < 0 ? -1 : 1; let l = 0;
      for (let k = 0; k < 4; k++) { const v = q[i + k] * (1 - ww) + p[i + k] * ww * s; q[i + k] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) q[i + k] *= l;
    }
    const hw = mask ? w * mask[0] : w; for (let k = 0; k < 3; k++) this.h[k] = this.h[k] * (1 - hw) + o.h[k] * hw;
  }
  copy(o: Pose) { this.q.set(o.q); this.h.set(o.h); }
}
export interface ActionOpts { speed?: number; fadeIn?: number; fadeOut?: number; loop?: boolean; from?: number; to?: number; upper?: boolean; hold?: boolean }
interface Action { clip: ClipDef; t: number; w: number; o: Required<ActionOpts>; ending: boolean }
export interface LocoStyle { idle: string; walk: string; run: string; walkRef: number; runRef: number; combatIdle?: string; stance?: Stance }
/** how a body holds itself when nothing is asked of it: added over the shared clips, faded out by movement and by action */
export interface Stance { rest: [string, number, number, number][]; fight: [string, number, number, number][]; sway: number; pace: number }

export class Animator {
  pose: Pose; tmp: Pose; prev: Pose; actions: Action[] = []; phase = 0; idleT = Math.random() * 3; speed = 0; moveX = 0; moveZ = 1; combat = 0; combatW = 0;
  upper: Float32Array; hitT = 0; hitDir = 0; breath = Math.random() * 6; stepSide = 0; onStep?: () => void;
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
  stop(fade = .18) { for (const a of this.actions) { a.ending = true; a.o.fadeOut = fade; } }
  get busy() { return this.actions.some(a => !a.ending && !a.o.loop); }
  current() { return this.actions.length ? this.actions[this.actions.length - 1] : null; }
  update(dt: number) {
    const C = this.set.clips, st = this.style, sp = this.speed, fps = this.set.fps, T = this.tmp; this.idleT += dt; this.combatW = damp(this.combatW, this.combat, 7, dt);
    this.pose.sample(C[st.idle], this.idleT * .55, true, fps);
    if (st.combatIdle && this.combatW > .01) { T.sample(C[st.combatIdle], this.idleT * .8, true, fps); this.pose.blend(T, this.combatW); }
    if (sp > .05) {
      const wr = Math.min(Math.max((sp - st.walkRef * 1.05) / (st.runRef * .72 - st.walkRef), 0), 1), ref = st.walkRef + (st.runRef - st.walkRef) * wr; const w = Math.min(sp / (st.walkRef * .55), 1);
      const wc = C[st.walk], rc = C[st.run], dur = wc.t * (1 - wr) + rc.t * wr; const old = this.phase; this.phase = (this.phase + dt * Math.min(Math.max(sp / ref, .55), 1.7) / dur) % 1;
      const s = this.phase < .5 ? 0 : 1; if (s !== this.stepSide) { this.stepSide = s; if (sp > .8) this.onStep?.(); }
      const back = this.moveZ < -.45, side = Math.abs(this.moveX) > .75; const m = new2(this); let run = rc;
      if (side) run = C[this.moveX > 0 ? 'Running_Strafe_Left' : 'Running_Strafe_Right'];
      m.sample(back ? C.Walking_Backwards : wc, this.phase * (back ? C.Walking_Backwards.t : wc.t), true, fps); T.sample(run, this.phase * run.t, true, fps); m.blend(T, back ? 0 : side ? Math.max(wr, .6) : wr); this.pose.blend(m, w);
    }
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

interface Chain { bones: THREE.Bone[]; rest: THREE.Vector3[]; len: number[]; p: THREE.Vector3[]; v: THREE.Vector3[]; kind: string; init: boolean; tr: number }
export type Expr = Partial<Record<'blink' | 'wide' | 'browDown' | 'browUp' | 'smile' | 'open' | 'sad' | 'purse', number>>;
export const EXPR: Record<string, Expr> = { neutral: {}, warm: { smile: .55, browUp: .15 }, smirk: { smile: .4, browDown: .15 }, stern: { browDown: .7, purse: .1 }, sad: { sad: .6, browUp: .8 }, shock: { wide: .9, open: .35, browUp: .5 }, pain: { browDown: .9, blink: .45, open: .4, sad: .3 }, tender: { browUp: .55, smile: .3 }, grim: { browDown: .45, sad: .45 } };

export class CharacterView {
  root = new THREE.Group(); inner = new THREE.Group(); bones: THREE.Bone[] = []; bone: Record<string, THREE.Bone> = {}; anim: Animator; mats: THREE.MeshStandardMaterial[] = []; meshes: THREE.SkinnedMesh[] = [];
  rest: THREE.Vector3[]; chains: Chain[] = []; morphMesh: THREE.SkinnedMesh[] = []; expr: Expr = {}; face: Record<string, number> = {}; talking = 0; blinkT = 2; lookAt: THREE.Vector3 | null = null; lookW = 0; lookQ = Q();
  lean = new THREE.Vector2(); grip: Record<'L' | 'R', THREE.Group>; fist = { L: .35, R: .35 }; fistCur = { L: .35, R: .35 }; clothOn = true; lod = 0; lodShadow = 1; armIn = .4; legDamp = 0; still = 0; private legIdx: number[] = []; flash = 0; map: number[]; hipScale: number; wind = new THREE.Vector3(.8, 0, .4); private animIdx: THREE.Bone[]; eyeQ = new THREE.Vector2(); eyeT = 0;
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
    this.inner.scale.setScalar(scale); this.root.add(this.inner); this.anim = new Animator(lib.anim, style); this.hipScale = bs[0].pos.y / lib.anim.hip; this.animIdx = lib.anim.bones.map(n => this.bone[n]); this.map = []; lib.anim.bones.forEach((b, i) => { if (/^(uleg|lleg)/.test(b)) this.legIdx.push(i); });
    for (const c of def.chains) {
      const B = c.bones.map(n => this.bone[n]), pts = c.bones.map(n => def.bones.find(b => b.name === n)!.pos.clone()); pts.push(new THREE.Vector3(...c.tip)); const rest: THREE.Vector3[] = [], len: number[] = [];
      for (let i = 0; i < B.length; i++) { const d = pts[i + 1].clone().sub(pts[i]); len.push(d.length()); rest.push(d.normalize()); }
      this.chains.push({ bones: B, rest, len, p: pts.map(() => V()), v: pts.map(() => V()), kind: c.kind, init: false, tr: 9 }); const A = def.bones.find(b => b.name === 'hips')!.pos, D = def.bones.find(b => b.name === 'chest')!.pos.clone().lerp(def.bones.find(b => b.name === 'head')!.pos, .55), q = this.chains[this.chains.length - 1]; for (const p of pts.slice(1)) q.tr = Math.min(q.tr, segD(p, A, D)); // how close this garment was cut to the torso
    }
    const cons = lib.anim.cons; this.grip = {} as any;
    for (const s of ['L', 'R'] as const) { const g = new THREE.Group(), h = def.bones.find(b => b.name === 'hand.' + s)!.pos, f = def.bones.find(b => b.name === 'f1.' + s)!.pos; g.position.copy(f).sub(h).multiplyScalar(.86).addScaledVector(t1.fromArray(cons['palm.' + s]), .032); g.quaternion.fromArray(cons['grip.' + s]); this.bone['hand.' + s].add(g); this.grip[s] = g; (this as any)['curl' + s] = new THREE.Vector3().fromArray(cons['curl.' + s]); }
  }
  setExpr(e: string) { this.expr = EXPR[e] ?? {}; }
  resetCloth() { for (const c of this.chains) c.init = false; }
  dissolve(x: number) { for (const m of this.mats) m.userData.u.uDissolve.value = x; }
  update(dt: number) {
    const A = this.anim; A.update(dt); const P = A.pose, n = P.n; A.breath += dt;
    for (let i = 0; i < n; i++) this.animIdx[i].quaternion.set(P.q[i * 4], P.q[i * 4 + 1], P.q[i * 4 + 2], P.q[i * 4 + 3]);
    if (this.legDamp > 0 && A.speed > .05) for (const i of this.legIdx) this.animIdx[i].quaternion.slerp(q1.identity(), this.legDamp); // long robes shorten the stride
    const hs = this.hipScale, hp = this.rest[0]; this.bones[0].position.set(hp.x + P.h[0] * hs, hp.y + P.h[1] * hs, hp.z + P.h[2] * hs);
    // procedural layers: breathing, lean into acceleration, head tracking
    const br = Math.sin(A.breath * 1.7) * .012, c = this.bone.chest; c.quaternion.multiply(q1.setFromAxisAngle(t1.set(1, 0, 0), -br)); this.bone['clav.L'].quaternion.multiply(q1.setFromAxisAngle(t1.set(0, 0, 1), br)); this.bone['clav.R'].quaternion.multiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -br));
    let aw = 0; for (const a of A.actions) aw = Math.max(aw, a.w); const arm = this.armIn * (1 - aw); // the source rig carries its arms wide; settle them to the body outside of attacks
    this.bone['uarm.L'].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -arm)); this.bone['uarm.R'].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), arm));
    const st = A.style.stance; if (st) { this.still = damp(this.still, A.speed < .3 && aw < .5 ? 1 : 0, 5, dt); const kf = A.combatW, w = this.still * (1 - aw), sw = Math.sin(A.breath * st.pace) * .6 + Math.sin(A.breath * st.pace * .37 + 1.3) * .4;
      for (const [b, x, y, z] of st.rest) this.bone[b].quaternion.premultiply(q1.setFromEuler(e1.set(x * w * (1 - kf), y * w * (1 - kf), z * w * (1 - kf)))); for (const [b, x, y, z] of st.fight) this.bone[b].quaternion.premultiply(q1.setFromEuler(e1.set(x * w * kf, y * w * kf, z * w * kf)));
      const s0 = sw * st.sway * w; this.bones[0].position.x += s0 * .35; this.bones[0].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), s0 * .5)); this.bone.spine.quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -s0 * .9)); this.bone.head.quaternion.premultiply(q1.setFromEuler(e1.set(Math.sin(A.breath * st.pace * .61) * st.sway * .5 * w, Math.sin(A.breath * st.pace * .23) * st.sway * 2.4 * w, s0 * .4))); for (const s of ['L', 'R']) this.bone['uleg.' + s].quaternion.premultiply(q1.setFromAxisAngle(t1.set(0, 0, 1), -s0 * .9)); }
    this.bone.spine.quaternion.premultiply(q1.setFromEuler(e1.set(this.lean.x, 0, this.lean.y)));
    if (A.hitT > 0) { A.hitT = Math.max(0, A.hitT - dt * 4.5); const k = Math.sin(A.hitT * Math.PI) * .32; c.quaternion.premultiply(q1.setFromEuler(e1.set(-k * Math.cos(A.hitDir), k * .6 * Math.sin(A.hitDir), 0))); }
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
  private updateCloth(dt: number) {
    const S = this.scale; const caps: [THREE.Vector3, THREE.Vector3, number][] = [];
    for (const s of ['L', 'R']) { const a = V().setFromMatrixPosition(this.bone['uleg.' + s].matrixWorld), b = V().setFromMatrixPosition(this.bone['lleg.' + s].matrixWorld), f = V().setFromMatrixPosition(this.bone['foot.' + s].matrixWorld); caps.push([a, b, .14 * S], [b, f, .125 * S]); }
    const hd = V().setFromMatrixPosition(this.bone.head.matrixWorld), ck = V().setFromMatrixPosition(this.bone.chest.matrixWorld), hp = V().setFromMatrixPosition(this.bone.hips.matrixWorld); const torso: [THREE.Vector3, THREE.Vector3, number] = [hp, V().copy(ck).lerp(hd, .55), .165 * S];
    for (const c of this.chains) {
      const n = c.bones.length; let pq = c.bones[0].parent!.getWorldQuaternion(q2); t1.setFromMatrixPosition(c.bones[0].matrixWorld);
      if (!c.init || t1.distanceToSquared(c.p[0]) > 4) { c.p[0].copy(t1); let k = pq.clone(); for (let i = 0; i < n; i++) { c.p[i + 1].copy(c.p[i]).addScaledVector(t2.copy(c.rest[i]).applyQuaternion(k), c.len[i] * S); } for (const v of c.v) v.set(0, 0, 0); c.init = true; }
      c.p[0].copy(t1); const [stiff, drag, wk, grav] = CLOTH[c.kind] ?? CLOTH.hair; const par = q3.copy(pq);
      for (let i = 0; i < n; i++) {
        const a = c.p[i], p = c.p[i + 1], v = c.v[i + 1], old = t4.copy(p), L = c.len[i] * S; t2.copy(c.rest[i]).applyQuaternion(par); // rest direction carried by the parent
        t3.copy(a).addScaledVector(t2, L).sub(p); v.addScaledVector(t3, stiff * dt); v.y -= grav * dt; const g = Math.sin(tt * 1.9 + a.x * 1.7 + a.z * 1.3) * .5 + .7; v.x += this.wind.x * wk * g * dt; v.z += this.wind.z * wk * g * dt; v.multiplyScalar(Math.exp(-drag * dt)); p.addScaledVector(v, dt);
        if (c.kind !== 'hair' && c.kind !== 'sleeve') for (const [x, y, r] of caps) pushOut(p, x, y, r); pushOut(p, torso[0], torso[1], Math.min(torso[2] * (c.kind === 'skirt' ? .8 : 1.05), c.tr * .97 * S)); if (p.y < this.root.position.y + .03) p.y = this.root.position.y + .03;
        t3.copy(p).sub(a); const d = t3.length() || 1; p.copy(a).addScaledVector(t3, L / d); v.copy(p).sub(old).multiplyScalar(1 / dt); if (v.lengthSq() > 144) v.setLength(12);
        t3.copy(p).sub(a).normalize(); if (c.kind === 'skirt') { const dt_ = t3.dot(t2); if (dt_ < .55) { t3.lerp(t2, Math.min(1, (.55 - dt_) * 1.1 + .1)).normalize(); p.copy(a).addScaledVector(t3, L); v.multiplyScalar(.5); } } q1.setFromUnitVectors(t2, t3); const wq = q1.multiply(par); c.bones[i].quaternion.copy(q4.copy(par).invert().multiply(wq)); par.copy(wq);
      }
    }
    this.bones[0].updateMatrixWorld(true);
  }
}
/** per garment: spring back to the cut, air drag, wind catch, weight */
const CLOTH: Record<string, number[]> = { skirt: [84, 3.6, .38, 8.5], cape: [9, 2.6, 2.2, 7.5], hair: [16, 3.4, .7, 7.5], dangle: [5, 1.5, .5, 9.8], sleeve: [7, 2.4, .8, 9], veil: [2.5, 3.0, 2.6, 5] };
const q4 = Q(), e1 = new THREE.Euler(); let tt = 0; const A_t = (_: number) => tt; export const tickCharClock = (dt: number) => { tt += dt; };
function segD(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) { const d = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(d, t)); }
function pushOut(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const t = Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0), 1); const x = p.x - a.x - dx * t, y = p.y - a.y - dy * t, z = p.z - a.z - dz * t, d = Math.sqrt(x * x + y * y + z * z); if (d < r && d > 1e-5) { const k = (r - d) / d; p.x += x * k; p.y += y * k; p.z += z * k; } }
const HAIR: Record<string, string> = { ilse: '#5a2a1e', teo: '#1d1816', oriel: '#cfc7bd', vane: '#8b8681', maro: '#4a3a30', hesta: '#8a3820', corvin: '#8a8276', osk: '#b0aaa2', warder: '#3a2a20', folkf: '#50351f', folkm: '#38291d' }, IRIS: Record<string, string> = { ilse: '#7a9a8a', teo: '#6b3c18', oriel: '#4a3320', vane: '#8fb0c0', maro: '#4a2f1a', hesta: '#7a5a2a', ambrel: '#6a8a9a', corvin: '#7f9a86', osk: '#3a2416', warder: '#5a4a2a', folkf: '#4a5a3a', folkm: '#4a3a24' };

/** CPU-skin a character into a static mesh: used to carve the kingdom's statues from the same figures. */
export function bakeStatue(def: CharDef, lib: CharacterLibrary, clip: string, time: number, skip = /eye|lash|teeth|tongue/): THREE.BufferGeometry {
  const v = new CharacterView(def, lib, { idle: clip, walk: 'Walking_A', run: 'Running_A', walkRef: 1.6, runRef: 5 }); v.anim.idleT = time / .55; v.fist = { L: .5, R: .8 }; v.fistCur = { L: .5, R: .8 }; v.wind.set(0, 0, 0); v.update(0); for (let i = 0; i < 30; i++) { v.anim.idleT = time / .55; v.update(.0166); }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], p = V(), nn = V(); let o = 0; const nm = new THREE.Matrix3();
  for (const m of v.meshes) {
    if (skip.test(def.meshes[v.meshes.indexOf(m)].mat)) continue; const g = m.geometry; g.index = def.meshes[v.meshes.indexOf(m)].lod[0]; const P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex as any, SW = g.attributes.skinWeight as any; const M = m.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[i]));
    for (let i = 0; i < P.count; i++) { let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (!w) continue; const mt = M[SI.getComponent(i, k)]; p.fromBufferAttribute(P, i).applyMatrix4(mt); nm.setFromMatrix4(mt); nn.fromBufferAttribute(N, i).applyMatrix3(nm); x += p.x * w; y += p.y * w; z += p.z * w; a += nn.x * w; b += nn.y * w; c += nn.z * w; } pos.push(x, y, z); nor.push(a, b, c); }
    const ix = g.index!; for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + o); o += P.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
