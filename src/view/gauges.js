// Small lights that show state: a lamp for every worker, a cell for what a
// cache holds, and a glow on the floor under the part in trouble.

import { AdditiveBlending, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';
import { FLAT, UP } from './scenery.js';
import { glowTexture } from './sprites.js';

const LAMPS = 128; // more than every worker of the largest design
const CELLS = 36;
const GLOWS = 40;
const LAMP = { off: new Color('#1b1b1f'), idle: new Color('#3c3d43'), waiting: new Color('#8d6a34'), working: new Color('#ffffff') };

const matrix = new Matrix4();
const place = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const color = new Color();

export class Gauges {
  constructor(scene) {
    const make = (geometry, look, count) => {
      const mesh = new InstancedMesh(geometry, new MeshBasicMaterial(look), count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, color.set('#fff'));
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    this.lamps = make(new RoundedBoxGeometry(0.125, 0.07, 0.03, 3, 0.014), { toneMapped: false }, LAMPS);
    this.cells = make(new RoundedBoxGeometry(0.15, 0.03, 0.15, 2, 0.012), { toneMapped: false }, CELLS);
    const soft = glowTexture([[0, 0.9], [0.3, 0.5], [0.65, 0.12], [1, 0]]);
    this.glows = make(new PlaneGeometry(1, 1), { map: soft, transparent: true, blending: AdditiveBlending, depthWrite: false }, GLOWS);
  }

  /** @param {Iterable<object>} blocks  what stands on the stage */
  update(blocks, sim) {
    let lamp = 0;
    let cell = 0;
    let glow = 0;
    for (const block of blocks) {
      const part = sim.parts.get(block.id);
      const { lamps, cells, group } = block.model;
      if (part && lamps) {
        const { slots, busy, blocked } = part.station;
        for (let k = 0; k < slots; k++) {
          const spot = lamps(k, slots);
          place.set(spot.x, spot.y, spot.z).applyMatrix4(group.matrixWorld);
          turn.setFromAxisAngle(UP, spot.turn);
          this.lamps.setMatrixAt(lamp, matrix.compose(place, turn, size.setScalar(1)));
          this.lamps.setColorAt(lamp++, !part.alive ? LAMP.off : k < busy - blocked ? LAMP.working : k < busy ? LAMP.waiting : LAMP.idle);
        }
      }
      if (part && cells) {
        const lit = Math.round(part.fill * cells * cells);
        for (let k = 0; k < cells * cells; k++) {
          place.set(((k % cells) - (cells - 1) / 2) * 0.18, 0.285, (Math.floor(k / cells) - (cells - 1) / 2) * 0.18).applyMatrix4(group.matrixWorld);
          this.cells.setMatrixAt(cell, matrix.compose(place, turn.identity(), size.setScalar(1)));
          this.cells.setColorAt(cell++, part.alive && k < lit ? LAMP.working : LAMP.idle);
        }
      }
      if (block.heat > 0.02) {
        place.set(block.at.x, 0.006, block.at.z);
        this.glows.setMatrixAt(glow, matrix.compose(place, FLAT, size.setScalar(4.4)));
        this.glows.setColorAt(glow++, color.copy(block.tone).multiplyScalar(block.heat * 0.55));
      }
    }
    for (const [mesh, count] of [[this.lamps, lamp], [this.cells, cell], [this.glows, glow]]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
