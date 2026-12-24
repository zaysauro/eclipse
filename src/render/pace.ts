/**
 * Picks an internal resolution scale from frame times: drops when frames are late, climbs back when they hold.
 * If lowering the resolution all the way changes nothing, the frame rate is capped from outside (low-power mode, a 30 Hz
 * display, a CPU limit); then resolution is not the problem and full quality comes back.
 */
export class Pace {
  k = 1; cap = 0; private ft: number[] = []; private good = 0; private wait = 2; private since = 99; private first = 0;
  reset() { this.k = 1; this.cap = 0; this.ft = []; this.good = 0; this.wait = 2; this.since = 99; this.first = 0; }
  /** returns true when the scale changed */
  step(ms: number) {
    if (ms > 250) return false; this.ft.push(ms); if (this.ft.length < 50) return false;
    const m = this.ft.sort((a, b) => a - b)[25], o = this.k, late = Math.max(21, this.cap * 1.2), fine = Math.max(18, this.cap * 1.08); this.ft = []; this.since++;
    if (this.cap && m < this.cap * .8) this.cap = 0;
    if (m > late) {
      if (!this.first || this.k === 1) this.first = m;
      if (this.k <= .55 && m > this.first * .92) { this.cap = m; this.k = 1; this.first = 0; this.good = 0; return true; }
      this.good = 0; if (this.since <= 2) this.wait = Math.min(24, this.wait * 2); this.since = 99; this.k = Math.max(.5, this.k * (m > 30 ? .78 : .9));
    } else if (m < fine && this.k < 1 && ++this.good >= this.wait) { this.good = 0; this.since = 0; this.k = Math.min(1, this.k * 1.12); }
    return Math.abs(o - this.k) > .005;
  }
}
