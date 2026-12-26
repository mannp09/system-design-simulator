// Finds where a design breaks: the same system, run on its own at many levels
// of traffic. This is the famous hockey stick, measured.

import { summarize } from './metrics.js';
import { Sim } from './sim.js';

const WARM = 5; // seconds left out while the system fills up
const RUN = 25;
const MOST = 1280; // requests a second, the end of the search

/** One point of the curve. */
export function measure(design, { traffic, mix, seed = 11 }) {
  const sim = new Sim(design, { traffic, mix, seed });
  sim.advance((WARM + RUN) * 1000);
  const { p50, p95, errors, goodput } = summarize(sim.frames, RUN * 4);
  return { traffic, p50, p95, errors, goodput };
}

/** Is the system still useful at this point? */
export const healthy = (point) => point.p95 <= 500 && point.errors <= 0.01;

/**
 * Measure a design point by point, first finding a range that shows the bend.
 * `open` means it never bent, so `breaks` is only the most that was tried.
 * A generator, so whoever draws it can stop at any time.
 */
export function* sweep(design, mix, points = 24) {
  let top = 40;
  let holds = healthy(measure(design, { traffic: top, mix }));
  while (holds && top < MOST) {
    top *= 2;
    holds = healthy(measure(design, { traffic: top, mix }));
  }
  if (holds) {
    yield { breaks: MOST, reach: MOST, open: true };
    for (let k = 1; k <= points; k++) yield measure(design, { traffic: (MOST * k) / points, mix });
    return;
  }
  let [lo, hi] = [top > 40 ? top / 2 : 0, top];
  for (let k = 0; k < 5; k++) {
    const mid = (lo + hi) / 2;
    if (healthy(measure(design, { traffic: mid, mix }))) lo = mid;
    else hi = mid;
  }
  const breaks = Math.floor(lo);
  const reach = Math.max(20, Math.ceil((breaks * 1.35) / 10) * 10);
  yield { breaks, reach };
  for (let k = 1; k <= points; k++) yield measure(design, { traffic: (reach * k) / points, mix });
}
