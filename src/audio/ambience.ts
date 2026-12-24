/** Looping ambient beds plus sparse one-shot events for each scene. */
import { type Rig, hold } from './voices.ts';
import { rng } from './theory.ts';
import { type SfxCtx } from './sfx.ts';

export type Scene = 'title' | 'kingdom' | 'garden' | 'orrery' | 'hall' | 'undercroft' | 'arena' | 'ending';

/** src, filter, freq, Q, gain, LFO rate Hz, freq depth, gain depth (0..1), pan */
type Layer = ['white' | 'pink' | 'brown', BiquadFilterType, number, number, number, number, number, number, number];
export type Place = Scene | 'camp' | 'meadow' | 'woods' | 'sanctuary' | 'highlands' | 'gullet' | 'bridge';
type EventKind = 'owl' | 'pecker' | 'leaves' | 'bigbird' | 'crow' | 'ember' | 'cricket' | 'drip' | 'chime' | 'farbell' | 'bird' | 'creak' | 'tock' | 'gear' | 'whisper' | 'thud' | 'gust';
interface Bed { layers: Layer[]; hum?: [number, number][]; events: [EventKind, number, number][] }

const BEDS: Record<Place, Bed> = {
  camp: { layers: [['pink', 'bandpass', 620, 0.8, 0.15, 0.08, 240, 0.5, -0.4], ['white', 'bandpass', 3800, 0.6, 0.025, 0.21, 700, 0.8, 0.4], ['brown', 'lowpass', 150, 0.4, 0.2, 0.05, 30, 0.3, 0]], events: [['bird', 6, 16], ['ember', 1.2, 4], ['farbell', 40, 80]] },
  meadow: { layers: [['white', 'bandpass', 3400, 0.6, 0.05, 0.10, 1100, 0.8, 0.4], ['pink', 'bandpass', 760, 0.7, 0.2, 0.07, 340, 0.6, -0.4]], events: [['bird', 3, 10], ['cricket', 2, 7], ['gust', 10, 22]] },
  bridge: { layers: [['pink', 'bandpass', 480, 1.4, 0.34, 0.11, 260, 0.65, -0.4], ['pink', 'bandpass', 1050, 2.2, 0.12, 0.17, 420, 0.8, 0.5], ['brown', 'lowpass', 120, 0.5, 0.4, 0.05, 30, 0.3, 0]], events: [['gust', 5, 12], ['creak', 12, 26], ['farbell', 24, 50], ['crow', 18, 40]] },
  woods: { layers: [['white', 'bandpass', 2600, 0.5, 0.055, 0.09, 900, 0.8, 0.45], ['pink', 'bandpass', 1100, 0.6, 0.15, 0.06, 420, 0.7, -0.45], ['brown', 'lowpass', 130, 0.4, 0.16, 0.05, 30, 0.3, 0]], events: [['bird', 1.8, 6], ['bigbird', 7, 18], ['pecker', 14, 34], ['leaves', 4, 11], ['owl', 26, 60], ['creak', 16, 36]] },
  sanctuary: { layers: [['pink', 'bandpass', 1500, 0.4, 0.12, 0.07, 300, 0.4, -0.3], ['white', 'bandpass', 4800, 0.7, 0.03, 0.12, 1000, 0.7, 0.4]], hum: [[293.7, 0.0035], [440, 0.002]], events: [['chime', 4, 11], ['bird', 5, 13], ['owl', 22, 48], ['leaves', 8, 18]] },
  highlands: { layers: [['pink', 'bandpass', 420, 1.3, 0.34, 0.08, 230, 0.7, -0.5], ['pink', 'bandpass', 820, 2.4, 0.12, 0.14, 330, 0.85, 0.5], ['brown', 'lowpass', 100, 0.6, 0.36, 0.05, 30, 0.4, 0]], events: [['gust', 4, 10], ['crow', 9, 24], ['ember', 2, 6], ['thud', 28, 60]] },
  gullet: { layers: [['brown', 'lowpass', 110, 0.9, 0.42, 0.05, 25, 0.4, 0], ['pink', 'bandpass', 260, 3.6, 0.12, 0.05, 70, 0.7, 0.4]], hum: [[55, 0.03], [58.3, 0.016]], events: [['drip', 1.1, 3.6], ['drip', 2, 7], ['chime', 14, 30], ['whisper', 20, 44]] },
  title: { layers: [['pink', 'bandpass', 420, 0.8, 0.2, 0.07, 180, 0.5, -0.3], ['brown', 'lowpass', 170, 0.4, 0.3, 0.05, 40, 0.3, 0.2]], events: [['chime', 9, 20]] },
  kingdom: { layers: [['pink', 'bandpass', 520, 0.9, 0.24, 0.09, 260, 0.55, -0.4], ['pink', 'bandpass', 900, 1.6, 0.1, 0.13, 380, 0.7, 0.5], ['brown', 'lowpass', 140, 0.4, 0.34, 0.04, 30, 0.3, 0]], events: [['farbell', 22, 45], ['gust', 9, 18], ['creak', 18, 40]] },
  garden: { layers: [['white', 'bandpass', 4200, 0.7, 0.06, 0.11, 1200, 0.7, 0.4], ['pink', 'bandpass', 1300, 0.6, 0.3, 0.08, 400, 0.5, -0.4]], hum: [[246.9, 0.004], [370, 0.003]], events: [['bird', 3, 9], ['chime', 6, 14]] },
  orrery: { layers: [['brown', 'lowpass', 120, 0.8, 0.34, 0.2, 25, 0.35, 0], ['pink', 'bandpass', 700, 2, 0.06, 0.31, 60, 0.6, 0.3]], hum: [[82.4, 0.03], [123.5, 0.016], [164.8, 0.008]], events: [['tock', 1.25, 1.25], ['gear', 5, 11], ['chime', 12, 24]] },
  hall: { layers: [['brown', 'lowpass', 220, 0.4, 0.26, 0.05, 50, 0.3, -0.2], ['pink', 'bandpass', 340, 3, 0.12, 0.06, 40, 0.6, 0.3]], hum: [[65.4, 0.012]], events: [['whisper', 7, 16], ['drip', 6, 15], ['creak', 20, 45]] },
  undercroft: { layers: [['brown', 'lowpass', 95, 1, 0.5, 0.06, 20, 0.4, 0], ['pink', 'bandpass', 230, 4, 0.14, 0.045, 60, 0.7, 0.4]], hum: [[46.2, 0.05], [49, 0.03]], events: [['drip', 1.8, 6], ['whisper', 12, 26], ['thud', 14, 34]] },
  arena: { layers: [['pink', 'bandpass', 600, 1.6, 0.3, 0.12, 320, 0.6, -0.4], ['brown', 'lowpass', 110, 0.7, 0.5, 0.09, 30, 0.4, 0], ['pink', 'highpass', 3500, 0.4, 0.03, 0.17, 800, 0.8, 0.5]], hum: [[36.7, 0.05]], events: [['gust', 6, 13], ['thud', 12, 26]] },
  ending: { layers: [['pink', 'bandpass', 800, 0.6, 0.36, 0.07, 300, 0.5, -0.3], ['white', 'bandpass', 3600, 0.7, 0.045, 0.12, 900, 0.7, 0.4]], events: [['bird', 5, 12], ['chime', 9, 20]] },
};

export class AmbientBed {
  private out: GainNode; private wet: GainNode;
  private srcs: AudioScheduledSourceNode[] = []; private nodes: AudioNode[] = [];
  private times: number[]; private rnd: () => number; private bed: Bed;
  disposeAt = Infinity;

  constructor(private rig: Rig, scene: Place, dry: AudioNode, wet: AudioNode, fade: number, private sfxCtx: (pan: number, gain: number, out: AudioNode, wet: AudioNode) => SfxCtx) {
    const { ctx, bank } = rig, t = ctx.currentTime;
    this.bed = BEDS[scene]; this.rnd = rng(scene.length * 7 + scene.charCodeAt(0));
    this.out = ctx.createGain(); this.wet = ctx.createGain();
    this.out.connect(dry); this.wet.connect(wet);
    for (const g of [this.out.gain, this.wet.gain]) { g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + Math.max(0.02, fade)); }
    this.bed.layers.forEach(([src, type, f, q, g, rate, df, dg, pan], i) => {
      const s = ctx.createBufferSource(); s.buffer = bank[src]; s.loop = true; s.playbackRate.value = 0.93 + i * 0.05;
      const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
      const a = ctx.createGain(); a.gain.value = g * (1 - dg / 2);
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
      const lf = ctx.createGain(); lf.gain.value = df; const lg = ctx.createGain(); lg.gain.value = (g * dg) / 2;
      lfo.connect(lf); lf.connect(b.frequency); lfo.connect(lg); lg.connect(a.gain);
      s.connect(b); b.connect(a); a.connect(p); p.connect(this.out);
      s.start(t, i * 0.7); lfo.start(t);
      this.srcs.push(s, lfo); this.nodes.push(b, a, p, lf, lg);
    });
    for (const [f, g] of this.bed.hum ?? []) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const a = ctx.createGain(); a.gain.value = g; o.connect(a); a.connect(this.out); o.start(t);
      this.srcs.push(o); this.nodes.push(a);
    }
    this.times = this.bed.events.map(([, lo, hi]) => t + 0.5 + this.rnd() * Math.min(hi, lo + 2));
  }

  schedule(until: number) {
    const now = this.rig.ctx.currentTime;
    if (now >= this.disposeAt - 1) return;
    this.bed.events.forEach(([kind, lo, hi], i) => {
      if (this.times[i] < now - 0.2) this.times[i] = now + this.rnd() * lo;
      while (this.times[i] < until) {
        this.fire(kind, Math.max(now, this.times[i]) - now);
        this.times[i] += lo + this.rnd() * (hi - lo);
      }
    });
  }
  private fire(kind: EventKind, at: number) {
    const R = this.rnd, s = this.sfxCtx(R() * 1.6 - 0.8, 0.6 + R() * 0.4, this.out, this.wet);
    s.at0 = at;
    if (kind === 'drip') { const f = 900 + R() * 900; s.tone({ f, f2: f * 1.7, sw: 0.05, a: 0.002, d: 0.09, g: 0.09, wet: 1 }); }
    else if (kind === 'chime') { const n = [0, 7, 12, 14, 19][Math.floor(R() * 5)]; s.samp('celesta', { m: s.tonic + 72 + n, g: 0.07, wet: 1 }); if (R() < 0.5) s.samp('celesta', { m: s.tonic + 79 + (n % 12 === 7 ? 0 : 7), g: 0.045, at: 0.35, wet: 1 }); }
    else if (kind === 'farbell') s.samp('bell', { m: s.tonic + 48, g: 0.09, lp: 900, wet: 1 });
    else if (kind === 'bird') { const f = 2100 + R() * 1400, n = 2 + Math.floor(R() * 3); for (let k = 0; k < n; k++) s.tone({ f: f * (1 + 0.12 * (k % 2)), f2: f * (0.86 + R() * 0.3), sw: 0.07, a: 0.015, d: 0.12, g: 0.022, at: k * (0.11 + R() * 0.05), wet: 0.9 }); }
    else if (kind === 'bigbird') { const f = 1150 + R() * 500; for (let k = 0; k < 3; k++) s.tone({ w: 'triangle', f: f * (1 - .12 * k), f2: f * (1.18 - .12 * k), sw: 0.12, a: 0.03, d: 0.2, g: 0.03, at: k * 0.24, wet: 1 }); }
    else if (kind === 'owl') for (const [at, h] of [[0, .16], [.42, .1], [.6, .34]]) s.tone({ f: 330, f2: 300, a: 0.05, h, d: 0.16, g: 0.035, at, wet: 1 });
    else if (kind === 'pecker') for (let k = 0; k < 11; k++) s.samp('tick', { rate: 0.42, g: 0.035 * (1 - k * .05), at: k * 0.055, lp: 1800, wet: 0.9 });
    else if (kind === 'crow') for (let k = 0; k < 2 + R() * 2; k++) s.tone({ w: 'sawtooth', f: 520, f2: 430, sw: 0.2, a: 0.02, h: 0.08, d: 0.12, g: 0.045, bp: 1350, q: 3, at: k * 0.36, wet: 0.8, fm: [0.11, 0.6, 1] });
    else if (kind === 'leaves') for (let k = 0; k < 4; k++) s.noise({ type: 'bandpass', f: 3200 + R() * 2500, q: 0.8, a: 0.03, d: 0.1 + R() * 0.12, g: 0.03, at: k * 0.07 + R() * .05, wet: 0.3 });
    else if (kind === 'cricket') for (let k = 0; k < 8; k++) s.tone({ f: 4300, a: 0.004, d: 0.03, g: 0.008, at: k * 0.062, wet: 0.3 });
    else if (kind === 'ember') for (let k = 0; k < 3; k++) s.noise({ type: 'highpass', f: 2200 + R() * 3000, d: 0.02, g: 0.06, at: R() * 0.3, wet: 0.1 });
    else if (kind === 'creak') s.tone({ w: 'sawtooth', f: 70 + R() * 30, f2: 105, sw: 0.7, a: 0.2, d: 0.6, g: 0.05, bp: 640, q: 6, wet: 0.8 });
    else if (kind === 'tock') s.samp('tick', { rate: 0.55, g: 0.07, wet: 0.5 });
    else if (kind === 'gear') for (let k = 0; k < 5; k++) s.samp('tick', { rate: 0.8 + 0.06 * k, g: 0.04, at: k * 0.085, wet: 0.6 });
    else if (kind === 'whisper') s.noise({ type: 'bandpass', f: 1500 + R() * 900, f2: 900, q: 5, a: 0.5, d: 1.2, g: 0.045, wet: 1 });
    else if (kind === 'thud') s.samp('taiko', { rate: 0.55, g: 0.16, lp: 260, wet: 1 });
    else s.noise({ src: 'pink', type: 'bandpass', f: 380, f2: 760, q: 1.8, a: 1.1, d: 2, g: 0.2, wet: 0.3 });
  }

  fadeOut(seconds: number) {
    const t = this.rig.ctx.currentTime;
    for (const g of [this.out.gain, this.wet.gain]) { hold(g, t); g.setTargetAtTime(0, t, seconds / 4); }
    this.disposeAt = t + seconds * 1.4;
  }
  dispose() {
    for (const s of this.srcs) { s.stop(); s.disconnect(); }
    for (const n of this.nodes) n.disconnect();
    this.out.disconnect(); this.wet.disconnect();
  }
}
