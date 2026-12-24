/** Sample bank: every buffer is synthesised here once, at unlock. */
import { midiHz, rng } from './theory.ts';

export const SR = 32000;
export interface Bank {
  piano: [number, AudioBuffer][]; harp: [number, AudioBuffer][];
  bell: [number, AudioBuffer][]; celesta: [number, AudioBuffer][];
  taiko: AudioBuffer; frame: AudioBuffer; shaker: AudioBuffer; tick: AudioBuffer; timp: AudioBuffer; cym: AudioBuffer;
  white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer;
}

/** Add a decaying sine using a two-multiply resonator (no per-sample trig). */
function partial(d: Float32Array, f: number, amp: number, t60: number) {
  if (f > SR * 0.42) return;
  const w = (2 * Math.PI * f) / SR, r = Math.pow(0.001, 1 / (t60 * SR));
  const a = 2 * r * Math.cos(w), b = -r * r;
  let y1 = 0, y0 = amp * Math.sin(w);
  const n = Math.min(d.length, Math.ceil(t60 * 1.3 * SR));
  for (let i = 1; i < n; i++) {
    d[i] += y0;
    const y = a * y0 + b * y1;
    y1 = y0; y0 = y;
  }
}
function burst(d: Float32Array, rnd: () => number, amp: number, t60: number, cutoff: number, hp = 0) {
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / SR), h = hp ? 1 - Math.exp((-2 * Math.PI * hp) / SR) : 0;
  const r = Math.pow(0.001, 1 / (t60 * SR));
  let l1 = 0, l2 = 0, lh = 0, e = amp;
  const n = Math.min(d.length, Math.ceil(t60 * 1.3 * SR));
  for (let i = 0; i < n; i++, e *= r) {
    l1 += k * (rnd() * 2 - 1 - l1); l2 += k * (l1 - l2);
    lh += h * (l2 - lh);
    d[i] += (l2 - (hp ? lh : 0)) * e;
  }
}
function drum(d: Float32Array, f0: number, f1: number, sweep: number, t60: number, amp: number) {
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / sweep))) / SR;
    d[i] += Math.sin(ph) * amp * Math.exp((-6.9 * t) / t60);
  }
}
/** Normalise, soften the first instants and fade the end so nothing clicks. */
function finish(ctx: BaseAudioContext, d: Float32Array, peak: number, attackMs: number, rate = SR): AudioBuffer {
  const a = Math.max(1, Math.floor((attackMs / 1000) * rate)), z = Math.floor(rate * 0.02);
  for (let i = 0; i < a; i++) d[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  for (let i = 0; i < z; i++) d[d.length - 1 - i] *= i / z;
  let m = 1e-9;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  const b = ctx.createBuffer(1, d.length, rate);
  b.getChannelData(0).set(d);
  return b;
}

export function buildBank(ctx: BaseAudioContext): Bank {
  const rnd = rng(1871);
  const arr = (s: number) => new Float32Array(Math.floor(s * SR));

  const piano = (m: number): AudioBuffer => {
    const f = midiHz(m), len = m > 76 ? 2.2 : 3.6, d = arr(len);
    const base = Math.min(4.2, 5.2 * Math.pow(0.5, (m - 40) / 26));
    for (let k = 1; k <= 14; k++) {
      const fk = f * k * Math.sqrt(1 + 0.00035 * k * k);
      // felt hammer: steep roll-off, with a node near the 8th partial
      const amp = (Math.exp(-0.42 * (k - 1) * Math.pow(f / 260, 0.45)) * (0.35 + 0.65 * Math.abs(Math.sin((Math.PI * k) / 8.1 + 0.2)))) / Math.pow(k, 0.35);
      const t = base / Math.pow(k, 0.62);
      partial(d, fk * 0.9997, amp * 0.6, t * 0.55); // prompt sound
      partial(d, fk * 1.0004, amp * 0.4, t * 1.5); // after-sound, gently beating
    }
    burst(d, rnd, 0.5, 0.05, 700); // key and felt noise
    return finish(ctx, d, 0.9, 5);
  };
  const harp = (m: number): AudioBuffer => {
    const f = midiHz(m), d = arr(2.6), N = Math.floor(SR / f - 0.5);
    const frac = SR / f - 0.5 - N;
    const line = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) { lp += 0.42 * (rnd() * 2 - 1 - lp); line[i] = lp; }
    // remove DC and notch the pluck point
    const mean = line.reduce((a, b) => a + b, 0) / N, pk = Math.floor(N * 0.31);
    const src = line.map((x, i) => x - mean - 0.7 * (line[(i + pk) % N] - mean));
    line.set(src);
    const g = Math.pow(0.001, 1 / (f * (m > 70 ? 2.2 : 3.6)));
    let prev = 0, ap = 0, apIn = 0;
    const c = (1 - frac) / (1 + frac);
    for (let i = 0; i < d.length; i++) {
      const x = line[i % N];
      d[i] = x;
      const y = g * (0.5 * x + 0.5 * prev);
      prev = x;
      ap = c * (y - ap) + apIn; apIn = y; // fractional-delay allpass keeps it in tune
      line[i % N] = ap;
    }
    return finish(ctx, d, 0.85, 1.5);
  };
  const bell = (m: number): AudioBuffer => {
    const f = midiHz(m), d = arr(5);
    const P: [number, number, number][] = [[0.5, 0.5, 6], [1, 0.8, 4.5], [1.189, 0.45, 3.4], [1.5, 0.22, 2.6], [2, 0.6, 3], [2.52, 0.2, 1.6], [3.01, 0.16, 1.2], [4.1, 0.14, 0.8], [5.4, 0.08, 0.45]];
    for (const [r, a, t] of P) { partial(d, f * r, a, t); partial(d, f * r * 1.0013, a * 0.45, t * 0.9); }
    burst(d, rnd, 0.35, 0.03, 4000, 800);
    return finish(ctx, d, 0.8, 1.5);
  };
  const celesta = (m: number): AudioBuffer => {
    const f = midiHz(m), d = arr(2.2);
    partial(d, f, 1, 2.2); partial(d, f * 2.003, 0.16, 1.1); partial(d, f * 3.98, 0.24, 0.5); partial(d, f * 9.1, 0.08, 0.12);
    burst(d, rnd, 0.25, 0.02, 3000, 500);
    return finish(ctx, d, 0.8, 1.5);
  };
  const multi = (ms: number[], fn: (m: number) => AudioBuffer) => ms.map((m) => [m, fn(m)] as [number, AudioBuffer]);

  const taiko = arr(1.4); drum(taiko, 150, 62, 0.035, 1.1, 1); drum(taiko, 260, 118, 0.02, 0.35, 0.35); burst(taiko, rnd, 1.6, 0.09, 1500); burst(taiko, rnd, 0.5, 0.5, 260);
  const frame = arr(0.5); drum(frame, 320, 190, 0.015, 0.22, 0.7); burst(frame, rnd, 1.3, 0.13, 3600, 500);
  const shaker = arr(0.16); burst(shaker, rnd, 1, 0.1, 11000, 4500);
  const tick = arr(0.12); partial(tick, 2350, 0.6, 0.05); partial(tick, 3710, 0.4, 0.03); burst(tick, rnd, 0.6, 0.012, 7000, 1500);
  const timp = arr(2.2); const tf = midiHz(48);
  drum(timp, tf * 1.06, tf, 0.03, 1.9, 1); partial(timp, tf * 1.504, 0.42, 1.2); partial(timp, tf * 1.98, 0.3, 0.9); partial(timp, tf * 2.44, 0.16, 0.6); burst(timp, rnd, 1.1, 0.06, 1200);
  const cym = arr(3.4);
  { let lp = 0, l2 = 0; for (let i = 0; i < cym.length; i++) { const t = i / SR, e = t < 1.7 ? Math.pow(t / 1.7, 2.6) : Math.exp(-(t - 1.7) * 3.2); const w = rnd() * 2 - 1; lp += 0.5 * (w - lp); l2 += 0.42 * (lp - l2); cym[i] = (lp - l2) * e; } }

  const noise = (kind: number): AudioBuffer => {
    const n = SR * 3, d = new Float32Array(n), x = Math.floor(SR * 0.1), raw = new Float32Array(n + x);
    let b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (let i = 0; i < n + x; i++) {
      const w = rnd() * 2 - 1;
      if (kind === 0) raw[i] = w;
      else if (kind === 1) { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; raw[i] = b0 + b1 + b2 + w * 0.1848; }
      else { br = 0.995 * br + w * 0.1; raw[i] = br; }
    }
    // crossfade the tail into the head so the loop has no seam
    for (let i = 0; i < n; i++) d[i] = i < x ? raw[i] * Math.sqrt(i / x) + raw[n + i] * Math.sqrt(1 - i / x) : raw[i];
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
    const b = ctx.createBuffer(1, n, SR), o = b.getChannelData(0);
    for (let i = 0; i < n; i++) o[i] = (d[i] * 0.95) / m;
    return b;
  };

  return {
    piano: multi([38, 45, 52, 59, 66, 73, 80, 87], piano), harp: multi([42, 50, 58, 66, 74, 82], harp),
    bell: multi([60, 72], bell), celesta: multi([72, 84], celesta),
    taiko: finish(ctx, taiko, 0.95, 0.5), frame: finish(ctx, frame, 0.9, 0.3), shaker: finish(ctx, shaker, 0.8, 4),
    tick: finish(ctx, tick, 0.8, 0.2), timp: finish(ctx, timp, 0.95, 1), cym: finish(ctx, cym, 0.8, 1),
    white: noise(0), pink: noise(1), brown: noise(2),
  };
}

/** Cathedral impulse: sparse early reflections, then noise that darkens as it decays. */
export function buildImpulse(ctx: BaseAudioContext, seconds = 3.6): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = rng(77 + ch * 13), d = b.getChannelData(ch), pre = Math.floor(0.022 * sr);
    let l1 = 0, l2 = 0, k = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      if ((i & 63) === 0 || i === pre) k = 1 - Math.exp((-2 * Math.PI * (500 + 6500 * Math.exp(-t * 1.9))) / sr);
      l1 += k * (rnd() * 2 - 1 - l1); l2 += k * (l1 - l2);
      d[i] = l2 * Math.min(1, t / 0.05) * Math.exp((-6.9 * t) / (seconds * 0.92)) * (1 / Math.sqrt(k));
    }
    for (let j = 0; j < 9; j++) d[pre + Math.floor((0.004 + rnd() * 0.075) * sr)] += (rnd() < 0.5 ? -1 : 1) * 0.5 * (1 - j / 12);
    const z = Math.floor(0.05 * sr);
    for (let i = 0; i < z; i++) d[n - 1 - i] *= i / z;
  }
  return b;
}
