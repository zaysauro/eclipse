/** Plays one theme: owns its stem buses and walks compiled passes with lookahead. */
import { type Ev, STEMS, type Stem, type Theme, compile, passBeats } from './score.ts';
import { type Rig, hold, play } from './voices.ts';

const SEND: Record<Stem, number> = { bed: 0.42, lead: 0.5, choir: 0.75, perc: 0.22, ost: 0.16, brass: 0.4 };
const COMBAT = new Set<Stem>(['perc', 'ost', 'brass']);
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class ThemePlayer {
  readonly dry: GainNode; readonly wet: GainNode;
  private stems = {} as Record<Stem, GainNode>;
  private targets = {} as Record<Stem, number>;
  private choirIn: GainNode;
  private nodes: AudioNode[] = [];
  private lfos: OscillatorNode[] = [];
  private events: Ev[] = [];
  private idx = 0; private pass = 0; private len = 0;
  private next: { theme: Theme; at: number } | null = null;
  disposeAt = Infinity;

  constructor(private rig: Rig, public theme: Theme, dryOut: AudioNode, wetOut: AudioNode, private passStart: number, fadeIn: number) {
    const { ctx } = rig;
    this.dry = ctx.createGain(); this.wet = ctx.createGain();
    this.dry.connect(dryOut); this.wet.connect(wetOut);
    for (const g of [this.dry.gain, this.wet.gain]) {
      g.setValueAtTime(0, ctx.currentTime);
      g.linearRampToValueAtTime(1, ctx.currentTime + Math.max(0.02, fadeIn));
    }
    for (const s of STEMS) {
      const g = ctx.createGain(), send = ctx.createGain();
      this.targets[s] = COMBAT.has(s) ? 0 : 1;
      g.gain.value = this.targets[s]; send.gain.value = SEND[s];
      g.connect(this.dry); g.connect(send); send.connect(this.wet);
      this.stems[s] = g; this.nodes.push(g, send);
    }
    // formant bank shared by all sung notes, drifting slowly between "ah" and "oh"
    this.choirIn = ctx.createGain(); this.nodes.push(this.choirIn);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09; lfo.start(); this.lfos.push(lfo);
    for (const [f, q, a, drift] of [[620, 5, 1, 110], [1050, 7, 0.55, 150], [2500, 9, 0.2, 0], [3300, 9, 0.12, 0]]) {
      const b = ctx.createBiquadFilter(), g = ctx.createGain();
      b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = a * 2.4;
      this.choirIn.connect(b); b.connect(g); g.connect(this.stems.choir); this.nodes.push(b, g);
      if (drift) { const d = ctx.createGain(); d.gain.value = drift; lfo.connect(d); d.connect(b.frequency); this.nodes.push(d); }
    }
    const body = ctx.createBiquadFilter(), bg = ctx.createGain();
    body.type = 'lowpass'; body.frequency.value = 420; bg.gain.value = 0.35;
    this.choirIn.connect(body); body.connect(bg); bg.connect(this.stems.choir); this.nodes.push(body, bg);
    this.load(theme, 0);
  }

  private load(theme: Theme, pass: number) {
    this.theme = theme; this.pass = pass; this.idx = 0;
    this.events = compile(theme, pass); this.len = passBeats(theme);
  }

  /** Swap theme on the next barline. Returns the time of the change. */
  changeTheme(theme: Theme, notBefore: number): number {
    const beat = 60 / this.theme.bpm, bar = beat * this.theme.meter;
    const n = Math.max(1, Math.ceil((notBefore - this.passStart) / bar - 1e-6));
    const at = Math.min(this.passStart + n * bar, this.passStart + this.len * beat);
    this.next = { theme, at };
    return at;
  }

  setIntensity(x: number) {
    if (this.theme.boss) x = 1;
    const want: Record<Stem, number> = {
      bed: 1 - 0.12 * x, lead: 1 - 0.3 * x, choir: 1, perc: ss(0.08, 0.55, x), ost: ss(0.18, 0.65, x), brass: ss(0.45, 0.9, x),
    };
    const t = this.rig.ctx.currentTime;
    for (const s of STEMS) if (Math.abs(want[s] - this.targets[s]) > 0.004) {
      this.targets[s] = want[s];
      this.stems[s].gain.setTargetAtTime(want[s], t, 0.12);
    }
  }

  schedule(until: number) {
    const { ctx } = this.rig, now = ctx.currentTime;
    if (now >= this.disposeAt) return;
    for (let guard = 0; guard < 4000; guard++) {
      const beat = 60 / this.theme.bpm;
      const end = this.next ? this.next.at : this.passStart + this.len * beat;
      const e = this.events[this.idx];
      const t = e ? this.passStart + e.b * beat : Infinity;
      if (e && t < end - 1e-4) {
        if (t > until) return;
        this.idx++;
        this.emit(e, t, beat, end, now);
        continue;
      }
      if (end > until) return;
      // pass (or theme) boundary
      this.passStart = end;
      if (this.next) {
        const th = this.next.theme; this.next = null;
        this.rig.pool.fadeOwner(this, end, 0.09);
        this.load(th, 0);
        this.setIntensity(1);
      } else this.load(this.theme, this.pass + 1);
    }
  }

  private emit(e: Ev, t: number, beat: number, end: number, now: number) {
    if (COMBAT.has(e.stem) && this.targets[e.stem] < 0.02) return;
    let dur = e.dur * beat;
    if (e.inst === 'piano' || e.inst === 'harp' || e.inst === 'celesta') t += ((e.m * 7919 + this.idx * 104729) % 13) * 0.0011; // loose fingers
    if (t < now) { // the tab stalled: skip short notes, join long ones late
      const late = now - t;
      if (late > 0.04 && dur - late < 0.6) return;
      dur = Math.max(0.05, dur - late); t = now + 0.005;
    }
    if (this.next) dur = Math.min(dur, Math.max(0.05, end - t));
    play(this.rig, e.inst, t, e.m, dur, e.v, e.pan, e.inst === 'choir' ? this.choirIn : this.stems[e.stem], this);
  }

  /** One-off orchestral accent (used for boss phase changes). */
  accent(fn: (perc: AudioNode, brass: AudioNode, choir: AudioNode) => void) { fn(this.stems.perc, this.stems.brass, this.choirIn); }

  fadeOut(seconds: number) {
    const t = this.rig.ctx.currentTime;
    for (const g of [this.dry.gain, this.wet.gain]) {
      hold(g, t);
      g.setTargetAtTime(0, t, seconds / 4);
    }
    this.disposeAt = t + seconds * 1.4;
  }
  dispose() {
    this.rig.pool.fadeOwner(this, this.rig.ctx.currentTime, 0.02);
    for (const o of this.lfos) { o.stop(); o.disconnect(); }
    for (const n of this.nodes) n.disconnect();
    this.dry.disconnect(); this.wet.disconnect();
  }
}
