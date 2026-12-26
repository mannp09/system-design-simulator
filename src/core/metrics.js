// Turns raw frames into the numbers people argue about.

import { FRAME } from './sim.js';

/** The value that a share q of the sorted list does not exceed. */
export function percentile(sorted, q) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
}

const sum = (frames, key) => frames.reduce((total, f) => total + f[key], 0);

/** Everything the page shows about the last `count` frames. */
export function summarize(frames, count = frames.length) {
  const recent = frames.slice(-count);
  const seconds = (recent.length * FRAME) / 1000 || 1;
  const times = Float64Array.from(recent.flatMap((f) => f.times)).sort();
  const total = (key) => sum(recent, key);
  const failed = total('timeout') + total('refused') + total('error');
  const ended = total('ok') + failed;
  const reads = total('reads');
  const asks = total('asks');
  return {
    offered: total('born') / seconds,
    goodput: total('ok') / seconds,
    refused: total('refused') / seconds,
    errors: ended ? failed / ended : 0,
    p50: percentile(times, 0.5),
    p95: percentile(times, 0.95),
    p99: percentile(times, 0.99),
    mean: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
    amplification: total('born') ? total('attempts') / total('born') : 1,
    stale: reads ? total('stale') / reads : 0,
    hits: asks ? total('hits') / asks : null,
    oldest: Math.max(0, ...recent.map((f) => f.oldest)),
    parts: partAverages(recent, seconds),
  };
}

function partAverages(frames, seconds) {
  const parts = {};
  const last = frames.at(-1);
  if (!last) return parts;
  for (const id of Object.keys(last.parts)) {
    const seen = frames.map((f) => f.parts[id]).filter(Boolean);
    const mean = (key) => seen.reduce((total, p) => total + p[key], 0) / seen.length;
    const { slots, alive } = last.parts[id];
    const [busy, blocked, line] = [mean('busy'), mean('blocked'), mean('line')];
    const rate = (key) => (mean(key) * seen.length) / seconds;
    parts[id] = { alive, slots, busy: slots ? Math.min(1, busy / slots) : 0, blocked: slots ? Math.min(1, blocked / slots) : 0, line, done: rate('done'), refused: rate('refused') };
  }
  return parts;
}
