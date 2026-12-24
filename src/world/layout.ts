/** Region 1 - Vael Astren, the Court of Shards. Pure data + analytic terrain, shared by simulation, renderer and tests. */
import { clamp, fbm2, noise2, smooth } from '../core/util';
import type { EnemyId } from '../data/defs';
export interface Box { x: number; z: number; hx: number; hz: number; a?: number; y0?: number; y1?: number; id?: string }
export interface Cyl { x: number; z: number; r: number; y0?: number; y1?: number; id?: string }
const cir = (x: number, z: number, cx: number, cz: number, r: number) => Math.hypot(x - cx, z - cz) - r;
const cap = (x: number, z: number, ax: number, az: number, bx: number, bz: number, r: number) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t) - r; };
const box = (x: number, z: number, cx: number, cz: number, hx: number, hz: number) => { const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0); };
const smin = (a: number, b: number, k: number) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h); };

export const UX = 400; // the Undercroft lives in its own space, far to the east
/** signed distance to walkable land (negative = walkable) */
export function landSdf(x: number, z: number): number {
  if (x > 250) return undercroftSdf(x, z);
  const e = (noise2(x * .09, z * .09) - .5) * 5 + (noise2(x * .27 + 9, z * .27) - .5) * 1.6;
  let d = cir(x, z, 0, 152, 17); d = smin(d, cap(x, z, 0, 148, 0, 108, 22), 6); d = smin(d, cir(x, z, -31, 116, 13), 7); d = smin(d, cir(x, z, 31, 124, 11), 6); d += e;
  const plaza = cir(x, z, 0, 0, 45) + e * .5, west = Math.min(cir(x, z, -86, 0, 31) + e * .6, cap(x, z, -40, 0, -62, 0, 7)), east = Math.min(cir(x, z, 86, 0, 29) + e * .6, cap(x, z, 40, 0, 62, 0, 7)), hall = Math.min(cir(x, z, 0, -72, 22), cap(x, z, 0, -40, 0, -56, 7)), arena = Math.min(cir(x, z, 0, -142, 33), cap(x, z, 0, -90, 0, -114, 6));
  return Math.min(d, plaza, west, east, hall, arena, box(x, z, 0, 67, 3.9, 26));
}
export const ROOMS = { entry: [UX, 40, 8], corrA: [UX, 24], brazier: [UX, 0, 17], corrB: [UX, -24], weigher: [UX, -46, 18], vault: [UX, -76, 8] } as const;
function undercroftSdf(x: number, z: number) { return Math.min(cir(x, z, UX, 40, 8), box(x, z, UX, 25, 3, 10), cir(x, z, UX, 0, 17), box(x, z, UX, -23, 3, 9), cir(x, z, UX, -46, 18), box(x, z, UX, -67, 2.6, 5), cir(x, z, UX, -76, 8)); }
/** walking height; terraces are joined by ramps that the renderer dresses as stairs */
export function groundY(x: number, z: number): number {
  if (x > 250) return z < -62 ? -1.6 + 0 : z < -16 && z > -30 ? -clamp((-16 - z) / 12, 0, 1) * 1.6 : z <= -30 ? -1.6 : 0;
  let y = 0;
  if (z > 90) y = (fbm2(x * .035, z * .035) - .48) * 5.2 * smooth(92, 108, z) * smooth(172, 150, z) + .9 * smooth(118, 150, z);
  else if (z > 43) y = Math.sin(clamp((z - 43) / 47, 0, 1) * Math.PI) * 1.1;
  else if (z < -41 && Math.abs(x) < 30) { y = 4 * smooth(-41, -53, z) * 1; if (z < -90) y = 4 + 9 * clamp((-90 - z) / 22, 0, 1); }
  if (x > 60 && Math.hypot(x - 86, z) < 20.2) y = .15 * smooth(20.2, 19.7, Math.hypot(x - 86, z));
  return y;
}
/** visual terrain: playable shelf falling away to the mist sea */
export function terrainY(x: number, z: number): number { const d = landSdf(x, z), g = groundY(x, z); const onBridge = box(x, z, 0, 67, 8, 21.5) < 0; if (onBridge) return -34; if (d < 0) return (x > 60 && Math.hypot(x - 86, z) < 21 ? 0 : g) - .02; const n = fbm2(x * .06, z * .06); return g - Math.min(70, Math.pow(d, 1.35) * (2.2 + n * 3.2)) + (n - .5) * 6 * smooth(0, 12, d); }

export type Zone = 'camp' | 'meadow' | 'bridge' | 'court' | 'garden' | 'orrery' | 'hall' | 'arena' | 'undercroft';
export const ZONE_NAMES: Record<Zone, [string, string]> = { camp: ['Last Survey Camp', 'The edge of what is still falling'], meadow: ['The Amber Verge', 'Where the crowd stood to watch'], bridge: ['Viaduct of the Ninth Bell', 'It was ringing'], court: ['Court of Shards', 'Heart of Vael Astren'], garden: ['Garden of Mirrors', 'They grew light here'], orrery: ['The Tide Orrery', 'Three rings, one hour'], hall: ['Hall of Hours', 'Speak them in order'], arena: ['The Unfinished Hour', 'He is still holding it up'], undercroft: ['The Undercroft', 'What was owed, and to whom'] };
export function zoneAt(x: number, z: number): Zone { if (x > 250) return 'undercroft'; if (z > 138) return 'camp'; if (z > 91) return 'meadow'; if (z > 43) return 'bridge'; if (z < -100) return 'arena'; if (z < -46) return 'hall'; if (x < -50) return 'garden'; if (x > 50) return 'orrery'; return 'court'; }

/* ---- solid scenery. The renderer builds exactly these, so what you see is what you bump into. ---- */
export interface Column { x: number; z: number; h: number; r: number; broken?: boolean; fallen?: number }
export const COLUMNS: Column[] = []; export interface Wall { x: number; z: number; len: number; h: number; a: number; t: number; arch?: boolean; ruin: number; seed: number } export const WALLS: Wall[] = [];
for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + .112, deg = ((a * 180 / Math.PI) % 90 + 90) % 90; if (deg < 13 || deg > 77) continue; const n = noise2(i * 3.7, 1.2); COLUMNS.push({ x: Math.cos(a) * 36, z: Math.sin(a) * 36, h: n > .62 ? 3 + n * 3 : 11, r: .95, broken: n > .62 }); }
for (const [x, z, h, b] of [[-9, 96, 7, 1], [9, 95, 11, 0], [-9, 101, 4, 1], [9.5, 101, 11, 0], [-16, 128, 3, 1], [17, 132, 5, 1], [-70, -16, 9, 0], [-70, 16, 9, 0], [70, -15, 9, 0], [70, 15, 6, 1], [-8, -52, 9, 0], [8, -52, 9, 0], [-7.5, -91, 10, 0], [7.5, -91, 10, 0], [-7.5, -112, 10, 0], [7.5, -112, 6, 1]] as number[][]) COLUMNS.push({ x, z, h, r: .85, broken: !!b });
for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + .22; if (Math.abs(Math.sin(a) - 1) < .1) continue; COLUMNS.push({ x: Math.cos(a) * 28.5, z: -142 + Math.sin(a) * 28.5, h: 5 + noise2(i, 7) * 9, r: 1.1, broken: true }); }
const W = (x: number, z: number, len: number, h: number, a: number, ruin = .5, arch = false, t = .9) => WALLS.push({ x, z, len, h, a, t, ruin, arch, seed: x * 3.1 + z * 1.7 });
/* garden: ruined walls that interrupt the light */
W(-88, 6, 5, 3.4, Math.PI / 2, .35); W(-91, -9, 7, 3.4, Math.PI / 4, .35); W(-78, -9.5, 6, 3.6, 0, .4); W(-104, 14, 9, 4.5, .9, .6); W(-90, -25, 14, 5, .1, .5); W(-86, 27, 16, 5, -.12, .6);
W(27, 30, 12, 6, .8, .6); W(-28, 29, 12, 7, -.8, .5); W(-29, -28, 11, 6, .75, .6); W(28, -29, 11, 7, -.75, .4); W(-14, 121, 7, 2.6, .5, .7); W(22, 113, 8, 3, -.4, .7); W(100, 20, 12, 5, -.8, .6); W(100, -20, 12, 5, .8, .6);
export const CYLS: Cyl[] = [{ x: 0, z: 0, r: 6.2, id: 'colossus' }, { x: -86, z: 0, r: 1.3, id: 'fountain' }, { x: 5.5, z: 157, r: 2.4, id: 'tent' }, { x: -8, z: 159, r: 2.4, id: 'tent2' }, { x: 0, z: 153, r: .8, id: 'fire' }, { x: 86, z: 0, r: 1.5, id: 'core' }];
export const TREES: { x: number; z: number; s: number; k: number }[] = [];
for (const [x, z, s, k] of [[-19, 143, 1.2, 0], [19, 141, 1, 0], [-24, 126, 1.35, 1], [13, 117, .9, 0], [-38, 121, 1.1, 1], [37, 129, 1.1, 0], [-17, 104, 1.1, 0], [17, 107, 1.25, 1], [-26, 15, 1.3, 1], [25, -14, 1.15, 0], [-24, -16, 1, 0], [23, 17, 1.05, 1], [-108, -8, 1.5, 1], [-100, 22, 1.2, 0], [-78, 21, 1.1, 1], [-75, -20, 1.25, 0], [104, 6, 1.2, 0], [80, 23, 1.1, 1], [-16, -80, .95, 1], [16, -80, 1, 1]] as number[][]) TREES.push({ x, z, s, k });
/** gates: solid until a flag opens them */
export const GATES: (Box & { flag: string; id: string })[] = [
  { id: 'gate_hall', x: 0, z: -48, hx: 7.5, hz: .8, flag: 'p2' }, { id: 'gate_arena', x: 0, z: -93, hx: 7, hz: .8, flag: 'p3' }, { id: 'veil', x: -38.5, z: 112, hx: .8, hz: 3, a: 0, flag: 'undercroft' },
  { id: 'grate', x: UX, z: -17, hx: 3.2, hz: .5, flag: 'braziers' }, { id: 'vaultdoor', x: UX, z: -63, hx: 2.8, hz: .5, flag: 'weigher' }];
export const SOLIDS: Box[] = [{ x: 0, z: -84.5, hx: 0.01, hz: .01 }];
for (const s of [-1, 1]) { SOLIDS.push({ x: s * 11.5, z: -48, hx: 4, hz: 1 }, { x: s * 11, z: -93, hx: 4, hz: 1 }); }

/* ---- population ---- */
export interface Encounter { id: string; x: number; z: number; r: number; foes: [EnemyId, number, number, number?][]; flagReq?: string; once?: boolean; arena?: boolean }
export const ENCOUNTERS: Encounter[] = [
  { id: 'e_meadow1', x: 0, z: 122, r: 15, foes: [['hollow', -2, 119], ['hollow', 3, 117]] }, { id: 'e_meadow2', x: 4, z: 104, r: 14, foes: [['hollow', -3, 103], ['gravehound', 6, 101], ['gravehound', -8, 106]] },
  { id: 'e_view', x: 31, z: 124, r: 10, foes: [['candlemoth', 32, 126], ['candlemoth', 35, 121], ['hollow', 29, 123]] }, { id: 'e_alcove', x: -31, z: 116, r: 11, foes: [['gravehound', -33, 113], ['gravehound', -30, 119]] },
  { id: 'e_bridge', x: 0, z: 64, r: 13, foes: [['hollow', -1.5, 62], ['hollow', 1.5, 58], ['candlemoth', 0, 54]] }, { id: 'e_vane', x: 0, z: 22, r: 40, foes: [['knight', 0, 21], ['hollow', -5, 24], ['hollow', 5, 24]], flagReq: 'vane' },
  { id: 'e_garden', x: -88, z: 2, r: 24, foes: [['gravehound', -92, 8], ['gravehound', -97, -9], ['candlemoth', -84, -14], ['chorister', -103, 2]] }, { id: 'e_orrery', x: 86, z: 2, r: 25, foes: [['sentinel', 92, -9], ['sentinel', 91, 10]] },
  { id: 'e_court', x: -21, z: -22, r: 13, foes: [['chorister', -23, -24], ['hollow', -20, -19], ['knight', -25, -18]], flagReq: 'p1' }, { id: 'e_hall', x: 0, z: -72, r: 20, foes: [['knight', -6, -78], ['chorister', 6, -80], ['candlemoth', 0, -82]] },
  { id: 'e_uc1', x: UX, z: 0, r: 15, foes: [['hollow', UX - 6, -4], ['hollow', UX + 6, -4], ['chorister', UX, -9], ['gravehound', UX + 8, 5]] }, { id: 'weigher', x: UX, z: -46, r: 15, foes: [['weigher', UX, -52]], once: true, arena: true },
  { id: 'warden', x: 0, z: -142, r: 27, foes: [['warden', 0, -152]], once: true, arena: true }];
export interface Chest { id: string; x: number; z: number; loot: [string, number][]; gold?: number; hidden?: boolean; legend?: boolean }
export const CHESTS: Chest[] = [{ id: 'c1', x: 38, z: 125, loot: [['w_ilse2', 1]] }, { id: 'c2', x: -12, z: 155, loot: [['tincture', 3], ['salts', 1]] }, { id: 'c3', x: 30, z: -24, loot: [['c_hourglass', 1]], gold: 80 }, { id: 'c4', x: -111, z: 6, loot: [['w_teo2', 1]] }, { id: 'c5', x: 106, z: -12, loot: [['a_vestment', 1], ['gear', 1]] }, { id: 'c6', x: 16, z: -70, loot: [['ether', 2], ['salts', 1], ['core', 1]] }, { id: 'c7', x: UX + 13, z: 6, loot: [['c_feather', 1], ['core', 1]], gold: 120 }, { id: 'c8', x: UX, z: -79, loot: [['w_ilse3', 1], ['c_name', 1]], gold: 400, legend: true }, { id: 'c9', x: -13, z: 100, loot: [['tincture', 2], ['thread', 2]] }];
export const TAGS = [{ x: 14, z: 126, n: 'Hob Tarrant' }, { x: -2.6, z: 71, n: 'Sister Ide' }, { x: -31, z: 22, n: 'Corin Vale' }, { x: -98, z: -17, n: 'Merrin Oake' }, { x: 96, z: 17, n: 'Joss Varrow' }];
export const SAVES = [{ id: 's_camp', x: 4, z: 149, name: 'Last Survey Camp' }, { id: 's_court', x: 12, z: 33, name: 'Court of Shards' }, { id: 's_hall', x: -12, z: -64, name: 'Hall of Hours' }, { id: 's_under', x: UX - 4.5, z: 42, name: 'The Undercroft' }];
export const LORE = [{ id: 'l1', x: -6, z: 146 }, { id: 'l2', x: 10, z: 92.8 }, { id: 'l3', x: 3, z: 45.5 }, { id: 'l4', x: -9, z: 9 }, { id: 'l5', x: -71, z: 7 }, { id: 'l6', x: 71, z: -7 }, { id: 'l7', x: 13, z: -60 }, { id: 'l8', x: UX + 5, z: 38 }, { id: 'l9', x: UX - 5, z: -78 }];
/** glyph primers: pictures paired with Veyr hour-signs, needed for the Hall of Hours */
export const PRIMERS = [{ id: 'pr1', x: -21, z: 135, a: 1.0, pairs: ['bird', 'well'] }, { id: 'pr2', x: -80, z: -26.6, a: .1, pairs: ['scale'] }, { id: 'pr3', x: 84, z: 26.5, a: Math.PI, pairs: ['crown', 'candle'] }];
export const DOORS = [{ id: 'd_in', x: -38.5, z: 112, to: [UX, 42, Math.PI], flag: 'undercroft', label: 'Descend' }, { id: 'd_out', x: UX, z: 47, to: [-34.5, 112, Math.PI / 2], label: 'Return to the Verge' }, { id: 'd_short', x: UX + 5, z: -80, to: [-104, -10, 1.2], flag: 'weigher', label: 'Climb the old sluice' }] as { id: string; x: number; z: number; to: number[]; flag?: string; label: string }[];
export const START = { x: 0, z: 147, yaw: Math.PI };

/* ---- collision ---- */
export interface Mover { x: number; z: number }
export class Physics {
  constructor(public open: (flag: string) => boolean) {}
  ground = groundY;
  private pushBox(p: Mover, b: Box, r: number) { const c = Math.cos(b.a ?? 0), s = Math.sin(b.a ?? 0), dx = p.x - b.x, dz = p.z - b.z; let lx = dx * c - dz * s, lz = dx * s + dz * c; const ex = b.hx + r, ez = b.hz + r; if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return; const px = ex - Math.abs(lx), pz = ez - Math.abs(lz); if (px < pz) lx = Math.sign(lx || 1) * ex; else lz = Math.sign(lz || 1) * ez; p.x = b.x + lx * c + lz * s; p.z = b.z - lx * s + lz * c; }
  resolve(p: Mover, r: number) {
    for (let it = 0; it < 2; it++) {
      for (const c of COLUMNS) this.pushCyl(p, c.x, c.z, c.r + r); for (const c of CYLS) this.pushCyl(p, c.x, c.z, c.r + r); for (const t of TREES) this.pushCyl(p, t.x, t.z, .45 * t.s + r);
      for (const w of WALLS) if (Math.abs(w.x - p.x) + Math.abs(w.z - p.z) < w.len + 4) this.pushBox(p, { x: w.x, z: w.z, hx: w.len / 2, hz: w.t / 2, a: w.a }, r);
      for (const b of SOLIDS) this.pushBox(p, b, r); for (const g of GATES) if (!this.open(g.flag)) this.pushBox(p, g, r);
      const m = r + .15, d = landSdf(p.x, p.z) + m; if (d > 0) { const e = .15; let gx = landSdf(p.x + e, p.z) - landSdf(p.x - e, p.z), gz = landSdf(p.x, p.z + e) - landSdf(p.x, p.z - e); const l = Math.hypot(gx, gz) || 1; p.x -= gx / l * d; p.z -= gz / l * d; }
    }
  }
  /** fast moves (blinks, dashes, knockback) may not end on the far side of a closed gate */
  keepSide(ox: number, oz: number, p: Mover, r: number) { for (const g of GATES) { if (this.open(g.flag)) continue; const thinX = g.hx < g.hz, a0 = thinX ? ox - g.x : oz - g.z, a1 = thinX ? p.x - g.x : p.z - g.z; if (a0 * a1 >= 0 || Math.abs(a0) > 40) continue; const w0 = thinX ? oz - g.z : ox - g.x, w1 = thinX ? p.z - g.z : p.x - g.x, w = w0 + (w1 - w0) * a0 / (a0 - a1), h = (thinX ? g.hx : g.hz) + r; if (Math.abs(w) > (thinX ? g.hz : g.hx) + 1) continue; if (thinX) { p.x = g.x + Math.sign(a0) * h; p.z = g.z + w; } else { p.z = g.z + Math.sign(a0) * h; p.x = g.x + w; } } }
  private pushCyl(p: Mover, x: number, z: number, r: number) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < r) { if (d < 1e-4) { p.x += r; return; } p.x = x + dx / d * r; p.z = z + dz / d * r; } }
  /** clear straight walk? used by AI steering and the camera */
  clear(ax: number, az: number, bx: number, bz: number, r = .5) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .8); for (let i = 1; i < n; i++) { const p = { x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n }, x = p.x, z = p.z; this.resolve(p, r); if (Math.hypot(p.x - x, p.z - z) > .12) return false; } return true; }
}
