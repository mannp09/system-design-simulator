// The simulator. It jumps from one event to the next on its own clock, knows
// nothing about the screen, and gives the same answer every time for the same
// design and seed.

import { KEYS, TIMES } from './catalog.js';
import { Agenda } from './agenda.js';
import { Balancer, Cdn, Limiter } from './parts/front.js';
import { Queue, Worker } from './parts/pipeline.js';
import { Server } from './parts/server.js';
import { Cache, Store } from './parts/stores.js';
import { Users } from './parts/users.js';

const PARTS = { users: Users, cdn: Cdn, limiter: Limiter, balancer: Balancer, server: Server, cache: Cache, database: Store, replica: Store, queue: Queue, worker: Worker };

export const FRAME = 250; // the page and the goals read the system this often
const KEPT = 480; // frames kept, two minutes

/** One question from one part to another, answered exactly once. */
class Call {
  constructor(sim, from, to, op, ticket, done, data) {
    Object.assign(this, { sim, from, to, op, ticket, done, data, settled: false });
  }

  reply(status, data) {
    if (this.settled) return;
    this.settled = true;
    this.to.open.delete(this);
    this.sim.onHop?.(this.to.id, this.from.id, this.ticket.request, status, this.op);
    this.sim.after(TIMES.hop, () => this.done(status, data));
  }
}

export class Sim {
  /**
   * @param {object} design
   * @param {{seed?: number, traffic?: number, mix?: object}} [options]
   *   traffic in requests a second; mix as shares, such as {read: 0.9, write: 0.1}
   */
  constructor(design, { seed = 1, traffic = 50, mix = { read: 1 } } = {}) {
    this.seed = seed;
    this.mix = mix;
    this.now = 0;
    this.traffic = traffic;
    this.surge = 1;
    this.agenda = new Agenda();
    this.truth = new Int32Array(KEYS); // newest version of each key a user was told about
    this.count = { born: 0, ok: 0, timeout: 0, refused: 0, error: 0, jobs: 0, jobsDone: 0 };
    this.frames = [];
    this.marks = [];
    this.frame = this.blank();
    this.parts = new Map();
    // Set by whoever wants to watch.
    this.onHop = null; // (from, to, request, status, op)
    this.onDrop = null; // (where, request): the user gave up
    this.onFrame = null; // (frame)
    this.apply(design);
    this.after(FRAME, () => this.closeFrame());
  }

  // ------------------------------------------------------------- the clock

  after(delay, run) {
    this.agenda.add(this.now + delay, run);
  }

  /** Run everything due in the next `ms` milliseconds. */
  advance(ms) {
    const until = this.now + ms;
    while (this.agenda.next <= until) {
      const event = this.agenda.take();
      this.now = event.at;
      event.run();
    }
    this.now = until;
  }

  // ------------------------------------------------------------ the design

  /** Change the running system to match a design, without a restart. */
  apply(design) {
    const wanted = new Set(design.nodes.map((n) => n.id));
    for (const part of [...this.parts.values()]) {
      if (wanted.has(part.id)) continue;
      part.kill();
      this.parts.delete(part.id);
    }
    for (const node of design.nodes) {
      const part = this.parts.get(node.id);
      if (part) part.configure(node.set);
      else this.parts.set(node.id, new PARTS[node.kind](this, node));
    }
    for (const part of this.parts.values()) part.outs = design.wires.filter(([a]) => a === part.id).map(([, b]) => this.parts.get(b));
    for (const queue of this.partsOf('queue')) queue.dispatch();
    if (!this.started) {
      this.started = true;
      this.users.schedule();
    }
  }

  get users() {
    return this.partsOf('users')[0];
  }

  partsOf(kind) {
    return [...this.parts.values()].filter((p) => p.kind === kind);
  }

  /** The part that takes writes: the database, or a replica that has taken
   *  over from it. */
  primary() {
    const [database] = this.partsOf('database');
    if (!database || database.alive || this.now - database.diedAt < TIMES.failover) return database;
    return database.outs.find((p) => p.alive) ?? database;
  }

  // ------------------------------------------------------- pushing it around

  get rate() {
    return this.traffic * this.surge;
  }

  setTraffic(traffic) {
    if (traffic === this.traffic) return;
    this.traffic = traffic;
    this.users.schedule();
  }

  spike(factor, ms) {
    this.surge = factor;
    this.marks.push('Spike');
    this.users.schedule();
    this.after(ms, () => {
      this.surge = 1;
      this.users.schedule();
    });
  }

  kill(id) {
    const part = this.parts.get(id);
    if (!part?.alive || part.kind === 'users') return;
    part.kill();
    this.marks.push('Killed');
  }

  revive(id) {
    const part = this.parts.get(id);
    if (part && !part.alive) part.revive();
  }

  /** Off and on again, faster than any health check. Memory is lost. */
  restart(id) {
    const cache = this.parts.get(id);
    if (cache?.kind !== 'cache') return;
    cache.empty();
    this.marks.push('Restart');
  }

  slow(id, factor, ms) {
    const part = this.parts.get(id);
    if (!part) return;
    part.slowness = factor;
    this.marks.push('Slow');
    this.after(ms, () => {
      part.slowness = 1;
    });
  }

  // --------------------------------------------------------------- messages

  call(from, to, op, ticket, done, data) {
    const call = new Call(this, from, to, op, ticket, done, data);
    this.onHop?.(from.id, to.id, ticket.request, 'go', op);
    this.after(TIMES.hop, () => {
      ticket.at = to.id;
      if (!to.alive || !this.parts.has(to.id)) return call.reply('down');
      to.open.add(call);
      to.receive(call);
    });
  }

  /** A message whose answer does not matter. */
  tell(from, to, op, ticket, data) {
    if (to.alive) this.call(from, to, op, ticket, () => {}, data);
  }

  /** The end of a request. Every request gets here exactly once. */
  finish(request, status, version) {
    const { frame } = this;
    const outcome = status === 'ok' || status === 'timeout' || status === 'refused' ? status : 'error';
    this.count[outcome]++;
    frame[outcome]++;
    // Refusals and crashes answer at once, so only waits that a user sat
    // through count as latency.
    if (outcome === 'ok' || outcome === 'timeout') frame.times.push(this.now - request.born);
    if (outcome === 'ok' && request.op === 'read') {
      frame.reads++;
      if (version < request.known) frame.stale++;
    }
  }

  // ----------------------------------------------------------------- records

  blank() {
    return { at: 0, born: 0, attempts: 0, ok: 0, timeout: 0, refused: 0, error: 0, times: [], reads: 0, stale: 0, asks: 0, hits: 0, oldest: 0, parts: {}, marks: [] };
  }

  closeFrame() {
    const { frame } = this;
    frame.at = this.now;
    frame.marks = this.marks;
    this.marks = [];
    for (const part of this.parts.values()) {
      frame.parts[part.id] = { ...(part.station?.read(FRAME) ?? { busy: 0, blocked: 0, line: part.line?.length ?? 0 }), ...part.tally, alive: part.alive, slots: part.station?.slots ?? 0 };
      part.tally = { done: 0, refused: 0 };
      if (part.kind === 'queue') frame.oldest = part.oldest;
    }
    this.frames.push(frame);
    if (this.frames.length > KEPT) this.frames.shift();
    this.frame = this.blank();
    this.after(FRAME, () => this.closeFrame());
    this.onFrame?.(frame);
  }
}
