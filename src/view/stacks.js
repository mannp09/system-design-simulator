// The lines, made visible. Every tile on a block is one request that waits.
// Tiles warm from white to red as their users run out of patience, and go dark
// when the user has left but the work is still in line.

import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial } from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';

const LAYERS = 16; // the tallest tower drawn; past it only the label counts on
const MOST = 3200;
const SIDE = 0.27;
const HIGH = 0.095;
const GAP = 0.03;

const FRESH = new Color('#dfe6f5');
const WARM = new Color('#ffb340');
const HOT = new Color('#ff453a');
const GONE = new Color('#4a2523');

const matrix = new Matrix4();
const color = new Color();

export class Stacks {
  constructor(scene) {
    const material = new MeshStandardMaterial({ roughness: 0.4, metalness: 0 });
    // Tiles give off a little of their own color, so a hot tower glows.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.32;');
    };
    this.tiles = new InstancedMesh(new RoundedBoxGeometry(SIDE, HIGH, SIDE, 2, 0.03), material, MOST);
    this.tiles.instanceMatrix.setUsage(DynamicDrawUsage);
    this.tiles.setColorAt(0, color);
    this.tiles.instanceColor.setUsage(DynamicDrawUsage);
    this.tiles.castShadow = true;
    this.tiles.receiveShadow = true;
    this.tiles.frustumCulled = false;
    this.tiles.count = 0;
    scene.add(this.tiles);
    this.count = 0;
  }

  begin() {
    this.count = 0;
  }

  /**
   * Draw one line.
   * @param {{x: number, y: number, z: number}} base   where the block stands
   * @param {{across: number, deep: number, y: number}} shape
   * @param {Array<{joined: number, ticket?: {abandoned: boolean}}>} line  oldest first
   * @returns {number} height of the tower
   */
  add(base, shape, line, now, patience) {
    const layer = shape.across * shape.deep;
    const n = Math.min(line.length, layer * LAYERS, MOST - this.count);
    const pitch = SIDE + GAP;
    for (let k = 0; k < n; k++) {
      const level = Math.floor(k / layer);
      const spot = k % layer;
      const x = ((spot % shape.across) - (shape.across - 1) / 2) * pitch;
      const z = (Math.floor(spot / shape.across) - (shape.deep - 1) / 2) * pitch;
      matrix.makeTranslation(base.x + x, base.y + shape.y + HIGH / 2 + 0.012 + level * (HIGH + 0.018), base.z + z);
      this.tiles.setMatrixAt(this.count, matrix);
      this.tiles.setColorAt(this.count, line[k].ticket?.abandoned ? GONE : heat((now - line[k].joined) / patience));
      this.count++;
    }
    return Math.ceil(n / layer) * (HIGH + 0.018);
  }

  end() {
    this.tiles.count = this.count;
    this.tiles.instanceMatrix.needsUpdate = true;
    this.tiles.instanceColor.needsUpdate = true;
  }
}

const heat = (share) => (share < 0.4 ? color.copy(FRESH).lerp(WARM, share / 0.4) : color.copy(WARM).lerp(HOT, Math.min(1, (share - 0.4) / 0.5)));

/** The most tiles a block of this shape can show. */
export const roomFor = (shape) => shape.across * shape.deep * LAYERS;
