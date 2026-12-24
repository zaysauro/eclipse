/** Picks an internal resolution scale from frame times: drops fast when frames are late, climbs back when they hold, and stops retrying a scale that keeps failing. */
export class Pace {
  k = 1; private ft: number[] = []; private good = 0; private wait = 2; private since = 99;
  reset() { this.k = 1; this.ft = []; this.good = 0; this.wait = 2; this.since = 99; }
  /** returns true when the scale changed */
  step(ms: number) {
    if (ms > 250) return false; this.ft.push(ms); if (this.ft.length < 50) return false;
    const m = this.ft.sort((a, b) => a - b)[25], o = this.k; this.ft = []; this.since++;
    if (m > 21) { this.good = 0; if (this.since <= 2) this.wait = Math.min(24, this.wait * 2); this.since = 99; this.k = Math.max(.5, this.k * (m > 34 ? .78 : .9)); }
    else if (m < 18 && this.k < 1 && ++this.good >= this.wait) { this.good = 0; this.since = 0; this.k = Math.min(1, this.k * 1.12); }
    return Math.abs(o - this.k) > .005;
  }
}
