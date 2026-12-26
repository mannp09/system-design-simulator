// Line icons for the parts and the buttons, 24 by 24.

import { svg } from './dom.js';

const PATHS = {
  users: 'M9 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c0-3.2 2.4-5.2 5.5-5.2s5.5 2 5.5 5.2M16 10.2a2.6 2.6 0 1 0-1-5M17 13.9c2.2.5 3.6 2.4 3.6 5.1',
  cdn: 'M4 17a8 8 0 0 1 16 0zM2.5 20h19M12 9v8M8 10.4c-.8 1.7-1.2 4-1.2 6.6M16 10.4c.8 1.7 1.2 4 1.2 6.6',
  limiter: 'M5 5v14M19 5v14M5 12h5M14 12h5M3 19h4M17 19h4',
  balancer: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12zM12 8.5v7M9 13l3 3 3-3',
  server: 'M4 4.5h16v6H4zM4 13.5h16v6H4zM7.5 7.5h.01M7.5 16.5h.01',
  cache: 'M6.5 6.5h11v11h-11zM9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21',
  database: 'M4.5 6c0-1.7 3.4-3 7.5-3s7.5 1.3 7.5 3-3.4 3-7.5 3-7.5-1.3-7.5-3zM4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3',
  replica: 'M7 8c0-1.4 2.7-2.5 6-2.5S19 6.6 19 8s-2.7 2.5-6 2.5S7 9.4 7 8zM7 8v8c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V8M4 6v10',
  queue: 'M3 7h18M3 17h18M6 10v4M10 10v4M14 10v4M18 10v4',
  worker: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
  close: 'M7 7l10 10M17 7L7 17',
  link: 'M5 12h13M13 7l5 5-5 5',
  check: 'M6 12.5l4 4 8-9',
};

export function icon(name) {
  return svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));
}

export function playIcon() {
  return svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { class: 'icon-play', d: 'M8 5.5v13l11-6.5z' }), svg('path', { class: 'icon-pause', d: 'M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z' }));
}
