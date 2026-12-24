/** Voice pool and the live instruments. All graph code takes a BaseAudioContext. */
import type { Bank } from './bank.ts';
import type { Inst } from './score.ts';
import { midiHz } from './theory.ts';

export const MAX_VOICES = 48;

/** Freeze a param at its value at time t, dropping later automation. */
export function hold(p: AudioParam, t: number) {
  const q = p as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (q.cancelAndHoldAtTime) q.cancelAndHoldAtTime(t);
  else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); }
}

export interface VoiceSpec {
  out: GainNode;                       // carries the envelope
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  start: number; end: number;
  level: number;                       // rough loudness, for stealing
  owner?: object;
  detach?: () => void;
}
export class VoicePool {
  list: VoiceSpec[] = [];
  constructor(readonly ctx: BaseAudioContext) {}

  get count() { return this.list.length; }

  add(v: VoiceSpec) {
    this.prune();
    while (this.list.length >= MAX_VOICES) this.steal();
    this.list.push(v);
    let left = v.sources.length;
    for (const s of v.sources) {
      s.onended = () => { if (--left === 0) this.dispose(v); };
      s.start(v.start);
      s.stop(v.end);
    }
  }
  prune() {
    const t = this.ctx.currentTime;
    if (this.list.some((v) => v.end <= t)) this.list = this.list.filter((v) => v.end > t);
  }
  /** Drop the quietest voice; among equals, the one nearest its end. */
  private steal() {
    const t = this.ctx.currentTime;
    let best = 0, score = Infinity;
    this.list.forEach((v, i) => {
      const s = v.level * (0.25 + 0.75 * Math.min(1, Math.max(0, (v.end - t) / Math.max(0.05, v.end - v.start))));
      if (s < score) { score = s; best = i; }
    });
    const [v] = this.list.splice(best, 1);
    this.fade(v, t, 0.012);
  }
  /** Fade a voice from time t and stop it. */
  fade(v: VoiceSpec, t: number, tau: number) {
    const end = Math.max(t, v.start) + tau * 6;
    if (end >= v.end) return;
    hold(v.out.gain, t);
    v.out.gain.setTargetAtTime(0, t, tau);
    v.end = end;
    for (const s of v.sources) s.stop(end);
  }
  fadeOwner(owner: object, t: number, tau: number) {
    for (const v of this.list) if (v.owner === owner) this.fade(v, t, tau);
  }
  private dispose(v: VoiceSpec) {
    v.detach?.();
    for (const s of v.sources) { s.onended = null; s.disconnect(); }
    for (const n of v.nodes) n.disconnect();
    v.out.disconnect();
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
  }
}

export interface Rig { ctx: BaseAudioContext; bank: Bank; pool: VoicePool; vib: GainNode; organ: PeriodicWave }

export function makeRig(ctx: BaseAudioContext, bank: Bank): Rig {
  // one shared vibrato (cents) for every bowed and sung note
  const lfo = ctx.createOscillator(), vib = ctx.createGain();
  lfo.frequency.value = 5.1; vib.gain.value = 9;
  lfo.connect(vib); lfo.start();
  const amps = [0, 1, 0.62, 0.3, 0.34, 0.06, 0.12, 0.03, 0.14, 0, 0, 0, 0.03, 0, 0, 0, 0.04];
  const organ = ctx.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
  return { ctx, bank, pool: new VoicePool(ctx), vib, organ };
}

const nearest = (set: [number, AudioBuffer][], m: number) =>
  set.reduce((a, b) => (Math.abs(b[0] - m) < Math.abs(a[0] - m) ? b : a));

interface Bow { waves: OscillatorType | PeriodicWave; det: number[]; atk: number; rel: number; cut0: number; cut1: number; cutEnd: number; swell: number; q: number; gain: number; vib: boolean; lp: boolean; decay?: number }

/** Play one note. `late` notes are clipped by the caller. */
export function play(r: Rig, inst: Inst, t: number, m: number, dur: number, v: number, pan: number, dest: AudioNode, owner: object) {
  const { ctx, bank } = r;
  const out = ctx.createGain();
  const nodes: AudioNode[] = [];
  if (pan && inst !== 'choir') {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(p); p.connect(dest); nodes.push(p);
  } else out.connect(dest);
  const g = out.gain;

  const sample = (buf: AudioBuffer, rate: number, level: number, hold: number, rel: number, bright?: number) => {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.playbackRate.value = rate;
    let head: AudioNode = s;
    if (bright) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = bright; lp.Q.value = 0.3;
      s.connect(lp); nodes.push(lp); head = lp;
    }
    head.connect(out);
    const natural = buf.duration / rate, end = Math.min(natural, hold + rel * 6);
    g.setValueAtTime(level, t);
    if (hold < natural) g.setTargetAtTime(0, t + hold, rel);
    r.pool.add({ out, sources: [s], nodes, start: t, end: t + end, level, owner });
  };
  const bow = (b: Bow) => {
    const f = midiHz(m), sources: OscillatorNode[] = [];
    let into: AudioNode = out;
    const level = b.gain * v, atk = Math.min(b.atk, dur * 0.45), stop = t + dur + b.rel * 5;
    if (b.lp) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = b.q;
      const top = Math.min(9000, (b.cut1 + f * 1.6) * (0.55 + v * 0.75));
      lp.frequency.setValueAtTime(Math.min(top, b.cut0 + f), t);
      lp.frequency.linearRampToValueAtTime(top, t + atk * 1.2);
      lp.frequency.setTargetAtTime(Math.min(top, b.cutEnd + f), t + atk * 1.2, Math.max(0.05, dur * 0.5));
      lp.connect(out); nodes.push(lp); into = lp;
    }
    for (const d of b.det) {
      const o = ctx.createOscillator();
      if (typeof b.waves === 'string') o.type = b.waves as OscillatorType; else o.setPeriodicWave(b.waves);
      o.frequency.value = f; o.detune.value = d;
      if (b.vib) r.vib.connect(o.detune);
      o.connect(into); sources.push(o);
    }
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(level * (1 - b.swell), t + atk);
    if (b.decay) g.setTargetAtTime(level * 0.12, t + atk, b.decay);
    else if (b.swell && dur > atk * 2) g.linearRampToValueAtTime(level, t + Math.max(atk * 1.5, dur * 0.55));
    // The setTarget must begin from whatever value the ramp has reached.
    g.setTargetAtTime(0, t + Math.max(dur, atk), b.rel);
    r.pool.add({
      out, sources, nodes, start: t, end: stop, level: level * 1.6, owner,
      detach: b.vib ? () => { for (const o of sources) r.vib.disconnect(o.detune); } : undefined,
    });
  };

  switch (inst) {
    case 'piano': { const [b, x] = nearest(bank.piano, m); return sample(x, 2 ** ((m - b) / 12), 0.5 * v, Math.max(dur * 1.05, 0.5), 0.16, 900 + 4200 * v); }
    case 'harp': { const [b, x] = nearest(bank.harp, m); return sample(x, 2 ** ((m - b) / 12), 0.44 * v, Math.max(dur, 0.7), 0.25, 1800 + 4500 * v); }
    case 'bell': { const [b, x] = nearest(bank.bell, m); return sample(x, 2 ** ((m - b) / 12), 0.34 * v, 9, 0.5); }
    case 'celesta': { const [b, x] = nearest(bank.celesta, m); return sample(x, 2 ** ((m - b) / 12), 0.34 * v, Math.max(1.1, dur), 0.3); }
    case 'taiko': return sample(bank.taiko, (1 + m * 0.07) * (0.98 + v * 0.04), 0.72 * v, 0.25 + 0.6 * v, 0.1, 500 + 5000 * v);
    case 'frame': return sample(bank.frame, 1, 0.42 * v, 0.25, 0.05);
    case 'shaker': return sample(bank.shaker, 0.94 + v * 0.2, 0.2 * v, 0.3, 0.1);
    case 'tick': return sample(bank.tick, 1, 0.3 * v, 0.3, 0.1);
    case 'timp': return sample(bank.timp, 2 ** ((m - 48) / 12), 0.62 * v, Math.max(dur, 0.5), 0.2, 500 + 3500 * v);
    case 'cym': return sample(bank.cym, 1.7 / Math.max(0.9, dur), 0.42 * v, 6, 0.3);
    case 'strings': return bow({ waves: 'sawtooth', det: [-7, 6], atk: 0.42, rel: 0.3, cut0: 250, cut1: 1250, cutEnd: 700, swell: 0.25, q: 0.4, gain: 0.13, vib: true, lp: true });
    case 'solo': return bow({ waves: 'sawtooth', det: [-4, 5], atk: 0.13, rel: 0.16, cut0: 400, cut1: 1900, cutEnd: 1100, swell: 0.3, q: 0.9, gain: 0.17, vib: true, lp: true });
    case 'choir': return bow({ waves: 'sawtooth', det: [-9, 8], atk: 0.32, rel: 0.28, cut0: 0, cut1: 0, cutEnd: 0, swell: 0.2, q: 0, gain: 0.2, vib: true, lp: false });
    case 'organ': return bow({ waves: r.organ, det: [0], atk: 0.12, rel: 0.12, cut0: 0, cut1: 0, cutEnd: 0, swell: 0, q: 0, gain: 0.1, vib: false, lp: false });
    case 'brass': return bow({ waves: 'sawtooth', det: [-5, 6], atk: 0.05, rel: 0.09, cut0: 120, cut1: 2300, cutEnd: 700, swell: 0, q: 0.9, gain: 0.2, vib: false, lp: true });
    case 'ost': return bow({ waves: 'sawtooth', det: [-8, 8], atk: 0.012, rel: 0.05, cut0: 300, cut1: 1900, cutEnd: 300, swell: 0, q: 0.8, gain: 0.23, vib: false, lp: true, decay: 0.11 });
    case 'pizz': return bow({ waves: 'triangle', det: [0], atk: 0.006, rel: 0.12, cut0: 500, cut1: 900, cutEnd: 160, swell: 0, q: 0.5, gain: 0.42, vib: false, lp: true, decay: 0.28 });
    case 'drone': return bow({ waves: 'sawtooth', det: [-5, 0, 7], atk: 1.4, rel: 0.9, cut0: 60, cut1: 190, cutEnd: 120, swell: 0.3, q: 2, gain: 0.2, vib: false, lp: true });
  }
}
