// Where free play begins: a complete, healthy system worth breaking.

import { KINDS } from '../core/catalog.js';
import { build } from '../core/design.js';

const servers = ['server1', 'server2', 'server3'];

export const SANDBOX = {
  id: 0,
  look: 'server1',
  name: 'Sandbox',
  task: 'Everything is here. Build it, turn it up, break it, and share what you made.',
  traffic: 160,
  parts: Object.keys(KINDS).filter((kind) => kind !== 'users'),
  tunes: Object.fromEntries(Object.entries(KINDS).map(([kind, { settings }]) => [kind, settings.map((s) => s.key)])),
  goals: [],
  hold: Infinity,
  script: [],
  start: build(
    [['users1', { retries: 2 }], ['cdn1'], ['balancer1', { policy: 'least' }], ...servers.map((id) => [id, { workers: 4, limit: 100 }]), ['cache1', { single: true }], ['database1', { copy: 'first' }], ['queue1'], ['replica1'], ['worker1', { workers: 4 }]],
    [
      ['users1', 'cdn1'],
      ['cdn1', 'balancer1'],
      ['balancer1', ...servers],
      ...servers.map((id) => [id, 'cache1', 'database1', 'replica1', 'queue1']),
      ['database1', 'replica1'],
      ['queue1', 'worker1'],
    ],
  ),
};
