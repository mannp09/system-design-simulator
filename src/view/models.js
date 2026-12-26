// The blocks. Each kind has its own silhouette, so the diagram reads without
// labels: a rack, a drum, a chip, a gate, a tray.

import { CapsuleGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, Vector2 } from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';

const box = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 5, Math.min(r, h / 2 - 0.001));

/** A disc with soft edges. */
function disc(radius, height, r = 0.05) {
  const points = [new Vector2(0, 0)];
  const arc = (cy, from) => {
    for (let k = 0; k <= 6; k++) {
      const a = from + (k / 6) * (Math.PI / 2);
      points.push(new Vector2(radius - r + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  arc(r, -Math.PI / 2);
  arc(height - r, 0);
  points.push(new Vector2(0, height));
  return new LatheGeometry(points, 72);
}

const SHAPES = {
  users: () => ({ base: disc(0.85, 0.1), pawn: new CapsuleGeometry(0.105, 0.16, 6, 20), head: new SphereGeometry(0.088, 24, 16) }),
  padTop: () => disc(0.76, 0.02, 0.01),
  slab: () => box(1.5, 0.2, 1.5, 0.07),
  slabTop: () => box(1.34, 0.03, 1.34, 0.014),
  gate: () => ({ base: box(0.95, 0.1, 1.5), post: box(0.24, 0.86, 0.24, 0.09), bar: box(0.1, 0.1, 1.0, 0.05) }),
  diamond: () => box(1.22, 0.4, 1.22, 0.12),
  diamondTop: () => box(0.98, 0.03, 0.98, 0.014),
  chip: () => ({ base: box(1.46, 0.26, 1.46, 0.08), well: box(1.16, 0.03, 1.16, 0.014) }),
  drum: () => disc(0.78, 0.23),
  drumTop: () => disc(0.67, 0.02, 0.01),
  smallDrum: () => disc(0.64, 0.23),
  smallDrumTop: () => disc(0.54, 0.02, 0.01),
  tray: () => ({ base: box(1.7, 0.12, 1.5), rail: box(1.7, 0.3, 0.1, 0.045) }),
  cube: () => box(1.14, 0.56, 1.14, 0.12),
  cubeTop: () => box(0.9, 0.03, 0.9, 0.014),
  dome: () => ({ base: disc(0.72, 0.12), dome: new SphereGeometry(0.56, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), ring: new CylinderGeometry(0.6, 0.6, 0.035, 72) }),
};
const made = new Map();
const shape = (name) => {
  if (!made.has(name)) made.set(name, SHAPES[name]());
  return made.get(name);
};

export const COLOR = '#787a84';
const metal = () => new MeshStandardMaterial({ color: COLOR, metalness: 0.6, roughness: 0.38 });
const glass = new MeshStandardMaterial({ color: '#0b0b0e', metalness: 0.2, roughness: 0.28 });
const ceramic = () => new MeshStandardMaterial({ color: '#b9bac2', metalness: 0, roughness: 0.5 });

const PAWNS = [[0, -0.34], [0.36, -0.08], [-0.38, -0.12], [-0.17, 0.27], [0.24, 0.32]];

/**
 * Build one block.
 * @returns {{group: Group, skins: MeshStandardMaterial[], top: number, lamps: (k: number, n: number) => {x: number, y: number, z: number, turn: number}, stack?: {across: number, deep: number, y: number}, cells?: number}}
 */
export function buildModel(kind) {
  const group = new Group();
  const skin = metal();
  const skins = [skin];
  const put = (geometry, x = 0, y = 0, z = 0, material = skin) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  // Lamps show the workers. They sit in a row on the front.
  const row = (width, y, z) => (k, n) => ({ x: n === 1 ? 0 : (k / (n - 1) - 0.5) * width * Math.min(1, n / 5), y, z, turn: 0 });
  const around = (radius, y) => (k, n) => {
    const a = (k - (n - 1) / 2) * 0.3 - 0.2;
    return { x: Math.sin(a) * radius, y, z: Math.cos(a) * radius, turn: a };
  };

  switch (kind) {
    case 'users': {
      const { base, pawn, head } = shape('users');
      put(base);
      put(shape('padTop'), 0, 0.09, 0, glass);
      const white = ceramic();
      skins.push(white);
      for (const [x, z] of PAWNS) {
        put(pawn, x, 0.275, z, white);
        put(head, x, 0.52, z, white);
      }
      return { group, skins, top: 0.62 };
    }
    case 'cdn': {
      const { base, dome, ring } = shape('dome');
      put(base);
      put(dome, 0, 0.12, 0);
      put(ring, 0, 0.14, 0);
      return { group, skins, top: 0.7 };
    }
    case 'limiter': {
      const { base, post, bar } = shape('gate');
      put(base, 0, 0.05);
      put(post, 0, 0.48, -0.6);
      put(post, 0, 0.48, 0.6);
      const glow = new MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.4 });
      put(bar, 0, 0.62, 0, glow);
      return { group, skins, top: 0.92, bar: glow };
    }
    case 'balancer': {
      put(shape('diamond'), 0, 0.2).rotation.y = Math.PI / 4;
      put(shape('diamondTop'), 0, 0.395, 0, glass).rotation.y = Math.PI / 4;
      return { group, skins, top: 0.4 };
    }
    case 'server':
      for (let k = 0; k < 3; k++) put(shape('slab'), 0, 0.1 + k * 0.215);
      put(shape('slabTop'), 0, 0.625, 0, glass);
      return { group, skins, top: 0.63, lamps: row(1.16, 0.53, 0.755), stack: { across: 4, deep: 4, y: 0.63 } };
    case 'cache': {
      const { base, well } = shape('chip');
      put(base, 0, 0.13);
      put(well, 0, 0.262, 0, glass);
      return { group, skins, top: 0.28, cells: 6 };
    }
    case 'database':
      for (let k = 0; k < 3; k++) put(shape('drum'), 0, k * 0.25);
      put(shape('drumTop'), 0, 0.72, 0, glass);
      return { group, skins, top: 0.73, lamps: around(0.785, 0.615), stack: { across: 3, deep: 3, y: 0.73 } };
    case 'replica':
      for (let k = 0; k < 2; k++) put(shape('smallDrum'), 0, k * 0.25);
      put(shape('smallDrumTop'), 0, 0.47, 0, glass);
      return { group, skins, top: 0.48, lamps: around(0.645, 0.365), stack: { across: 3, deep: 3, y: 0.48 } };
    case 'queue': {
      const { base, rail } = shape('tray');
      put(base, 0, 0.06);
      put(rail, 0, 0.15, -0.7);
      put(rail, 0, 0.15, 0.7);
      return { group, skins, top: 0.3, stack: { across: 5, deep: 4, y: 0.12 } };
    }
    default:
      put(shape('cube'), 0, 0.28);
      put(shape('cubeTop'), 0, 0.555, 0, glass);
      return { group, skins, top: 0.56, lamps: row(0.86, 0.36, 0.575) };
  }
}
