// The simulator against the textbook.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TIMES } from '../src/core/catalog.js';
import { build } from '../src/core/design.js';
import { erlangC, mmc, mmcPercentile } from '../src/core/theory.js';
import { near, run } from './helpers.js';

const SERVICE = TIMES.request / 1000;

/** Users who never leave, talking to one server: a pure queue. */
function pure(workers, spread = 'random') {
  const design = build([['users1', { retries: 0 }], ['server1', { workers, spread }]], [['users1', 'server1']]);
  design.nodes[0].set.timeout = 1e9;
  design.nodes[1].set.limit = Infinity;
  return design;
}

const inSystem = (result) => (result.mean - 2 * TIMES.hop) / 1000;

test('Erlang C matches published values', () => {
  assert.ok(near(erlangC(1, 0.7), 0.7, 1e-9), 'with one worker it is the utilization');
  assert.ok(near(erlangC(2, 1), 1 / 3, 1e-9));
  assert.ok(near(erlangC(10, 8), 0.4092, 1e-3));
  assert.equal(erlangC(2, 2), 1);
});

test('M/M/1: utilization and mean time', () => {
  for (const arrivals of [15, 30, 40]) {
    const result = run(pure(1), { traffic: arrivals, seconds: 6000, mix: { image: 1 } });
    const theory = mmc({ arrivals, service: SERVICE });
    assert.ok(near(result.parts.server1.busy, theory.utilization, 0.03), `busy at ${arrivals}`);
    assert.ok(near(inSystem(result), SERVICE / (1 - theory.utilization), 0.08), `${inSystem(result)} at ${arrivals}`);
    assert.ok(near(result.parts.server1.line, theory.queue, 0.1), `line at ${arrivals}`);
  }
});

test('M/M/c: mean time by Erlang C', () => {
  for (const [workers, arrivals] of [[2, 70], [4, 160], [8, 340]]) {
    const result = run(pure(workers), { traffic: arrivals, seconds: 2500, mix: { image: 1 } });
    const theory = mmc({ arrivals, service: SERVICE, workers });
    assert.ok(near(result.parts.server1.busy / workers, theory.utilization, 0.03));
    assert.ok(near(inSystem(result), theory.time, 0.08), `${workers} workers: ${inSystem(result)} against ${theory.time}`);
  }
});

test('M/M/c: the 95th percentile', () => {
  for (const [workers, arrivals] of [[1, 35], [4, 150]]) {
    const result = run(pure(workers), { traffic: arrivals, seconds: 3000, mix: { image: 1 } });
    assert.ok(near((result.p95 - 2 * TIMES.hop) / 1000, mmcPercentile({ arrivals, service: SERVICE, workers }, 0.95), 0.08));
  }
});

test("Little's law: line = arrivals x wait, whatever the work times", () => {
  for (const spread of ['steady', 'random', 'heavy']) {
    const result = run(pure(2, spread), { traffic: 75, seconds: 2000, mix: { image: 1 } });
    const arrivals = result.sums.born / 2000;
    const inside = result.parts.server1.busy + result.parts.server1.line;
    assert.ok(near(inside, arrivals * inSystem(result), 0.03), spread);
  }
});

test('steady work waits less than random work, and a few slow ones wait most', () => {
  const [steady, random, heavy] = ['steady', 'random', 'heavy'].map((spread) => run(pure(1, spread), { traffic: 40, seconds: 3000, mix: { image: 1 } }).mean);
  assert.ok(steady < random && random < heavy, `${steady} ${random} ${heavy}`);
});

test('the numbers in the first note are right', () => {
  assert.ok(near(mmc({ arrivals: 45, service: 0.02 }).time, 0.2, 1e-6));
  assert.ok(near(mmc({ arrivals: 45, service: 0.02, workers: 2 }).time, 0.025, 0.02));
});
