// Every part you can place: what it can be wired to, what it costs, and the
// few settings it has. All numbers are rounded teaching values, not
// measurements of any product. Times are in milliseconds.

export const TIMES = {
  hop: 0.5, // one trip over the network, one way
  edge: 5, // the CDN answers from close by
  cache: 1,
  enqueue: 1,
  request: 20, // a web server's own work on one request
  job: 400, // a slow job: a receipt, a thumbnail, a report
  query: 10, // one database read or write
  replay: 2, // a replica applying one write
  lag: 50, // how far behind a replica usually runs
  health: 1000, // how long before a dead part is noticed
  failover: 1500, // how long before a replica takes over
  patience: 300, // how long a circuit breaker lets a query run
  trip: 2000, // how long a tripped breaker stays open
  lease: 500, // how long others wait for one cache fetch
};

export const KEYS = 200; // distinct things that can be read or written
/** What people ask for in the sandbox, as shares of all requests. */
export const MIXES = {
  pages: { name: 'Mostly Pages', mix: { image: 0.3, read: 0.56, write: 0.1, job: 0.04 } },
  images: { name: 'Mostly Images', mix: { image: 0.75, read: 0.22, write: 0.03 } },
  writes: { name: 'Many Writes', mix: { read: 0.6, write: 0.4 } },
  jobs: { name: 'Many Slow Jobs', mix: { read: 0.8, write: 0.08, job: 0.12 } },
};

export const EDGE_HITS = 0.9; // share of images the CDN already holds

const choice = (key, label, options, initial, hint) => ({ key, label, options, initial, hint });
const line = (initial) => choice('limit', 'Longest Line', [[10, '10'], [25, '25'], [100, '100'], [250, '250']], initial, 'Past this, requests are refused at once.');

export const KINDS = {
  users: {
    name: 'Users',
    does: 'Send requests, give up when they wait too long, and often try again.',
    most: 1,
    column: 0,
    to: ['cdn', 'limiter', 'balancer', 'server'],
    cost: () => 0,
    settings: [
      choice('timeout', 'Give Up After', [[500, '0.5 s'], [1000, '1 s'], [2000, '2 s'], [5000, '5 s']], 1000, 'The server never hears that they left.'),
      choice('retries', 'Retries', [[0, 'None'], [1, '1'], [2, '2'], [3, '3'], [5, '5']], 1, 'Every retry is one more request to serve.'),
      choice('backoff', 'Backoff', [['none', 'None'], ['steady', 'Fixed'], ['growing', 'Doubling'], ['jitter', 'Jitter']], 'jitter', 'The wait between tries. Jitter doubles it and makes it random.'),
    ],
  },
  cdn: {
    name: 'CDN',
    does: 'Keeps copies of images near the users, so 9 in 10 never reach you.',
    most: 1,
    column: 1,
    to: ['limiter', 'balancer', 'server'],
    cost: () => 40,
    settings: [],
  },
  limiter: {
    name: 'Rate Limiter',
    does: 'Lets a fixed number of requests in each second and refuses the rest at once.',
    most: 1,
    column: 2,
    to: ['balancer', 'server'],
    cost: () => 10,
    settings: [
      { key: 'rate', label: 'Let In Each Second', range: [20, 600, 10], initial: 100 },
      choice('burst', 'Burst', [[5, '5'], [20, '20'], [100, '100']], 20, 'How many may come at once after a quiet moment.'),
    ],
  },
  balancer: {
    name: 'Load Balancer',
    does: 'Spreads requests over the servers it is wired to.',
    most: 2,
    column: 3,
    to: ['server'],
    cost: () => 20,
    settings: [
      choice('policy', 'Send To', [['round', 'Each In Turn'], ['least', 'Least Busy'], ['two', 'Best Of Two']], 'round', 'Best Of Two picks the quieter of two random servers.'),
    ],
  },
  server: {
    name: 'Web Server',
    does: 'Runs your code. A worker is held until everything it waits for has answered.',
    most: 6,
    column: 4,
    to: ['cache', 'database', 'replica', 'queue'],
    cost: (set) => 20 + 20 * set.workers,
    settings: [
      choice('workers', 'Workers', [[1, '1'], [2, '2'], [4, '4'], [8, '8']], 2, 'Requests it can work on at the same time.'),
      line(250),
      choice('breaker', 'Circuit Breaker', [[false, 'Off'], [true, 'On']], false, 'Stops calling a slow database for 2 seconds.'),
      choice('skip', 'Skip Abandoned Work', [[false, 'Off'], [true, 'On']], false, 'Drops requests whose user has already left.'),
      choice('spread', 'Work Times', [['steady', 'Steady'], ['random', 'Random'], ['heavy', 'A Few Very Slow']], 'random', 'The average stays at 20 ms.'),
    ],
  },
  cache: {
    name: 'Cache',
    does: 'Remembers recent answers in memory. Popular keys are answered in 1 ms.',
    most: 1,
    column: 5,
    to: [],
    cost: (set) => ({ 20: 30, 80: 40, 200: 70 })[set.size],
    settings: [
      choice('size', 'Room For', [[20, '20 Keys'], [80, '80 Keys'], [200, 'All 200']], 80, 'When full, the key unused for longest goes.'),
      choice('single', 'One Fetch Per Key', [[false, 'Off'], [true, 'On']], false, 'One request fetches a missing key. The others wait for it.'),
    ],
  },
  database: {
    name: 'Database',
    does: 'The one place where writes happen.',
    most: 1,
    column: 5,
    to: ['replica'],
    cost: (set) => ({ 1: 80, 2: 180, 4: 400 })[set.workers],
    settings: [
      choice('workers', 'Queries At Once', [[1, '1'], [2, '2'], [4, '4']], 1, 'Each query takes about 10 ms.'),
      line(250),
      choice('copy', 'Copy To Replicas', [['later', 'After Answering'], ['first', 'Before Answering']], 'later', 'After is faster. Before means no read is ever old.'),
    ],
  },
  replica: {
    name: 'Replica',
    does: 'A copy of the database that answers reads and replays every write.',
    most: 3,
    column: 6,
    to: [],
    cost: (set) => 60 * set.workers,
    settings: [choice('workers', 'Queries At Once', [[1, '1'], [2, '2'], [4, '4']], 1, 'Each query takes about 10 ms.'), line(250)],
  },
  queue: {
    name: 'Queue',
    does: 'Holds slow jobs so the user does not have to wait for them.',
    most: 1,
    column: 5,
    to: ['worker'],
    cost: () => 20,
    settings: [choice('limit', 'Longest Line', [[100, '100'], [500, '500'], [5000, '5,000']], 500, 'Jobs past this are turned away.')],
  },
  worker: {
    name: 'Worker',
    does: 'Takes jobs from the queue at its own pace. A job takes about 0.4 s.',
    most: 4,
    column: 6,
    to: [],
    cost: (set) => 10 + 10 * set.workers,
    settings: [choice('workers', 'Jobs At Once', [[1, '1'], [2, '2'], [4, '4'], [8, '8']], 2, 'Jobs that wait cost nobody any time.')],
  },
};

export const canWire = (from, to) => Boolean(KINDS[from]?.to.includes(to));

export const initialSettings = (kind) => Object.fromEntries(KINDS[kind].settings.map((s) => [s.key, s.initial]));

/** The nearest legal value for a setting, whatever was asked for. */
export function legal(setting, value) {
  if (setting.range) {
    const [lo, hi, step] = setting.range;
    if (typeof value !== 'number' || !Number.isFinite(value)) return setting.initial;
    return Math.min(hi, Math.max(lo, Math.round(value / step) * step));
  }
  return setting.options.some(([v]) => v === value) ? value : setting.initial;
}

/** What a part costs a month at the smallest and largest choice of one setting. */
export function priceRange(kind, key) {
  const { options } = kind.settings.find((setting) => setting.key === key);
  return [options[0], options.at(-1)].map(([value]) => kind.cost({ [key]: value }));
}
