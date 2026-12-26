// Wiring: the app on one side, everything that draws or listens on the other.

import { App } from './app.js';
import { LEVELS } from './content/levels.js';
import { fromHash, toHash } from './core/link.js';
import { controls } from './view/controls.js';
import { Curve } from './view/curve.js';
import { byId, segmented, write } from './view/dom.js';
import { Goals } from './view/goals.js';
import { Hands } from './view/hands.js';
import { Inspector } from './view/inspector.js';
import { Labels } from './view/labels.js';
import { recall, remember } from './view/memory.js';
import { showIdeas, showNumbers } from './view/sections.js';
import { Stage } from './view/stage.js';
import { Timeline } from './view/timeline.js';
import { Tray } from './view/tray.js';

const app = new App(recall(LEVELS.length));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const box = byId('stage-box');

let stage = null;
try {
  stage = new Stage(byId('stage'), { still: still.matches });
  still.addEventListener('change', () => (stage.still = still.matches));
} catch {
  box.classList.add('flat');
  byId('no-stage').hidden = false;
}

let hands = null;
const labels = new Labels(byId('labels'), app, (id) => (hands ? hands.pick(id) : app.choose(id)));
if (stage) hands = new Hands(app, stage, labels, box);
const tray = new Tray(byId('tray'), app, hands);
const goals = new Goals(byId('level-card'), app, { share });
const inspector = new Inspector(byId('inspector'), app);
const timeline = new Timeline(byId('timeline'), byId('timeline-legend'), app);
const curve = new Curve(byId('curve'), byId('limit-says'), app);
const showControls = controls(app);

// ------------------------------------------------------------- the levels

const tabs = [...LEVELS.map(({ id, name }) => [id, name]), [0, 'Sandbox']];
const showTab = segmented(byId('levels'), tabs, (id) => app.open(id));

function markTabs() {
  showTab(app.level.id);
  [...byId('levels').children].forEach((tab, i) => {
    const solved = app.solved.has(tabs[i][0]);
    tab.classList.toggle('solved', solved);
    if (solved) tab.setAttribute('aria-label', `${tabs[i][1]}, solved`);
    if (tabs[i][0] === app.level.id) tab.parentElement.parentElement.scrollTo({ left: tab.offsetLeft - 40, behavior: still.matches ? 'auto' : 'smooth' });
  });
}

// ------------------------------------------------------------ the address

const here = () => (app.isSandbox ? toHash({ design: app.design, traffic: app.traffic, mix: app.mix }) : `#level=${app.level.id}`);

async function share() {
  history.replaceState(null, '', here());
  try {
    await navigator.clipboard.writeText(location.href);
    return true;
  } catch {
    return false;
  }
}

function openAddress() {
  const wish = fromHash(location.hash, LEVELS.length);
  if (wish?.design) app.open(0, wish);
  else app.open(wish?.sandbox ? 0 : (wish?.level ?? 1));
}

// --------------------------------------------------------------- reactions

app.on('open', () => {
  history.replaceState(null, '', app.isSandbox && app.design === app.level.start ? '#sandbox' : here());
  stage?.bind(app.sim);
  goals.render();
  markTabs();
  curve.measure({ fresh: true });
});
app.on('design', () => {
  stage?.setDesign(app.design);
  labels.sync();
  tray.render();
  if (stage) stage.lens.shelf = app.level.parts.length ? 44 : 0;
  goals.update();
  curve.measure();
});
app.on('design chosen', () => {
  inspector.render();
  labels.words();
  if (app.isSandbox && app.past.length) history.replaceState(null, '', here());
});
app.on('controls', () => {
  showControls();
  curve.draw();
  curve.measure();
});
app.on('won', () => {
  remember(app.solved);
  markTabs();
  stage?.ripple();
  goals.celebrate();
  write(byId('say'), `Level ${app.level.id} solved.`);
});
app.on('frame', () => {
  goals.update();
  labels.words();
  const { text, mood } = app.verdict;
  write(byId('verdict'), text);
  byId('verdict').dataset.mood = mood;
  const every = stage?.every ?? 1;
  write(byId('key'), every === 1 ? 'Each light is one request' : `Each light is ${every} requests`);
});

// ---------------------------------------------------------------- the clock

let visible = true;
new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(byId('build'));

function resize() {
  stage?.resize();
  timeline.resize();
  labels.words();
}
new ResizeObserver(resize).observe(box);
new ResizeObserver(() => curve.draw()).observe(byId('curve'));
document.fonts.ready.then(() => labels.words());

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!visible) return;
  app.tick(dt);
  inspector.follow();
  stage?.render(dt, {
    running: !app.paused,
    speed: app.speed,
    mood: app.verdict.mood,
    culprit: app.verdict.part,
    errors: app.metrics.errors,
    metrics: app.metrics,
    chosen: app.chosen,
    pointed: hands?.pointed,
  });
  if (stage) {
    labels.follow(stage, dt);
    hands.follow();
  }
  timeline.draw(dt);
}

showIdeas(byId('ideas-list'), (id) => {
  app.open(id);
  byId('build').scrollIntoView();
});
showNumbers(byId('numbers-table'));
window.addEventListener('hashchange', () => {
  if (fromHash(location.hash, LEVELS.length)) openAddress();
});
openAddress();
resize();
requestAnimationFrame(frame);
