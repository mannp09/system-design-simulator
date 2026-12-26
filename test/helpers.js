// Shared by the tests: run a design and add up what happened.

import { percentile } from '../src/core/metrics.js';
import { Sim } from '../src/core/sim.js';

/** Run for a while and return totals over the whole run. */
export function run(design, { seconds, seed = 1, during, ...options }) {
  const sim = new Sim(design, { seed, ...options });
  const times = [];
  const sums = {};
  const parts = {};
  let frames = 0;
  sim.onFrame = (frame) => {
    frames++;
    times.push(...frame.times);
    for (const key of ['born', 'attempts', 'ok', 'timeout', 'refused', 'error', 'reads', 'stale', 'asks', 'hits']) sums[key] = (sums[key] ?? 0) + frame[key];
    for (const [id, p] of Object.entries(frame.parts)) {
      parts[id] ??= { busy: 0, line: 0, done: 0, refused: 0 };
      for (const key of Object.keys(parts[id])) parts[id][key] += p[key];
    }
  };
  during?.(sim);
  sim.advance(seconds * 1000);
  for (const p of Object.values(parts)) {
    p.busy /= frames;
    p.line /= frames;
  }
  times.sort((a, b) => a - b);
  return { sim, sums, parts, mean: times.reduce((a, b) => a + b, 0) / times.length, p95: percentile(times, 0.95) };
}

export const near = (value, wanted, share) => Math.abs(value - wanted) <= Math.abs(wanted) * share;

/** Stop the traffic and let everything already inside come to an end. */
export function drain(sim, seconds = 60) {
  sim.setTraffic(0);
  sim.advance(seconds * 1000);
  return sim;
}
