import { SETS, worth, ABILITIES, DEFAULT_GAMBITS, HEROES, ITEMS, RECIPES, SKILLS, type Elem, type Gambit, type HeroId, type Item } from '../data/defs';
export const HERO_IDS: HeroId[] = ['ilse', 'teo', 'oriel'];
export type Slot = 'weapon' | 'armor' | 'charm' | 'ring' | 'relic'; export const SLOTS: Slot[] = ['weapon', 'armor', 'charm', 'ring', 'relic'];
export interface HeroSave { lvl: number; xp: number; sp: number; skills: string[]; equip: Record<Slot, string>; gambits: Gambit[]; mast: number }
export interface GameState { v: number; heroes: Record<HeroId, HeroSave>; inv: Record<string, number>; gold: number; flags: Record<string, number>; pos: [number, number, number]; time: number; leader: HeroId; mirrors: number[]; rings: number[]; glyphs: string[]; journal: string[]; kills: Record<string, number>; wild: Record<string, number>; up: Record<string, number>; track: string; hp: Record<HeroId, number> }
export const xpFor = (l: number) => Math.round(70 * Math.pow(l, 1.45)); export const MAX_LEVEL = 30;
const NEW_WEAPON: Record<HeroId, string> = { ilse: 'w_ilse1', teo: 'w_teo1', oriel: 'w_oriel1' };
export function newGame(): GameState {
  const heroes = {} as Record<HeroId, HeroSave>; for (const h of HERO_IDS) heroes[h] = { lvl: 1, xp: 0, sp: 1, skills: [], equip: { weapon: NEW_WEAPON[h], armor: 'a_coat', charm: '', ring: '', relic: '' }, gambits: DEFAULT_GAMBITS[h].map(g => ({ ...g })), mast: 0 };
  return { v: 1, heroes, inv: { tincture: 4, ether: 2, salts: 1, c_plumb: 1 }, gold: 60, flags: {}, pos: [0, 147, Math.PI], time: 0, leader: 'ilse', mirrors: [], rings: [], glyphs: [], journal: [], kills: {}, wild: {}, up: {}, track: 'main', hp: { ilse: 1, teo: 1, oriel: 1 } };
}
export interface Stats { hp: number; mp: number; atk: number; mag: number; def: number; crit: number; stagger: number; atb: number; dodge: number; elem: number; heal: number; spd: number; weaponElem: Elem | null; leech?: number; thorns?: number; mpHit?: number; sets?: string[] }
export function statsOf(s: GameState, h: HeroId): Stats {
  const d = HEROES[h], v = s.heroes[h], L = v.lvl - 1; const o: Stats = { hp: d.hp + d.grow[0] * L, mp: d.mp + d.grow[1] * L, atk: d.atk + d.grow[2] * L, mag: d.mag + d.grow[3] * L, def: d.def + d.grow[4] * L, crit: .05, stagger: 1, atb: 1, dodge: 1, elem: 1, heal: 1, spd: d.spd, weaponElem: null };
  const add = (f: any) => { if (!f) return; o.atb += f.atb ?? 0; o.stagger += f.stagger ?? 0; o.dodge += f.dodge ?? 0; o.elem += f.elem ?? 0; o.heal += f.heal ?? 0; o.crit += f.crit ?? 0; o.leech = (o.leech ?? 0) + (f.leech ?? 0); o.thorns = (o.thorns ?? 0) + (f.thorns ?? 0); o.mpHit = (o.mpHit ?? 0) + (f.mpHit ?? 0); o.spd *= 1 + (f.spd ?? 0); }, worn: Record<string, number> = {};
  for (const k of SLOTS) { const it = ITEMS[v.equip[k]]; if (!it) continue; const u = 1 + .08 * (s.up[it.id] ?? 0); add(it.fx); if (it.set) worn[it.set] = (worn[it.set] ?? 0) + 1; o.hp += (it.hp ?? 0) * u; o.mp += (it.mp ?? 0) * u; o.atk += (it.atk ?? 0) * u; o.mag += (it.mag ?? 0) * u; o.def += (it.def ?? 0) * u; o.crit += it.crit ?? 0; if (it.elem) o.weaponElem = it.elem; if (it.id === 'c_hourglass') o.atb += .18; if (it.id === 'c_name') o.stagger += .25; }
  o.sets = Object.keys(worn).filter(k => worn[k] >= 2); for (const k of o.sets) { add(SETS[k].fx); o.hp *= 1 + (SETS[k].fx!.hp ?? 0); }
  o.atk *= 1 + Math.min(v.mast, 1000) / 5000; o.mag *= 1 + Math.min(v.mast, 1000) / 5000;
  for (const id of v.skills) { const k = SKILLS.find(x => x.id === id); if (!k) continue; const f = k.fx; o.atk *= 1 + (f.atk ?? 0); o.mag *= 1 + (f.mag ?? 0); o.def *= 1 + (f.def ?? 0); o.hp *= 1 + (f.hp ?? 0); o.mp *= 1 + (f.mp ?? 0); o.crit += f.crit ?? 0; o.stagger += f.stagger ?? 0; o.atb += f.atb ?? 0; o.dodge += f.dodge ?? 0; o.elem += f.elem ?? 0; o.heal += f.heal ?? 0; }
  for (const k of ['hp', 'mp', 'atk', 'mag', 'def'] as const) o[k] = Math.round(o[k]); return o;
}
export const hasFlag = (s: GameState, h: HeroId, f: string) => s.heroes[h].skills.some(id => SKILLS.find(k => k.id === id)?.flag === f);
export const abilitiesOf = (s: GameState, h: HeroId) => HEROES[h].abilities.filter(a => { const l = ABILITIES[a].learn; return !l || hasFlag(s, h, l.split(':')[1]); });
export function gainXp(s: GameState, n: number): { h: HeroId; lvl: number }[] { const up: { h: HeroId; lvl: number }[] = []; for (const h of HERO_IDS) { const v = s.heroes[h]; v.xp += n; while (v.lvl < MAX_LEVEL && v.xp >= xpFor(v.lvl)) { v.xp -= xpFor(v.lvl); v.lvl++; v.sp++; up.push({ h, lvl: v.lvl }); } } return up; }
export function canLearn(s: GameState, id: string) { const k = SKILLS.find(x => x.id === id)!; const v = s.heroes[k.hero]; return !v.skills.includes(id) && v.sp >= k.cost && (k.req.length === 0 || k.req.some(r => v.skills.includes(r))); }
export function learn(s: GameState, id: string) { if (!canLearn(s, id)) return false; const k = SKILLS.find(x => x.id === id)!; s.heroes[k.hero].sp -= k.cost; s.heroes[k.hero].skills.push(id); return true; }
export function respec(s: GameState, h: HeroId) { const v = s.heroes[h]; for (const id of v.skills) v.sp += SKILLS.find(k => k.id === id)!.cost; v.skills = []; }
export const addItem = (s: GameState, id: string, n = 1) => { s.inv[id] = (s.inv[id] ?? 0) + n; if (s.inv[id] <= 0) delete s.inv[id]; };
export function equip(s: GameState, h: HeroId, id: string): boolean { const it: Item = ITEMS[id]; if (!it || !SLOTS.includes(it.type as Slot) || !(s.inv[id] > 0) || (it.hero && it.hero !== h)) return false; const slot = it.type as Slot; const old = s.heroes[h].equip[slot]; addItem(s, id, -1); if (old) addItem(s, old, 1); s.heroes[h].equip[slot] = id; return true; }
export const canCraft = (s: GameState, i: number) => { const r = RECIPES[i]; return s.gold >= r.gold && Object.entries(r.need).every(([k, n]) => (s.inv[k] ?? 0) >= n); };
export function craft(s: GameState, i: number) { if (!canCraft(s, i)) return false; const r = RECIPES[i]; s.gold -= r.gold; for (const [k, n] of Object.entries(r.need)) addItem(s, k, -n); addItem(s, r.out); return true; }
/** bring a piece on at the forge: three times, no more; Hesta is firm about it */
export const MAX_UP = 3; export const upCost = (s: GameState, id: string) => { const n = (s.up[id] ?? 0) + 1, it = ITEMS[id]; const need: Record<string, number> = { ore: n + (['relic', 'legend'].includes(it.rarity) ? 1 : 0) }; if (n > 1) need[it.type === 'weapon' ? 'claw' : 'hide'] = n - 1; if (n > 2) need.hourglass = 1; return { need, gold: 50 * n * n }; };
export const canUp = (s: GameState, id: string) => { const it = ITEMS[id]; if (!it || !SLOTS.includes(it.type as Slot) || (s.up[id] ?? 0) >= MAX_UP) return false; const c = upCost(s, id); return s.gold >= c.gold && Object.entries(c.need).every(([k, n]) => (s.inv[k] ?? 0) >= n); };
export function upgrade(s: GameState, id: string) { if (!canUp(s, id)) return false; const c = upCost(s, id); s.gold -= c.gold; for (const [k, n] of Object.entries(c.need)) addItem(s, k, -n); s.up[id] = (s.up[id] ?? 0) + 1; return true; }
/** prices bend with how Maro feels about you: up to a quarter off */
export const priceOf = (s: GameState, p: number) => Math.round(p * (1 - Math.min(.25, .06 * (s.flags.rel_maro ?? 0)))); export const sellOf = (s: GameState, id: string) => Math.max(1, Math.round(worth(ITEMS[id]) * (.35 + Math.min(.15, .03 * (s.flags.rel_maro ?? 0)))));
export function buy(s: GameState, id: string, price: number) { const p = priceOf(s, price); if (s.gold < p) return false; s.gold -= p; addItem(s, id); return true; }
export function sell(s: GameState, id: string) { if (!(s.inv[id] > 0) || ITEMS[id].type === 'key') return false; s.gold += sellOf(s, id); addItem(s, id, -1); return true; }

/* ---- save slots: localStorage when allowed, memory otherwise ---- */
const mem: Record<string, string> = {}; const KEY = 'eclipse.save.'; const store = { get(k: string): string | null { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } }, set(k: string, v: string): boolean { mem[k] = v; try { localStorage.setItem(k, v); return true; } catch { return false; } } };
export function save(s: GameState, slot = 'auto') { return store.set(KEY + slot, JSON.stringify(s)); }
export function parseSave(j: string | null): GameState | null { if (!j) return null; try { const s = JSON.parse(j); if (s?.v !== 1 || !s.heroes) return null; const n = newGame(); const out = { ...n, ...s } as GameState; for (const h of HERO_IDS) { out.heroes[h] = { ...n.heroes[h], ...s.heroes[h], equip: { ...n.heroes[h].equip, ...s.heroes[h]?.equip } }; out.heroes[h].skills = out.heroes[h].skills.filter(k => SKILLS.some(x => x.id === k)); } for (const k of Object.keys(out.inv)) if (!ITEMS[k]) delete out.inv[k]; return out; } catch { return null; } }
export const load = (slot = 'auto') => parseSave(store.get(KEY + slot));
export const putPref = (k: string, v: any) => store.set('eclipse.pref.' + k, JSON.stringify(v)); export const getPref = <T>(k: string, d: T): T => { try { const v = store.get('eclipse.pref.' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
