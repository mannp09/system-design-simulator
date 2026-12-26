// Doing it later: a queue that holds jobs, and workers that take them.

import { TIMES } from '../catalog.js';
import { exponential } from '../random.js';
import { Part } from './part.js';

export class Queue extends Part {
  line = [];

  /** Queued jobs are on disk: they survive the queue being killed. */
  receive(call) {
    this.sim.after(TIMES.enqueue, () => {
      if (call.settled) return;
      if (this.line.length >= this.set.limit) return this.refuse(call);
      this.tally.done++;
      this.sim.count.jobs++;
      this.line.push({ request: call.ticket.request, joined: this.sim.now });
      call.reply('ok');
      this.dispatch();
    });
  }

  /** How long the oldest job has waited. */
  get oldest() {
    return this.line.length ? this.sim.now - this.line[0].joined : 0;
  }

  /** Give jobs to the quietest workers that have a hand free. */
  dispatch() {
    while (this.alive && this.line.length) {
      const free = this.outs.filter((w) => w.alive && w.station.busy < w.station.slots);
      if (!free.length) return;
      free.reduce((a, b) => (b.station.busy < a.station.busy ? b : a)).take(this, this.line.shift());
    }
  }

  /** A worker died holding this job, so it goes back to the front. */
  giveBack(job) {
    this.line.unshift(job);
    this.dispatch();
  }

  revive() {
    super.revive();
    this.dispatch();
  }
}

export class Worker extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.staff((job) => this.work(job));
    this.holding = new Set();
  }

  take(queue, job) {
    this.sim.onHop?.(queue.id, this.id, job.request, 'job', 'job');
    const held = { queue, job };
    this.holding.add(held);
    this.station.offer(held);
  }

  work(held) {
    this.sim.after(exponential(this.random, TIMES.job) * this.slowness, () => {
      if (!this.holding.delete(held)) return; // died meanwhile
      this.station.leave();
      this.tally.done++;
      this.sim.count.jobsDone++;
      held.queue.dispatch();
    });
  }

  kill() {
    if (!this.alive) return;
    super.kill();
    const lost = [...this.holding];
    this.holding.clear();
    for (const { queue, job } of lost) queue.giveBack(job);
  }

  revive() {
    super.revive();
    for (const queue of this.sim.partsOf('queue')) queue.dispatch();
  }
}
