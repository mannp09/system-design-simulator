// A long lens that always frames the whole design. On a tall screen it walks
// a quarter turn around the stage, so requests travel down instead of across.

import { OrthographicCamera, Vector3 } from '../../vendor/three/three.module.min.js';
import { toWorld } from './space.js';

const WIDE = { yaw: -0.36, pitch: 0.7 };
const TALL = { yaw: 1.28, pitch: 0.72 };
const CLOSEST = 96; // pixels per unit
const ROOMY = 60; // at this size labels have space of their own
const HIGHEST = 1.02;
const HALF = 0.95;

export class Lens {
  constructor() {
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 1, 120);
    this.turn = 0; // how far the visitor has turned the stage
    this.tip = 0;
    this.now = null;
    this.snap = false; // go straight to the next aim
    this.focus = null; // a part to lean toward
    this.shelf = 0; // pixels at the top that something else covers
  }

  get tall() {
    return this.width < this.height * 1.15;
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    Object.assign(this.camera, { left: -width / 2, right: width / 2, top: height / 2, bottom: -height / 2 });
  }

  /** Turn the stage by hand, within reason. */
  orbit(dx, dy) {
    this.turn = Math.max(-0.7, Math.min(0.7, this.turn - dx * 0.005));
    this.tip = Math.max(-0.3, Math.min(0.5, this.tip + dy * 0.004));
  }

  axes(yaw, pitch) {
    const out = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    return { out, right, up: new Vector3().crossVectors(out, right) };
  }

  /** Where the lens wants to be for these nodes. A crowded design is seen
   *  from higher up, as long as that does not make it smaller. */
  aim(nodes) {
    const base = this.tall ? TALL : WIDE;
    const yaw = base.yaw + this.turn;
    let best = this.frame(nodes, yaw, base.pitch + this.tip);
    for (let lift = 0.05; lift <= HIGHEST - base.pitch && best.zoom < ROOMY; lift += 0.05) {
      const next = this.frame(nodes, yaw, base.pitch + this.tip + lift);
      if (next.zoom < best.zoom * 0.995) break;
      best = next;
    }
    return best;
  }

  /** Fit these nodes into the picture from one direction. */
  frame(nodes, yaw, pitch) {
    const { right, up } = this.axes(yaw, pitch);
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    const corner = new Vector3();
    for (const node of nodes) {
      const at = toWorld(node.x, node.z);
      for (const dx of [-HALF, HALF]) {
        for (const dz of [-HALF, HALF]) {
          for (const y of [0, node.top]) {
            corner.set(at.x + dx, y, at.z + dz);
            x0 = Math.min(x0, corner.dot(right));
            x1 = Math.max(x1, corner.dot(right));
            y0 = Math.min(y0, corner.dot(up));
            y1 = Math.max(y1, corner.dot(up));
          }
        }
      }
    }
    const pad = this.tall ? { x: 14, top: 8, bottom: 38 } : { x: 40, top: 0, bottom: 42 };
    pad.top += this.shelf;
    const zoom = Math.min(CLOSEST, (this.width - pad.x * 2) / (x1 - x0), (this.height - pad.top - pad.bottom) / (y1 - y0));
    let u = (x0 + x1) / 2;
    let v = (y0 + y1) / 2 - (pad.bottom - pad.top) / 2 / zoom;
    if (this.focus) {
      u += (this.focus.dot(right) - u) * 0.06;
      v += (this.focus.dot(up) - v) * 0.06;
    }
    return { yaw, pitch, u, v, zoom: zoom * (this.focus ? 1.035 : 1) };
  }

  /** Ease toward the aim. Returns true while still moving. */
  update(nodes, dt, still) {
    const goal = this.aim(nodes);
    if (!this.now || this.snap || still) this.now = goal;
    this.snap = false;
    let moving = false;
    const k = 1 - Math.exp(-dt * 4.2);
    for (const key of Object.keys(goal)) {
      const gap = goal[key] - this.now[key];
      if (Math.abs(gap) > (key === 'zoom' ? 0.05 : 0.0008)) moving = true;
      this.now[key] += gap * k;
    }
    const { yaw, pitch, u, v, zoom } = this.now;
    const { out, right, up } = this.axes(yaw, pitch);
    const { camera } = this;
    camera.position.set(0, 0, 0).addScaledVector(right, u).addScaledVector(up, v).addScaledVector(out, 50);
    camera.up.copy(up);
    camera.lookAt(camera.position.clone().sub(out));
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return moving;
  }

  /** World to pixels on the canvas. */
  toScreen(point) {
    const p = point.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /** Pixels to the floor. */
  toFloor(px, py) {
    const at = new Vector3((px / this.width) * 2 - 1, 1 - (py / this.height) * 2, 0).unproject(this.camera);
    const { out } = this.axes(this.now.yaw, this.now.pitch);
    return at.addScaledVector(out, -at.y / out.y);
  }
}
