// The hockey stick of the design on the stage, with the one before it for
// comparison and, where a formula exists, the theory.

import { amount, time } from '../core/format.js';
import { outOf } from '../core/design.js';
import { TIMES } from '../core/catalog.js';
import { mmcPercentile } from '../core/theory.js';
import { svg, write } from './dom.js';

const TOP = 1000; // milliseconds at the top of the chart
const SETTLE = 350; // wait this long after the last edit before measuring

export class Curve {
  constructor(host, says, app) {
    Object.assign(this, { host, says, app });
    this.worker = new Worker(new URL('../sweep-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.id = 0;
    this.now = null;
    this.before = null;
  }

  /** Measure the current design once it has stopped changing. */
  measure({ fresh = false } = {}) {
    clearTimeout(this.timer);
    if (fresh) {
      this.id += 1; // whatever the worker is still measuring belongs to the old design
      this.before = this.now = this.shape = null;
    }
    this.timer = setTimeout(() => {
      const { design, sim } = this.app;
      const shape = JSON.stringify([design.nodes.map(({ id, set }) => [id, set]), design.wires, sim.mix]);
      if (shape === this.shape) return;
      this.shape = shape;
      if (this.now?.done) this.before = this.now;
      this.now = { points: [], breaks: null, reach: 100, theory: theoryFor(design, sim.mix) };
      this.worker.postMessage({ id: ++this.id, design, mix: sim.mix });
    }, SETTLE);
  }

  receive({ id, value, done }) {
    if (id !== this.id) return;
    if (done) this.now.done = true;
    else if (value.breaks !== undefined) Object.assign(this.now, value);
    else this.now.points.push(value);
    this.draw();
  }

  draw() {
    const { now, before, host } = this;
    const W = host.clientWidth;
    if (!now || now.breaks === null || !W) return;
    write(this.says, limitOf(now));
    const H = W < 560 ? 300 : 400;
    const pad = { top: 34, right: 18, bottom: 44, left: W < 560 ? 48 : 64 };
    const reach = Math.max(now.reach, before?.reach ?? 0);
    const x = (v) => pad.left + (v / reach) * (W - pad.left - pad.right);
    const y = (ms) => H - pad.bottom - (Math.min(ms, TOP) / TOP) * (H - pad.top - pad.bottom);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `p95 latency against traffic. ${limitOf(now)}` });
    const text = (words, props) => root.append(svg('text', props, words));

    for (const ms of [0, 250, 500, 750, 1000]) {
      root.append(svg('line', { x1: pad.left, x2: W - pad.right, y1: y(ms), y2: y(ms), class: 'grid' }));
      text(time(ms), { x: pad.left - 10, y: y(ms) + 4, 'text-anchor': 'end' });
    }
    const step = [10, 20, 25, 50, 100, 200, 250, 500].find((s) => reach / s <= (W < 560 ? 5 : 9)) ?? 1000;
    for (let v = 0; v <= reach; v += step) text(String(v), { x: x(v), y: H - 20, 'text-anchor': 'middle' });
    text('p95 latency', { x: 0, y: 12, 'text-anchor': 'start', class: 'axis' });
    text('requests a second', { x: W - pad.right, y: H - 2, 'text-anchor': 'end', class: 'axis' });

    root.append(svg('rect', { x: x(now.breaks), y: pad.top, width: Math.max(0, W - pad.right - x(now.breaks)), height: H - pad.top - pad.bottom, class: 'beyond' }));
    if (before) root.append(svg('path', { d: trace(before.points, x, y), class: 'before' }));
    if (now.theory) {
      const steps = Array.from({ length: 60 }, (_, k) => ({ traffic: ((k + 1) / 60) * now.theory.most }));
      root.append(svg('path', { d: trace(steps.map((p) => ({ ...p, p95: now.theory.at(p.traffic) })), x, y), class: 'theory' }));
    }
    root.append(svg('path', { d: trace(now.points, x, y), class: 'now' }));
    for (const p of now.points) if (p.p95 <= TOP) root.append(svg('circle', { cx: x(p.traffic), cy: y(p.p95), r: 3, class: p.errors > 0.01 ? 'dot bad' : 'dot' }));

    const here = Math.min(reach, this.app.traffic);
    root.append(svg('line', { x1: x(here), x2: x(here), y1: pad.top - 24, y2: H - pad.bottom, class: 'here' }));
    const left = x(here) > W - 150;
    text('You Are Here', { x: x(here) + (left ? -8 : 8), y: pad.top - 14, 'text-anchor': left ? 'end' : 'start', class: 'strong' });
    host.replaceChildren(root, legend(before, now.theory));
  }
}

function limitOf({ breaks, open }) {
  if (breaks < 1) return 'This design cannot answer anyone.';
  if (open) return `This design holds more than ${amount(breaks)} requests a second, the most this chart tries.`;
  return `This design holds up to about ${amount(breaks)} requests a second. Then the line takes over.`;
}

function legend(before, theory) {
  const row = document.createElement('p');
  row.className = 'curve-legend';
  const entries = [['now', 'Now'], before && ['before', 'Before Your Last Change'], theory && ['theory', 'Theory, Erlang C']].filter(Boolean);
  for (const [kind, words] of entries) {
    const item = document.createElement('span');
    item.append(svg('svg', { viewBox: '0 0 24 8', 'aria-hidden': 'true' }, svg('line', { x1: 0, x2: 24, y1: 4, y2: 4, class: kind })), words);
    row.append(item);
  }
  return row;
}

function trace(points, x, y) {
  return points.map((p, i) => `${i ? 'L' : 'M'}${x(p.traffic).toFixed(1)} ${y(p.p95).toFixed(1)}`).join('');
}

/** A formula exists when users talk straight to one server with nothing
 *  behind it and random work times: that is an M/M/c queue. */
function theoryFor(design, mix) {
  const [server, ...more] = design.nodes.filter((n) => n.kind === 'server');
  const direct = server && !more.length && design.nodes.length === 2 && outOf(design, 'users1').length && server.set.spread === 'random' && !mix.job;
  if (!direct) return null;
  const { workers } = server.set;
  const service = TIMES.request / 1000;
  return { most: (workers / service) * 0.995, at: (arrivals) => mmcPercentile({ arrivals, service, workers }, 0.95) * 1000 + 2 * TIMES.hop };
}
