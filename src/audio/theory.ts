/** Pitch, chord and voicing helpers. Pure data/maths: safe in Node. */

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
  7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], '7b9': [0, 4, 7, 10, 13],
};

export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export function noteMidi(s: string): number {
  const m = /^([A-G])([#b]*)(-?\d)$/.exec(s);
  if (!m) throw new Error('bad note ' + s);
  let v = PC[m[1]];
  for (const c of m[2]) v += c === '#' ? 1 : -1;
  return v + (Number(m[3]) + 1) * 12;
}
export const midiNote = (m: number) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

export interface Chord { name: string; bass: number; pcs: number[] }

export function parseChord(name: string): Chord {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name);
  const iv = m && QUALITY[m[2]];
  if (!m || !iv) throw new Error('bad chord ' + name);
  const root = noteMidi(m[1] + '3') % 12;
  const pcs = [...new Set(iv.map((i) => (root + i) % 12))];
  return { name, pcs, bass: m[3] ? noteMidi(m[3] + '3') % 12 : root };
}

/** Bass note placed in E1..Eb2. */
export const bassMidi = (c: Chord) => (c.bass < 4 ? c.bass + 36 : c.bass + 24);

/** Ascending chord tones starting on the bass: index 0 = bass, 1.. = tones above. */
export function ladder(c: Chord, from: number, count = 10): number[] {
  const out = [from];
  for (let m = from + 1; out.length < count; m++) if (c.pcs.includes(m % 12)) out.push(m);
  return out;
}

/** Four-part open (drop-2) voicings, each chosen for least motion from the previous one. */
export function voiceLead(chords: Chord[], lo = 53, hi = 65): number[][] {
  let prev: number[] | null = null;
  return chords.map((c) => {
    let pcs = c.pcs;
    if (pcs.length > 4) pcs = pcs.slice(1, 5); // the bass already carries the root
    let best: number[] = [], bestCost = Infinity;
    for (let base = lo; base < hi; base++) {
      if (!pcs.includes(base % 12)) continue;
      const v = [base];
      for (let m = base + 1; v.length < 4; m++) if (pcs.includes(m % 12)) v.push(m);
      v[2] -= 12;
      v.sort((a, b) => a - b);
      const p: number[] | null = prev;
      const cost = p ? v.reduce((s, x, i) => s + Math.abs(x - p[i]), 0) + Math.abs(v[3] - 67) * 0.35 : Math.abs(v[3] - 67);
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
    prev = best;
    return best;
  });
}

/** Deterministic PRNG so musical humanisation is repeatable. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
