// Which levels are solved, kept in this browser only.

const KEY = 'back-pressure-solved';

export function recall(count) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return new Set(Array.isArray(saved) ? saved.filter((id) => Number.isInteger(id) && id >= 1 && id <= count) : []);
  } catch {
    return new Set();
  }
}

export function remember(solved) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...solved]));
  } catch {
    // Private windows may refuse. The page works without it.
  }
}
