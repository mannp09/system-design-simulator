// The parts of the page that are only words and numbers, built from the same
// data the simulator uses.

import { EDGE_HITS, KEYS, KINDS, priceRange, TIMES } from '../core/catalog.js';
import { amount, money, percent, time } from '../core/format.js';
import { LEVELS } from '../content/levels.js';
import { el } from './dom.js';

export function showIdeas(host, open) {
  host.replaceChildren(
    ...LEVELS.map(({ id, name, note }) =>
      el('li', { class: 'card idea' }, el('h3', {}, note.name), el('p', { class: 'formula' }, note.formula), el('p', { class: 'note-text' }, note.say), el('button', { type: 'button', class: 'more', onclick: () => open(id) }, `Play ${name}`)),
    ),
  );
}

/** What each part does in its smallest and largest size. */
export function showNumbers(table) {
  const { server, database, replica, worker } = KINDS;
  const range = (kind) => {
    const { options } = kind.settings.find((s) => s.key === 'workers');
    return [options[0][0], options.at(-1)[0]];
  };
  const prices = (kind, key) => priceRange(kind, key).map(money).join(' to ');
  const sized = (kind, ms) => {
    const [least, most] = range(kind);
    const each = (n) => ((n * 1000) / ms).toLocaleString('en-US', { maximumFractionDigits: 1 });
    return [time(ms), `${each(least)} to ${each(most)} a second`, prices(kind, 'workers')];
  };
  const rows = [
    ['Web Server', ...sized(server, TIMES.request)],
    ['Database', ...sized(database, TIMES.query)],
    ['Replica', ...sized(replica, TIMES.query)],
    ['Worker', ...sized(worker, TIMES.job)],
    ['Cache', time(TIMES.cache), `No limit, up to ${amount(KEYS)} keys`, prices(KINDS.cache, 'size')],
    ['CDN', time(TIMES.edge), `No limit, holds ${percent(EDGE_HITS)} of images`, money(KINDS.cdn.cost())],
    ['Queue', time(TIMES.enqueue), 'No limit until it is full', money(KINDS.queue.cost())],
    ['Load Balancer', 'None', 'No limit', money(KINDS.balancer.cost())],
    ['Rate Limiter', 'None', 'What you set', money(KINDS.limiter.cost())],
  ];
  const cells = (tag, words) => words.map((w, i) => el(i ? tag : 'th', i ? {} : { scope: 'row' }, w));
  table.replaceChildren(
    el('thead', {}, el('tr', {}, ['Part', 'Average Time', 'Can Do', 'A Month'].map((w) => el('th', { scope: 'col' }, w)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, cells('td', r)))),
  );
}
