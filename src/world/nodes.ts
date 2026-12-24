/** Things worth stooping for: herbs, mushrooms, iron, splinters of the city. Placed by rule, picked by hand, back again after a while. */
import * as THREE from 'three'; import { Rng, dist2 } from '../core/util'; import { groundY, landSdf, lakeSdf, streamD, wildTrailD, SITES, CHESTS, zoneAt, POOL, type Zone } from './layout';
type ItemId = string;
export interface GatherNode { id: number; item: ItemId; x: number; z: number; label: string; mine?: boolean }
const WHERE: [ItemId, string, Zone[], number, number, boolean?][] = [['bellwort', 'Pick bellwort', ['woods', 'meadow'], 11, 1], ['foxglove', 'Cut foxglove', ['woods', 'sanctuary'], 9, 2], ['redcap', 'Take the redcaps', ['woods'], 9, 3], ['glowcap', 'Take the glowcap', ['gullet', 'sanctuary'], 7, 4], ['emberpoppy', 'Pick ember poppies', ['highlands'], 9, 5], ['ore', 'Break off the ore', ['highlands'], 9, 6, true], ['hourglass', 'Take the shard', ['sanctuary', 'highlands', 'woods'], 5, 7, true]];
export const NODES: GatherNode[] = [];
{ for (const [item, label, zones, n, seed, mine] of WHERE) { const R = new Rng(seed * 991 + 7); let k = 0; for (let i = 0; i < 9000 && k < n; i++) { const x = R.range(-205, 185), z = R.range(76, 205); if (!zones.includes(zoneAt(x, z)) || landSdf(x, z) > (mine ? -1.2 : -1.6) || lakeSdf(x, z) < 1.4 || streamD(x, z) < 2 || Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 1.5 || wildTrailD(x, z) < 1.6) continue; if (NODES.some(q => dist2(q, { x, z }) < (q.item === item ? 13 : 4)) || Object.values(SITES).some(s => Math.hypot(s[0] - x, s[1] - z) < 4) || CHESTS.some(c => dist2(c, { x, z }) < 4)) continue; NODES.push({ id: NODES.length, item, x, z, label, mine }); k++; } } }
export const REGROW = 420;
export class NodeView {
  root = new THREE.Group(); g: THREE.Object3D[] = []; private t = 0;
  constructor(make: (item: ItemId, R: Rng) => THREE.Object3D) { for (const n of NODES) { const o = make(n.item, new Rng(n.id * 13 + 5)); o.position.set(n.x, groundY(n.x, n.z), n.z); o.rotation.y = n.id * 2.4; o.visible = false; this.root.add(o); this.g.push(o); } }
  update(dt: number, x: number, z: number, wild: Record<string, number>, time: number) { if ((this.t -= dt) > 0) return; this.t = .25; NODES.forEach((n, i) => { this.g[i].visible = Math.hypot(n.x - x, n.z - z) < 60 && time >= (wild['n_' + n.id] ?? 0); }); }
}
