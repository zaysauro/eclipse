/** Puzzle logic. No rendering, no timers hidden in views: everything here is deterministic and brute-force verified in tests. */
import { WALLS, type Wall } from '../world/layout';
/* ================= 1. Garden of Mirrors - route the light ================= */
export interface Mirror { x: number; z: number; o: number }  // o: 0..7, reflector normal at o*22.5deg
export const LIGHT = { src: { x: -112, z: -18, dx: 1, dz: 0 }, target: { x: -64, z: 6, r: 1.1 }, y: 1.6 };
export const MIRROR_START: Mirror[] = [{ x: -100, z: -18, o: 2 }, { x: -100, z: 6, o: 3 }, { x: -88, z: 18, o: 1 }, { x: -76, z: 6, o: 6 }, { x: -76, z: -18, o: 5 }];
export interface Beam { pts: [number, number][]; hit: boolean; used: number[] }
function rayWall(px: number, pz: number, dx: number, dz: number, w: Wall) { const c = Math.cos(w.a), s = Math.sin(w.a), ox = px - w.x, oz = pz - w.z, lx = ox * c - oz * s, lz = ox * s + oz * c, vx = dx * c - dz * s, vz = dx * s + dz * c; let t0 = 0, t1 = 1e9; for (const [o, v, h] of [[lx, vx, w.len / 2], [lz, vz, w.t / 2]]) { if (Math.abs(v) < 1e-9) { if (Math.abs(o) > h) return 1e9; } else { let a = (-h - o) / v, b = (h - o) / v; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); } } return t0 <= t1 && t1 > 0 ? t0 : 1e9; }
const rayCir = (px: number, pz: number, dx: number, dz: number, x: number, z: number, r: number) => { const ox = x - px, oz = z - pz, t = ox * dx + oz * dz; if (t <= .01) return 1e9; const d = Math.hypot(ox - dx * t, oz - dz * t); return d < r ? t - Math.sqrt(r * r - d * d) * .0 : 1e9; };
export function traceBeam(ms: Mirror[]): Beam {
  let { x, z, dx, dz } = LIGHT.src; const pts: [number, number][] = [[x, z]], used: number[] = []; let last = -1;
  for (let b = 0; b < 8; b++) {
    let t = 60, hit = -1, goal = false; for (const w of WALLS) t = Math.min(t, rayWall(x, z, dx, dz, w)); t = Math.min(t, rayCir(x, z, dx, dz, -86, 0, 1.3));
    ms.forEach((m, i) => { if (i === last) return; const k = rayCir(x, z, dx, dz, m.x, m.z, .55); if (k < t) { t = k; hit = i; goal = false; } }); const g = rayCir(x, z, dx, dz, LIGHT.target.x, LIGHT.target.z, LIGHT.target.r); if (g < t) { t = g; goal = true; hit = -1; }
    if (goal) { pts.push([LIGHT.target.x, LIGHT.target.z]); return { pts, hit: true, used }; } if (hit < 0) { pts.push([x + dx * t, z + dz * t]); break; }
    const m = ms[hit]; x = m.x; z = m.z; pts.push([x, z]); used.push(hit); const a = m.o * Math.PI / 8, nx = Math.cos(a), nz = Math.sin(a), d = dx * nx + dz * nz; if (Math.abs(d) < .05) break; dx -= 2 * d * nx; dz -= 2 * d * nz; last = hit;
  } return { pts, hit: false, used };
}
/* ================= 2. Tide Orrery - rotating rings carry the current inward ================= */
/** each ring: conduits from an outer port to an inner port (eighths of a turn, ring-local). one conduit per ring is severed. */
export const RINGS = [{ ro: 20, ri: 15, ch: [[0, 3], [5, 1]] }, { ro: 14.6, ri: 10, ch: [[2, 6], [7, 4]] }, { ro: 9.6, ri: 5, ch: [[1, 0], [4, 4]] }];
export const INLET = 4; // west: where the garden's light arrives
export const LEVERS = [{ x: 62.5, z: 9, eff: [1, 1, 0], label: 'Flood lever' }, { x: 78, z: -25, eff: [0, 1, -1], label: 'Ebb lever' }, { x: 100, z: 15, eff: [0, 0, 2], label: 'Slack lever', plate: { x: 73, z: 20 } }];
export const RING_START = [6, 3, 4];
const m8 = (n: number) => ((n % 8) + 8) % 8;
export function traceRings(rot: number[]): { path: [number, number][]; lit: boolean } { let port = INLET; const path: [number, number][] = []; for (let r = 0; r < 3; r++) { const local = m8(port - rot[r]), c = RINGS[r].ch.findIndex(k => k[0] === local); if (c < 0) return { path, lit: false }; path.push([r, c]); port = m8(RINGS[r].ch[c][1] + rot[r]); } return { path, lit: true }; }
export const pullLever = (rot: number[], l: number) => rot.map((v, i) => m8(v + LEVERS[l].eff[i]));
export function solveRings(start: number[], allowed = [0, 1, 2]): number[] | null { const q: [number[], number[]][] = [[start, []]], seen = new Set([start.join()]); while (q.length) { const [s, p] = q.shift()!; if (traceRings(s).lit) return p; for (const l of allowed) { const n = pullLever(s, l), k = n.join(); if (!seen.has(k)) { seen.add(k); q.push([n, [...p, l]]); } } } return null; }
/* ================= 3. Hall of Hours - read, then speak, before the light goes ================= */
export type GlyphId = 'bird' | 'scale' | 'crown' | 'candle' | 'well' | 'key';
export const GLYPH_NAMES: Record<GlyphId, string> = { bird: 'Waking', scale: 'Market', crown: 'Noon', candle: 'Vigil', well: 'Drowning', key: '—' };
export const HOUR_ORDER: GlyphId[] = ['bird', 'scale', 'crown', 'candle', 'well'];
export const STELAE: { g: GlyphId; x: number; z: number }[] = (['candle', 'bird', 'key', 'well', 'scale', 'crown'] as GlyphId[]).map((g, i) => { const a = -Math.PI * .5 + (i - 2.5) * .62; return { g, x: Math.cos(a) * 14, z: -70 + Math.sin(a) * 14 }; });
export const POEM = ['First, what sings before there is anything to sing at.', 'Then the honest arm, when the shutters come down.', 'At the height, what is worn and is never warm.', 'It passes its fire to the smallest keeper.', 'And last the deep mouth, where the day is poured out.', '— Six stand here. One of them was never an hour.'];
export const HOUR_TIME = 24;
export class HoursPuzzle { step = 0; timer = 0; solved = false; press(g: GlyphId): 'ok' | 'wrong' | 'solved' { if (this.solved) return 'solved'; if (g === HOUR_ORDER[this.step]) { if (this.step === 0) this.timer = HOUR_TIME; this.step++; if (this.step === HOUR_ORDER.length) { this.solved = true; return 'solved'; } return 'ok'; } this.step = 0; this.timer = 0; return 'wrong'; } update(dt: number): boolean { if (this.timer > 0 && !this.solved) { this.timer -= dt; if (this.timer <= 0) { this.step = 0; this.timer = 0; return true; } } return false; } }
/* ================= 4. Undercroft - three braziers, one held breath ================= */
export const BRAZIERS = [{ x: 389, z: 7 }, { x: 411, z: 4 }, { x: 390, z: -9 }]; export const BRAZIER_TIME = 11; export const CAGE_PLATE = { x: 409, z: -8 }; // the third flame is caged until somebody stands here
