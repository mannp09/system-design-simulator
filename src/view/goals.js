// The level card: the task, the goals with live numbers, and how long they
// have held. When a level is won it explains what just happened.

import { MIXES } from '../core/catalog.js';
import { METRICS } from '../content/metrics.js';
import { LEVELS } from '../content/levels.js';
import { el, select, write } from './dom.js';
import { icon } from './icons.js';

export class Goals {
  constructor(host, app, { share }) {
    Object.assign(this, { host, app, share });
    this.done = false; // showing the note instead of the task
  }

  /** Lay the card out for the open level. */
  render() {
    const { app } = this;
    this.done = false;
    const { level } = app;
    this.rows = (level.goals.length ? level.goals : ['goodput', 'p95', 'errors', 'cost'].map((metric) => ({ metric }))).map((goal) => this.row(goal));
    this.bar = el('span', { class: 'hold-fill' });
    this.held = el('span', { class: 'hold-text' });
    this.host.replaceChildren(
      ...[
        el('h2', { id: 'level-name' }, level.name),
        el('p', { class: 'task' }, level.task),
        app.isSandbox && el('div', { class: 'setting' }, el('label', { for: 'mix' }, 'People Ask For'), select(Object.entries(MIXES).map(([key, { name }]) => [key, name]), app.mix, (mix) => app.setMix(mix), { id: 'mix' })),
        el('ul', { class: 'goals' }, this.rows.map((r) => r.node)),
        !app.isSandbox && el('span', { class: 'hold-track' }, this.bar),
        el('div', { class: 'card-foot' }, app.isSandbox ? this.shareButton() : this.held, app.isSandbox ? null : this.hintButton(), el('button', { type: 'button', class: 'more', onclick: () => app.reset() }, 'Start Over')),
      ].filter(Boolean),
    );
    this.update();
  }

  row(goal) {
    const { name, write: words } = METRICS[goal.metric];
    const value = el('span', { class: 'goal-value' });
    const limit = goal.max !== undefined ? `under ${words(goal.max)}` : goal.min !== undefined ? `at least ${words(goal.min)}` : '';
    // A budget may be spent in full.
    const target = goal.metric === 'cost' && goal.max !== undefined ? `up to ${words(goal.max)}` : limit;
    const node = el('li', { class: 'goal' }, el('span', { class: 'goal-mark' }, icon('check')), el('span', { class: 'goal-name' }, name, target ? el('small', {}, target) : null), value);
    return { goal, node, value, words };
  }

  update() {
    if (this.done) return;
    const { state, metrics, level } = this.app;
    for (const row of this.rows) {
      const live = state.goals.find((g) => g.metric === row.goal.metric);
      const value = live ? live.value : row.goal.metric === 'cost' ? this.app.cost : metrics[row.goal.metric];
      write(row.value, row.words(value));
      row.node.dataset.ok = live ? String(live.ok) : '';
    }
    if (!Number.isFinite(level.hold)) return;
    this.bar.style.transform = `scaleX(${state.held / level.hold})`;
    write(this.held, `Held for ${Math.floor(state.held)} of ${level.hold} s`);
  }

  hintButton() {
    const { app } = this;
    let asked = 0;
    const button = el('button', { type: 'button', class: 'more' }, 'Hint');
    button.addEventListener('click', () => {
      if (asked++) return app.showMe();
      this.host.querySelector('.task').replaceChildren(app.level.hint);
      button.replaceChildren('Show Me');
    });
    return button;
  }

  shareButton() {
    const button = el('button', { type: 'button', class: 'cta small' }, 'Copy Link');
    button.addEventListener('click', async () => {
      const ok = await this.share();
      button.replaceChildren(ok ? 'Copied' : 'Link Is In The Address Bar');
      setTimeout(() => button.replaceChildren('Copy Link'), 1800);
    });
    return button;
  }

  /** The level is won. */
  celebrate() {
    this.done = true;
    const { app } = this;
    const { note, id, hold } = app.level;
    const next = LEVELS.find((l) => l.id === id + 1);
    const go = el('button', { type: 'button', class: 'cta small', onclick: () => app.open(next ? next.id : 0) }, next ? 'Next Level' : 'Open The Sandbox');
    this.host.replaceChildren(
      el('p', { class: 'won' }, icon('check'), `Held For ${hold} Seconds`),
      el('h2', { id: 'level-name' }, 'What You Just Saw'),
      el('p', { class: 'note-name' }, note.name),
      el('p', { class: 'formula' }, note.formula),
      el('p', { class: 'note-text' }, note.text),
      el('div', { class: 'card-buttons' }, go, el('button', { type: 'button', class: 'pill', onclick: () => this.render() }, 'Keep Playing')),
    );
  }
}
