// Requests as lights. Each one glides along a wire, or falls when its user has
// given up. All of them are two instanced meshes: a bright core and a glow.

import { AdditiveBlending, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from '../../vendor/three/three.module.min.js';
import { glowTexture } from './sprites.js';

const MOST = 1400;
const SPEED = 2.3; // units a second, far slower than a network so eyes can follow
const FALL = 1.5; // seconds from giving up to gone

export const TONES = {
  request: new Color('#e8eeff'),
  retry: new Color('#ffb340'),
  good: new Color('#30d158'),
  bad: new Color('#ff453a'),
  quiet: new Color('#6f7078'),
};

const matrix = new Matrix4();
const place = new Vector3();
const size = new Vector3();
const flat = new Quaternion();
const color = new Color();

export class Lights {
  constructor(scene) {
    this.live = [];
    this.sent = 0;
    const core = new MeshBasicMaterial({ toneMapped: false });
    const halo = new MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    this.cores = new InstancedMesh(new SphereGeometry(1, 14, 10), core, MOST);
    this.halos = new InstancedMesh(new PlaneGeometry(1, 1), halo, MOST);
    for (const mesh of [this.cores, this.halos]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, color.set('#fff'));
      mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
    }
    this.halos.renderOrder = 3;
  }

  /** Send a light along a path. Answers run beside the requests, not on them. */
  send(path, tone, { back = false, small = false } = {}) {
    if (this.live.length >= MOST) return;
    // A little room to each side keeps a busy wire from becoming a solid bar.
    const lane = (((this.sent++ * 0.618) % 1) - 0.5) * 0.11;
    this.live.push({ path, tone, back, lane, size: small ? 0.032 : back ? 0.034 : 0.044, t: 0, rate: SPEED / Math.max(2, path.length) });
  }

  /** Let one fall to the floor. */
  drop(from, random) {
    if (this.live.length >= MOST) return;
    const angle = random() * Math.PI * 2;
    const push = 0.5 + random() * 0.8;
    this.live.push({ at: from.clone(), speed: new Vector3(Math.cos(angle) * push, 0.8 + random() * 0.9, Math.sin(angle) * push), tone: TONES.bad, size: 0.05, t: 0 });
  }

  clear() {
    this.live.length = 0;
  }

  /** Move everything by dt seconds and hand the result to the GPU. */
  update(dt, facing) {
    let n = 0;
    for (const light of this.live) {
      let bright = 1;
      if (light.path) {
        light.t += dt * light.rate;
        if (light.t >= 1 || light.path.gone) continue;
        const u = light.back ? 1 - light.t : light.t;
        light.path.curve.getPoint(u, place);
        place.z += light.lane + (light.back ? 0.1 : -0.1);
        place.y += 0.05 + light.lane * 0.6;
        bright = Math.min(1, light.t * 8, (1 - light.t) * 8) * (light.back ? 0.7 : 1);
      } else {
        light.t += dt / FALL;
        if (light.t >= 1) continue;
        light.speed.y -= 9 * dt;
        light.at.addScaledVector(light.speed, dt);
        if (light.at.y < 0.05) {
          light.at.y = 0.05;
          light.speed.set(light.speed.x * 0.35, Math.abs(light.speed.y) * 0.22, light.speed.z * 0.35);
        }
        place.copy(light.at);
        bright = 1 - light.t ** 2;
      }
      this.live[n] = light;
      const r = light.size * (0.6 + 0.4 * bright);
      this.cores.setMatrixAt(n, matrix.compose(place, flat.identity(), size.setScalar(r)));
      this.cores.setColorAt(n, color.copy(light.tone).multiplyScalar(0.35 + 0.65 * bright));
      this.halos.setMatrixAt(n, matrix.compose(place, facing, size.setScalar(light.size * 6.5)));
      this.halos.setColorAt(n, color.copy(light.tone).multiplyScalar(0.42 * bright));
      n++;
    }
    this.live.length = n;
    for (const mesh of [this.cores, this.halos]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
