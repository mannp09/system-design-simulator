// Seeded randomness. Every stream is independent, so changing one part of a
// design never changes the traffic that arrives or the dice of another part.

/** Turn any string into a 32-bit seed (FNV-1a). */
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A function that returns numbers in [0, 1), always the same for one seed. */
export function stream(seed, name = '') {
  let s = (seed ^ hash(name)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const exponential = (random, mean) => -Math.log(1 - random()) * mean;

/** Lognormal with a given mean and coefficient of variation (spread / mean). */
export function lognormal(random, mean, cv) {
  const variance = Math.log(1 + cv * cv);
  const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return Math.exp(Math.log(mean) - variance / 2 + Math.sqrt(variance) * normal);
}

/** Popularity that falls off with rank: a few keys get most of the reads. */
export function zipf(count, power) {
  const edges = new Float64Array(count);
  let sum = 0;
  for (let k = 0; k < count; k++) edges[k] = sum += (k + 1) ** -power;
  return (random) => {
    const u = random() * sum;
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (edges[mid] > u) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
}
