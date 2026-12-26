// Play, speed, traffic and the two buttons that cause trouble.

import { TRAFFIC } from '../core/link.js';
import { amount } from '../core/format.js';
import { byId, segmented, write } from './dom.js';
import { playIcon } from './icons.js';

const SPEEDS = [[0.1, 'Slow'], [1, '1x'], [4, '4x']];

export function controls(app) {
  const play = byId('play');
  const dial = byId('traffic');
  const now = byId('traffic-now');
  const notch = byId('notch');
  const showSpeed = segmented(byId('speed'), SPEEDS, (speed) => app.setSpeed(speed));
  play.append(playIcon());
  play.addEventListener('click', () => app.setPaused(!app.paused));
  dial.addEventListener('input', () => app.setTraffic(Number(dial.value)));
  byId('spike').addEventListener('click', () => app.spike());
  byId('kill-one').addEventListener('click', () => app.killOne());

  return () => {
    const most = app.isSandbox ? TRAFFIC.most : Math.ceil((app.level.traffic * 2) / 10) * 10;
    dial.max = most;
    dial.value = app.traffic;
    dial.style.setProperty('--fill', `${(app.traffic / most) * 100}%`);
    dial.setAttribute('aria-valuetext', `${amount(app.traffic)} requests a second`);
    write(now, `${amount(app.traffic)} / s`);
    notch.hidden = app.isSandbox;
    notch.style.left = `calc(10px + (100% - 20px) * ${app.level.traffic / most})`;
    play.classList.toggle('playing', !app.paused);
    play.setAttribute('aria-label', app.paused ? 'Play' : 'Pause');
    showSpeed(app.speed);
  };
}
