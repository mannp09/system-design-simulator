// The chosen part: what it does, its few settings, its wires, and the switch
// that kills it.

import { canWire, KINDS } from '../core/catalog.js';
import { byId as nodeOf, nameOf, outOf, wired } from '../core/design.js';
import { money } from '../core/format.js';
import { el, select, write } from './dom.js';
import { icon } from './icons.js';

export class Inspector {
  constructor(host, app) {
    this.host = host;
    this.app = app;
  }

  render() {
    const { app, host } = this;
    const focused = document.activeElement?.closest?.('#inspector') ? document.activeElement.dataset.key : null;
    const node = app.chosen && nodeOf(app.design, app.chosen);
    host.replaceChildren(...(node ? this.part(node) : [el('p', { class: 'quiet' }, 'Pick a part on the stage to change it, wire it or kill it.')]));
    if (focused) host.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
  }

  part(node) {
    const { app } = this;
    const { does, cost } = KINDS[node.kind];
    this.alive = undefined;
    this.life = el('button', { type: 'button', class: 'pill', 'data-key': 'kill', onclick: () => (this.alive ? app.kill(node.id) : app.revive(node.id)) });
    this.follow();
    const removable = app.level.parts.includes(node.kind);
    return [
      el('div', { class: 'part-head' }, el('h3', {}, nameOf(app.design, node.id)), cost(node.set) ? el('span', { class: 'price' }, `${money(cost(node.set))} a month`) : null),
      el('p', { class: 'quiet' }, does),
      ...this.settings(node),
      ...this.wires(node),
      node.kind === 'users' ? null : el('div', { class: 'part-buttons' }, this.life, removable && el('button', { type: 'button', class: 'pill', onclick: () => app.remove(node.id) }, 'Remove')),
    ].filter(Boolean);
  }

  /** Scripts kill and revive parts too. Only the switch changes then, so a
   *  menu that is open stays open. */
  follow() {
    const { app, life } = this;
    const alive = app.sim.parts.get(app.chosen)?.alive;
    if (!life || alive === undefined || alive === this.alive) return;
    this.alive = alive;
    write(life, alive ? 'Kill It' : 'Bring It Back');
    life.classList.toggle('danger', alive);
  }

  settings(node) {
    const { app } = this;
    const open = app.level.tunes[node.kind] ?? [];
    return KINDS[node.kind].settings
      .filter((s) => open.includes(s.key))
      .map((s) => {
        const change = (value) => app.tune(node.id, s.key, value);
        const id = `set-${s.key}`;
        const value = node.set[s.key];
        const control = s.range ? this.slider(node, s, id, change) : select(this.priced(node, s), value, change, { id, 'data-key': s.key });
        return el('div', { class: s.range ? 'setting wide' : 'setting' }, el('label', { for: id }, s.label, s.hint ? el('small', {}, s.hint) : null), control);
      });
  }

  slider(node, setting, id, change) {
    const [min, max, step] = setting.range;
    const now = el('output', { for: id });
    const input = el('input', { type: 'range', id, min, max, step, value: node.set[setting.key], 'data-key': setting.key, oninput: () => show(), onchange: () => change(Number(input.value)) });
    const show = () => {
      write(now, input.value);
      input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
    };
    show();
    return el('div', { class: 'slider' }, input, now);
  }

  /** Options that change the price say so. */
  priced(node, setting) {
    const { cost } = KINDS[node.kind];
    const prices = setting.options.map(([value]) => cost({ ...node.set, [setting.key]: value }));
    if (new Set(prices).size < 2) return setting.options;
    return setting.options.map(([value, label], i) => [value, `${label} for ${money(prices[i])}`]);
  }

  wires(node) {
    const { app } = this;
    if (!app.isSandbox && app.level.parts.length === 0) return [];
    const { design } = app;
    const targets = design.nodes.filter((n) => canWire(node.kind, n.kind));
    const linked = outOf(design, node.id);
    const open = targets.filter((n) => !wired(design, node.id, n.id));
    if (!linked.length && !open.length) return [];
    return [
      el(
        'div',
        { class: 'wires' },
        el('span', { class: 'wires-name' }, 'Sends To'),
        linked.map((id) => el('button', { type: 'button', class: 'wire', 'aria-label': `Disconnect ${nameOf(design, id)}`, onclick: () => app.disconnect(node.id, id) }, nameOf(design, id), icon('close'))),
        open.length ? select([[null, 'Connect'], ...open.map((n) => [n.id, nameOf(design, n.id)])], null, (id) => id && app.connect(node.id, id), { class: 'connect', 'aria-label': 'Connect to another part', 'data-key': 'connect' }) : null,
      ),
    ];
  }
}
