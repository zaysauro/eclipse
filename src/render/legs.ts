/**
 * Feet that belong to the ground. Runs after the animation has been sampled and before cloth.
 *  - direction: the stride is turned toward the travel direction, part in the pelvis and the rest at the feet
 *  - stride:    steps lengthen with speed, so cadence and ground speed always agree
 *  - contact:   a foot that is down keeps its spot in the world until it lifts; standing feet that end up in the wrong place take a real step
 *  - pelvis:    drops when a leg would have to stretch, and follows the feet when the body turns over them
 *  - limb:      closed-form two-bone solve that keeps the knee's own plane and eases into full extension
 * The ideas come from studying runevision's Locomotion System, ANIMA and OpenIK; the code is written for this skeleton.
 */
import * as THREE from 'three';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const a1 = V(), a2 = V(), d0 = V(), d1 = V(), pole = V(), kn = V(), tg = V(), r1 = Q(), r2 = Q(), qf = Q(), qi = Q();
const wrap = (a: number) => { while (a > Math.PI) a -= 6.2831853; while (a < -Math.PI) a += 6.2831853; return a; };
const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
class Foot {
  u!: THREE.Bone; l!: THREE.Bone; f!: THREE.Bone; t!: THREE.Bone; a = 0; b = 0; side = 1;
  down = false; bx = 0; bz = 0; yaw = 0; cx = 0; cz = 0; cy = 0; step = -1; sx = 0; sz = 0; sy = 0; dur = .25; gy = 0; pitch = 0; lift = 0;
  hip = V(); knee = V(); ank = V(); ball = V(); qu = Q(); ql = Q(); qfo = Q(); goal = V(); err = 0;
}
export interface LegInput { x: number; y: number; z: number; yaw: number; scale: number; /** 0 standing .. 1 travelling */ move: number; /** travel direction relative to the body */ theta: number; stretch: number; contact: Float32Array; weight: number; action: number; ground: ((x: number, z: number) => number) | null }
export class Legs {
  feet: Foot[] = []; drop = 0; hipYaw = 0; shift = 0; private lx = 0; private lz = 0; private fresh = true; steps = 0; onStep?: () => void;
  /** measured slide of the planted feet, metres per second: read by the tests */
  slide = 0;
  constructor(bone: Record<string, THREE.Bone>, private hips: THREE.Bone) {
    for (const s of ['L', 'R']) { const f = new Foot(); f.u = bone['uleg.' + s]; f.l = bone['lleg.' + s]; f.f = bone['foot.' + s]; f.t = bone['toes.' + s]; f.a = f.l.position.length(); f.b = f.f.position.length(); f.side = s === 'L' ? 1 : -1; this.feet.push(f); }
  }
  reset() { this.fresh = true; }
  private read(f: Foot) {
    const h = this.hips; f.hip.copy(f.u.position).applyQuaternion(h.quaternion).add(h.position); f.qu.copy(h.quaternion).multiply(f.u.quaternion); f.knee.copy(f.l.position).applyQuaternion(f.qu).add(f.hip);
    f.ql.copy(f.qu).multiply(f.l.quaternion); f.ank.copy(f.f.position).applyQuaternion(f.ql).add(f.knee); f.qfo.copy(f.ql).multiply(f.f.quaternion); f.ball.copy(f.t.position).applyQuaternion(f.qfo).add(f.ank);
  }
  solve(i: LegInput, dt: number) {
    const S = i.scale, F = this.feet, c = Math.cos(i.yaw), s = Math.sin(i.yaw), h = this.hips; if (Math.hypot(i.x - this.lx, i.z - this.lz) > 1.2) this.fresh = true; this.lx = i.x; this.lz = i.z;
    const k = i.move * i.weight, rest = i.theta * .42 * k, cr = Math.cos(rest), sr = Math.sin(rest), dx = Math.sin(i.theta), dz = Math.cos(i.theta), stand = i.move < .25 && i.action < .35; let slide = 0, planted = 0;
    // where the animation wants each foot, then where the world lets it be
    for (let n = 0; n < 2; n++) {
      const f = F[n]; this.read(f); let x = f.ank.x * cr + f.ank.z * sr, z = -f.ank.x * sr + f.ank.z * cr; const al = (x * dx + z * dz) * (i.stretch - 1) * k; x += dx * al; z += dz * al; f.goal.set(x, f.ank.y, z);
      const bx0 = f.ball.x - f.ank.x, bz0 = f.ball.z - f.ank.z, ry = rest + f.cy, cb = Math.cos(ry), sb = Math.sin(ry); // the ball of the foot is the pivot
      const bx = x + bx0 * cb + bz0 * sb, bz = z - bx0 * sb + bz0 * cb, wx = i.x + (bx * c + bz * s) * S, wz = i.z + (-bx * s + bz * c) * S, con = stand ? 1 : i.contact[n];
      if (this.fresh) { f.down = false; f.cx = f.cz = f.cy = 0; f.step = -1; f.gy = i.ground ? i.ground(wx, wz) - i.y : 0; }
      if (f.step >= 0) { // a corrective step in progress
        f.step += dt / f.dur; const t = Math.min(f.step, 1), e = 1 - t * t * (3 - 2 * t); f.cx = f.sx * e; f.cz = f.sz * e; f.cy = f.sy * e; f.lift = Math.sin(Math.PI * Math.pow(t, .8)) * (.035 + .16 * Math.min(.5, Math.hypot(f.sx, f.sz) + Math.abs(f.sy) * .12)); if (t >= 1 || (i.move > .97 && con < .3)) { f.step = -1; f.lift = 0; f.down = false; if (stand) { this.steps++; this.onStep?.(); } }
      } else if (con > .5 && dt > 0) {
        if (!f.down) { f.down = true; f.bx = wx + f.cx; f.bz = wz + f.cz; f.yaw = i.yaw + rest + f.cy; }
        const ox = f.cx, oz = f.cz; f.cx = f.bx - wx; f.cz = f.bz - wz; f.cy = clamp(wrap(f.yaw - i.yaw - rest), -.9, .9); const m = Math.hypot(f.cx, f.cz), lim = (stand ? .62 : i.action > .35 ? .30 : .30) * S; if (m > lim && !stand) { f.cx = ox; f.cz = oz; f.step = 0; f.sx = ox; f.sz = oz; f.sy = f.cy; f.dur = .17; f.down = false; } // out of reach: the foot is picked up, never dragged
        else if (m > lim) { const q = lim / m; f.cx *= q; f.cz *= q; f.bx = wx + f.cx; f.bz = wz + f.cz; slide += Math.hypot(f.cx - ox, f.cz - oz); } planted++;
        if (f.down && !stand && i.move > .5) { const q = Math.exp(-dt * .4); f.bx = wx + f.cx * q; f.bz = wz + f.cz * q; }
      } else { f.down = false; const q = Math.exp(-dt * 11); f.cx *= q; f.cz *= q; f.cy *= q; }
      f.err = Math.hypot(f.cx, f.cz) / S + Math.abs(f.cy) * .22;
      let gy = 0, pt = 0; if (i.ground) { const px = wx + f.cx, pz = wz + f.cz; gy = clamp(i.ground(px, pz) - i.y, -.45, .45); const yw = i.yaw + rest + f.cy, fx = Math.sin(yw) * .13 * S, fz = Math.cos(yw) * .13 * S; pt = clamp(Math.atan2(i.ground(px + fx, pz + fz) - i.ground(px - fx, pz - fz), .26 * S), -.55, .55) * (con > .5 ? 1 : .35); }
      const gk = dt > 0 && !this.fresh ? 1 - Math.exp(-dt * 16) : 1; f.gy += (gy - f.gy) * gk; f.pitch += (pt - f.pitch) * gk;
    }
    if (stand && dt > 0 && F[0].step < 0 && F[1].step < 0) { const f = F[0].err > F[1].err ? F[0] : F[1]; if (f.err > .085) { f.step = 0; f.sx = f.cx; f.sz = f.cz; f.sy = f.cy; f.dur = clamp(.34 - f.err * .35, .17, .32); f.down = false; } }
    this.slide = planted ? slide / Math.max(dt, .001) : 0;
    // the pelvis turns with the feet, not with the head, and settles over the leg that carries it
    const st = F[0].step >= 0 ? -1 : F[1].step >= 0 ? 1 : 0, sk = 1 - Math.exp(-dt * 9), hy = (F[0].cy + F[1].cy) * .32 * i.weight * (stand ? 1 : .5); this.hipYaw += (hy - this.hipYaw) * (dt > 0 ? 1 - Math.exp(-dt * 14) : 1); this.shift += ((st ? -st * -.028 : 0) - this.shift) * sk; h.position.x += this.shift * i.weight;
    // bring goals into the body's space and see how far the hips must come down
    let need = 0;
    for (const f of F) {
      const w = i.weight, lx = (f.cx * c - f.cz * s) / S, lz = (f.cx * s + f.cz * c) / S;
      f.goal.x += lx; f.goal.z += lz; f.goal.y += f.gy / S + f.lift + Math.abs(f.pitch) * .03; f.goal.lerpVectors(f.ank, f.goal, w);
      f.hip.copy(f.u.position).applyQuaternion(h.quaternion).add(h.position); const R = (f.a + f.b) * .985, hx = f.goal.x - f.hip.x, hz = f.goal.z - f.hip.z, hd = Math.min(Math.hypot(hx, hz), R * .86), vy = f.hip.y - f.goal.y, mx = Math.sqrt(R * R - hd * hd); if (vy > mx) need = Math.max(need, vy - mx);
    }
    need = Math.min(need, .34); this.drop += (need - this.drop) * (dt > 0 && !this.fresh ? 1 - Math.exp(-dt * (need > this.drop ? 24 : 9)) : 1); h.position.y -= this.drop * i.weight; this.fresh = false;
    for (const f of F) this.limb(f, rest * i.weight, i.weight);
  }
  private limb(f: Foot, rest: number, w: number) {
    const h = this.hips; f.hip.copy(f.u.position).applyQuaternion(h.quaternion).add(h.position); f.qu.copy(h.quaternion).multiply(f.u.quaternion); f.knee.copy(f.l.position).applyQuaternion(f.qu).add(f.hip); f.ql.copy(f.qu).multiply(f.l.quaternion); f.ank.copy(f.f.position).applyQuaternion(f.ql).add(f.knee);
    tg.copy(f.goal).sub(f.hip); const a = f.a, b = f.b, L = a + b; let D = tg.length(); const s0 = L * .955, s1 = L * .9985; if (D > s0) D = s0 + (s1 - s0) * (1 - Math.exp(-(D - s0) / (s1 - s0))); D = Math.max(D, Math.abs(a - b) + .05); d1.copy(tg).normalize();
    d0.copy(f.ank).sub(f.hip).normalize(); a1.copy(f.knee).sub(f.hip); pole.copy(a1).addScaledVector(d0, -a1.dot(d0)); // the bend the animation already has, steadied by the way the foot points
    a2.set(0, 0, 1).applyQuaternion(f.qfo); a2.y = 0; a2.normalize(); pole.addScaledVector(a2, .035 + Math.max(0, .06 - pole.length()) * 2); qi.setFromAxisAngle(UP, rest * .8); pole.applyQuaternion(qi); pole.addScaledVector(d1, -pole.dot(d1)).normalize();
    const x = (a * a - b * b + D * D) / (2 * D), y = Math.sqrt(Math.max(a * a - x * x, 0)); kn.copy(f.hip).addScaledVector(d1, x).addScaledVector(pole, y);
    a2.copy(kn).sub(f.hip).normalize(); a1.normalize(); r1.setFromUnitVectors(a1, a2); f.qu.premultiply(r1); f.u.quaternion.copy(qi.copy(h.quaternion).invert().multiply(f.qu));
    d0.copy(f.ank).sub(f.knee).applyQuaternion(r1).normalize(); a2.copy(f.hip).addScaledVector(d1, D).sub(kn).normalize(); r2.setFromUnitVectors(d0, a2); f.ql.premultiply(r1).premultiply(r2); f.l.quaternion.copy(qi.copy(f.qu).invert().multiply(f.ql));
    // the sole keeps the bearing it had, plus the turn of the stride and the lie of the ground
    qf.setFromAxisAngle(UP, rest + f.cy * w); f.qfo.premultiply(qf); if (Math.abs(f.pitch) > .003) { a1.set(1, 0, 0).applyQuaternion(f.qfo); a1.y = 0; a1.normalize(); f.qfo.premultiply(qf.setFromAxisAngle(a1, -f.pitch * w)); } f.f.quaternion.copy(qi.copy(f.ql).invert().multiply(f.qfo));
  }
}
