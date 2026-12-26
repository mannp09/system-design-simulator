// The agenda: a priority queue of things that will happen, earliest first.
// Ties run in the order they were added, which keeps every run repeatable.

export class Agenda {
  #heap = [];
  #count = 0;

  get size() {
    return this.#heap.length;
  }

  /** When the next event is due. */
  get next() {
    return this.#heap.length ? this.#heap[0].at : Infinity;
  }

  add(at, run) {
    const heap = this.#heap;
    const item = { at, order: this.#count++, run };
    let i = heap.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(item, heap[parent])) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = item;
  }

  take() {
    const heap = this.#heap;
    const first = heap[0];
    const last = heap.pop();
    const n = heap.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && before(heap[child + 1], heap[child])) child++;
        if (!before(heap[child], last)) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = last;
    }
    return first;
  }
}

const before = (a, b) => a.at < b.at || (a.at === b.at && a.order < b.order);
