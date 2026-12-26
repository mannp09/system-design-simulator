// A web server. One worker is held for the whole life of a request, including
// the time it spends waiting for a cache or a database. That is how trouble
// in one part backs up into the parts in front of it.

import { TIMES } from '../catalog.js';
import { exponential, lognormal } from '../random.js';
import { Breaker } from './breaker.js';
import { Part } from './part.js';

const GLANCE = 0.1; // time to notice that a request was abandoned

export class Server extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.staff((call) => this.work(call));
    this.breaker = new Breaker(sim);
  }

  receive(call) {
    if (!this.station.offer(call)) this.refuse(call);
  }

  draw(mean) {
    const { spread } = this.set;
    const time = spread === 'random' ? exponential(this.random, mean) : lognormal(this.random, mean, spread === 'heavy' ? 2.5 : 0.2);
    return time * this.slowness;
  }

  work(call) {
    const late = this.set.skip && call.ticket.abandoned;
    this.sim.after(late ? GLANCE : this.draw(TIMES.request), () => {
      if (call.settled) return; // the server died meanwhile
      if (late) this.finish(call, 'late');
      else if (call.op === 'read') this.read(call);
      else if (call.op === 'write') this.write(call);
      else if (call.op === 'job') this.job(call);
      else this.finish(call, 'ok');
    });
  }

  finish(call, status, data) {
    this.tally.done++;
    this.station.leave();
    call.reply(status, data);
  }

  /** Call another part and hold this worker until it answers. */
  ask(call, target, op, then, data) {
    this.station.block(1);
    this.sim.call(this, target, op, call.ticket, (status, answer) => {
      if (call.settled) return;
      this.station.block(-1);
      then(status, answer);
    }, data);
  }

  read(call) {
    const cache = this.outs.find((p) => p.kind === 'cache' && p.seemsUp);
    if (!cache) return this.fetch(call, null);
    this.ask(call, cache, 'get', (status, version) => {
      if (status === 'hit') this.finish(call, 'ok', version);
      else this.fetch(call, status === 'miss' ? cache : null);
    });
  }

  fetch(call, cache) {
    const replicas = this.outs.filter((p) => p.kind === 'replica' && p.seemsUp);
    const first = replicas.length ? this.next(replicas) : this.primary();
    const spare = replicas.find((p) => p !== first) ?? (replicas.length ? this.primary() : null);
    const done = (status, version) => {
      if (cache) this.sim.tell(this, cache, status === 'ok' ? 'put' : 'quit', call.ticket, version);
      this.finish(call, status, version);
    };
    this.query(call, first, 'read', (status, version) => {
      // Asking twice is safe for a read, so a dead replica costs one retry.
      if (status === 'down' && spare) this.query(call, spare, 'read', done);
      else done(status, version);
    });
  }

  write(call) {
    this.query(call, this.primary(), 'write', (status, version) => {
      const cache = this.outs.find((p) => p.kind === 'cache');
      if (cache && status === 'ok') this.sim.tell(this, cache, 'forget', call.ticket);
      this.finish(call, status, version);
    });
  }

  /** Whoever takes writes right now, or the dead database if nobody does. */
  primary() {
    const primary = this.sim.primary();
    return this.outs.find((p) => p === primary) ?? this.outs.find((p) => p.kind === 'database');
  }

  query(call, store, op, then) {
    if (!store) return then('ok'); // no database wired: the server knows the answer
    if (!this.set.breaker) return this.ask(call, store, op, then);
    if (!this.breaker.allows()) return then('broken');
    this.breaker.watch((report) => {
      this.ask(call, store, op, (status, version) => {
        if (report(status === 'ok')) then(status, version);
      });
      return () => {
        if (call.settled) return;
        this.station.block(-1);
        then('broken');
      };
    });
  }

  job(call) {
    const queue = this.outs.find((p) => p.kind === 'queue');
    if (queue) this.ask(call, queue, 'job', (status) => this.finish(call, status));
    else this.sim.after(this.draw(TIMES.job), () => call.settled || this.finish(call, 'ok'));
  }

  kill() {
    super.kill();
    this.breaker = new Breaker(this.sim);
  }
}
