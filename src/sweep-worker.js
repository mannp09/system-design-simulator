// Measures a design off the main thread, so the stage never stutters.

import { sweep } from './core/sweep.js';

let current = 0;

self.onmessage = ({ data: { id, design, mix } }) => {
  current = id;
  const points = sweep(design, mix);
  const step = () => {
    if (id !== current) return; // a newer design has arrived
    const { value, done } = points.next();
    self.postMessage({ id, value, done });
    if (!done) setTimeout(step);
  };
  step();
};
