// Parts that can be added. Tap one to add it wired up, or drag it to a spot.

import { KINDS } from '../core/catalog.js';
import { canAdd } from '../core/design.js';
import { money } from '../core/format.js';
import { el } from './dom.js';
import { icon } from './icons.js';

const SHORT = { limiter: 'Limiter', balancer: 'Balancer', server: 'Server' };

export class Tray {
  constructor(host, app, hands) {
    this.host = host;
    this.app = app;
    this.hands = hands;
  }

  render() {
    const { app } = this;
    this.host.replaceChildren(
      ...app.level.parts.map((kind) => {
        const { name, cost, settings } = KINDS[kind];
        const price = money(cost(Object.fromEntries(settings.map((s) => [s.key, s.initial]))));
        const chip = el('button', { type: 'button', class: 'chip', disabled: !canAdd(app.design, kind), 'aria-label': `Add ${name}, ${price} a month`, 'data-kind': kind }, icon(kind), SHORT[kind] ?? name);
        chip.addEventListener('click', () => {
          if (this.hands?.justDragged) return;
          app.add(kind);
          this.host.querySelector(`[data-kind="${kind}"]`)?.focus({ preventScroll: true });
        });
        chip.addEventListener('pointerdown', (event) => this.hands?.carry(event, kind, chip));
        return chip;
      }),
    );
    this.host.hidden = !app.level.parts.length;
  }
}
