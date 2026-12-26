// Numbers the way people read them.

export const amount = (v) => Math.round(v).toLocaleString('en-US');
export const money = (v) => `$${amount(v)}`;

/** Milliseconds up to a second, then seconds. */
export function time(ms) {
  if (ms < 1000) return `${amount(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0).replace(/\.0$/, '')} s`;
}

/** Small shares keep one decimal, so 0.4% does not read as none. */
export function percent(share) {
  const v = share * 100;
  return `${v > 0 && v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}%`;
}
