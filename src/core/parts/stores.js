// Where answers are kept: the cache, the database and its replicas.

import { KEYS, TIMES } from '../catalog.js';
import { exponential } from '../random.js';
import { Part } from './part.js';

/** Memory for the most recently used keys. A Map keeps them in order. */
export class Cache extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.kept = new Map();
    this.fetching = new Map();
  }

  get fill() {
    return this.kept.size / Math.min(KEYS, this.set.size);
  }

  receive(call) {
    this.tally.done++;
    this.sim.after(TIMES.cache, () => {
      if (!call.settled) this[call.op](call, call.ticket.request.key);
    });
  }

  get(call, key) {
    const { frame } = this.sim;
    frame.asks++;
    if (this.kept.has(key)) {
      const version = this.kept.get(key);
      this.kept.delete(key);
      this.kept.set(key, version);
      frame.hits++;
      call.reply('hit', version);
    } else if (this.set.single && this.fetching.has(key)) {
      this.fetching.get(key).push(call);
    } else {
      if (this.set.single) this.lease(key, []);
      call.reply('miss');
    }
  }

  put(call, key) {
    this.kept.delete(key);
    this.kept.set(key, call.data);
    this.trim();
    const waiting = this.fetching.get(key) ?? [];
    this.fetching.delete(key);
    for (const other of waiting) other.reply('hit', call.data);
    call.reply('ok');
  }

  /** A write made this key old. */
  forget(call, key) {
    this.kept.delete(key);
    call.reply('ok');
  }

  /** The fetch failed. Let the next in line try. */
  quit(call, key) {
    this.hand(key);
    call.reply('ok');
  }

  lease(key, waiting) {
    this.fetching.set(key, waiting);
    this.sim.after(TIMES.lease, () => {
      if (this.fetching.get(key) === waiting) this.hand(key);
    });
  }

  hand(key) {
    const waiting = (this.fetching.get(key) ?? []).filter((c) => !c.settled);
    this.fetching.delete(key);
    if (!waiting.length) return;
    this.lease(key, waiting.slice(1));
    waiting[0].reply('miss');
  }

  trim() {
    while (this.kept.size > this.set.size) this.kept.delete(this.kept.keys().next().value);
  }

  configure(set) {
    super.configure(set);
    this.trim();
  }

  /** Memory does not survive a restart. */
  empty() {
    this.kept.clear();
    for (const waiting of this.fetching.values()) waiting.forEach((c) => c.reply('miss'));
    this.fetching.clear();
  }

  kill() {
    super.kill();
    this.empty();
  }
}

/** The database and its replicas run the same queries. */
export class Store extends Part {
  constructor(sim, node) {
    super(sim, node);
    this.versions = Int32Array.from(sim.truth);
    this.staff((item) => this.work(item));
  }

  receive(call) {
    if (!this.station.offer(call)) this.refuse(call);
  }

  work(item) {
    const mean = item.op === 'replay' ? TIMES.replay : TIMES.query;
    this.sim.after(exponential(this.random, mean) * this.slowness, () => {
      if (item.settled) return;
      this.station.leave();
      this.tally.done++;
      if (item.op === 'replay') item.reply();
      else if (item.op === 'write') this.commit(item, item.ticket.request.key);
      else item.reply('ok', this.versions[item.ticket.request.key]);
    });
  }

  commit(call, key) {
    const { sim } = this;
    const version = ++this.versions[key];
    const answer = () => {
      sim.truth[key] = Math.max(sim.truth[key], version);
      call.reply('ok', version);
    };
    const copies = this.outs.filter((p) => p.kind === 'replica' && p.alive);
    if (this.set.copy === 'later' || !copies.length) answer();
    let left = copies.length;
    for (const copy of copies) {
      sim.onHop?.(this.id, copy.id, call.ticket.request, 'copy', 'replay');
      copy.replay(key, version, exponential(this.random, TIMES.lag), () => {
        if (--left === 0 && this.set.copy === 'first' && !call.settled) answer();
      });
    }
  }

  /** Apply one write from the primary, after the usual delay. Reads and
   *  replays share the same workers, so a busy replica falls further behind. */
  replay(key, version, delay, done) {
    this.sim.after(delay, () => {
      const item = {
        op: 'replay',
        settled: false,
        reply: () => {
          item.settled = true;
          this.open.delete(item);
          if (this.alive) this.versions[key] = Math.max(this.versions[key], version);
          done();
        },
      };
      this.open.add(item);
      if (this.alive) this.station.offer(item, true);
      else item.reply();
    });
  }

  /** Coming back, a store first catches up on what it missed. */
  revive() {
    super.revive();
    this.versions.set(this.sim.truth);
  }
}
