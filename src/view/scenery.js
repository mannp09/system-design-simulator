// The set around the blocks: two lamps, a floor that melts into the page, the
// marks on it, and the way all of it turns red when requests fail.

import { AdditiveBlending, CanvasTexture, Color, DirectionalLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RingGeometry, Shape, ShapeGeometry, Vector3 } from '../../vendor/three/three.module.min.js';

export const HEAT = { busy: new Color('#ff9f0a'), broken: new Color('#ff3b30') };
export const UP = new Vector3(0, 1, 0);
export const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const COOL = new Color('#c3d2ff');

export class Scenery {
  constructor(scene) {
    this.key = new DirectionalLight('#fff6ea', 2.6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.radius = 5;
    this.key.shadow.normalBias = 0.03;
    this.rim = new DirectionalLight(COOL, 1.1);

    this.ground = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: '#09090a', roughness: 0.75, metalness: 0, envMapIntensity: 0.35, transparent: true, alphaMap: pool() }));
    this.ground.receiveShadow = true;
    this.ground.position.y = -0.002;

    this.wave = new Mesh(new RingGeometry(0.985, 1, 160), new MeshBasicMaterial({ color: '#30d158', transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.wave.quaternion.copy(FLAT);
    this.wave.visible = false;
    this.wavePhase = 0;
    scene.add(this.key, this.key.target, this.rim, this.rim.target, this.ground, this.wave);
  }

  /** One green ring runs out over the floor. */
  ripple() {
    this.wave.visible = true;
    this.wavePhase = 0;
  }

  /** Follow the lens. As requests fail the lights go down and turn red. */
  update(lens, stress, dt) {
    const { width, height, now } = lens;
    const center = lens.toFloor(width / 2, height / 2);
    // The pool of light always ends just inside the picture.
    this.ground.position.x = center.x;
    this.ground.position.z = center.z;
    this.ground.quaternion.setFromAxisAngle(UP, now.yaw).multiply(FLAT);
    this.ground.scale.set((width / now.zoom) * 1.02, (height / now.zoom / Math.sin(now.pitch)) * 1.02, 1);

    this.key.target.position.copy(center);
    this.key.position.set(center.x - 7, 15, center.z + 6);
    this.key.intensity = 2.6 - stress * 1.4;
    this.rim.target.position.copy(center);
    this.rim.position.set(center.x + 9, 3.5, center.z - 12);
    this.rim.color.copy(COOL).lerp(HEAT.broken, stress);
    this.rim.intensity = 1.1 + stress * 2.4;

    const shadow = this.key.shadow.camera;
    const half = (Math.max(width, height * 1.6) / now.zoom) * 0.62;
    if (Math.abs(shadow.right - half) > 0.01) {
      Object.assign(shadow, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 60 });
      shadow.updateProjectionMatrix();
    }
    if (this.wave.visible) this.spread(center, (Math.min(width, height * 1.5) * 0.5) / now.zoom, dt);
  }

  spread(center, reach, dt) {
    const t = (this.wavePhase += dt / 1.8);
    if (t >= 1) this.wave.visible = false;
    this.wave.position.set(center.x, 0.02, center.z);
    this.wave.scale.setScalar(0.4 + (1 - (1 - t) ** 3) * reach);
    this.wave.material.opacity = Math.max(0, 1 - t) ** 1.5 * 0.9;
  }
}

/** Light in the middle, nothing at the edge. */
function pool() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, v] of [[0, 255], [0.4, 215], [0.72, 80], [1, 0]]) fade.addColorStop(at, `rgb(${v} ${v} ${v})`);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

/** An outline on the floor around one block. */
export function ring(scene, color) {
  const shape = square(new Shape(), 0.975, 0.3);
  shape.holes.push(square(new Shape(), 0.94, 0.28));
  const mesh = new Mesh(new ShapeGeometry(shape, 12), new MeshBasicMaterial({ color, transparent: true, toneMapped: false }));
  mesh.quaternion.copy(FLAT);
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

function square(path, half, r) {
  path.moveTo(-half + r, -half);
  path.lineTo(half - r, -half);
  path.quadraticCurveTo(half, -half, half, -half + r);
  path.lineTo(half, half - r);
  path.quadraticCurveTo(half, half, half - r, half);
  path.lineTo(-half + r, half);
  path.quadraticCurveTo(-half, half, -half, half - r);
  path.lineTo(-half, -half + r);
  path.quadraticCurveTo(-half, -half, -half + r, -half);
  return path;
}
