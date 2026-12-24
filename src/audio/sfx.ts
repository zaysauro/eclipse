/** Sound effects: each is a short recipe of layered voices (transient + body + tail). */
import { LEITMOTIF } from './score.ts';
import { midiHz } from './theory.ts';
import { type Rig } from './voices.ts';

interface Common { g: number; at?: number; wet?: number; lp?: number }
interface ToneOpt extends Common { w?: OscillatorType; f: number; f2?: number; sw?: number; a?: number; h?: number; d: number; bp?: number; q?: number; fm?: [ratio: number, index: number, decay: number] }
interface NoiseOpt extends Common { src?: 'white' | 'pink' | 'brown'; type: BiquadFilterType; f: number; f2?: number; q?: number; a?: number; h?: number; d: number }
interface SampOpt extends Common { m?: number; rate?: number; d?: number }
type OneShot = 'taiko' | 'frame' | 'shaker' | 'tick' | 'timp' | 'cym';
type Multi = 'piano' | 'harp' | 'bell' | 'celesta';

/** One trigger. Layers share a panned bus which is torn down with the last layer. */
export class SfxCtx {
  at0 = 0;
  private bus: StereoPannerNode; private live = 0;
  constructor(private rig: Rig, pan: number, private gain: number, out: AudioNode, private wetOut: AudioNode, readonly tonic: number, private k = 1, readonly owner: object = {}) {
    this.bus = rig.ctx.createStereoPanner();
    this.bus.pan.value = Math.max(-1, Math.min(1, pan));
    this.bus.connect(out);
  }

  private layer(sources: AudioScheduledSourceNode[], head: AudioNode, nodes: AudioNode[], o: Common, a: number, h: number, d: number, natural = Infinity) {
    const { ctx, pool } = this.rig, t = ctx.currentTime + this.at0 + (o.at ?? 0), level = o.g * this.gain;
    const out = ctx.createGain(), g = out.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(level, t + a);
    g.setTargetAtTime(0, t + a + h, d / 5);
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.4; head.connect(f); f.connect(out); nodes.push(f); }
    else head.connect(out);
    out.connect(this.bus);
    if (o.wet) { const s = ctx.createGain(); s.gain.value = o.wet; out.connect(s); s.connect(this.wetOut); nodes.push(s); }
    this.live++;
    pool.add({
      out, sources, nodes, start: t, end: t + Math.min(natural, a + h + d * 1.5), level: level * 1.5, owner: this.owner,
      detach: () => { if (--this.live === 0) this.bus.disconnect(); },
    });
  }
  private sweep(p: AudioParam, f: number, f2: number | undefined, sw: number, at: number) {
    const t = this.rig.ctx.currentTime + this.at0 + at;
    p.setValueAtTime(f, t);
    if (f2) p.exponentialRampToValueAtTime(f2, t + sw);
  }

  tone(o: ToneOpt) {
    const { ctx } = this.rig, osc = ctx.createOscillator(), a = o.a ?? 0.003, h = o.h ?? 0, nodes: AudioNode[] = [];
    const sources: AudioScheduledSourceNode[] = [osc];
    osc.type = o.w ?? 'sine';
    this.sweep(osc.frequency, o.f * this.k, o.f2 && o.f2 * this.k, o.sw ?? o.d, o.at ?? 0);
    if (o.fm) {
      const m = ctx.createOscillator(), mg = ctx.createGain(), t = ctx.currentTime + this.at0 + (o.at ?? 0), f = o.f * this.k;
      m.frequency.value = f * o.fm[0];
      mg.gain.setValueAtTime(f * o.fm[1], t); mg.gain.setTargetAtTime(0, t, o.fm[2] / 4);
      m.connect(mg); mg.connect(osc.frequency); sources.push(m); nodes.push(mg);
    }
    let head: AudioNode = osc;
    if (o.bp) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = o.bp; f.Q.value = o.q ?? 3; osc.connect(f); nodes.push(f); head = f; }
    this.layer(sources, head, nodes, o, a, h, o.d);
  }
  noise(o: NoiseOpt) {
    const { ctx, bank } = this.rig, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = bank[o.src ?? 'white']; s.loop = true; s.loopStart = 0; s.playbackRate.value = 0.85 + Math.random() * 0.3;
    f.type = o.type; f.Q.value = o.q ?? 0.7;
    const a = o.a ?? 0.002, h = o.h ?? 0;
    this.sweep(f.frequency, Math.min(15000, o.f * this.k), o.f2 && Math.min(15000, o.f2 * this.k), a + h + o.d, o.at ?? 0);
    s.connect(f);
    this.layer([s], f, [f], o, a, h, o.d);
  }
  samp(name: OneShot | Multi, o: SampOpt) {
    const { ctx, bank } = this.rig, s = ctx.createBufferSource();
    let rate = o.rate ?? 1, buf: AudioBuffer;
    if (name === 'piano' || name === 'harp' || name === 'bell' || name === 'celesta') {
      const m = o.m ?? 60, set = bank[name], n = set.reduce((a, b) => (Math.abs(b[0] - m) < Math.abs(a[0] - m) ? b : a));
      buf = n[1]; rate *= 2 ** ((m - n[0]) / 12); // tuned: no random detune
    } else { buf = bank[name]; rate *= this.k; }
    s.buffer = buf; s.playbackRate.value = rate;
    const natural = buf.duration / rate;
    this.layer([s], s, [], o, 0.001, o.d ? 0 : natural, o.d ?? 0.1, natural);
  }

  // ---- shared gestures
  whoosh(f: number, f2: number, d: number, g: number, q = 1.4) {
    this.noise({ src: 'pink', type: 'bandpass', f, f2, q, a: d * 0.35, d: d * 0.75, g, wet: 0.08 });
  }
  thump(f: number, d: number, g: number) { this.tone({ f: f * 2.6, f2: f, sw: 0.045, a: 0.002, d, g, wet: 0.08 }); }
  clang(f: number, d: number, g: number, wet = 0.3) {
    for (const [r, a, t] of [[1, 1, 1], [1.483, 0.7, 0.75], [2.317, 0.55, 0.5], [3.71, 0.35, 0.3]]) this.tone({ f: f * r, d: d * t, a: 0.001, g: g * a * 0.5, wet });
  }
  notes(inst: Multi, semis: readonly number[], base: number, step: number, g: number, wet = 0.6) {
    semis.forEach((s, i) => this.samp(inst, { m: this.tonic + base + s, g, at: i * step, wet }));
  }
  vowel(f: number, fmt: [number, number], g: number, d: number) {
    const glide = 0.94 + Math.random() * 0.1;
    this.tone({ w: 'sawtooth', f, f2: f * glide, sw: d, a: 0.014, h: d * 0.35, d, g, bp: fmt[0], q: 4.5, wet: 0.12 });
    this.tone({ w: 'sawtooth', f: f * 1.004, f2: f * glide, sw: d, a: 0.016, h: d * 0.3, d: d * 0.9, g: g * 0.45, bp: fmt[1], q: 7, wet: 0.12 });
  }
}

const VOWELS: [number, number][] = [[700, 1150], [480, 1750], [420, 900], [560, 1350], [340, 2050]];
const voice = (f: number, bright: number, g: number) => (s: SfxCtx) => {
  const v = VOWELS[Math.floor(Math.random() * VOWELS.length)];
  s.vowel(f * [1, 1.06, 1.122, 0.94][Math.floor(Math.random() * 4)], [v[0] * bright, v[1] * bright], g, 0.075);
};

const DEFS: Record<string, (s: SfxCtx) => void> = {
  step_stone: (s) => { s.noise({ type: 'bandpass', f: 1500, f2: 700, q: 1.2, d: 0.06, g: 0.3, wet: 0.12 }); s.thump(75, 0.07, 0.2); s.noise({ type: 'highpass', f: 4000, d: 0.03, g: 0.035, at: 0.018 }); },
  step_grass: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 2400, f2: 1300, q: 0.8, a: 0.018, d: 0.11, g: 0.26 }); s.noise({ type: 'highpass', f: 5000, a: 0.02, d: 0.07, g: 0.04, at: 0.035 }); s.thump(62, 0.06, 0.1); },
  swing_light: (s) => { s.whoosh(700, 2600, 0.2, 1.15); s.noise({ type: 'bandpass', f: 3500, f2: 6000, q: 3, a: 0.05, d: 0.1, g: 0.09 }); },
  swing_heavy: (s) => { s.whoosh(260, 1300, 0.4, 1.2, 1.1); s.tone({ w: 'triangle', f: 70, f2: 130, sw: 0.25, a: 0.12, d: 0.2, g: 0.2 }); s.noise({ type: 'bandpass', f: 2200, f2: 4200, q: 3, a: 0.13, d: 0.16, g: 0.13 }); },
  hit_flesh: (s) => { s.noise({ type: 'lowpass', f: 5200, f2: 600, d: 0.07, a: 0.001, g: 0.5 }); s.thump(88, 0.17, 0.55); s.noise({ src: 'pink', type: 'bandpass', f: 520, f2: 260, q: 1.3, d: 0.15, g: 0.7, at: 0.008, wet: 0.12 }); },
  hit_metal: (s) => { s.noise({ type: 'highpass', f: 3200, d: 0.035, a: 0.001, g: 0.35 }); s.clang(910, 0.5, 0.2); s.thump(105, 0.11, 0.38); },
  hit_heavy: (s) => { s.noise({ type: 'lowpass', f: 7000, f2: 300, d: 0.12, a: 0.001, g: 0.6 }); s.samp('taiko', { rate: 0.86, g: 0.62, wet: 0.25 }); s.thump(48, 0.42, 0.55); s.noise({ src: 'brown', type: 'lowpass', f: 700, f2: 120, d: 0.5, g: 0.45, at: 0.02, wet: 0.35 }); },
  block: (s) => { s.noise({ type: 'bandpass', f: 1900, f2: 800, d: 0.05, a: 0.001, g: 0.55 }); s.clang(420, 0.24, 0.24, 0.15); s.thump(92, 0.15, 0.5); },
  parry: (s) => { s.noise({ type: 'highpass', f: 5000, d: 0.04, a: 0.001, g: 0.35 }); s.clang(1480, 0.95, 0.24, 0.6); s.tone({ f: 5920, d: 0.35, g: 0.045, wet: 0.6 }); s.thump(130, 0.12, 0.4); },
  dodge: (s) => { s.whoosh(1700, 420, 0.28, 0.95, 0.9); s.thump(70, 0.07, 0.14); },
  perfect_dodge: (s) => { s.whoosh(2800, 380, 0.45, 0.85, 1); s.notes('celesta', [0, 7, 14], 72, 0.045, 0.24, 0.9); s.tone({ f: 58, f2: 38, a: 0.05, d: 0.6, g: 0.3 }); s.noise({ type: 'bandpass', f: 900, f2: 6500, q: 3, a: 0.32, d: 0.1, g: 0.1, wet: 0.6 }); },

  cast_fire: (s) => { s.noise({ src: 'pink', type: 'lowpass', f: 320, f2: 2800, q: 1, a: 0.24, d: 0.32, g: 0.7, wet: 0.25 }); s.noise({ src: 'brown', type: 'bandpass', f: 190, f2: 420, a: 0.12, d: 0.45, g: 0.6 }); s.tone({ w: 'sawtooth', f: 82, f2: 185, sw: 0.4, a: 0.2, d: 0.22, g: 0.14, lp: 520 }); },
  impact_fire: (s) => { s.noise({ type: 'lowpass', f: 6500, f2: 220, a: 0.002, d: 0.65, g: 0.6, wet: 0.35 }); s.thump(44, 0.5, 0.6); s.noise({ src: 'pink', type: 'bandpass', f: 1300, f2: 450, a: 0.05, d: 0.9, g: 0.32, wet: 0.4 }); for (let i = 0; i < 4; i++) s.noise({ type: 'bandpass', f: 2600 + i * 500, q: 4, d: 0.025, g: 0.22, at: 0.12 + i * 0.07 + Math.random() * 0.05 }); },
  cast_frost: (s) => { s.noise({ type: 'bandpass', f: 7500, f2: 3200, q: 2.4, a: 0.18, d: 0.4, g: 0.16, wet: 0.6 }); s.notes('celesta', [12, 7, 14, 19], 72, 0.06, 0.18, 0.8); s.tone({ f: 420, f2: 880, sw: 0.4, a: 0.2, d: 0.3, g: 0.07, wet: 0.7 }); },
  impact_frost: (s) => { s.noise({ type: 'highpass', f: 3600, d: 0.09, a: 0.001, g: 0.42 }); s.thump(72, 0.22, 0.45); [2310, 3170, 4050, 5230, 6120].forEach((f, i) => s.tone({ f, d: 0.22, a: 0.001, g: 0.075, at: i * 0.021 + Math.random() * 0.02, wet: 0.7 })); s.noise({ type: 'bandpass', f: 5600, f2: 2400, q: 2, a: 0.03, d: 0.55, g: 0.12, at: 0.05, wet: 0.6 }); },
  cast_volt: (s) => { s.tone({ w: 'sawtooth', f: 110, f2: 640, sw: 0.32, a: 0.1, h: 0.12, d: 0.16, g: 0.5, bp: 1800, q: 1.5, fm: [0.37, 2.4, 2], wet: 0.25 }); for (let i = 0; i < 5; i++) s.noise({ type: 'bandpass', f: 3000 + Math.random() * 3500, q: 3, a: 0.001, d: 0.04, g: 0.7, at: i * 0.06 + Math.random() * 0.03, wet: 0.2 }); },
  impact_volt: (s) => { s.noise({ type: 'highpass', f: 1400, a: 0.001, d: 0.11, g: 0.55, wet: 0.35 }); s.tone({ w: 'sawtooth', f: 1900, f2: 70, sw: 0.14, a: 0.001, d: 0.22, g: 0.32, lp: 5200, fm: [1.7, 1.6, 0.3] }); s.thump(58, 0.32, 0.5); s.noise({ src: 'brown', type: 'lowpass', f: 480, f2: 90, a: 0.02, d: 0.85, g: 0.5, at: 0.05, wet: 0.5 }); },
  cast_lumen: (s) => { [0, 7, 12, 16].forEach((n, i) => s.tone({ w: 'triangle', f: midiHz(s.tonic + 60 + n), a: 0.18 + i * 0.05, d: 0.55, g: 0.085, wet: 1 })); s.noise({ type: 'bandpass', f: 2600, f2: 7200, q: 2, a: 0.3, d: 0.25, g: 0.09, wet: 0.7 }); },
  impact_lumen: (s) => { s.noise({ type: 'highpass', f: 2400, a: 0.001, d: 0.07, g: 0.28 }); s.samp('bell', { m: s.tonic + 72, g: 0.4, d: 2, wet: 0.8 }); s.notes('celesta', [12, 16, 19], 72, 0.03, 0.17, 0.9); s.thump(66, 0.36, 0.45); },

  heal: (s) => { s.notes('harp', [0, 4, 7, 11, 14], 60, 0.07, 0.34, 0.8); [0, 7].forEach((n) => s.tone({ f: midiHz(s.tonic + 60 + n), a: 0.35, d: 0.9, g: 0.08, wet: 1 })); s.noise({ type: 'bandpass', f: 4200, f2: 7500, q: 2, a: 0.4, d: 0.5, g: 0.035, wet: 0.9 }); },
  revive: (s) => { s.noise({ type: 'bandpass', f: 500, f2: 5200, q: 1.5, a: 0.55, d: 0.35, g: 0.2, wet: 0.7 }); s.notes('harp', [0, 7, 12, 16, 19, 24], 48, 0.085, 0.36, 0.8); s.samp('bell', { m: s.tonic + 60, g: 0.34, at: 0.55, d: 3, wet: 0.9 }); s.tone({ w: 'triangle', f: midiHz(s.tonic + 48), a: 0.5, d: 1.3, g: 0.13, wet: 0.8 }); },
  stagger: (s) => { s.noise({ type: 'lowpass', f: 8500, f2: 260, a: 0.001, d: 0.32, g: 0.6, wet: 0.35 }); s.samp('taiko', { rate: 0.72, g: 0.68, wet: 0.4 }); s.clang(620, 1.3, 0.24, 0.7); s.tone({ f: 200, f2: 33, sw: 0.65, d: 0.9, g: 0.45 }); s.noise({ type: 'bandpass', f: 6000, f2: 1400, q: 2, a: 0.02, d: 0.7, g: 0.13, at: 0.06, wet: 0.7 }); },
  limit: (s) => {
    s.noise({ type: 'bandpass', f: 280, f2: 5400, q: 1.2, a: 0.5, d: 0.12, g: 0.4, wet: 0.4 });
    s.samp('taiko', { rate: 0.7, g: 0.75, at: 0.52, wet: 0.5 }); s.tone({ f: 130, f2: 36, sw: 0.4, d: 1, g: 0.45, at: 0.52 });
    [0, 7, 12, 15].forEach((n) => s.tone({ w: 'sawtooth', f: midiHz(s.tonic + 48 + n), a: 0.03, h: 0.25, d: 1.1, g: 0.1, at: 0.52, lp: 1900, wet: 0.8 }));
    s.samp('bell', { m: s.tonic + 60, g: 0.34, at: 0.52, d: 3, wet: 0.8 });
  },
  step_leaf: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 3100, f2: 1700, q: 0.7, a: 0.012, d: 0.1, g: 0.22 }); for (let i = 0; i < 3; i++) s.noise({ type: 'highpass', f: 3800 + Math.random() * 2600, d: 0.018, g: 0.07, at: 0.01 + Math.random() * 0.08 }); s.thump(58, 0.06, 0.09); },
  step_ash: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 1500, f2: 800, q: 0.6, a: 0.02, d: 0.13, g: 0.26 }); s.noise({ type: 'bandpass', f: 5200, q: 1.4, d: 0.05, g: 0.05, at: 0.03 }); s.thump(66, 0.07, 0.13); },
  step_water: (s) => { s.noise({ type: 'bandpass', f: 900, f2: 2400, q: 0.9, a: 0.015, d: 0.17, g: 0.24, wet: 0.15 }); for (let i = 0; i < 3; i++) { const f = 500 + Math.random() * 700; s.tone({ f, f2: f * 1.9, sw: 0.05, a: 0.003, d: 0.06, g: 0.05, at: 0.05 + i * 0.045 }); } },
  mail: (s) => { for (let i = 0; i < 3; i++) s.tone({ f: 2600 + Math.random() * 2400, a: 0.001, d: 0.05, g: 0.022, at: i * 0.02 + Math.random() * 0.015 }); s.noise({ type: 'highpass', f: 5200, d: 0.04, g: 0.03 }); },
  cloth: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 1900, f2: 1100, q: 0.6, a: 0.03, d: 0.09, g: 0.05 }); },
  draw: (s) => { s.noise({ type: 'bandpass', f: 2600, f2: 7200, q: 3, a: 0.05, d: 0.2, g: 0.13, wet: 0.2 }); s.tone({ f: 1850, f2: 2500, sw: 0.18, a: 0.05, d: 0.5, g: 0.045, wet: 0.3 }); s.tone({ f: 3720, a: 0.12, d: 0.6, g: 0.02, wet: 0.4 }); },
  sheathe: (s) => { s.noise({ type: 'bandpass', f: 5200, f2: 1900, q: 2.6, a: 0.04, d: 0.18, g: 0.10, wet: 0.15 }); s.thump(120, 0.05, 0.12); s.samp('tick', { rate: 0.7, g: 0.12, at: 0.17 }); },
  gather: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 2600, f2: 1300, q: 0.8, a: 0.03, d: 0.16, g: 0.3 }); s.noise({ type: 'highpass', f: 4500, d: 0.03, g: 0.12, at: 0.12 }); s.samp('harp', { m: s.tonic + 72, g: 0.12, d: 0.5, at: 0.1, wet: 0.4 }); },
  mine: (s) => { for (const at of [0, 0.22]) { s.clang(1450 + at * 700, 0.3, 0.12, 0.25); s.noise({ type: 'bandpass', f: 2400, q: 1, d: 0.05, g: 0.3, at }); s.thump(140, 0.06, 0.25); } },
  dress: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 1500, f2: 2600, q: 1.3, a: 0.09, d: 0.22, g: 0.2 }); s.noise({ src: 'pink', type: 'bandpass', f: 900, f2: 400, q: 0.9, a: 0.03, d: 0.14, g: 0.22, at: 0.28 }); },
  flutter: (s) => { for (let i = 0; i < 9; i++) s.noise({ src: 'pink', type: 'bandpass', f: 1300 + Math.random() * 800, f2: 700, q: 0.8, a: 0.012, d: 0.05, g: 0.2 * (1 - i * 0.07), at: i * 0.062 + Math.random() * 0.02, wet: 0.15 }); },
  call_howl: (s) => { const f = 250 + Math.random() * 60; s.tone({ w: 'triangle', f, f2: f * 1.75, sw: 0.55, a: 0.25, h: 1.1, d: 1.0, g: 0.34, wet: 1, lp: 1700 }); s.tone({ w: 'sawtooth', f: f * 1.005, f2: f * 1.74, sw: 0.6, a: 0.3, h: 1.0, d: 0.9, g: 0.08, bp: 900, q: 3, wet: 1 }); s.tone({ w: 'triangle', f: f * 1.72, f2: f * 1.36, sw: 0.7, a: 0.1, d: 0.8, g: 0.18, at: 1.5, wet: 1 }); },
  call_growl: (s) => { s.tone({ w: 'sawtooth', f: 62, f2: 54, sw: 0.9, a: 0.12, h: 0.7, d: 0.5, g: 0.5, bp: 420, q: 1.6, fm: [0.43, 0.7, 4], wet: 0.25 }); s.noise({ src: 'brown', type: 'bandpass', f: 320, q: 1.4, a: 0.15, h: 0.6, d: 0.5, g: 0.4, wet: 0.2 }); },
  call_grunt: (s) => { for (const at of [0, 0.2, 0.36]) { s.tone({ w: 'sawtooth', f: 96, f2: 74, sw: 0.09, a: 0.01, h: 0.03, d: 0.1, g: 0.4, bp: 520, q: 2, at, wet: 0.2 }); s.noise({ src: 'pink', type: 'bandpass', f: 760, q: 1.3, a: 0.01, d: 0.09, g: 0.16, at }); } },
  call_bleat: (s) => { const f = 430 + Math.random() * 160; s.tone({ w: 'sawtooth', f, f2: f * 0.86, sw: 0.4, a: 0.03, h: 0.22, d: 0.2, g: 0.13, bp: 1250, q: 2.4, fm: [0.034, 0.5, 6], wet: 0.5 }); },
  call_bugle: (s) => { const f = 340 + Math.random() * 40; s.tone({ w: 'sawtooth', f: f * 0.6, f2: f, sw: 0.4, a: 0.12, h: 0.7, d: 0.4, g: 0.2, bp: 980, q: 2, wet: 1 }); s.tone({ f: f * 3, f2: f * 3.6, sw: 0.5, a: 0.3, h: 0.7, d: 0.5, g: 0.09, at: 0.25, wet: 1 }); for (const at of [1.6, 1.9, 2.15]) s.tone({ w: 'sawtooth', f: 120, f2: 90, a: 0.02, d: 0.14, g: 0.24, bp: 540, q: 2, at, wet: 0.6 }); },
  call_yip: (s) => { for (const at of [0, 0.19, 0.36]) s.tone({ w: 'triangle', f: 760, f2: 1180, sw: 0.05, a: 0.008, d: 0.1, g: 0.17, bp: 1500, q: 1.4, at, wet: 0.5 }); },
  call_squeak: (s) => { s.tone({ f: 2100, f2: 2700, sw: 0.05, a: 0.006, d: 0.09, g: 0.07, wet: 0.3 }); s.tone({ f: 2300, f2: 1900, a: 0.006, d: 0.1, g: 0.06, at: 0.13, wet: 0.3 }); },
  call_chime: (s) => { for (const [i, n] of [0, 7, 14].entries()) s.samp('celesta', { m: s.tonic + 72 + n, g: 0.13, at: i * 0.16, wet: 1 }); },
  call_groan: (s) => { s.tone({ w: 'triangle', f: 48, f2: 38, sw: 1.6, a: 0.4, h: 1.0, d: 0.9, g: 0.6, wet: 0.7 }); s.tone({ w: 'sawtooth', f: 72, f2: 57, sw: 1.5, a: 0.4, h: 0.9, d: 0.8, g: 0.18, bp: 260, q: 2, wet: 0.7 }); s.noise({ src: 'pink', type: 'bandpass', f: 420, f2: 260, q: 1, a: 0.5, d: 1, g: 0.12, wet: 0.5 }); },
  call_roar: (s) => { s.tone({ w: 'sawtooth', f: 82, f2: 50, sw: 1.2, a: 0.08, h: 0.7, d: 0.8, g: 0.6, bp: 480, q: 1.2, fm: [0.37, 0.9, 5], wet: 0.7 }); s.tone({ w: 'sawtooth', f: 164, f2: 96, sw: 1.1, a: 0.06, h: 0.5, d: 0.7, g: 0.24, bp: 900, q: 2, fm: [0.21, 0.5, 4], wet: 0.7 }); s.noise({ src: 'brown', type: 'bandpass', f: 520, f2: 200, q: 0.8, a: 0.08, h: 0.6, d: 0.8, g: 0.7, wet: 0.6 }); },
  enemy_alert: (s) => { s.tone({ w: 'sawtooth', f: 210, f2: 330, sw: 0.16, a: 0.03, h: 0.08, d: 0.24, g: 0.42, bp: 760, q: 2, fm: [1.41, 0.7, 0.6], wet: 0.4 }); s.tone({ w: 'triangle', f: 105, f2: 160, a: 0.03, d: 0.25, g: 0.2 }); s.samp('tick', { rate: 0.6, g: 0.25, wet: 0.4 }); },
  enemy_charge: (s) => { s.tone({ w: 'sawtooth', f: 88, f2: 270, sw: 0.75, a: 0.5, h: 0.12, d: 0.18, g: 0.26, lp: 1300, fm: [0.5, 0.6, 3], wet: 0.25 }); s.noise({ type: 'bandpass', f: 380, f2: 3000, q: 3, a: 0.6, d: 0.16, g: 0.32, wet: 0.3 }); s.samp('tick', { g: 0.25, at: 0.7, wet: 0.5 }); },
  enemy_death: (s) => { s.tone({ w: 'sawtooth', f: 250, f2: 52, sw: 0.75, a: 0.02, h: 0.1, d: 0.7, g: 0.46, bp: 620, q: 1.6, fm: [1.51, 0.9, 1], wet: 0.5 }); s.noise({ src: 'pink', type: 'bandpass', f: 2200, f2: 280, q: 0.9, a: 0.05, d: 1, g: 0.45, wet: 0.6 }); s.thump(52, 0.4, 0.4); },
  ally_down: (s) => { s.samp('timp', { rate: 0.75, g: 0.55, d: 1.4, wet: 0.5 }); s.notes('piano', [12, 11, 7], 48, 0.24, 0.42, 0.8); s.tone({ f: 95, f2: 40, d: 0.9, g: 0.3 }); },
  boss_roar: (s) => {
    s.tone({ w: 'sawtooth', f: 92, f2: 48, sw: 1.5, a: 0.13, h: 0.65, d: 1, g: 0.5, bp: 420, q: 1, fm: [0.53, 1.3, 5], wet: 0.55 });
    s.tone({ w: 'sawtooth', f: 139, f2: 63, sw: 1.7, a: 0.18, h: 0.5, d: 1, g: 0.32, bp: 980, q: 1.6, fm: [1.31, 1.1, 5], wet: 0.6 });
    s.noise({ src: 'pink', type: 'bandpass', f: 900, f2: 280, q: 0.8, a: 0.16, h: 0.5, d: 1, g: 0.55, wet: 0.6 }); s.tone({ f: 46, f2: 30, a: 0.1, h: 0.6, d: 1, g: 0.4 });
  },
  boss_slam: (s) => { s.noise({ type: 'lowpass', f: 8000, f2: 160, a: 0.001, d: 0.4, g: 0.65, wet: 0.4 }); s.samp('taiko', { rate: 0.58, g: 0.8, wet: 0.5 }); s.tone({ f: 120, f2: 27, sw: 0.22, a: 0.002, d: 1.3, g: 0.65 }); s.noise({ src: 'brown', type: 'lowpass', f: 900, f2: 90, a: 0.03, d: 1.5, g: 0.55, wet: 0.6 }); for (let i = 0; i < 5; i++) s.noise({ type: 'bandpass', f: 600 + Math.random() * 1500, q: 3, d: 0.06, g: 0.2, at: 0.2 + i * 0.1 + Math.random() * 0.06, wet: 0.4 }); },
  boss_beam: (s) => {
    s.noise({ type: 'bandpass', f: 1100, f2: 4300, q: 1.4, a: 0.35, h: 1, d: 0.5, g: 0.28, wet: 0.45 });
    s.tone({ w: 'sawtooth', f: midiHz(s.tonic + 36), a: 0.3, h: 1.1, d: 0.5, g: 0.26, lp: 1700, fm: [2.01, 1.5, 7], wet: 0.4 });
    s.tone({ w: 'sawtooth', f: midiHz(s.tonic + 43) * 1.004, a: 0.4, h: 1, d: 0.5, g: 0.18, lp: 2300, wet: 0.5 }); s.tone({ f: 52, f2: 38, a: 0.2, h: 1.1, d: 0.6, g: 0.35 });
  },

  ui_move: (s) => { s.samp('tick', { rate: 0.8, g: 0.16, d: 0.05 }); s.tone({ f: 620, d: 0.05, g: 0.05 }); },
  ui_confirm: (s) => { s.samp('celesta', { m: 79, g: 0.2, d: 0.7, wet: 0.35 }); s.samp('celesta', { m: 86, g: 0.18, at: 0.06, d: 0.8, wet: 0.4 }); s.samp('tick', { g: 0.1, d: 0.05 }); },
  ui_cancel: (s) => { s.samp('celesta', { m: 77, g: 0.17, d: 0.5, wet: 0.25 }); s.samp('celesta', { m: 72, g: 0.17, at: 0.06, d: 0.6, wet: 0.3 }); },
  ui_open: (s) => { s.noise({ src: 'pink', type: 'bandpass', f: 900, f2: 2600, q: 1, a: 0.07, d: 0.16, g: 0.24, wet: 0.2 }); s.samp('harp', { m: 67, g: 0.2, d: 0.8, wet: 0.4 }); s.samp('harp', { m: 74, g: 0.18, at: 0.05, d: 0.9, wet: 0.4 }); },
  levelup: (s) => { s.notes('harp', [0, 4, 7, 12, 16, 19, 24], 60, 0.06, 0.32, 0.7); s.samp('bell', { m: s.tonic + 72, g: 0.32, at: 0.44, d: 3, wet: 0.8 }); [0, 7, 16].forEach((n) => s.tone({ w: 'triangle', f: midiHz(s.tonic + 48 + n), a: 0.3, h: 0.3, d: 1, g: 0.09, at: 0.2, wet: 0.9 })); s.samp('timp', { rate: 1, g: 0.25, at: 0.44, d: 1, wet: 0.4 }); },
  camp_bell: (s) => { s.samp('bell', { m: s.tonic + 52, g: 0.42, d: 3.2, wet: 0.5 }); s.clang(620, 0.22, 0.05, 0.4); },
  item: (s) => { s.notes('celesta', [7, 12, 16], 72, 0.065, 0.22, 0.5); },
  chest: (s) => { s.noise({ src: 'brown', type: 'bandpass', f: 260, f2: 460, q: 2, a: 0.1, d: 0.35, g: 1.1, wet: 0.2 }); s.tone({ w: 'sawtooth', f: 78, f2: 124, sw: 0.4, a: 0.1, d: 0.3, g: 0.22, bp: 700, q: 4, wet: 0.2 }); s.samp('frame', { rate: 0.6, g: 0.4, wet: 0.2 }); [0, 7, 14, 16, 19].forEach((n, i) => s.samp('harp', { m: s.tonic + 60 + n, g: 0.3, at: 0.38 + i * 0.07, wet: 0.7 })); },
  save: (s) => { LEITMOTIF.callMajor[0].forEach((n, i) => s.samp('piano', { m: s.tonic + 72 + n, g: 0.36, at: [0, 0.3, 0.42][i], wet: 0.8 })); s.samp('bell', { m: s.tonic + 60, g: 0.16, at: 0.42, d: 3, wet: 0.9 }); s.tone({ f: midiHz(s.tonic + 48), a: 0.4, d: 1.2, g: 0.1, wet: 0.8 }); },
  quest: (s) => { s.samp('timp', { rate: 2 ** (s.tonic / 12), g: 0.32, d: 1.2, wet: 0.4 }); [0, 7, 12, 14].forEach((n, i) => s.samp('piano', { m: s.tonic + 60 + n, g: 0.3, at: i * 0.11, wet: 0.7 })); s.samp('bell', { m: s.tonic + 67, g: 0.2, at: 0.44, d: 3, wet: 0.9 }); },
  lever: (s) => { s.noise({ type: 'bandpass', f: 1100, q: 2, d: 0.05, a: 0.001, g: 0.5, wet: 0.2 }); s.tone({ w: 'sawtooth', f: 62, f2: 96, sw: 0.24, a: 0.05, d: 0.2, g: 0.34, bp: 800, q: 3, wet: 0.2 }); s.clang(330, 0.35, 0.2); s.samp('frame', { rate: 0.55, g: 0.5, at: 0.24, wet: 0.3 }); s.thump(70, 0.2, 0.42); },
  stone_rotate: (s) => { s.noise({ src: 'brown', type: 'bandpass', f: 190, f2: 270, q: 0.9, a: 0.12, h: 0.55, d: 0.3, g: 1.3, wet: 0.3 }); s.noise({ src: 'pink', type: 'bandpass', f: 900, f2: 1250, q: 2, a: 0.1, h: 0.5, d: 0.25, g: 0.28, wet: 0.2 }); s.samp('taiko', { rate: 0.75, g: 0.5, at: 0.82, wet: 0.35 }); },
  beam_on: (s) => { [0, 7, 12].forEach((n, i) => s.tone({ w: 'sawtooth', f: midiHz(s.tonic + 48 + n) * (1 + i * 0.002), a: 0.22, h: 0.35, d: 0.8, g: 0.09, lp: 1500 + i * 900, wet: 0.8 })); s.noise({ type: 'bandpass', f: 1500, f2: 6000, q: 3, a: 0.25, d: 0.3, g: 0.14, wet: 0.6 }); s.samp('celesta', { m: s.tonic + 84, g: 0.2, at: 0.22, wet: 0.9 }); },
  glyph_press: (s) => { s.samp('frame', { rate: 0.5, g: 0.45, wet: 0.3 }); s.noise({ src: 'brown', type: 'lowpass', f: 420, a: 0.02, d: 0.25, g: 0.6, wet: 0.2 }); s.samp('bell', { m: s.tonic + 60, g: 0.24, at: 0.07, d: 1.6, wet: 0.8 }); },
  puzzle_wrong: (s) => { s.samp('piano', { m: s.tonic + 48, g: 0.36, wet: 0.5 }); s.samp('piano', { m: s.tonic + 49, g: 0.34, wet: 0.5 }); s.samp('piano', { m: s.tonic + 54, g: 0.28, at: 0.02, wet: 0.5 }); s.thump(48, 0.35, 0.36); s.noise({ src: 'brown', type: 'lowpass', f: 360, f2: 120, a: 0.02, d: 0.5, g: 0.45, wet: 0.4 }); },
  puzzle_solve: (s) => { // the leitmotif, resolved to major
    LEITMOTIF.callMajor.slice(0, 2).flat().forEach((n, i) => { const at = [0, 0.24, 0.34, 0.56, 0.92][i]; s.samp('harp', { m: s.tonic + 72 + n, g: 0.36, at, wet: 0.8 }); s.samp('celesta', { m: s.tonic + 72 + n, g: 0.15, at, wet: 0.8 }); });
    s.samp('bell', { m: s.tonic + 60, g: 0.26, at: 0.92, d: 4, wet: 0.9 }); [0, 7, 16].forEach((n) => s.tone({ w: 'triangle', f: midiHz(s.tonic + 48 + n), a: 0.5, h: 0.4, d: 1.4, g: 0.075, at: 0.5, wet: 1 }));
  },
  door_open: (s) => { s.samp('taiko', { rate: 0.65, g: 0.55, wet: 0.5 }); s.noise({ src: 'brown', type: 'lowpass', f: 230, f2: 420, a: 0.25, h: 0.9, d: 0.6, g: 0.95, wet: 0.4 }); s.noise({ src: 'pink', type: 'bandpass', f: 700, f2: 1100, q: 2.5, a: 0.3, h: 0.8, d: 0.4, g: 0.2, wet: 0.4 }); s.tone({ w: 'sawtooth', f: 44, f2: 58, sw: 1.4, a: 0.3, h: 0.8, d: 0.4, g: 0.22, lp: 380 }); s.samp('taiko', { rate: 0.5, g: 0.72, at: 1.55, wet: 0.6 }); },
  secret: (s) => { [0, 6, 7, 11, 14, 18].forEach((n, i) => s.samp('celesta', { m: s.tonic + 72 + n, g: 0.21, at: i * 0.095, wet: 0.9 })); s.samp('bell', { m: s.tonic + 55, g: 0.17, at: 0.55, d: 3, wet: 0.9 }); s.noise({ type: 'bandpass', f: 5200, f2: 7800, q: 3, a: 0.4, d: 0.6, g: 0.04, wet: 0.9 }); },

  tactical_on: (s) => { s.tone({ f: 420, f2: 72, sw: 0.45, a: 0.01, d: 0.6, g: 0.3, wet: 0.4 }); s.noise({ src: 'pink', type: 'lowpass', f: 5200, f2: 240, a: 0.03, d: 0.5, g: 0.5, wet: 0.4 }); s.samp('tick', { rate: 0.6, g: 0.3, wet: 0.5 }); s.samp('tick', { rate: 0.5, g: 0.2, at: 0.3, wet: 0.6 }); },
  tactical_off: (s) => { s.tone({ f: 80, f2: 430, sw: 0.24, a: 0.08, d: 0.16, g: 0.26, wet: 0.3 }); s.noise({ src: 'pink', type: 'bandpass', f: 420, f2: 5200, a: 0.17, d: 0.12, g: 0.42, wet: 0.25 }); s.samp('tick', { rate: 0.9, g: 0.25, at: 0.2, wet: 0.4 }); },
  switch_char: (s) => { s.whoosh(900, 3000, 0.18, 0.5); s.samp('harp', { m: s.tonic + 67, g: 0.32, d: 0.7, wet: 0.4 }); s.samp('harp', { m: s.tonic + 72, g: 0.32, at: 0.05, d: 0.9, wet: 0.4 }); },

  voice_ilse: voice(236, 1.12, 0.42),
  voice_teo: voice(132, 0.95, 0.34),
  voice_oriel: voice(182, 1.02, 0.38),
  voice_npc: voice(156, 0.9, 0.26),
};

export const SFX_NAMES: string[] = Object.keys(DEFS);
const UI = /^(ui_|tactical_|voice_|switch_char|item|levelup|save|quest)/;
/** Sounds that belong to the interface: they bypass the tactical low-pass. */
export const isUi = (n: string) => UI.test(n);
/** Big moments briefly push the music down (depth 0..1). */
export const DUCK: Record<string, number> = { limit: 0.55, stagger: 0.4, boss_roar: 0.5, boss_slam: 0.4, boss_beam: 0.35, revive: 0.3, levelup: 0.45, puzzle_solve: 0.6, secret: 0.5, save: 0.5, quest: 0.4, ally_down: 0.4, perfect_dodge: 0.35 };
export const recipe = (name: string) => (Object.prototype.hasOwnProperty.call(DEFS, name) ? DEFS[name] : undefined);
