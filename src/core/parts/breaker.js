// A circuit breaker. It gives every query a short time limit. When half of
// the last queries have failed it opens: calls fail at once and the database
// gets time to recover. Then one query is let through as a test.

import { TIMES } from '../catalog.js';

const MEMORY = 20;

export class Breaker {
  constructor(sim) {
    this.sim = sim;
    this.recent = [];
    this.opensUntil = 0;
    this.testing = false;
  }

  get isOpen() {
    return this.sim.now < this.opensUntil || this.testing;
  }

  allows() {
    if (this.isOpen) return false;
    if (this.opensUntil > 0) this.testing = true; // half open: this is the test
    return true;
  }

  /**
   * Run one query under the time limit. `start` gets a function to report the
   * result with, which returns false if time was already up, and must return
   * what to do when time runs out.
   */
  watch(start) {
    let over = false;
    const test = this.testing;
    const giveUp = start((ok) => {
      if (over) return false;
      over = true;
      this.record(ok, test);
      return true;
    });
    this.sim.after(TIMES.patience, () => {
      if (over) return;
      over = true;
      this.record(false, test);
      giveUp();
    });
  }

  record(ok, test) {
    if (test) {
      this.testing = false;
      this.recent = [];
      this.opensUntil = ok ? 0 : this.sim.now + TIMES.trip;
      return;
    }
    if (this.isOpen) return; // an old query, sent before the breaker opened
    this.recent.push(ok);
    if (this.recent.length > MEMORY) this.recent.shift();
    const failed = this.recent.filter((r) => !r).length;
    if (this.recent.length === MEMORY && failed * 2 >= MEMORY) {
      this.recent = [];
      this.opensUntil = this.sim.now + TIMES.trip;
    }
  }
}
