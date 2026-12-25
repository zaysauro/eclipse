/** Runs in a worker: sculpts the animals while the rest of the game loads, and hands the finished shapes over. The page falls back to sculpting on the spot if this never answers. */
import './nodraw'; import { LINE, sculptBeast } from './beasts'; import { packShape } from './shapes';
for (const id of LINE) { const [m, t] = packShape(sculptBeast(id)); (self as any).postMessage(m, t); } (self as any).postMessage(null);
