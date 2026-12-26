// A design is plain data: nodes on a grid and wires between them. Every edit
// returns a new design, so the page can keep, compare and share them.

import { canWire, initialSettings, KINDS, legal } from './catalog.js';

const MAX_ROW = 6;
const MAX_COLUMN = 8;

const number = (id) => Number(id.replace(/^\D+/, ''));

export const byId = (design, id) => design.nodes.find((n) => n.id === id);
export const ofKind = (design, kind) => design.nodes.filter((n) => n.kind === kind);
export const outOf = (design, id) => design.wires.filter(([a]) => a === id).map(([, b]) => b);
export const into = (design, id) => design.wires.filter(([, b]) => b === id).map(([a]) => a);
export const cost = (design) => design.nodes.reduce((sum, n) => sum + KINDS[n.kind].cost(n.set), 0);

/** "Web Server" while there is one, "Web Server 2" once there are more. */
export function nameOf(design, id) {
  const node = byId(design, id);
  if (!node) return '';
  const { name } = KINDS[node.kind];
  const peers = ofKind(design, node.kind);
  return peers.length > 1 ? `${name} ${peers.indexOf(node) + 1}` : name;
}

export const canAdd = (design, kind) => Boolean(KINDS[kind]) && ofKind(design, kind).length < KINDS[kind].most;

/** Put parts in columns, in the order a request meets them. */
export function arrange(design) {
  const columns = [...new Set(design.nodes.map((n) => KINDS[n.kind].column))].sort((a, b) => a - b);
  const place = new Map();
  const step = columns.length < 5 ? 1.5 : 1; // small designs get longer wires
  columns.forEach((column, i) => {
    const x = i * step;
    const here = design.nodes.filter((n) => KINDS[n.kind].column === column);
    if (column === 5) here.sort((a, b) => STACK[a.kind] - STACK[b.kind]);
    if (column === 6) here.sort((a, b) => STACK[a.kind] - STACK[b.kind] || number(a.id) - number(b.id));
    here.forEach((n, k) => place.set(n.id, { x, z: k - (here.length - 1) / 2 }));
  });
  return { ...design, moved: false, nodes: design.nodes.map((n) => ({ ...n, ...place.get(n.id) })) };
}
const STACK = { cache: 0, database: 1, queue: 2, replica: 0, worker: 1 };

/** The free spot nearest to where a part would like to stand. */
function freeSpot(design, x, z, ignore) {
  const taken = (cx, cz) => design.nodes.some((n) => n.id !== ignore && Math.abs(n.x - cx) < 0.75 && Math.abs(n.z - cz) < 0.75);
  let best = null;
  for (let cx = 0; cx <= MAX_COLUMN; cx += 0.5) {
    for (let cz = -MAX_ROW / 2; cz <= MAX_ROW / 2; cz += 0.5) {
      if (taken(cx, cz)) continue;
      const far = Math.hypot(cx - x, cz - z);
      if (!best || far < best.far - 1e-9) best = { x: cx, z: cz, far };
    }
  }
  return best ?? { x, z };
}

/** Add a part, wired the way its neighbors already are. */
export function add(design, kind, spot) {
  if (!canAdd(design, kind)) return design;
  const used = new Set(ofKind(design, kind).map((n) => number(n.id)));
  let k = 1;
  while (used.has(k)) k++;
  const node = { id: `${kind}${k}`, kind, x: 0, z: 0, set: initialSettings(kind) };
  const twin = ofKind(design, kind).at(-1);
  if (twin) node.set = { ...twin.set };
  let next = { ...design, nodes: [...design.nodes, node], wires: [...design.wires, ...usualWires(design, node, twin)] };
  if (['cdn', 'limiter', 'balancer'].includes(kind) && !twin) next = splice(next, node);
  if (!design.moved && !spot) return arrange(next);
  const wish = spot ?? wishFor(design, node, twin);
  Object.assign(node, freeSpot(next, wish.x, wish.z, node.id));
  delete node.far;
  return { ...next, moved: true };
}

function wishFor(design, node, twin) {
  if (twin) return { x: twin.x, z: twin.z + 1 };
  const before = design.nodes.filter((n) => KINDS[n.kind].column < KINDS[node.kind].column);
  return { x: Math.max(0, ...before.map((n) => n.x)) + 1, z: 0 };
}

function usualWires(design, node, twin) {
  const { id, kind } = node;
  if (twin) return [...into(design, twin.id).map((a) => [a, id]), ...outOf(design, twin.id).map((b) => [id, b])];
  const wires = [];
  for (const n of design.nodes) {
    // Servers, stores and workers join everything that can use them. Parts at
    // the front door are spliced in instead.
    if (canWire(n.kind, kind) && !['cdn', 'limiter', 'balancer'].includes(kind) && !(kind === 'server' && !isFront(design, n))) wires.push([n.id, id]);
    if (canWire(kind, n.kind) && !['cdn', 'limiter', 'balancer'].includes(kind)) wires.push([id, n.id]);
  }
  return wires;
}

/** Is this the last stop before the servers? */
const isFront = (design, n) => !design.nodes.some((m) => ['cdn', 'limiter', 'balancer'].includes(m.kind) && KINDS[m.kind].column > KINDS[n.kind].column);

/** Stand a front-door part in the middle of the wires it belongs on. */
function splice(design, node) {
  const { column } = KINDS[node.kind];
  const columnOf = (id) => KINDS[byId(design, id).kind].column;
  const cut = design.wires.filter(([a, b]) => columnOf(a) < column && columnOf(b) > column && canWire(byId(design, a).kind, node.kind) && canWire(node.kind, byId(design, b).kind));
  const wires = design.wires.filter((w) => !cut.includes(w));
  for (const a of new Set(cut.map(([a]) => a))) wires.push([a, node.id]);
  for (const b of new Set(cut.map(([, b]) => b))) wires.push([node.id, b]);
  return { ...design, wires };
}

/** Take a part away. What was only reachable through it is joined up again. */
export function remove(design, id) {
  const node = byId(design, id);
  if (!node || node.kind === 'users') return design;
  const wires = design.wires.filter(([a, b]) => a !== id && b !== id);
  for (const a of into(design, id)) {
    for (const b of outOf(design, id)) {
      const reached = wires.some(([, to]) => to === b);
      if (!reached && canWire(byId(design, a).kind, byId(design, b).kind)) wires.push([a, b]);
    }
  }
  const next = { ...design, nodes: design.nodes.filter((n) => n.id !== id), wires };
  return design.moved ? next : arrange(next);
}

export const wired = (design, a, b) => design.wires.some(([p, q]) => p === a && q === b);

export function connect(design, a, b) {
  const [from, to] = [byId(design, a), byId(design, b)];
  if (!from || !to || a === b || wired(design, a, b) || !canWire(from.kind, to.kind)) return design;
  return { ...design, wires: [...design.wires, [a, b]] };
}

export const disconnect = (design, a, b) => ({ ...design, wires: design.wires.filter(([p, q]) => p !== a || q !== b) });

export function tune(design, id, key, value) {
  return {
    ...design,
    nodes: design.nodes.map((n) => {
      const setting = KINDS[n.kind].settings.find((s) => s.key === key);
      return n.id === id && setting ? { ...n, set: { ...n.set, [key]: legal(setting, value) } } : n;
    }),
  };
}

export function move(design, id, x, z) {
  const spot = freeSpot(design, x, z, id);
  return { ...design, moved: true, nodes: design.nodes.map((n) => (n.id === id ? { ...n, x: spot.x, z: spot.z } : n)) };
}

/** Build a design from a short description: parts with settings, then wires. */
export function build(parts, wires) {
  const design = {
    moved: false,
    nodes: parts.map(([id, set = {}]) => {
      const kind = id.replace(/\d+$/, '');
      return { id, kind, x: 0, z: 0, set: { ...initialSettings(kind), ...set } };
    }),
    wires: wires.flatMap(([from, ...tos]) => tos.map((to) => [from, to])),
  };
  return arrange(design);
}

/** Read a design from data nobody vouches for. Returns null if it is not one. */
export function readDesign(data) {
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.wires) || data.nodes.length > 40) return null;
  let design = { moved: data.moved === true, nodes: [], wires: [] };
  for (const raw of data.nodes) {
    if (!raw || typeof raw.id !== 'string') return null;
    const [, kind, k] = /^([a-z]+)([1-9])$/.exec(raw.id) ?? [];
    if (!k || !Object.hasOwn(KINDS, kind) || !canAdd(design, kind) || byId(design, raw.id)) return null;
    const set = Object.fromEntries(KINDS[kind].settings.map((s) => [s.key, legal(s, raw.set?.[s.key])]));
    const at = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 2) / 2)) : 0);
    design.nodes.push({ id: raw.id, kind, x: at(raw.x, 0, MAX_COLUMN), z: at(raw.z, -MAX_ROW / 2, MAX_ROW / 2), set });
  }
  if (!byId(design, 'users1')) return null;
  for (const raw of data.wires) {
    if (Array.isArray(raw) && raw.length === 2) design = connect(design, raw[0], raw[1]);
  }
  const crowded = design.nodes.some((a, i) => design.nodes.some((b, j) => j > i && Math.abs(a.x - b.x) < 0.75 && Math.abs(a.z - b.z) < 0.75));
  return design.moved && !crowded ? design : arrange(design);
}
