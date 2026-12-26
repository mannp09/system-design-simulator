// Everything a pointer or a key can do on the stage: pick a block, move it,
// wire it to another, drop in a new one, or turn the whole set.

import { canWire, KINDS } from '../core/catalog.js';
import { byId as nodeOf } from '../core/design.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { toGrid } from './space.js';

const SLOP = 6; // pixels before a press becomes a drag

export class Hands {
  constructor(app, stage, labels, box) {
    Object.assign(this, { app, stage, labels, box });
    this.pointed = null;
    this.linking = null;
    this.justDragged = false;
    this.port = el('button', { type: 'button', class: 'port', 'aria-label': 'Connect this part to another' }, icon('link'));
    box.append(this.port);
    this.port.addEventListener('pointerdown', (event) => this.pullWire(event));
    this.port.addEventListener('click', (event) => {
      if (event.detail === 0 || !this.justDragged) this.link(this.linking ? null : app.chosen);
    });
    const { canvas } = stage;
    canvas.addEventListener('pointerdown', (event) => this.press(event));
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse' && !event.buttons) this.pointed = stage.pick(...this.spot(event));
      canvas.classList.toggle('over', Boolean(this.pointed));
    });
    canvas.addEventListener('pointerleave', () => {
      this.pointed = null;
    });
    // A finger on a block moves the block. Anywhere else it scrolls the page.
    canvas.addEventListener('touchstart', (event) => {
      const [touch] = event.touches;
      if (event.touches.length === 1 && stage.pick(...this.spot(touch))) event.preventDefault();
    }, { passive: false });
    document.addEventListener('keydown', (event) => this.key(event));
  }

  spot({ clientX, clientY }) {
    const { left, top } = this.stage.canvas.getBoundingClientRect();
    return [clientX - left, clientY - top];
  }

  isOver(event) {
    const [x, y] = this.spot(event);
    return x >= 0 && y >= 0 && x <= this.stage.lens.width && y <= this.stage.lens.height;
  }

  /** Follow one pointer until it lets go. */
  track(start, { move, drop }) {
    let dragged = false;
    const stop = (event, finished) => {
      for (const [name, run] of Object.entries(handlers)) window.removeEventListener(name, run);
      drop(event, dragged && finished, dragged);
      this.justDragged = dragged;
      setTimeout(() => {
        this.justDragged = false;
      });
    };
    const handlers = {
      pointermove: (event) => {
        if (event.pointerId !== start.pointerId) return;
        if (!dragged && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < SLOP) return;
        dragged = true;
        move(event);
      },
      pointerup: (event) => event.pointerId === start.pointerId && stop(event, true),
      pointercancel: (event) => event.pointerId === start.pointerId && stop(event, false),
    };
    for (const [name, run] of Object.entries(handlers)) window.addEventListener(name, run);
  }

  // ------------------------------------------------------------- blocks

  press(event) {
    if (event.button) return;
    const { app, stage } = this;
    const id = stage.pick(...this.spot(event));
    if (!id) return this.turn(event);
    this.track(event, {
      move: (e) => stage.hold(id, stage.lens.toFloor(...this.spot(e))),
      drop: (e, finished, dragged) => {
        if (dragged) {
          stage.hold(id, null);
          if (finished) app.move(id, toGrid(stage.lens.toFloor(...this.spot(e))));
          stage.setDesign(app.design);
        } else {
          this.pick(id);
        }
      },
    });
  }

  /** Drag the empty floor to look from another side. */
  turn(event) {
    let last = event;
    this.track(event, {
      move: (e) => {
        this.stage.lens.orbit(e.clientX - last.clientX, event.pointerType === 'mouse' ? e.clientY - last.clientY : 0);
        last = e;
      },
      drop: (e, finished, dragged) => {
        if (!dragged) this.link(null);
      },
    });
  }

  /** Choose a part, or finish a wire at it. */
  pick(id) {
    const from = this.linking;
    if (from && from !== id) {
      this.app.connect(from, id);
      this.link(null);
    } else {
      this.link(null);
      this.app.choose(id);
    }
  }

  // -------------------------------------------------------------- wires

  /** Wait for a second part to be picked. */
  link(from) {
    this.linking = from;
    this.box.classList.toggle('linking', Boolean(from));
    this.labels.setLinking(from);
  }

  pullWire(event) {
    const { app, stage } = this;
    const from = app.chosen;
    event.preventDefault();
    this.track(event, {
      move: (e) => {
        if (!this.linking) this.link(from);
        stage.stretch(from, stage.lens.toFloor(...this.spot(e)));
        this.pointed = stage.pick(...this.spot(e));
      },
      drop: (e, finished, dragged) => {
        stage.stretch(null);
        if (!dragged) return;
        const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.label')?.dataset.id;
        const to = under ?? stage.pick(...this.spot(e));
        if (finished && to) app.connect(from, to);
        this.link(null);
      },
    });
  }

  /** Keep the wire handle beside the chosen block. */
  follow() {
    const { app, stage, port } = this;
    const node = app.chosen && nodeOf(app.design, app.chosen);
    const useful = node && KINDS[node.kind].to.length && (app.isSandbox || app.design.nodes.some((n) => canWire(node.kind, n.kind)));
    port.hidden = !useful;
    if (!useful) return;
    const { x, y } = stage.anchor(node.id)?.port ?? { x: 0, y: 0 };
    port.style.transform = `translate(${(x - 14).toFixed(1)}px, ${(y - 14).toFixed(1)}px)`;
  }

  // ---------------------------------------------------------- new parts

  /** Carry a part from the tray onto the stage. */
  carry(event, kind, chip) {
    if (event.button || chip.disabled) return;
    const ghost = el('div', { class: 'ghost' }, icon(kind), KINDS[kind].name);
    this.track(event, {
      move: (e) => {
        if (!ghost.isConnected) document.body.append(ghost);
        ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
        ghost.classList.toggle('ready', this.isOver(e));
      },
      drop: (e, finished) => {
        ghost.remove();
        if (finished && this.isOver(e)) this.app.add(kind, toGrid(this.stage.lens.toFloor(...this.spot(e))));
      },
    });
  }

  // ----------------------------------------------------------- keyboard

  key(event) {
    const { app } = this;
    if (event.key === 'Escape') this.link(null);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey && !event.target.matches('input[type="text"], textarea')) {
      event.preventDefault();
      app.undo();
    }
    const id = event.target.closest?.('.label')?.dataset.id;
    if (!id) return;
    const step = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[event.key];
    if (step) {
      event.preventDefault();
      const node = nodeOf(app.design, id);
      app.move(id, { x: node.x + step[0], z: node.z + step[1] });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (app.level.parts.includes(nodeOf(app.design, id).kind)) app.remove(id);
    }
  }
}
