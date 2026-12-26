// What every running part has in common: it can receive calls, die, come back,
// and run slower than usual.

import { TIMES } from '../catalog.js';
import { stream } from '../random.js';
import { Station } from '../station.js';

export class Part {
  constructor(sim, node) {
    this.sim = sim;
    this.id = node.id;
    this.kind = node.kind;
    this.set = node.set;
    this.random = stream(sim.seed, node.id);
    this.alive = true;
    this.diedAt = -Infinity;
    this.slowness = 1;
    this.outs = [];
    this.open = new Set(); // calls that still need an answer
    this.turn = 0;
    this.station = null;
    this.tally = { done: 0, refused: 0 };
  }

  /** Give this part a line and workers. */
  staff(start) {
    this.station = new Station(() => this.sim.now, start, this.set.workers, this.set.limit ?? Infinity);
  }

  configure(set) {
    this.set = set;
    this.station?.resize(set.workers, set.limit ?? Infinity);
  }

  /** To the rest of the system a dead part looks alive until a health check
   *  has had time to notice. */
  get seemsUp() {
    return this.alive || this.sim.now - this.diedAt < TIMES.health;
  }

  kill() {
    if (!this.alive) return;
    this.alive = false;
    this.diedAt = this.sim.now;
    this.station?.clear();
    for (const call of [...this.open]) call.reply('down');
  }

  revive() {
    this.alive = true;
  }

  refuse(call) {
    this.tally.refused++;
    call.reply('refused');
  }

  /** The next of several, each in turn. */
  next(targets) {
    return targets.length ? targets[this.turn++ % targets.length] : null;
  }

  /** Pass a call on and hand back whatever comes of it. */
  relay(call, target, after) {
    if (!target) return call.reply('down');
    this.tally.done++;
    this.sim.call(this, target, call.op, call.ticket, (status, data) => {
      after?.();
      call.reply(status, data);
    });
  }
}
