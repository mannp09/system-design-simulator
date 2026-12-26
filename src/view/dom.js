// Small helpers for building elements. Text always goes in as text, never as
// markup.

/** el('button', { class: 'pill', type: 'button', onclick }, 'Go') */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** Only touch the page when the words changed. */
export function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export const byId = (id) => document.getElementById(id);

/** A row of choices where one is on. */
export function segmented(host, options, pick) {
  const buttons = options.map(([value, label]) => el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(value) }, label));
  host.replaceChildren(...buttons);
  return (current) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === current)));
}

/** A native select. Values keep their type because options are found by index. */
export function select(options, current, change, props = {}) {
  const node = el('select', { ...props, onchange: () => change(options[node.selectedIndex][0]) }, options.map(([, label]) => el('option', {}, label)));
  node.selectedIndex = Math.max(0, options.findIndex(([value]) => value === current));
  return node;
}
