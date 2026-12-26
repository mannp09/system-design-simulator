// The stage: blocks, wires, lights and lines, kept in step with the simulator.
// It reads the running system and never changes it.

import { ACESFilmicToneMapping, Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PMREMGenerator, Raycaster, Scene, TubeGeometry, Vector2, Vector3, WebGLRenderer } from '../../vendor/three/three.module.min.js';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { stream } from '../core/random.js';
import { Lens } from './camera.js';
import { Gauges } from './gauges.js';
import { Lights, TONES } from './lights.js';
import { buildModel, COLOR } from './models.js';
import { HEAT, ring, Scenery } from './scenery.js';
import { pathBetween, toGrid, toWorld } from './space.js';
import { roomFor, Stacks } from './stacks.js';

const HEADROOM = 1.35; // room kept above every block, in units
const SHOWN_PER_SECOND = 45; // more lights than this stop being countable
const COLD = new Color(COLOR);
const DEAD = new Color('#17171a');
const place = new Vector3();

const ease = (from, to, dt, speed = 8) => from + (to - from) * (1 - Math.exp(-dt * speed));

export class Stage {
  /** Throws if the browser cannot do WebGL. */
  constructor(canvas, { still }) {
    this.canvas = canvas;
    this.still = still;
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor('#000000', 1);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    this.renderer = renderer;
    this.scene = new Scene();
    const rooms = new PMREMGenerator(renderer);
    this.scene.environment = rooms.fromScene(new RoomEnvironment(), 0.05).texture;
    this.scene.environmentIntensity = 0.42;
    rooms.dispose();
    this.lens = new Lens();
    this.random = stream(1, 'falling');
    this.blocks = new Map();
    this.wires = new Map();
    this.stress = 0;
    this.every = 1;
    this.design = { nodes: [], wires: [] };
    this.scenery = new Scenery(this.scene);
    this.gauges = new Gauges(this.scene);
    this.chosen = ring(this.scene, '#2997ff');
    this.pointed = ring(this.scene, '#8e8e93');
    this.wireSkin = new MeshStandardMaterial({ color: '#6a6b73', metalness: 0.5, roughness: 0.45 });
    this.thread = new Mesh(undefined, new MeshBasicMaterial({ color: '#2997ff', toneMapped: false }));
    this.thread.visible = false;
    this.scene.add(this.thread);
    this.lights = new Lights(this.scene);
    this.stacks = new Stacks(this.scene);
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.lens.resize(w, h);
    this.lens.snap = true;
  }

  // ---------------------------------------------------------- the design

  setDesign(design) {
    this.design = design;
    const wanted = new Set(design.nodes.map((n) => n.id));
    for (const [id, block] of this.blocks) {
      if (!wanted.has(id)) block.leaving = true;
    }
    for (const node of design.nodes) {
      let block = this.blocks.get(node.id);
      if (!block || block.leaving) {
        if (block) this.scene.remove(block.model.group);
        const model = buildModel(node.kind);
        model.group.traverse((o) => {
          o.userData.id = node.id;
        });
        this.scene.add(model.group);
        block = { id: node.id, kind: node.kind, model, at: toWorld(node.x, node.z), grown: this.still || !this.blocks.size ? 1 : 0, alive: 1, heat: 0, tower: 0 };
        this.blocks.set(node.id, block);
      }
      block.goal = toWorld(node.x, node.z);
    }
    const keys = new Set(design.wires.map(([a, b]) => `${a}>${b}`));
    for (const [key, wire] of this.wires) {
      if (keys.has(key)) continue;
      this.scene.remove(wire.mesh);
      wire.mesh.geometry.dispose();
      wire.path.gone = true;
      this.wires.delete(key);
    }
    for (const [a, b] of design.wires) {
      const key = `${a}>${b}`;
      if (this.wires.has(key)) continue;
      const mesh = new Mesh(undefined, this.wireSkin);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.wires.set(key, { a, b, mesh, path: { curve: null, length: 1 } });
    }
    this.bend(true);
  }

  /** Give wires their shape, following blocks that are still moving. */
  bend(all) {
    for (const wire of this.wires.values()) {
      const [a, b] = [this.blocks.get(wire.a), this.blocks.get(wire.b)];
      if (!all && !a.moving && !b.moving) continue;
      wire.path.curve = pathBetween({ kind: a.kind, ...toGrid(a.at) }, { kind: b.kind, ...toGrid(b.at) });
      wire.path.length = wire.path.curve.getLength();
      wire.mesh.geometry.dispose();
      wire.mesh.geometry = new TubeGeometry(wire.path.curve, 36, 0.02, 7);
    }
  }

  // --------------------------------------------------------- the running system

  /** Watch a simulator. */
  bind(sim) {
    this.sim = sim;
    this.lights.clear();
    sim.onHop = (from, to, request, status, op) => this.hop(from, to, request, status, op);
    sim.onDrop = (where, request) => this.drop(where, request);
  }

  hop(from, to, request, status, op) {
    if (request.id % this.every) return;
    if (op === 'put' || op === 'forget' || op === 'quit') return;
    const out = this.wires.get(`${from}>${to}`);
    if (out) {
      const tone = status === 'copy' || status === 'job' ? TONES.quiet : request.tries > 1 ? TONES.retry : TONES.request;
      this.lights.send(out.path, tone, { small: status === 'copy' });
      return;
    }
    const home = this.wires.get(`${to}>${from}`);
    if (!home || status === 'late') return;
    const tone = status === 'ok' || status === 'hit' ? TONES.good : status === 'miss' ? TONES.quiet : TONES.bad;
    this.lights.send(home.path, tone, { back: true });
  }

  drop(where, request) {
    if (request.id % this.every) return;
    const block = this.blocks.get(where);
    if (block) this.lights.drop(place.set(block.at.x, block.model.top + block.tower, block.at.z), this.random);
  }

  /** Celebrate, quietly. */
  ripple() {
    if (!this.still) this.scenery.ripple();
  }

  // ------------------------------------------------------------- each frame

  /**
   * @param {number} dt  seconds of real time
   * @param {{running: boolean, speed: number, mood: string, culprit: string | null, errors: number, metrics: object, chosen: string | null, pointed: string | null}} view
   */
  render(dt, view) {
    const { sim } = this;
    const flow = view.running ? dt : 0;
    const wanted = (sim.rate * view.speed * (view.metrics.amplification || 1)) / SHOWN_PER_SECOND;
    this.every = [1, 2, 5, 10, 20, 50, 100].find((n) => n >= wanted * 0.92) ?? 200;

    this.moveBlocks(dt, view);
    this.bend(false);
    const lead = view.mood === 'broken' && !this.still ? this.blocks.get(view.culprit) : null;
    this.lens.focus = lead ? lead.at : null;
    this.moving = this.lens.update(this.standing(), dt, this.still);
    this.stress = ease(this.stress, Math.min(1, view.errors * 1.6), dt, 2.5);
    this.scenery.update(this.lens, this.stress, dt);
    this.gauges.update(this.blocks.values(), this.sim);
    this.lights.update(Math.min(flow, 0.05), this.lens.camera.quaternion);
    this.mark(this.chosen, view.chosen);
    this.mark(this.pointed, view.pointed === view.chosen ? null : view.pointed);
    this.renderer.render(this.scene, this.lens.camera);
  }

  /** Every block with the height it needs, so that a growing tower pushes the
   *  camera back. */
  standing() {
    return this.design.nodes.map(({ id, x, z }) => {
      const { model, tower } = this.blocks.get(id);
      return { x, z, top: Math.max(HEADROOM, model.top + tower + 0.15) };
    });
  }

  moveBlocks(dt, view) {
    this.stacks.begin();
    for (const [id, block] of this.blocks) {
      const part = this.sim.parts.get(id);
      const { group, skins } = block.model;
      block.grown = ease(block.grown, block.leaving ? 0 : 1, dt, block.leaving ? 14 : 7);
      if (block.leaving && block.grown < 0.03) {
        this.scene.remove(group);
        this.blocks.delete(id);
        continue;
      }
      block.moving = !block.leaving && block.at.distanceToSquared(block.goal) > 1e-6;
      if (block.moving) {
        if (this.still || block.held) block.at.copy(block.goal);
        else block.at.lerp(block.goal, 1 - Math.exp(-dt * 7));
      }
      const alive = part?.alive ?? true;
      block.alive = ease(block.alive, alive ? 1 : 0, dt, 7);
      group.position.set(block.at.x, (1 - block.grown) * 0.8 - (1 - block.alive) * 0.1, block.at.z);
      group.scale.setScalar(0.5 + 0.5 * block.grown);
      group.rotation.z = (1 - block.alive) * 0.07;
      const troubled = id === view.culprit && view.mood !== 'calm';
      block.heat = ease(block.heat, troubled ? 1 : 0, dt, 3);
      block.tone = view.mood === 'broken' ? HEAT.broken : HEAT.busy;
      skins[0].color.copy(DEAD).lerp(COLD, block.alive);
      skins[0].emissive.copy(block.tone).multiplyScalar(block.heat * (view.mood === 'broken' ? 0.2 : 0.05));
      const { stack, bar } = block.model;
      if (bar) bar.emissive.copy((view.metrics.parts[id]?.refused ?? 0) > 1 ? TONES.bad : TONES.quiet).multiplyScalar(1.6);
      if (stack && part) {
        const line = part.kind === 'queue' ? part.line : part.station.peek(roomFor(stack));
        block.tower = this.stacks.add(group.position, stack, line, this.sim.now, part.kind === 'queue' ? 10000 : this.sim.users.set.timeout);
      }
    }
    this.stacks.end();
  }

  mark(ring, id) {
    const block = id && this.blocks.get(id);
    ring.visible = Boolean(block);
    if (block) ring.position.set(block.at.x, 0.012, block.at.z);
  }

  // --------------------------------------------------------------- pointing

  /** The block under a point on the canvas, if any. */
  pick(px, py) {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((px / this.lens.width) * 2 - 1, 1 - (py / this.lens.height) * 2), this.lens.camera);
    const [hit] = ray.intersectObjects([...this.blocks.values()].filter((b) => !b.leaving).map((b) => b.model.group));
    return hit?.object.userData.id ?? null;
  }

  /** Where a label or a port for this block belongs on the canvas. */
  anchor(id) {
    const block = this.blocks.get(id);
    if (!block) return null;
    const tall = this.lens.tall;
    const front = place.set(block.at.x + (tall ? 0.8 : 0), 0, block.at.z + (tall ? 0 : 0.8)).clone();
    const port = tall ? new Vector3(block.at.x, block.model.top + 0.1, block.at.z) : new Vector3(block.at.x + 1.08, 0.2, block.at.z);
    return { label: this.lens.toScreen(front), port: this.lens.toScreen(port) };
  }

  /** Hold a block under the pointer, or let it go with null. */
  hold(id, point) {
    const block = this.blocks.get(id);
    if (!block) return;
    block.held = Boolean(point);
    if (point) block.goal.set(point.x, 0, point.z);
  }

  /** A loose wire from a block to the pointer. */
  stretch(id, point) {
    const block = this.blocks.get(id);
    this.thread.visible = Boolean(block && point);
    if (!this.thread.visible) return;
    this.thread.geometry.dispose();
    this.thread.geometry = new TubeGeometry(pathBetween({ kind: block.kind, ...toGrid(block.at) }, { kind: 'limiter', ...toGrid(point) }), 36, 0.03, 7);
  }
}
