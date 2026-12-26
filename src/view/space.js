// Where things stand on the stage, and the paths between them.

import { CubicBezierCurve3, Vector3 } from '../../vendor/three/three.module.min.js';

const COLUMN = 3.1;
const ROW = 2.75;
const PORT = 0.24; // wires leave a block this high above the floor

export const toWorld = (x, z) => new Vector3(x * COLUMN, 0, z * ROW);
export const toGrid = (point) => ({ x: point.x / COLUMN, z: point.z / ROW });

/** Half the width of each kind of block, where its wires begin and end. */
const REACH = { users: 0.85, cdn: 0.72, limiter: 0.55, balancer: 0.86, server: 0.76, cache: 0.74, database: 0.78, replica: 0.64, queue: 0.86, worker: 0.58 };

/** A smooth path from the out side of one block to the in side of another.
 *  Long wires arch over whatever stands between. */
export function pathBetween(from, to) {
  const a = toWorld(from.x, from.z);
  const b = toWorld(to.x, to.z);
  const forward = Math.sign(b.x - a.x) || 1;
  const start = new Vector3(a.x + REACH[from.kind] * forward, PORT, a.z);
  const end = new Vector3(b.x - REACH[to.kind] * forward, PORT, b.z);
  const reach = Math.max(0.7, Math.abs(end.x - start.x) * 0.5);
  const lift = 1.9 * Math.min(1, Math.max(0, Math.abs(to.x - from.x) - 1));
  return new CubicBezierCurve3(start, new Vector3(start.x + reach * forward, PORT + lift, start.z), new Vector3(end.x - reach * forward, PORT + lift, end.z), end);
}
