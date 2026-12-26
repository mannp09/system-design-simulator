// Decides whether a design meets a level's goals, and for how long it has.

import { cost } from './design.js';
import { direct } from './director.js';
import { summarize } from './metrics.js';
import { FRAME, Sim } from './sim.js';

export const WINDOW = 20; // frames behind every live number: five seconds

const READ = {
  traffic: (m, design, sim) => sim.traffic,
  cost: (m, design) => cost(design),
};

export class Judge {
  constructor(level) {
    this.level = level;
    this.held = 0;
    this.won = false;
  }

  /** Look at the system once per frame. */
  see(sim, design, metrics = summarize(sim.frames, WINDOW)) {
    const goals = this.level.goals.map((goal) => {
      const value = READ[goal.metric]?.(metrics, design, sim) ?? metrics[goal.metric];
      return { ...goal, value, ok: value <= (goal.max ?? Infinity) && value >= (goal.min ?? -Infinity) };
    });
    this.held = goals.every((g) => g.ok) ? this.held + FRAME / 1000 : 0;
    if (this.held >= this.level.hold) this.won = true;
    return { goals, held: Math.min(this.held, this.level.hold), won: this.won };
  }
}

/** A running system for a level, script and all. */
export function stage(level, design = level.start, { seed = 7, traffic = level.traffic } = {}) {
  const sim = new Sim(design, { seed, traffic, mix: level.mix });
  direct(sim, level.script);
  return sim;
}

/** Play a level without a screen. Returns when it was won, or null. */
export function play(level, design, { seed = 7, limit = 120, look } = {}) {
  const sim = stage(level, design, { seed });
  const judge = new Judge(level);
  let wonAt = null;
  sim.onFrame = () => {
    const state = judge.see(sim, design);
    look?.(sim, state);
    if (state.won && wonAt === null) wonAt = sim.now / 1000;
  };
  while (wonAt === null && sim.now < limit * 1000) sim.advance(1000);
  return wonAt;
}
