import test from 'node:test'; import assert from 'node:assert/strict'; import { Pace } from '../src/render/pace';
/** a machine locked to 60 Hz that needs `full` ms for a frame at full resolution */
const run = (p: Pace, full: number, sec: number) => { let t = 0, n = 0, slow = 0; while (t < sec * 1000) { const c = full * p.k * p.k, ms = Math.ceil(c / 16.7 - 1e-6) * 16.7; t += ms; if (ms > 21) slow++; n++; p.step(ms); } return slow / n; };
test('resolution comes back on a 60 Hz display after a slow start', () => { const p = new Pace(); run(p, 60, 6); assert.ok(p.k < .7); run(p, 9, 40); assert.equal(p.k, 1); });
test('a machine that cannot hold full resolution settles instead of flickering', () => { const p = new Pace(); run(p, 26, 60); const slow = run(p, 26, 120); assert.ok(slow < .08, 'late frames ' + slow); assert.ok(p.k > .6 && p.k < .95); });
test('a frame rate capped from outside keeps full resolution', () => { const p = new Pace(); let t = 0; for (; t < 15000; t += 33.3) p.step(33.3); assert.equal(p.k, 1); assert.ok(p.cap > 30); for (t = 0; t < 30000; t += 33.3) p.step(33.3); assert.equal(p.k, 1); for (t = 0; t < 6000; t += 16.7) p.step(16.7); assert.equal(p.cap, 0); });
