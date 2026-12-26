// A station is a line with workers at the front: up to `slots` things are in
// progress, the rest wait in order, and anything past `limit` is turned away.
// It also keeps the time-weighted averages the page shows.

export class Station {
  #line = [];
  #head = 0;
  #since;
  #area = { busy: 0, blocked: 0, line: 0 };

  /**
   * @param {() => number} now    the simulated clock
   * @param {(item: object) => void} start  begins work on one item
   */
  constructor(now, start, slots, limit) {
    this.now = now;
    this.start = start;
    this.slots = slots;
    this.limit = limit;
    this.busy = 0;
    this.blocked = 0; // busy, but only waiting for another part
    this.#since = now();
  }

  get length() {
    return this.#line.length - this.#head;
  }

  /** Join the line. Returns false if it is full. */
  offer(item, always = false) {
    if (this.busy >= this.slots && this.length >= this.limit && !always) return false;
    this.#settle();
    item.joined = this.now();
    this.#line.push(item);
    this.#pull();
    return true;
  }

  /** A worker is free again. */
  leave() {
    this.#settle();
    this.busy--;
    this.#pull();
  }

  block(change) {
    this.#settle();
    this.blocked += change;
  }

  resize(slots, limit) {
    this.#settle();
    this.slots = slots;
    this.limit = limit;
    this.#pull();
  }

  /** Everything here is lost. */
  clear() {
    this.#settle();
    this.#line = [];
    this.#head = 0;
    this.busy = 0;
    this.blocked = 0;
  }

  /** The first `count` things in line, oldest first. */
  peek(count) {
    return this.#line.slice(this.#head, this.#head + count);
  }

  /** Averages since the last reading. */
  read(span) {
    this.#settle();
    const { busy, blocked, line } = this.#area;
    this.#area = { busy: 0, blocked: 0, line: 0 };
    return { busy: busy / span, blocked: blocked / span, line: line / span };
  }

  #pull() {
    while (this.busy < this.slots && this.length > 0) {
      const item = this.#line[this.#head++];
      if (this.#head > 512 && this.#head * 2 > this.#line.length) {
        this.#line = this.#line.slice(this.#head);
        this.#head = 0;
      }
      this.busy++;
      this.start(item);
    }
  }

  #settle() {
    const now = this.now();
    const span = now - this.#since;
    this.#since = now;
    this.#area.busy += this.busy * span;
    this.#area.blocked += this.blocked * span;
    this.#area.line += this.length * span;
  }
}
