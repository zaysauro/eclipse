export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angDiff = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const dist2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export class Rng { constructor(public s = 1) {} next() { this.s = (this.s + 0x6D2B79F5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } range(a: number, b: number) { return a + (b - a) * this.next(); } pick<T>(a: T[]) { return a[Math.floor(this.next() * a.length)]; } }
export class Emitter<T extends { t: string }> { private l: ((e: T) => void)[] = []; on(f: (e: T) => void) { this.l.push(f); } emit(e: T) { for (const f of this.l) f(e); } }
/** 2-D value noise shared by terrain height, scattering and tests */
const h2 = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise2(x: number, y: number) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); }
export const fbm2 = (x: number, y: number, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= .5; } return s; };
