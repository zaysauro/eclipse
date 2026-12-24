/** Gambits: an ordered list of condition -> action rules. First rule whose condition holds AND whose action is affordable wins. */
import { ABILITIES, ENEMIES, type Gambit } from '../data/defs';
import { dist2 } from '../core/util';
import type { Actor, Combat } from './combat';
export const weakOf = (f: Actor) => f.foe!.id === 'warden' ? (f.phase === 1 ? ENEMIES.warden.weak : f.phase === 2 ? ['frost'] : ['lumen', 'fire']) : f.foe!.weak;
export function evalCond(c: Combat, a: Actor, g: Gambit): Actor | null {
  const ab = ABILITIES[g.act], foes = c.engaged().filter(f => dist2(a, f) < 26), allies = c.alive(0), low = allies.slice().sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]; const near = foes.slice().sort((x, y) => dist2(a, x) - dist2(a, y)); const lead = c.leader.target && c.leader.target.team === 1 && c.leader.target.state !== 'dead' ? c.leader.target : c.leader.focus ?? near[0] ?? null; const support = ab && ab.target !== 'enemy';
  switch (g.cond) {
    case 'ally40': return low && low.hp / low.maxHp < .4 ? (support ? low : near[0] ?? null) : null; case 'ally70': return low && low.hp / low.maxHp < .7 ? (support ? low : near[0] ?? null) : null; case 'self40': return a.hp / a.maxHp < .4 ? (support ? a : near[0] ?? null) : null;
    case 'party60': return allies.reduce((s, p) => s + p.hp / p.maxHp, 0) / Math.max(allies.length, 1) < .6 ? (support ? a : near[0] ?? null) : null; case 'down': return c.party.find(p => p.state === 'down') ?? null;
    case 'weak': { const el = ab?.elem ?? 'phys'; return foes.filter(f => weakOf(f).includes(el)).sort((x, y) => (y === lead ? 1 : 0) - (x === lead ? 1 : 0) || dist2(a, x) - dist2(a, y))[0] ?? null; } case 'charging': return foes.find(f => f.state === 'windup' && f.atk?.charge) ?? null; case 'staggered': return foes.find(f => f.state === 'stagger') ?? null;
    case 'surrounded': return foes.filter(f => dist2(a, f) - f.r < 5).length >= 3 ? near[0] : null; case 'cluster': return near.find(f => foes.some(o => o !== f && dist2(o, f) < 4)) ?? null; case 'mech': return a.mech >= (a.hero === 'teo' ? 80 : a.hero === 'ilse' ? 3 : 4) ? lead : null; case 'elite': return foes.find(f => f.foe!.elite || f.foe!.boss) ?? null; case 'leader': return lead; case 'always': return support ? low : near[0] ?? null;
  } return null;
}
export function chooseGambit(c: Combat, a: Actor): { act: string; target: Actor } | null {
  for (const g of c.gs.heroes[a.hero!].gambits) { if (!g.on) continue; const t = evalCond(c, a, g); if (!t) continue; if (g.act === 'attack') return { act: 'attack', target: t }; if (!c.canUse(a, g.act)) continue; const ab = ABILITIES[g.act]; if (ab.kind === 'revive' && t.state !== 'down') continue; if (ab.kind !== 'revive' && t.state === 'down') continue; if (ab.id === 'hold' && a.buffs.hold > 0) continue; if (ab.buff === 'barrier' && a.buffs.barrier > 0) continue;
    // do not double-cast the same rescue
    if (ab.kind !== 'melee' && ab.kind !== 'spell' && c.party.some(p => p !== a && p.state === 'act' && p.abil?.kind === ab.kind && p.target === t && p.hitDone === 0)) continue; if (ab.kind === 'melee' && dist2(a, t) - t.r > 8) continue; if (ab.kind === 'spell' && dist2(a, t) > ab.range) continue; return { act: g.act, target: t }; }
  return null;
}
