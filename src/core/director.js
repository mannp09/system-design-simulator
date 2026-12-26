// Runs a level's script: spikes, restarts, slow machines and failures that
// come back on a fixed beat, so a design has to survive them, not dodge them.

const seconds = (s) => s * 1000;

/** @param {Array<{do: string, kind?: string, first: number, every: number, last?: number, factor?: number}>} script */
export function direct(sim, script) {
  for (const cue of script) {
    let turn = 0;
    const play = () => {
      ACTIONS[cue.do](sim, cue, turn++);
      sim.after(seconds(cue.every), play);
    };
    sim.after(seconds(cue.first), play);
  }
}

/** Parts a cue may hit, one after another. */
const targets = (sim, cue) => (cue.kind === 'any' ? [...sim.parts.values()].filter((p) => p.kind !== 'users') : sim.partsOf(cue.kind));

const ACTIONS = {
  spike: (sim, cue) => sim.spike(cue.factor, seconds(cue.last)),
  restart: (sim, cue) => targets(sim, cue).forEach((p) => sim.restart(p.id)),
  slow(sim, cue, turn) {
    const all = targets(sim, cue);
    if (all.length) sim.slow(all[turn % all.length].id, cue.factor, seconds(cue.last));
  },
  kill(sim, cue, turn) {
    const all = targets(sim, cue);
    if (!all.length) return;
    const { id } = all[turn % all.length];
    sim.kill(id);
    sim.after(seconds(cue.last), () => sim.revive(id));
  },
};
