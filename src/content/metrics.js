// How each number is named and written.

import { amount, money, percent, time } from '../core/format.js';

export const METRICS = {
  traffic: { name: 'Traffic', write: (v) => `${amount(v)} / s` },
  p95: { name: 'p95 Latency', write: time },
  errors: { name: 'Errors', write: percent },
  goodput: { name: 'Good Answers', write: (v) => `${amount(v)} / s` },
  stale: { name: 'Old Reads', write: percent },
  oldest: { name: 'Oldest Job', write: time },
  cost: { name: 'Cost A Month', write: money },
};
