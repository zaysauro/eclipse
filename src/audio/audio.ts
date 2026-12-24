/**
 * AudioEngine: everything the game hears, synthesised with WebAudio.
 *
 *   music/ambience/sfx --(dry + reverb sends)--> world bus -> tactical low-pass --+
 *   ui ---------------------------------------------------------------------------+-> compressor -> limiter -> soft clip
 */
import { AmbientBed, type Scene, type Place } from './ambience.ts';
import { buildBank, buildImpulse } from './bank.ts';
import { ThemePlayer } from './player.ts';
import { THEMES } from './score.ts';
import { DUCK, SFX_NAMES, SfxCtx, isUi, recipe } from './sfx.ts';
import { noteMidi } from './theory.ts';
import { type Rig, hold, makeRig } from './voices.ts';

export { SFX_NAMES };
export type { Scene };
export interface Volumes { master: number; music: number; sfx: number; ambience: number }
export interface SfxOpts { x?: number; y?: number; z?: number; gain?: number; pitch?: number }

const LOOKAHEAD = 0.35;
const CEILING = 0.96;
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

interface Graph {
  world: BiquadFilterNode; worldGain: GainNode; master: GainNode; reverb: ConvolverNode;
  musicDry: GainNode; musicWet: GainNode; duck: GainNode; duckWet: GainNode;
  sfxDry: GainNode; sfxWet: GainNode; uiDry: GainNode; uiWet: GainNode; ambDry: GainNode; ambWet: GainNode;
}

export class AudioEngine {
  private ctx: BaseAudioContext | null = null;
  private rig: Rig | null = null;
  private g: Graph | null = null;
  private vol: Volumes = { master: 0.85, music: 0.62, sfx: 0.95, ambience: 0.7 };
  private scene: Scene | '' = '';
  private want = 0; private intensity = 0;
  private boss: 0 | 1 | 2 | 3 = 0;
  private tactical = false;
  private player: ThemePlayer | null = null; private oldPlayers: ThemePlayer[] = [];
  private bed: AmbientBed | null = null; private oldBeds: AmbientBed[] = [];
  private place: Place | '' = ''; private spots: { x: number; z: number; r: number; g: number; hz: number; out: GainNode | null; pan?: StereoPannerNode }[] = [];
  private listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  private lastHit = new Map<string, number>();

  /** Create or resume the realtime context. Call from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const w = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const AC = w.AudioContext ?? w.webkitAudioContext;
      if (!AC) return;
      let ctx: AudioContext;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
      this.attach(ctx);
      // keeps the music alive if rendering stalls; update() does the same job every frame
      setInterval(() => this.pump(), 100);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
        (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
      });
    }
    const c = this.ctx as AudioContext;
    if (c.state !== 'running' && c.state !== 'closed' && 'resume' in c) c.resume().catch(() => {});
  }

  /** Build the graph on any context (an OfflineAudioContext when testing). */
  attach(ctx: BaseAudioContext): void {
    if (this.ctx) return;
    this.ctx = ctx;
    const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };

    const master = gain(this.vol.master);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.012; comp.release.value = 0.22;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5; limiter.knee.value = 2; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.09;
    // final safety: linear to 0.75, then bends to a hard ceiling. Input is halved so the curve covers +/-2.
    const clip = ctx.createWaveShaper(), curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = CEILING - 0.75;
      curve[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + k * Math.tanh((a - 0.75) / k));
    }
    clip.curve = curve;
    const half = gain(0.5);
    // WebAudio compressors add make-up gain; `trim` keeps headroom so the limiter only catches peaks
    const trim = gain(0.62);
    const dcBlock = ctx.createBiquadFilter(); dcBlock.type = 'highpass'; dcBlock.frequency.value = 24; dcBlock.Q.value = 0.5;
    master.connect(dcBlock); dcBlock.connect(comp); comp.connect(trim); trim.connect(limiter); limiter.connect(half); half.connect(clip); clip.connect(ctx.destination);

    const world = ctx.createBiquadFilter(); world.type = 'lowpass'; world.frequency.value = 19000; world.Q.value = 0.5;
    const worldGain = gain();
    world.connect(worldGain); worldGain.connect(master);

    const reverb = ctx.createConvolver(), ret = gain(1.0), low = ctx.createBiquadFilter();
    reverb.buffer = buildImpulse(ctx); low.type = 'highpass'; low.frequency.value = 130; // keep the hall out of the bass
    low.connect(reverb); reverb.connect(ret); ret.connect(world);

    const v = this.vol;
    const musicDry = gain(v.music), musicWet = gain(v.music), duck = gain(), duckWet = gain();
    const sfxDry = gain(v.sfx), sfxWet = gain(v.sfx * 0.7), uiDry = gain(v.sfx), uiWet = gain(v.sfx * 0.6);
    const ambDry = gain(v.ambience), ambWet = gain(v.ambience);
    musicDry.connect(duck); duck.connect(world); musicWet.connect(duckWet); duckWet.connect(low);
    sfxDry.connect(world); sfxWet.connect(low); uiDry.connect(master); uiWet.connect(low);
    ambDry.connect(world); ambWet.connect(low);
    this.g = { world, worldGain, master, reverb, musicDry, musicWet, duck, duckWet, sfxDry, sfxWet, uiDry, uiWet, ambDry, ambWet };
    this.rig = makeRig(ctx, buildBank(ctx));

    if (this.tactical) this.applyTactical();
    if (this.scene) { this.startBed(this.place || this.scene); this.startTheme(); }
    this.pump();
  }

  setVolumes(v: Partial<Volumes>): void {
    for (const k of ['master', 'music', 'sfx', 'ambience'] as const) this.vol[k] = clamp01(num(v?.[k], this.vol[k]));
    if (!this.g || !this.ctx) return;
    const t = this.ctx.currentTime, o = this.vol, g = this.g;
    const set = (n: GainNode, x: number) => n.gain.setTargetAtTime(x, t, 0.03);
    set(g.master, o.master); set(g.musicDry, o.music); set(g.musicWet, o.music);
    set(g.sfxDry, o.sfx); set(g.sfxWet, o.sfx * 0.7); set(g.uiDry, o.sfx); set(g.uiWet, o.sfx * 0.6);
    set(g.ambDry, o.ambience); set(g.ambWet, o.ambience);
  }

  /** Where we are, by ear: the bed changes with the ground, the music only with the chapter. */
  setPlace(p: Place): void { if (p === this.place) return; this.place = p; if (this.rig) this.startBed(p); }
  /** Standing sources of sound: falls, streams, fires. They are heard before they are seen. */
  setSpots(l: { x: number; z: number; r: number; g: number; hz: number }[]): void { this.spots = l.map(o => ({ ...o, out: null })); }
  private tendSpots() {
    if (!this.rig || !this.g || !this.ctx) return; const t = this.ctx.currentTime, L = this.listener;
    for (const s of this.spots) { const dx = s.x - L.x, dz = s.z - L.z, d = Math.hypot(dx, dz), k = Math.max(0, 1 - d / s.r); if (!s.out) { if (k <= 0 || d > 1000) continue; const n = this.ctx.createBufferSource(), lo = this.ctx.createBiquadFilter(), hi = this.ctx.createBiquadFilter(); n.buffer = this.rig.bank.pink; n.loop = true; n.playbackRate.value = .9 + Math.random() * .2; lo.type = 'lowpass'; lo.frequency.value = s.hz; hi.type = 'highpass'; hi.frequency.value = s.hz * .12; s.out = this.ctx.createGain(); s.out.gain.value = 0; s.pan = this.ctx.createStereoPanner(); n.connect(lo); lo.connect(hi); hi.connect(s.out); s.out.connect(s.pan); s.pan.connect(this.g.ambDry); n.start(t, Math.random()); } s.out.gain.setTargetAtTime(s.g * k * k, t, .15); s.pan!.pan.setTargetAtTime(d > .1 ? (dx * L.rx + dz * L.rz) / d * .8 * Math.min(1, d / 5) : 0, t, .15); }
  }

  setScene(scene: Scene, place: Place = scene): void {
    if (scene === this.scene) return this.setPlace(place);
    if (!Object.prototype.hasOwnProperty.call(THEMES, scene)) return;
    this.scene = scene;
    const moved = place !== this.place; this.place = place;
    if (!this.rig) return;
    if (moved) this.startBed(place);
    if (!this.boss) this.startTheme();
  }

  setIntensity(x: number): void { this.want = clamp01(num(x, 0)); }

  setBossPhase(p: 0 | 1 | 2 | 3): void {
    if (p === this.boss || ![0, 1, 2, 3].includes(p)) return;
    const was = this.boss;
    this.boss = p;
    if (!this.rig || !this.ctx) return;
    if (was && p && this.player) {
      const now = this.ctx.currentTime;
      // everything up to `now + LOOKAHEAD` is already scheduled, so modulate on the first barline after it
      const at = this.player.changeTheme(THEMES[`boss${p}`], now + Math.max(LOOKAHEAD, 0.9));
      this.transition(this.player, at - now, p);
    } else if (this.scene || p) this.startTheme(p ? 0.5 : 2.5);
  }

  setTactical(on: boolean): void {
    if (on === this.tactical) return;
    this.tactical = on;
    this.applyTactical();
  }

  setListener(x: number, y: number, z: number, fx: number, _fy: number, fz: number): void {
    const l = this.listener, n = Math.hypot(fx, fz);
    if (![x, y, z].every(Number.isFinite)) return;
    l.x = x; l.y = y; l.z = z;
    if (n > 1e-5) { l.rx = -fz / n; l.rz = fx / n; } // right = forward x up (Y up, right-handed)
  }

  sfx(name: string, opts: SfxOpts = {}): void {
    const def = recipe(name);
    if (!def || !this.rig || !this.g || !this.ctx) return;
    if (this.ctx.state === 'suspended' && 'resume' in this.ctx && !('startRendering' in this.ctx)) return; // do not pile up while paused
    const t = this.ctx.currentTime, last = this.lastHit.get(name);
    if (last !== undefined && t - last < 0.03) return; // identical sounds in one frame only add phasing
    let pan = 0, gain = Math.max(0, Math.min(2, num(opts?.gain, 1)));
    if (opts && (opts.x !== undefined || opts.z !== undefined || opts.y !== undefined)) {
      const l = this.listener;
      const dx = num(opts.x, l.x) - l.x, dy = num(opts.y, l.y) - l.y, dz = num(opts.z, l.z) - l.z;
      const d = Math.hypot(dx, dy, dz);
      pan = d > 0.01 ? ((dx * l.rx + dz * l.rz) / d) * 0.85 * Math.min(1, d / 3) : 0;
      gain *= 7 / (7 + Math.max(0, d - 5)); // third-person camera: full level inside 5 m
      if (d > 90) return;
    }
    if (gain < 0.004) return;
    this.lastHit.set(name, t);
    const ui = isUi(name), k = num(opts?.pitch, 1) * (ui ? 1 : 0.955 + Math.random() * 0.09);
    gain *= ui ? 1 : 0.92 + Math.random() * 0.14;
    const s = new SfxCtx(this.rig, pan, gain, ui ? this.g.uiDry : this.g.sfxDry, ui ? this.g.uiWet : this.g.sfxWet, this.tonic(), Math.max(0.25, Math.min(4, k)));
    def(s);
    const depth = DUCK[name];
    if (depth) for (const n of [this.g.duck, this.g.duckWet]) {
      hold(n.gain, t);
      n.gain.setTargetAtTime(1 - depth * Math.min(1, gain), t, 0.03);
      n.gain.setTargetAtTime(1, t + 0.45, 0.5);
    }
  }

  update(dt: number): void {
    dt = Math.max(0, Math.min(0.25, num(dt, 0)));
    // rise quickly into a fight, fall slowly out of it
    const tau = this.want > this.intensity ? 0.7 : 2.4;
    this.intensity += (this.want - this.intensity) * (1 - Math.exp(-dt / tau));
    if (Math.abs(this.want - this.intensity) < 0.002) this.intensity = this.want;
    this.tendSpots();
    this.pump();
  }

  stats(): { voices: number; scene: string; intensity: number } {
    this.rig?.pool.prune();
    return { voices: this.rig?.pool.count ?? 0, scene: this.scene, intensity: this.intensity };
  }

  // ------------------------------------------------------------------ internals

  private pump() {
    if (!this.ctx || !this.rig) return;
    const now = this.ctx.currentTime, until = now + LOOKAHEAD;
    for (const p of this.oldPlayers) if (now >= p.disposeAt) p.dispose();
    this.oldPlayers = this.oldPlayers.filter((p) => now < p.disposeAt);
    for (const b of this.oldBeds) if (now >= b.disposeAt) b.dispose();
    this.oldBeds = this.oldBeds.filter((b) => now < b.disposeAt);
    this.player?.setIntensity(this.intensity);
    this.player?.schedule(until);
    this.bed?.schedule(until);
    this.rig.pool.prune();
  }

  private startTheme(fadeIn = 2.2) {
    if (!this.rig || !this.g || !this.ctx) return;
    const theme = this.boss ? THEMES[`boss${this.boss}`] : this.scene ? THEMES[this.scene] : null;
    if (!theme) return;
    const first = !this.player;
    if (this.player) { this.player.fadeOut(this.boss ? 1.2 : 3); this.oldPlayers.push(this.player); }
    // never let more than two outgoing themes ring at once
    while (this.oldPlayers.length > 2) this.oldPlayers.shift()!.dispose();
    const lead = first ? 0.15 : this.boss ? 0.7 : 0.9;
    this.player = new ThemePlayer(this.rig, theme, this.g.musicDry, this.g.musicWet, this.ctx.currentTime + lead, first ? 0.6 : fadeIn);
    this.player.setIntensity(this.intensity);
    if (this.boss) this.transition(this.player, lead, this.boss);
  }

  /** Riser into the barline, then a tutti downbeat. */
  private transition(player: ThemePlayer, wait: number, phase: number) {
    player.accent((perc, brass, choir) => {
      const mk = (out: AudioNode) => new SfxCtx(this.rig!, 0, 1, out, this.g!.musicWet, this.tonic(), 1, player);
      const rise = Math.max(0.2, wait - 0.05);
      mk(perc).noise({ type: 'bandpass', f: 400, f2: 5000, q: 1.2, a: rise, d: 0.2, g: 0.22, wet: 0.3 });
      const hit = mk(perc); hit.at0 = wait;
      hit.samp('taiko', { rate: 0.7, g: 0.8, wet: 0.4 });
      hit.samp('timp', { m: 48, rate: 2 ** (((this.tonic() + 6) % 12 - 6) / 12), g: 0.6, wet: 0.3 });
      const low = mk(brass); low.at0 = wait;
      low.tone({ w: 'sawtooth', f: 440 * 2 ** ((this.tonic() + 36 - 69) / 12), a: 0.04, h: 0.8, d: 1.4, g: 0.24, lp: 1100, wet: 0.4 });
      if (phase > 1) {
        const sing = mk(choir); sing.at0 = wait;
        for (const n of phase === 3 ? [0, 7, 12] : [0, 12]) sing.tone({ w: 'sawtooth', f: 440 * 2 ** ((this.tonic() + 60 + n - 69) / 12), a: 0.15, h: 1, d: 1.6, g: 0.16 });
      }
    });
  }

  private startBed(scene: Place) {
    if (!this.rig || !this.g) return;
    if (this.bed) { this.bed.fadeOut(3); this.oldBeds.push(this.bed); }
    while (this.oldBeds.length > 2) this.oldBeds.shift()!.dispose();
    this.bed = new AmbientBed(this.rig, scene, this.g.ambDry, this.g.ambWet, 2.5,
      (pan, gain, out, wet) => new SfxCtx(this.rig!, pan, gain, out, wet, this.tonic()));
  }

  private applyTactical() {
    if (!this.g || !this.ctx) return;
    const t = this.ctx.currentTime, on = this.tactical;
    this.g.world.frequency.setTargetAtTime(on ? 620 : 19000, t, on ? 0.09 : 0.14);
    this.g.worldGain.gain.setTargetAtTime(on ? 0.6 : 1, t, 0.1);
  }

  /** Pitch class of the current key: tuned effects always agree with the music. */
  private tonic(): number {
    const th = this.boss ? THEMES[`boss${this.boss}`] : THEMES[this.scene || 'title'];
    return noteMidi(th.tonic) % 12;
  }
}
