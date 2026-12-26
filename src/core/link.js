// A sandbox design in the address bar. What comes back is checked piece by
// piece, because anyone can type anything there.

import { MIXES } from './catalog.js';
import { readDesign } from './design.js';

export const TRAFFIC = { least: 0, most: 600 };

const encode = (text) => btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = (text) => atob(text.replaceAll('-', '+').replaceAll('_', '/'));

/** @param {{design: object, traffic: number, mix: string}} state */
export function toHash({ design, traffic, mix }) {
  const nodes = design.nodes.map((n) => [n.id, n.x, n.z, n.set]);
  return `#design=${encode(JSON.stringify([1, traffic, mix, design.moved ? 1 : 0, nodes, design.wires]))}`;
}

/** What an address asks for: a level, a design, or nothing we understand. */
export function fromHash(hash, levels) {
  const level = /^#level=([1-9])$/.exec(hash);
  if (level && Number(level[1]) <= levels) return { level: Number(level[1]) };
  if (hash === '#sandbox') return { sandbox: true };
  const found = /^#design=([\w-]{1,6000})$/.exec(hash);
  if (!found) return null;
  try {
    const [version, traffic, mix, moved, nodes, wires] = JSON.parse(decode(found[1]));
    if (version !== 1 || !Array.isArray(nodes)) return null;
    const design = readDesign({ moved: moved === 1, wires, nodes: nodes.map((n) => (Array.isArray(n) ? { id: n[0], x: n[1], z: n[2], set: n[3] } : null)) });
    if (!design) return null;
    const legalTraffic = Number.isFinite(traffic) ? Math.min(TRAFFIC.most, Math.max(TRAFFIC.least, Math.round(traffic))) : 100;
    return { design, traffic: legalTraffic, mix: Object.hasOwn(MIXES, mix) ? mix : 'pages' };
  } catch {
    return null;
  }
}
