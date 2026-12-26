// Finds a place for every label so that none covers another. Each label starts
// where it would like to be and moves the shortest way to a free spot.

const GAP = 4;

const hit = (a, b) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/**
 * @param {Array<{x: number, y: number, w: number, h: number}>} wishes  boxes by their top left corner
 * @param {{w: number, h: number}} room
 * @returns {Array<{x: number, y: number}>} in the same order
 */
export function placeLabels(wishes, room) {
  const inside = (box) => ({ ...box, x: Math.max(0, Math.min(room.w - box.w, box.x)), y: Math.max(0, Math.min(room.h - box.h, box.y)) });
  const order = wishes.map((_, i) => i).sort((i, j) => wishes[i].y - wishes[j].y || wishes[i].x - wishes[j].x);
  const placed = [];
  const out = [];
  for (const i of order) {
    const spot = nearest(inside(wishes[i]), placed, inside);
    placed.push(spot);
    out[i] = { x: spot.x, y: spot.y };
  }
  return out;
}

/** The free box closest to the wish. Candidates touch the edges of what is
 *  already there, because the best spot is always right beside something. */
function nearest(wish, placed, inside) {
  if (!placed.some((p) => hit(wish, p))) return wish;
  const xs = [wish.x];
  const ys = [wish.y];
  for (const p of placed) {
    xs.push(p.x - wish.w - GAP, p.x + p.w + GAP);
    ys.push(p.y - wish.h - GAP, p.y + p.h + GAP);
  }
  let best = null;
  for (const x of xs) {
    for (const y of ys) {
      const box = inside({ ...wish, x, y });
      const far = Math.hypot(box.x - wish.x, (box.y - wish.y) * 1.4);
      if ((!best || far < best.far) && !placed.some((p) => hit(box, p))) best = { ...box, far };
    }
  }
  return best ?? wish;
}
