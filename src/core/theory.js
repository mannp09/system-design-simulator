// Textbook queueing formulas. The tests hold the simulator to these, and the
// page draws them over the measured curve. Rates are per second, times in
// seconds.

/** Erlang C: the chance that an arrival finds all c workers busy. */
export function erlangC(c, load) {
  if (load >= c) return 1;
  // Erlang B by its stable recurrence, then converted.
  let b = 1;
  for (let k = 1; k <= c; k++) b = (load * b) / (k + load * b);
  return b / (1 - (load / c) * (1 - b));
}

/** An M/M/c queue: random arrivals, random service times, c workers. */
export function mmc({ arrivals, service, workers = 1 }) {
  const load = arrivals * service;
  const utilization = load / workers;
  if (utilization >= 1) return { utilization, wait: Infinity, time: Infinity, queue: Infinity };
  const wait = (erlangC(workers, load) * service) / (workers - load);
  return { utilization, wait, time: wait + service, queue: arrivals * wait };
}

/** The time that a share q of requests beat, in an M/M/c queue. */
export function mmcPercentile({ arrivals, service, workers = 1 }, q) {
  const load = arrivals * service;
  if (load >= workers) return Infinity;
  const mu = 1 / service;
  const drain = workers * mu - arrivals; // how fast the line empties
  const late = erlangC(workers, load);
  // P(total time > t), the wait and the service being independent.
  const over = (t) =>
    Math.abs(drain - mu) < 1e-9
      ? Math.exp(-mu * t) * (1 + late * mu * t)
      : (1 - late) * Math.exp(-mu * t) + (late * (drain * Math.exp(-mu * t) - mu * Math.exp(-drain * t))) / (drain - mu);
  let lo = 0;
  let hi = service;
  while (over(hi) > 1 - q) hi *= 2;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (over(mid) > 1 - q) lo = mid;
    else hi = mid;
  }
  return hi;
}
