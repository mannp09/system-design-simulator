// Every level can be lost, can be won, and is won for the reason it teaches.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KINDS } from '../src/core/catalog.js';
import { add, build, cost, remove, tune } from '../src/core/design.js';
import { diagnose } from '../src/core/diagnose.js';
import { Judge, play, stage } from '../src/core/judge.js';
import { summarize } from '../src/core/metrics.js';
import { LEVELS } from '../src/content/levels.js';

const SEEDS = [7, 1, 2, 3];
const level = (id) => LEVELS[id - 1];
const wins = (id, design) => SEEDS.map((seed) => play(level(id), design, { seed })).filter((at) => at !== null).length;

for (const l of LEVELS) {
  test(`${l.name}: the first design never wins`, () => {
    assert.equal(wins(l.id, l.start), 0);
  });

  test(`${l.name}: the stored solution always wins, within budget`, () => {
    assert.equal(wins(l.id, l.solution), SEEDS.length);
    assert.ok(cost(l.solution) <= l.goals.find((g) => g.metric === 'cost').max);
  });

  test(`${l.name}: the solution uses only what the level offers`, () => {
    for (const node of l.solution.nodes) {
      const before = l.start.nodes.find((n) => n.id === node.id);
      if (!before) {
        assert.ok(l.parts.includes(node.kind), node.id);
        continue;
      }
      for (const { key } of KINDS[node.kind].settings) {
        if (node.set[key] !== before.set[key]) assert.ok(l.tunes[node.kind]?.includes(key), `${node.id} ${key}`);
      }
    }
    for (const [kind, keys] of Object.entries(l.tunes)) for (const key of keys) assert.ok(KINDS[kind].settings.some((s) => s.key === key));
    assert.ok(l.start.nodes.some((n) => n.id === l.look));
    assert.ok(l.note.name && l.note.formula && l.note.text && l.note.say && l.hint);
  });
}

test('the fix also works live, on a system that has already collapsed', () => {
  for (const l of LEVELS) {
    const sim = stage(l);
    const judge = new Judge(l);
    let design = l.start;
    sim.onFrame = () => judge.see(sim, design);
    sim.advance(20000);
    assert.equal(judge.won, false);
    design = l.solution;
    sim.apply(design);
    sim.advance(100000);
    assert.equal(judge.won, true, l.name);
  }
});

test('Spread The Load needs a balancer that looks at the load', () => {
  assert.equal(wins(2, tune(level(2).solution, 'balancer1', 'policy', 'round')), 0);
});

test('Remember The Answer needs one fetch per key', () => {
  assert.equal(wins(3, tune(level(3).solution, 'cache1', 'single', false)), 0);
});

test('Reads And Writes needs copies that are not behind', () => {
  assert.equal(wins(4, tune(level(4).solution, 'database1', 'copy', 'later')), 0);
});

test('Say No Early: after one spike the first design never recovers', () => {
  const once = { ...level(5), script: [{ ...level(5).script[0], every: 1e6 }] };
  const good = (design) => {
    const sim = stage(once, design);
    sim.advance(100000); // the spike ended after 12 seconds
    return summarize(sim.frames, 40).goodput;
  };
  assert.ok(good(level(5).start) < 1);
  assert.ok(good(level(5).solution) > 60);
});

test('Do It Later cannot be solved by one more server', () => {
  assert.equal(wins(6, add(level(6).start, 'server')), 0);
});

test('Lose A Machine: take any second copy away and it fails', () => {
  for (const id of ['balancer2', 'replica1']) assert.equal(wins(7, remove(level(7).solution, id)), 0, id);
  assert.equal(wins(7, tune(level(7).solution, 'users1', 'retries', 0)), 0);
});

// ----------------------------------------------------------- the sentence

const verdict = (design, options, prepare) => {
  const sim = stage({ mix: { read: 0.9, write: 0.1 }, script: [], ...options }, design);
  sim.advance(4000);
  prepare?.(sim);
  sim.advance(2000);
  return diagnose(design, summarize(sim.frames, 8));
};

test('the sentence names the part where the trouble starts', () => {
  const [wide] = [level(4).start];
  assert.equal(verdict(wide, { traffic: 60 }).mood, 'calm');
  assert.equal(verdict(wide, { traffic: 95 }).part, 'database1');
  const full = verdict(wide, { traffic: 220 });
  assert.equal(full.part, 'database1', 'not the servers, which only wait for it');
  assert.match(full.text, /^The Database is \d+% busy, (so each query waits behind [\d,]+ others|and [\d,]+ requests wait at Web Server \d for their turn)\.$/);
  const one = build([['users1', { retries: 0 }], ['server1', { workers: 1 }]], [['users1', 'server1']]);
  assert.match(verdict(one, { traffic: 80 }).text, /^The Web Server is 100% busy, so each request waits behind \d+ others\.$/);
});

test('the sentence sees storms, deaths, missing wires and old answers', () => {
  const storm = stage(level(5));
  storm.advance(26000);
  assert.match(diagnose(level(5).start, summarize(storm.frames, 8)).text, /^Retries turned \d+ requests a second into \d+, so the Database never catches up\.$/);
  const alone = level(7).start;
  assert.match(verdict(alone, { traffic: 40 }, (sim) => sim.kill('balancer1')).text, /^The Load Balancer is down and nothing else can do its job\.$/);
  assert.match(verdict(alone, { traffic: 40 }, (sim) => sim.kill('database1')).text, /no copy/);
  assert.match(verdict({ ...alone, wires: [] }, { traffic: 40 }).text, /^Nothing is wired to the users/);
  assert.match(verdict(tune(level(4).solution, 'database1', 'copy', 'later'), { traffic: 180 }).text, /old answer/);
});
