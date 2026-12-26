// Names and one number for every part, set in crisp HTML over the stage. They
// are buttons, so the whole system can be used from the keyboard.

import { canWire } from '../core/catalog.js';
import { nameOf, wired } from '../core/design.js';
import { amount, percent } from '../core/format.js';
import { placeLabels } from '../core/labels.js';
import { el, write } from './dom.js';

/** The one number that matters for each kind of part. */
function statOf(kind, part, metrics, sim, compact) {
  if (!part.alive) return 'Down';
  if (kind === 'users') return `${amount(metrics.offered)} / s`;
  if (kind === 'cache') return metrics.hits === null ? 'Empty' : `${percent(metrics.hits)} hits`;
  if (kind === 'limiter' && part.refused > 0.5) return `${amount(part.refused)} / s refused`;
  if (kind === 'cdn' || kind === 'balancer' || kind === 'limiter') return `${amount(part.done)} / s`;
  if (kind === 'queue') return `${amount(sim.line.length)} waiting`;
  const waiting = sim.station.length;
  const busy = `${percent(part.busy)} busy`;
  if (waiting === 0 || part.line < 1) return busy;
  return compact ? `${amount(waiting)} waiting` : `${busy}, ${amount(waiting)} waiting`;
}

const CROWDED = 58; // pixels per unit; below this names and numbers share a line

export class Labels {
  constructor(host, app, onPick) {
    this.host = host;
    this.app = app;
    this.onPick = onPick;
    this.items = new Map();
    this.linking = null;
    this.compact = false;
  }

  /** Show the labels a loose wire could end at. */
  setLinking(from) {
    this.linking = from;
    this.words();
  }

  sync() {
    const { nodes } = this.app.design;
    const wanted = new Set(nodes.map((n) => n.id));
    for (const [id, item] of this.items) {
      if (wanted.has(id)) continue;
      item.node.remove();
      this.items.delete(id);
    }
    for (const { id, kind } of nodes) {
      if (this.items.has(id)) continue;
      const name = el('span', { class: 'label-name' });
      const stat = el('span', { class: 'label-stat' });
      const node = el('button', { type: 'button', class: 'label', 'data-id': id, onclick: () => this.onPick(id) }, name, stat);
      this.host.append(node);
      this.items.set(id, { id, kind, node, name, stat, x: null, y: null });
    }
    this.words();
  }

  /** Fresh numbers, a few times a second. */
  words() {
    const { app, linking } = this;
    const source = linking && app.design.nodes.find((n) => n.id === linking);
    for (const item of this.items.values()) {
      const part = app.metrics.parts[item.id];
      write(item.name, nameOf(app.design, item.id).replace(/^(Load|Web|Rate) /, ''));
      write(item.stat, part ? statOf(item.kind, part, app.metrics, app.sim.parts.get(item.id), this.compact) : 'Starting');
      const down = part && !part.alive;
      const hurt = down || (app.verdict.part === item.id && app.verdict.mood === 'broken');
      const mood = hurt ? 'broken' : app.verdict.part === item.id && app.verdict.mood === 'busy' ? 'busy' : 'calm';
      if (item.node.dataset.mood !== mood) item.node.dataset.mood = mood;
      item.node.setAttribute('aria-pressed', String(app.chosen === item.id));
      const can = Boolean(source) && canWire(source.kind, item.kind) && !wired(app.design, linking, item.id);
      item.node.classList.toggle('can', can);
      item.node.classList.toggle('cannot', Boolean(source) && !can);
      item.w = item.node.offsetWidth;
      item.h = item.node.offsetHeight;
    }
  }

  /** Follow the blocks, without covering each other. */
  follow(stage, dt) {
    const compact = stage.lens.now.zoom < CROWDED;
    const look = `labels${compact ? ' compact' : ''}${compact && stage.lens.tall ? ' narrow' : ''}`;
    if (look !== this.host.className) {
      this.host.className = look;
      this.compact = compact;
      this.words(); // new sizes
    }
    const items = [...this.items.values()];
    const wishes = items.map((item) => {
      const at = stage.anchor(item.id)?.label ?? { x: 0, y: 0 };
      return { x: at.x - item.w / 2, y: at.y + 3, w: item.w, h: item.h };
    });
    const spots = placeLabels(wishes, { w: stage.lens.width, h: stage.lens.height });
    const k = stage.moving || stage.still ? 1 : 1 - Math.exp(-dt * 14);
    items.forEach((item, i) => {
      item.x = item.x === null ? spots[i].x : item.x + (spots[i].x - item.x) * k;
      item.y = item.y === null ? spots[i].y : item.y + (spots[i].y - item.y) * k;
      item.node.style.transform = `translate(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px)`;
    });
  }

}
