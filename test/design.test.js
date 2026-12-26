// Editing, sharing and reading back designs, and the small helpers.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canWire, initialSettings, KINDS, legal, priceRange } from '../src/core/catalog.js';
import { add, arrange, build, canAdd, connect, cost, disconnect, move, nameOf, outOf, readDesign, remove, tune, wired } from '../src/core/design.js';
import { amount, money, percent, time } from '../src/core/format.js';
import { placeLabels } from '../src/core/labels.js';
import { fromHash, toHash } from '../src/core/link.js';
import { percentile } from '../src/core/metrics.js';
import { stream } from '../src/core/random.js';
import { sweep } from '../src/core/sweep.js';
import { LEVELS } from '../src/content/levels.js';
import { SANDBOX } from '../src/content/sandbox.js';

const apart = (design) => design.nodes.every((a, i) => design.nodes.every((b, j) => i === j || Math.abs(a.x - b.x) >= 0.75 || Math.abs(a.z - b.z) >= 0.75));
const start = build([['users1'], ['server1']], [['users1', 'server1']]);

test('a new balancer steps between the users and the servers', () => {
  let design = add(start, 'balancer');
  assert.deepEqual(design.wires.toSorted(), [['balancer1', 'server1'], ['users1', 'balancer1']]);
  design = add(design, 'server');
  assert.ok(wired(design, 'balancer1', 'server2') && !wired(design, 'users1', 'server2'));
  design = add(design, 'limiter');
  assert.deepEqual(outOf(design, 'users1'), ['limiter1']);
  assert.deepEqual(outOf(design, 'limiter1'), ['balancer1']);
});

test('new stores join every server, and a second server joins every store', () => {
  let design = ['database', 'cache', 'server', 'balancer', 'replica'].reduce((d, kind) => add(d, kind), start);
  for (const id of ['server1', 'server2']) assert.deepEqual(outOf(design, id).toSorted(), ['cache1', 'database1', 'replica1']);
  assert.ok(wired(design, 'database1', 'replica1'));
  design = add(design, 'balancer');
  assert.deepEqual(outOf(design, 'balancer2').toSorted(), ['server1', 'server2']);
  assert.deepEqual(outOf(design, 'users1').toSorted(), ['balancer1', 'balancer2']);
});

test('taking a middle part away joins its neighbors again', () => {
  const design = remove(add(start, 'balancer'), 'balancer1');
  assert.deepEqual(design.wires, [['users1', 'server1']]);
  assert.equal(remove(start, 'users1'), start, 'the users stay');
});

test('only sensible wires can be made', () => {
  assert.equal(connect(start, 'server1', 'users1'), start);
  assert.equal(connect(start, 'users1', 'server1'), start, 'not twice');
  assert.equal(connect(start, 'users1', 'nobody'), start);
  assert.equal(disconnect(start, 'users1', 'server1').wires.length, 0);
  for (const [kind, { to }] of Object.entries(KINDS)) for (const other of to) assert.ok(canWire(kind, other) && !canWire(other, kind));
});

test('parts never stand on each other, however they are added and moved', () => {
  const random = stream(2);
  let design = start;
  for (let k = 0; k < 300; k++) {
    const kinds = Object.keys(KINDS);
    const node = design.nodes[Math.floor(random() * design.nodes.length)];
    if (random() < 0.5) design = add(design, kinds[Math.floor(random() * kinds.length)], random() < 0.5 ? { x: random() * 8, z: random() * 6 - 3 } : undefined);
    else if (random() < 0.7) design = move(design, node.id, random() * 12 - 2, random() * 10 - 5);
    else design = remove(design, node.id);
    assert.ok(apart(design), `step ${k}`);
  }
});

test('there is a limit to every kind, and names count only when needed', () => {
  let design = start;
  while (canAdd(design, 'server')) design = add(design, 'server');
  assert.equal(design.nodes.length, 1 + KINDS.server.most);
  assert.equal(add(design, 'server'), design);
  assert.equal(nameOf(start, 'server1'), 'Web Server');
  assert.equal(nameOf(design, 'server2'), 'Web Server 2');
});

test('settings only take legal values, and the price follows', () => {
  assert.equal(tune(start, 'server1', 'workers', 3).nodes[1].set.workers, 2);
  assert.equal(cost(tune(start, 'server1', 'workers', 8)), 180);
  const rate = KINDS.limiter.settings[0];
  assert.deepEqual([legal(rate, 123), legal(rate, 1e9), legal(rate, NaN), legal(rate, '50')], [120, 600, 100, 100]);
  for (const { settings, cost: price } of Object.values(KINDS)) {
    for (const s of settings) for (const [value] of s.options ?? []) assert.ok(Number.isFinite(price({ ...Object.fromEntries(settings.map((o) => [o.key, o.initial])), [s.key]: value })));
  }
});

test('every design survives the trip through the address', () => {
  for (const design of [SANDBOX.start, move(SANDBOX.start, 'cache1', 6.5, 2), ...LEVELS.map((l) => l.solution)]) {
    const back = fromHash(toHash({ design, traffic: 240, mix: 'writes' }), 7);
    assert.deepEqual(back.design.nodes, design.nodes);
    assert.deepEqual(back.design.wires.toSorted(), design.wires.toSorted());
    assert.deepEqual([back.traffic, back.mix], [240, 'writes']);
  }
});

test('a broken or hostile address is refused or cleaned', () => {
  const pack = (value) => `#design=${btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  for (const hash of ['', '#', '#level=0', '#level=8', '#level=1x', '#design=', '#design=%%%', '#design=abc', '#design=' + 'A'.repeat(9000), pack(null), pack([]), pack([1, 1, 'pages', 0, [], []]), pack([2, 1, 'pages', 0, [['users1', 0, 0, {}]], []]), pack([1, 1, 'pages', 0, [['__proto__1', 0, 0, {}]], []]), pack([1, 1, 'pages', 0, [['users1', 0, 0, {}], ['constructor1', 0, 0, {}]], []]), pack([1, 1, 'pages', 0, [['users1'], ['users1']], []])]) {
    assert.equal(fromHash(hash, 7), null, hash.slice(0, 40));
  }
  const odd = fromHash(pack([1, 1e9, 'toString', 1, [['users1', 'x', null, { retries: 1e6, evil: 1 }], ['server1', 1e9, -1e9, null]], [['users1', 'server1'], ['server1', 'users1'], [1, 2, 3], 'x']]), 7);
  assert.deepEqual([odd.traffic, odd.mix], [600, 'pages']);
  assert.deepEqual(odd.design.wires, [['users1', 'server1']]);
  assert.equal(odd.design.nodes[0].set.retries, 1);
  assert.ok(!('evil' in odd.design.nodes[0].set));
  assert.ok(odd.design.nodes.every((n) => n.x >= 0 && n.x <= 8 && Math.abs(n.z) <= 3));
  assert.equal(readDesign({ nodes: [{ id: 'server1' }], wires: [] }), null, 'nobody to serve');
  assert.deepEqual(fromHash('#level=3', 7), { level: 3 });
  assert.deepEqual(fromHash('#sandbox', 7), { sandbox: true });
});

test('labels never cover each other while there is room', () => {
  const random = stream(8);
  for (let round = 0; round < 200; round++) {
    const room = { w: 760, h: 420 };
    const wishes = Array.from({ length: 16 }, () => ({ x: random() * 760, y: random() * 420, w: 60 + random() * 80, h: 34 }));
    const boxes = placeLabels(wishes, room).map((spot, i) => ({ ...wishes[i], ...spot }));
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= room.w && a.y + a.h <= room.h);
      for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    }
  }
  const free = [{ x: 10, y: 10, w: 50, h: 20 }, { x: 200, y: 10, w: 50, h: 20 }];
  assert.deepEqual(placeLabels(free, { w: 400, h: 100 }), [{ x: 10, y: 10 }, { x: 200, y: 10 }], 'and stay put when free');
});

test('percentiles use the nearest rank', () => {
  const list = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.deepEqual([0.5, 0.95, 0.99, 1].map((q) => percentile(list, q)), [50, 95, 99, 100]);
  assert.equal(percentile([], 0.5), 0);
});

test('the sweep finds the limit that theory predicts', () => {
  const one = build([['users1', { retries: 0 }], ['server1', { workers: 2, limit: 1000 }]], [['users1', 'server1']]);
  const [{ breaks, reach }, ...points] = [...sweep(one, { image: 1 })];
  assert.ok(breaks > 85 && breaks < 102, String(breaks)); // two workers at 20 ms can do 100
  assert.equal(points.length, 24);
  assert.equal(points.at(-1).traffic, reach);
  assert.ok(points[0].p95 < 100 && points.at(-1).p95 > 500);
  const [cut] = [...sweep({ ...one, wires: [] }, { image: 1 })];
  assert.equal(cut.breaks, 0);
});

test('a design that never bends is not given a limit', () => {
  const servers = Array.from({ length: 6 }, (_, k) => `server${k + 1}`);
  const wide = build(
    [['users1', { retries: 0 }], ['balancer1', {}], ...servers.map((id) => [id, { workers: 8 }])],
    [['users1', 'balancer1'], ...servers.map((id) => ['balancer1', id])],
  );
  const [found] = [...sweep(wide, { image: 1 }, 1)];
  assert.deepEqual(found, { breaks: 1280, reach: 1280, open: true });
});

test('numbers are written the way people read them', () => {
  assert.deepEqual([time(0.4), time(214.4), time(1000), time(1240), time(12400)], ['0 ms', '214 ms', '1 s', '1.2 s', '12 s']);
  assert.deepEqual([percent(0), percent(0.004), percent(0.02), percent(0.973), percent(1)], ['0%', '0.4%', '2%', '97%', '100%']);
  assert.deepEqual([amount(1234.4), money(610)], ['1,234', '$610']);
});

test('arranging is stable', () => {
  assert.deepEqual(arrange(SANDBOX.start), SANDBOX.start);
});

test('every part has a price at every choice of every setting', () => {
  for (const [id, kind] of Object.entries(KINDS)) {
    for (const { key, options = [] } of kind.settings) {
      for (const [value] of options) assert.ok(kind.cost({ ...initialSettings(id), [key]: value }) >= 0, `${id} ${key} ${value}`);
    }
  }
  assert.deepEqual(priceRange(KINDS.cache, 'size'), [30, 70]);
  assert.deepEqual(priceRange(KINDS.server, 'workers'), [40, 180]);
});
