// Latency over the last minute: half, 95% and 99% of requests were faster
// than these lines. The scale grows with the trouble.

import { time } from '../core/format.js';
import { el } from './dom.js';

const LINES = [
  { key: 'p99', color: '#8cc8ff', width: 1.5 },
  { key: 'p95', color: '#2997ff', width: 2.5 },
  { key: 'p50', color: '#1f64a8', width: 1.5 },
];
const SPAN = 60000;
const OVER = '#ff6961';
const PAD = { top: 20, right: 92, bottom: 30, left: 4 };
const ERRORS = 12; // height of the strip of failures

/** A round number at or above v, for the top of the scale. */
function ceiling(v) {
  const power = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * power).find((t) => t >= v * 0.999);
}

export class Timeline {
  constructor(canvas, legend, app) {
    Object.assign(this, { canvas, app });
    this.ctx = canvas.getContext('2d');
    this.top = 300;
    this.hover = null;
    legend.replaceChildren(...LINES.toReversed().map(({ key, color }) => {
      const dot = el('i');
      dot.style.background = color;
      return el('span', {}, dot, key);
    }));
    canvas.addEventListener('pointermove', (event) => {
      this.hover = event.clientX - canvas.getBoundingClientRect().left;
      this.draw(0);
    });
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw(0);
    });
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    Object.assign(this, { w, h });
  }

  draw(dt) {
    const { ctx, w, h, app } = this;
    if (!w) return;
    const { history, sim } = app;
    const goal = app.level.goals.find((g) => g.metric === 'p95')?.max;
    const right = w - PAD.right;
    const floor = h - PAD.bottom;
    const most = ceiling(Math.max(150, (goal ?? 0) * 1.6, ...history.map((p) => Math.min(p.p99, p.p95 * 2.5) * 1.08)));
    this.top += (most - this.top) * (dt ? 1 - Math.exp(-dt * 5) : 0);
    const x = (at) => right - ((sim.now - at) / SPAN) * (right - PAD.left);
    const y = (ms) => Math.max(PAD.top - 8, floor - (ms / this.top) * (floor - PAD.top));
    ctx.clearRect(0, 0, w, h);
    ctx.font = '600 12px Manrope, sans-serif';
    ctx.lineJoin = 'round';

    // Scale
    ctx.fillStyle = '#8e8e93';
    ctx.strokeStyle = 'rgb(255 255 255 / 0.09)';
    ctx.lineWidth = 1;
    for (const share of [0.5, 1]) {
      const v = most * share;
      if (y(v) < PAD.top - 9) continue;
      const line = Math.round(y(v)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(PAD.left, line);
      ctx.lineTo(right, line);
      ctx.stroke();
      if (!goal || Math.abs(y(goal) - y(v)) > 16) ctx.fillText(time(v), PAD.left, line - 5);
    }

    this.failures(x, floor);
    this.events(x, floor);
    if (goal) this.goal(goal, y, right);
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, 0, right - PAD.left, h);
    ctx.clip();
    for (const { key, color, width } of LINES) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      this.line(history, key, x, y);
      if (key !== 'p95' || !goal) continue;
      ctx.save(); // the part of p95 above the goal is red
      ctx.beginPath();
      ctx.rect(0, 0, w, y(goal));
      ctx.clip();
      ctx.strokeStyle = OVER;
      this.line(history, key, x, y);
      ctx.restore();
    }
    ctx.restore();
    if (goal) this.nameGoal(goal, y);
    this.values(history, x, y, right, goal);
  }

  line(history, key, x, y) {
    const { ctx } = this;
    ctx.beginPath();
    history.forEach((p, i) => (i ? ctx.lineTo(x(p.at), y(p[key])) : ctx.moveTo(x(p.at), y(p[key]))));
    ctx.stroke();
  }

  /** Failed requests as a red strip under the lines. */
  failures(x, floor) {
    const { ctx, app } = this;
    const each = (this.w - PAD.right - PAD.left) / (SPAN / 250) + 0.6;
    ctx.fillStyle = 'rgb(255 255 255 / 0.05)';
    ctx.fillRect(PAD.left, floor + 8, this.w - PAD.right - PAD.left, ERRORS);
    ctx.fillStyle = OVER;
    for (const p of app.history) {
      const at = x(p.at) - each;
      if (p.errors > 0 && at >= PAD.left) ctx.fillRect(at, floor + 8 + ERRORS * (1 - p.errors), each, ERRORS * p.errors);
    }
    ctx.fillStyle = '#8e8e93';
    ctx.fillText('Errors', this.w - PAD.right + 12, floor + 18);
  }

  events(x, floor) {
    const { ctx } = this;
    let last = -Infinity;
    for (const { at, marks } of this.app.history) {
      const px = x(at);
      if (!marks.length || px < PAD.left) continue;
      ctx.fillStyle = 'rgb(255 255 255 / 0.22)';
      ctx.fillRect(px, PAD.top - 8, 1, floor - PAD.top + 8);
      if (px - last < 54) continue;
      ctx.fillStyle = '#a1a1a6';
      ctx.fillText(marks[0], px + 5, PAD.top - 1);
      last = px;
    }
  }

  goal(goal, y, right) {
    const { ctx } = this;
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = '#f5f5f7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y(goal));
    ctx.lineTo(right, y(goal));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Drawn after the lines, on black, so none of them runs through the words. */
  nameGoal(goal, y) {
    const { ctx } = this;
    const words = `Goal ${time(goal)}`;
    ctx.fillStyle = '#000';
    ctx.fillRect(PAD.left - 4, y(goal) - 18, ctx.measureText(words).width + 10, 17);
    ctx.fillStyle = '#f5f5f7';
    ctx.fillText(words, PAD.left, y(goal) - 5);
  }

  /** The newest values at the right edge, or those under the pointer. */
  values(history, x, y, right, goal) {
    if (!history.length) return;
    const { ctx, hover } = this;
    const pointed = hover !== null && hover < right ? history.reduce((a, b) => (Math.abs(x(b.at) - hover) < Math.abs(x(a.at) - hover) ? b : a)) : null;
    const p = pointed ?? history.at(-1);
    if (pointed) {
      ctx.fillStyle = 'rgb(255 255 255 / 0.5)';
      ctx.fillRect(x(p.at), PAD.top - 8, 1, this.h - PAD.bottom - PAD.top + 8);
    }
    const rows = LINES.map((line) => ({ ...line, v: p[line.key], y: y(p[line.key]) }));
    // Push the three words apart, keeping their order.
    for (let k = 1; k < rows.length; k++) rows[k].y = Math.max(rows[k].y, rows[k - 1].y + 16);
    const spill = rows.at(-1).y - (this.h - PAD.bottom - 8); // clear of the word Errors
    if (spill > 0) {
      rows.at(-1).y -= spill;
      for (let k = rows.length - 2; k >= 0; k--) rows[k].y = Math.min(rows[k].y, rows[k + 1].y - 16);
    }
    for (const { key, color, v, y: at } of rows) {
      ctx.fillStyle = key === 'p95' && goal && v > goal ? OVER : color === '#1f64a8' ? '#4a90d9' : color;
      ctx.fillText(`${key}  ${time(v)}`, right + 12, at + 4);
    }
    const label = `Latency. ${rows.map(({ key, v }) => `${key} ${time(v)}`).join(', ')}.`;
    if (this.canvas.getAttribute('aria-label') !== label) this.canvas.setAttribute('aria-label', label);
  }
}
