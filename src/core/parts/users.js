// Everyone out there. Requests arrive at random (a Poisson process), wait a
// limited time, and may be tried again.

import { KEYS, TIMES } from '../catalog.js';
import { exponential, stream, zipf } from '../random.js';
import { Part } from './part.js';

const pickKey = zipf(KEYS, 1.1);
const FIRST_WAIT = 200;

export class Users extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.arrivals = stream(sim.seed, 'arrivals');
    this.dice = stream(sim.seed, 'requests');
    this.plan = 0;
  }

  /** Draw the next arrival. Called again whenever the rate changes, which is
   *  fair because random arrivals have no memory. */
  schedule() {
    const plan = ++this.plan;
    const { rate } = this.sim;
    if (rate <= 0) return;
    this.sim.after(exponential(this.arrivals, 1000 / rate), () => {
      if (plan !== this.plan) return;
      this.arrive();
      this.schedule();
    });
  }

  arrive() {
    const { sim } = this;
    const request = { id: sim.count.born++, op: this.chooseOp(), key: pickKey(this.dice), born: sim.now, tries: 0, known: 0 };
    sim.frame.born++;
    this.attempt(request);
  }

  chooseOp() {
    let u = this.dice();
    for (const [op, share] of Object.entries(this.sim.mix)) {
      if (u < share) return op;
      u -= share;
    }
    return 'read';
  }

  attempt(request) {
    const { sim } = this;
    request.tries++;
    request.known = sim.truth[request.key];
    sim.frame.attempts++;
    const ticket = { request, at: this.id, answered: false, abandoned: false };
    const target = this.next(this.outs.filter((p) => p.seemsUp));
    if (!target) return this.again(request, 'down');
    sim.call(this, target, request.op, ticket, (status, data) => {
      if (ticket.abandoned) return; // too late, nobody is listening
      ticket.answered = true;
      if (status === 'ok') sim.finish(request, 'ok', data);
      else this.again(request, status);
    });
    sim.after(this.set.timeout, () => {
      if (ticket.answered) return;
      ticket.abandoned = true;
      sim.onDrop?.(ticket.at, request);
      this.again(request, 'timeout');
    });
  }

  again(request, status) {
    if (request.tries > this.set.retries) this.sim.finish(request, status);
    else this.sim.after(this.pause(request.tries), () => this.attempt(request));
  }

  /** How long to wait before the next try. */
  pause(tries) {
    const doubled = FIRST_WAIT * 2 ** (tries - 1);
    return { none: TIMES.hop, steady: FIRST_WAIT, growing: doubled, jitter: this.random() * 2 * doubled }[this.set.backoff];
  }
}
