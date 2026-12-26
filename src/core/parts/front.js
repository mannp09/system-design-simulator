// The front door: the CDN, the rate limiter and the load balancer. They hold
// no line of their own. They only decide where a request goes.

import { EDGE_HITS, TIMES } from '../catalog.js';
import { Part } from './part.js';

const up = (parts) => parts.filter((p) => p.seemsUp);

export class Cdn extends Part {
  receive(call) {
    if (call.op === 'image' && this.random() < EDGE_HITS) {
      this.tally.done++;
      this.sim.after(TIMES.edge, () => call.reply('ok'));
    } else {
      this.relay(call, this.next(up(this.outs)));
    }
  }
}

/** A token bucket: tokens drip in at a steady rate, and each request takes one. */
export class Limiter extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.tokens = node.set.burst;
    this.filled = sim.now;
  }

  receive(call) {
    const { now } = this.sim;
    this.tokens = Math.min(this.set.burst, this.tokens + ((now - this.filled) / 1000) * this.set.rate);
    this.filled = now;
    if (this.tokens < 1) return this.refuse(call);
    this.tokens--;
    this.relay(call, this.next(up(this.outs)));
  }
}

export class Balancer extends Part {
  load = new Map(); // how many requests each server still owes an answer

  receive(call) {
    const { load } = this;
    const target = this.pick(up(this.outs));
    if (target) load.set(target, (load.get(target) ?? 0) + 1);
    this.relay(call, target, () => load.set(target, load.get(target) - 1));
  }

  pick(targets) {
    const owed = (p) => this.load.get(p) ?? 0;
    const quieter = (a, b) => (owed(b) < owed(a) ? b : a);
    if (targets.length < 2 || this.set.policy === 'round') return this.next(targets);
    if (this.set.policy === 'least') {
      // Start from a different server each time so that ties are shared out.
      const start = this.turn++ % targets.length;
      return [...targets.slice(start), ...targets.slice(0, start)].reduce(quieter);
    }
    const first = Math.floor(this.random() * targets.length);
    const second = (first + 1 + Math.floor(this.random() * (targets.length - 1))) % targets.length;
    return quieter(targets[first], targets[second]);
  }

  kill() {
    super.kill();
    this.load = new Map();
  }
}
