// Properties every design must have, and the behavior of each part.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Agenda } from '../src/core/agenda.js';
import { KEYS, TIMES } from '../src/core/catalog.js';
import { add, build, remove, tune } from '../src/core/design.js';
import { summarize } from '../src/core/metrics.js';
import { stream } from '../src/core/random.js';
import { Sim } from '../src/core/sim.js';
import { LEVELS } from '../src/content/levels.js';
import { SANDBOX } from '../src/content/sandbox.js';
import { drain, near, run } from './helpers.js';

const MIXED = { image: 0.2, read: 0.5, write: 0.2, job: 0.1 };

test('the agenda gives events back in order, ties in the order they came', () => {
  const agenda = new Agenda();
  const random = stream(3);
  const wanted = Array.from({ length: 2000 }, (_, i) => ({ at: Math.floor(random() * 300), i }));
  for (const { at, i } of wanted) agenda.add(at, () => i);
  const got = Array.from(wanted, () => {
    const event = agenda.take();
    return { at: event.at, i: event.run() };
  });
  assert.deepEqual(got, wanted.toSorted((a, b) => a.at - b.at || a.i - b.i));
  assert.equal(agenda.next, Infinity);
});

test('the same seed gives the same run, in steps of any size', () => {
  const once = new Sim(SANDBOX.start, { seed: 4, traffic: 300, mix: MIXED });
  const steps = new Sim(SANDBOX.start, { seed: 4, traffic: 300, mix: MIXED });
  const other = new Sim(SANDBOX.start, { seed: 5, traffic: 300, mix: MIXED });
  once.advance(30000);
  for (let t = 0; t < 30000; t += 16) steps.advance(Math.min(16, 30000 - t));
  other.advance(30000);
  assert.deepEqual(once.count, steps.count);
  assert.deepEqual(once.frames, steps.frames);
  assert.notDeepEqual(once.count, other.count);
});

test('every request ends exactly once, whatever happens to the system', () => {
  const random = stream(9);
  const designs = [SANDBOX.start, ...LEVELS.flatMap((l) => [l.start, l.solution])];
  for (const [i, first] of designs.entries()) {
    let design = first;
    const sim = new Sim(design, { seed: i, traffic: 150, mix: MIXED });
    for (let step = 0; step < 24; step++) {
      sim.advance(random() * 1500);
      const parts = [...sim.parts.values()].filter((p) => p.kind !== 'users');
      const { id } = parts[Math.floor(random() * parts.length)];
      const act = Math.floor(random() * 6);
      if (act === 0) sim.kill(id);
      if (act === 1) for (const p of parts) sim.revive(p.id);
      if (act === 2) sim.spike(4, 800);
      if (act === 3) design = add(design, ['server', 'replica', 'cache', 'limiter', 'worker', 'queue'][Math.floor(random() * 6)]);
      if (act === 4 && design.nodes.length > 4) design = remove(design, id);
      if (act === 5) design = tune(design, 'users1', 'retries', Math.floor(random() * 4));
      sim.apply(design);
    }
    drain(sim);
    const { born, ok, timeout, refused, error } = sim.count;
    assert.ok(born > 500);
    assert.equal(ok + timeout + refused + error, born, `design ${i}`);
    for (const part of sim.parts.values()) assert.equal(part.open.size, 0, `${part.id} still owes an answer`);
    for (const part of sim.parts.values()) if (part.station) assert.deepEqual([part.station.busy, part.station.blocked, part.station.length], [0, 0, 0], part.id);
  }
});

test('accepted jobs are all done, even when workers die holding them', () => {
  const design = LEVELS[5].solution;
  const sim = new Sim(design, { traffic: 120, mix: { job: 0.2, image: 0.8 } });
  for (let k = 0; k < 10; k++) {
    sim.advance(1500);
    sim.kill(`worker${1 + (k % 2)}`);
    sim.advance(1500);
    sim.revive(`worker${1 + (k % 2)}`);
  }
  drain(sim, 120);
  assert.ok(sim.count.jobs > 300);
  assert.equal(sim.count.jobsDone, sim.count.jobs);
});

test('it runs at least a hundred times faster than real time', () => {
  const sim = new Sim(SANDBOX.start, { traffic: 200, mix: MIXED });
  const from = performance.now();
  sim.advance(120000);
  assert.ok(performance.now() - from < 1200);
});

// ---------------------------------------------------------------- the parts

const servers = (n, balancer = {}, server = {}) => {
  const ids = Array.from({ length: n }, (_, i) => `server${i + 1}`);
  return build([['users1'], ['balancer1', balancer], ...ids.map((id) => [id, server])], [['users1', 'balancer1'], ['balancer1', ...ids]]);
};

test('round robin shares requests evenly, even with a slow server', () => {
  const { parts } = run(servers(3, { policy: 'round' }), { traffic: 60, seconds: 200, mix: { image: 1 }, during: (sim) => sim.slow('server1', 3, 1e9) });
  const { balancer1, ...rest } = parts;
  delete rest.users1;
  for (const p of Object.values(rest)) assert.ok(near(p.done, balancer1.done / 3, 0.02));
});

test('least busy and best of two send a slow server less', () => {
  for (const policy of ['least', 'two']) {
    const { parts } = run(servers(3, { policy }), { traffic: 120, seconds: 200, mix: { image: 1 }, during: (sim) => sim.slow('server1', 5, 1e9) });
    assert.ok(parts.server1.done < parts.server2.done * 0.7, policy);
    assert.ok(near(parts.server2.done, parts.server3.done, 0.1), policy);
  }
});

test('a balancer stops using a dead server once the health check notices', () => {
  const sim = new Sim(tune(servers(2), 'users1', 'retries', 0), { traffic: 80, mix: { image: 1 } });
  sim.advance(5000);
  sim.kill('server1');
  sim.advance(TIMES.health + 100);
  const during = sim.count.error;
  assert.ok(during > 10);
  sim.advance(10000);
  assert.equal(sim.count.error, during);
});

test('a limiter lets in its rate and no more', () => {
  const design = build([['users1', { retries: 0 }], ['limiter1', { rate: 60, burst: 20 }], ['server1', { workers: 8 }]], [['users1', 'limiter1'], ['limiter1', 'server1']]);
  const { sums } = run(design, { traffic: 200, seconds: 100, mix: { image: 1 } });
  assert.ok(near(sums.ok, 6000, 0.02), String(sums.ok));
  assert.equal(sums.timeout + sums.error, 0);
  assert.equal(run(design, { traffic: 20, seconds: 100, mix: { image: 1 } }).sums.refused, 0);
});

test('a line never grows past its limit, and a short one keeps waits short', () => {
  const at = (limit) => {
    let longest = 0;
    const result = run(build([['users1', { retries: 0, timeout: 5000 }], ['server1', { workers: 1, limit }]], [['users1', 'server1']]), {
      traffic: 120, seconds: 60, mix: { image: 1 }, during: (sim) => {
        const watch = () => {
          longest = Math.max(longest, sim.parts.get('server1').station.length);
          sim.after(5, watch);
        };
        watch();
      },
    });
    return { ...result, longest };
  };
  const [short, long] = [at(10), at(1000)];
  assert.equal(short.longest, 10);
  assert.ok(short.p95 < 450 && long.p95 >= 5000);
  assert.ok(short.sums.ok > long.sums.ok * 2, 'refusing early serves more people');
});

test('a CDN answers nine in ten images', () => {
  const design = build([['users1'], ['cdn1'], ['server1', { workers: 8 }]], [['users1', 'cdn1'], ['cdn1', 'server1']]);
  const { sums, parts } = run(design, { traffic: 100, seconds: 200, mix: { image: 1 } });
  assert.ok(near(parts.server1.done, sums.born * 0.1, 0.08));
});

const stored = (cache, extra = {}) => build([['users1'], ['server1', { workers: 8, ...extra }], ['cache1', cache], ['database1']], [['users1', 'server1'], ['server1', 'cache1', 'database1']]);

test('a larger cache hits more, never holds more than its size, and shields the database', () => {
  const [small, large] = [20, 200].map((size) => run(stored({ size }), { traffic: 60, seconds: 200 }));
  assert.ok(small.sums.hits / small.sums.asks < large.sums.hits / large.sums.asks);
  assert.equal(small.sim.parts.get('cache1').kept.size, 20);
  assert.ok(large.sim.parts.get('cache1').kept.size <= KEYS);
  assert.ok(near(large.parts.database1.done, large.sums.asks - large.sums.hits, 0.02), 'only misses reach it');
});

test('one fetch per key sends the database less after a cold start', () => {
  const asked = (single) => {
    const sim = new Sim(tune(LEVELS[2].solution, 'cache1', 'single', single), { traffic: 400 });
    let queries = 0;
    sim.onHop = (from, to, request, status) => {
      if (to === 'database1' && status === 'go') queries++;
    };
    sim.advance(3000);
    return queries;
  };
  assert.ok(asked(true) < asked(false) * 0.9, `${asked(true)} against ${asked(false)}`);
});

const copied = (copy) => build([['users1'], ['server1', { workers: 8 }], ['database1', { copy }], ['replica1'], ['replica2']], [['users1', 'server1'], ['server1', 'database1', 'replica1', 'replica2'], ['database1', 'replica1', 'replica2']]);

test('replicas take the reads and replay every write', () => {
  const { parts, sums } = run(copied('later'), { traffic: 80, seconds: 200, mix: { read: 0.8, write: 0.2 } });
  const writes = parts.database1.done;
  assert.ok(near(writes, sums.born * 0.2, 0.05), 'the database only writes');
  for (const id of ['replica1', 'replica2']) assert.ok(near(parts[id].done, sums.reads / 2 + writes, 0.05), id);
});

test('copying after answering gives old reads, copying before gives none', () => {
  const mix = { read: 0.8, write: 0.2 };
  const [later, first] = ['later', 'first'].map((copy) => run(copied(copy), { traffic: 80, seconds: 200, mix }));
  assert.ok(later.sums.stale / later.sums.reads > 0.01);
  assert.equal(first.sums.stale, 0);
});

test('when the database dies a replica takes over the writes', () => {
  const sim = new Sim(tune(copied('first'), 'users1', 'retries', 0), { traffic: 60, mix: { write: 1 } });
  sim.advance(3000);
  sim.kill('database1');
  sim.advance(TIMES.failover + 100);
  const lost = sim.count.error;
  assert.ok(lost > 20);
  sim.advance(5000);
  assert.equal(sim.count.error, lost);
  assert.equal(sim.primary().id, 'replica1');
  sim.revive('database1');
  assert.equal(sim.primary().id, 'database1');
});

test('a dead replica costs reads nothing but a second question', () => {
  const sim = new Sim(tune(copied('later'), 'users1', 'retries', 0), { traffic: 60 });
  sim.advance(3000);
  sim.kill('replica1');
  sim.advance(200);
  const lost = sim.count.error; // only what it was working on
  sim.advance(5000);
  assert.ok(lost <= 3);
  assert.equal(sim.count.error, lost);
});

test('a circuit breaker opens on a slow database, fails fast, and closes again', () => {
  const design = tune(stored({ size: 20 }, { breaker: true }), 'users1', 'retries', 0);
  const sim = new Sim(remove(design, 'cache1'), { traffic: 50 });
  const { breaker } = sim.parts.get('server1');
  sim.advance(5000);
  assert.equal(breaker.isOpen, false);
  sim.slow('database1', 200, 6000);
  sim.advance(3000);
  assert.equal(breaker.isOpen, true);
  const fast = summarize(sim.frames, 4);
  assert.ok(fast.errors > 0.9 && sim.parts.get('server1').station.blocked <= 1, 'workers are free while it is open');
  sim.advance(15000);
  assert.equal(breaker.isOpen, false);
  assert.equal(summarize(sim.frames, 8).errors, 0);
});

test('skipping abandoned work saves the workers for people who still wait', () => {
  const served = (skip) => run(build([['users1', { retries: 0 }], ['server1', { workers: 1, skip }]], [['users1', 'server1']]), { traffic: 80, seconds: 60, mix: { image: 1 } }).sums.ok;
  assert.ok(served(true) > served(false) * 3, `${served(true)} ${served(false)}`);
});

test('backoff policies wait as they say', () => {
  const pauses = (backoff) => {
    const { users } = new Sim(build([['users1', { backoff }], ['server1']], [['users1', 'server1']]));
    return [1, 2, 3].map((tries) => Array.from({ length: 400 }, () => users.pause(tries)));
  };
  assert.deepEqual(pauses('steady').map(([p]) => p), [200, 200, 200]);
  assert.deepEqual(pauses('growing').map(([p]) => p), [200, 400, 800]);
  pauses('jitter').forEach((all, k) => {
    const mean = all.reduce((a, b) => a + b, 0) / all.length;
    assert.ok(near(mean, 200 * 2 ** k, 0.1) && Math.max(...all) <= 400 * 2 ** k);
  });
});

test('retries multiply the load of an overloaded server', () => {
  const load = (retries) => {
    const { sums } = run(build([['users1', { retries, backoff: 'none' }], ['server1', { workers: 1 }]], [['users1', 'server1']]), { traffic: 100, seconds: 60, mix: { image: 1 } });
    return sums.attempts / sums.born;
  };
  assert.equal(load(0), 1);
  assert.ok(load(3) > 3.4 && load(3) <= 4);
});
