// The state of the page: which level is open, the design on the stage, and the
// system that is running it. The view listens; nothing here touches the DOM.

import { MIXES } from './core/catalog.js';
import { add, connect, cost, disconnect, move, remove, tune } from './core/design.js';
import { diagnose } from './core/diagnose.js';
import { Judge, stage, WINDOW } from './core/judge.js';
import { summarize } from './core/metrics.js';
import { stream } from './core/random.js';
import { LEVELS } from './content/levels.js';
import { SANDBOX } from './content/sandbox.js';

const REMEMBERED = 240; // points on the chart, one minute
const RECENT = 8; // frames a diagnosis looks at, two seconds
const STEADY = 6; // frames a new diagnosis must wait unless things got worse
const RANK = { calm: 0, busy: 1, broken: 2 };

export class App {
  #listeners = new Map();
  #luck = stream(5, 'kill');

  constructor(solved) {
    this.solved = solved;
    this.speed = 1;
    this.paused = false;
    this.chosen = null;
  }

  /** Call `run` when any of the named things change:
   *  'open', 'design', 'chosen', 'controls', 'frame' or 'won'. */
  on(names, run) {
    for (const name of names.split(' ')) this.#listeners.set(name, [...(this.#listeners.get(name) ?? []), run]);
  }

  #tell(...names) {
    for (const run of new Set(names.flatMap((name) => this.#listeners.get(name) ?? []))) run();
  }

  get cost() {
    return cost(this.design);
  }

  get isSandbox() {
    return this.level === SANDBOX;
  }

  // --------------------------------------------------------------- opening

  /** @param {number} id  a level, or 0 for the sandbox */
  open(id, { design, traffic, mix = 'pages' } = {}) {
    this.level = LEVELS.find((l) => l.id === id) ?? SANDBOX;
    this.mix = mix;
    this.past = [];
    this.design = design ?? this.level.start;
    this.traffic = traffic ?? this.level.opens ?? this.level.traffic;
    this.chosen = this.level.look;
    this.paused = false;
    this.start();
    this.#tell('open', 'design', 'chosen', 'controls', 'frame');
  }

  /** Run the current design from an empty system. */
  start() {
    const level = this.isSandbox ? { ...this.level, mix: MIXES[this.mix].mix } : this.level;
    this.sim = stage(level, this.design, { traffic: this.traffic });
    this.judge = new Judge(level);
    this.history = [];
    this.metrics = summarize([]);
    this.verdict = { text: '', part: null, mood: 'calm' };
    this.quiet = 0;
    this.state = this.judge.see(this.sim, this.design, this.metrics);
    // A first moment without an audience, so there is something to say.
    this.sim.onFrame = (frame) => this.#record(frame);
    this.sim.advance(500);
    this.sim.onFrame = (frame) => {
      const wasWon = this.judge.won;
      this.#record(frame);
      if (this.judge.won && !wasWon) {
        this.solved.add(this.level.id);
        this.#tell('won');
      }
      this.#tell('frame');
    };
  }

  // --------------------------------------------------------------- running

  /** Let `seconds` of real time pass. */
  tick(seconds) {
    if (!this.paused) this.sim.advance(seconds * 1000 * this.speed);
  }

  #record(frame) {
    this.metrics = summarize(this.sim.frames, WINDOW);
    this.state = this.judge.see(this.sim, this.design, this.metrics);
    const { p50, p95, p99, errors, offered } = this.metrics;
    this.history.push({ at: frame.at, p50, p95, p99, errors, offered, marks: frame.marks });
    if (this.history.length > REMEMBERED) this.history.shift();
    this.#diagnose();
  }

  /** Keep the sentence still long enough to read. */
  #diagnose() {
    const next = diagnose(this.design, summarize(this.sim.frames, RECENT));
    const worse = RANK[next.mood] > RANK[this.verdict.mood];
    if (this.quiet-- > 0 && !worse) return;
    this.verdict = next;
    this.quiet = STEADY;
  }

  // --------------------------------------------------------------- editing

  #edit(design, { keep = false } = {}) {
    if (design === this.design) return;
    this.past.push(this.design);
    this.#use(design, keep);
  }

  #use(design, keep) {
    this.design = design;
    this.sim.apply(design);
    if (!keep && !design.nodes.some((n) => n.id === this.chosen)) this.chosen = null;
    this.quiet = 0;
    this.#tell('design', 'chosen');
  }

  add(kind, spot) {
    const before = new Set(this.design.nodes.map((n) => n.id));
    const design = add(this.design, kind, spot);
    const fresh = design.nodes.find((n) => !before.has(n.id));
    if (!fresh) return;
    this.chosen = fresh.id;
    this.#edit(design);
  }

  remove = (id) => this.#edit(remove(this.design, id));
  connect = (a, b) => this.#edit(connect(this.design, a, b));
  disconnect = (a, b) => this.#edit(disconnect(this.design, a, b));
  tune = (id, key, value) => this.#edit(tune(this.design, id, key, value));
  move = (id, spot) => this.#edit(move(this.design, id, spot.x, spot.z));

  undo() {
    const design = this.past.pop();
    if (design) this.#use(design);
  }

  /** Back to how the level began. */
  reset() {
    this.past.push(this.design);
    this.design = this.level.start;
    this.traffic = this.level.opens ?? this.level.traffic;
    this.restart();
  }

  /** Put a working design on the stage. */
  showMe() {
    this.past.push(this.design);
    this.design = this.level.solution;
    this.traffic = this.level.traffic;
    this.restart();
  }

  restart() {
    this.chosen = this.level.look;
    this.start();
    this.#tell('open', 'design', 'chosen', 'controls', 'frame');
  }

  // -------------------------------------------------------------- controls

  choose(id) {
    if (this.chosen === id) return;
    this.chosen = id;
    this.#tell('chosen');
  }

  setPaused(paused) {
    this.paused = paused;
    this.#tell('controls');
  }

  setSpeed(speed) {
    this.speed = speed;
    this.#tell('controls');
  }

  setTraffic(traffic) {
    this.traffic = traffic;
    this.sim.setTraffic(traffic);
    this.#tell('controls');
  }

  setMix(mix) {
    this.mix = mix;
    this.sim.mix = MIXES[mix].mix;
    this.#tell('controls');
  }

  spike() {
    this.sim.spike(3, 5000);
  }

  kill(id) {
    this.sim.kill(id);
    this.quiet = 0;
    this.#tell('chosen');
  }

  revive(id) {
    this.sim.revive(id);
    this.#tell('chosen');
  }

  /** Kill something, no matter what. */
  killOne() {
    const alive = [...this.sim.parts.values()].filter((p) => p.alive && p.kind !== 'users');
    if (!alive.length) return;
    const { id } = alive[Math.floor(this.#luck() * alive.length)];
    this.chosen = id;
    this.kill(id);
  }
}
