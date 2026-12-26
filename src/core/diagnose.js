// One sentence that names the bottleneck and says why. It reads the same
// numbers as everyone else and follows the trouble to where it starts: a part
// that only waits for another part is a victim, not the cause.

import { nameOf, ofKind, outOf } from './design.js';

const FULL = 0.8; // busier than this and lines grow fast
const WAITING = 0.5; // share of a server's time spent waiting for others

const whole = (v) => Math.round(v).toLocaleString('en-US');
const percent = (v) => `${Math.round(v * 100)}%`;
const others = (n) => `${whole(n)} ${Math.round(n) === 1 ? 'other' : 'others'}`;
const seconds = (ms) => (ms < 950 ? `${whole(ms / 10) * 10} ms` : `${(ms / 1000).toFixed(1)} seconds`);

/**
 * @returns {{text: string, part: string | null, mood: 'calm' | 'busy' | 'broken'}}
 */
export function diagnose(design, metrics) {
  const parts = metrics.parts;
  // "the Database", but "Web Server 2" with no article.
  const the = (id) => (/\d$/.test(nameOf(design, id)) ? nameOf(design, id) : `the ${nameOf(design, id)}`);
  const The = (id) => the(id).replace(/^t/, 'T');
  const say = (mood, part, text) => ({ mood, part, text });
  const hurt = metrics.errors > 0.01;

  const { nodes } = design;
  if (!outOf(design, 'users1').length) return say('broken', 'users1', 'Nothing is wired to the users, so no request has anywhere to go.');
  const mute = nodes.find((n) => ['balancer', 'limiter', 'cdn'].includes(n.kind) && !outOf(design, n.id).length);
  if (mute) return say('broken', mute.id, `${The(mute.id)} is not wired to any server, so requests stop there.`);

  const dead = nodes.filter((n) => parts[n.id] && !parts[n.id].alive);
  const alone = dead.find((n) => !ofKind(design, n.kind).some((p) => parts[p.id]?.alive));
  if (alone && hurt) {
    if (alone.kind === 'database') return say('broken', alone.id, ofKind(design, 'replica').length ? 'The Database is down, so writes fail until a Replica takes over.' : 'The Database is down and there is no copy, so every query fails.');
    if (alone.kind !== 'cache') return say('broken', alone.id, `${The(alone.id)} is down and nothing else can do its job.`);
  }
  if (dead.length && hurt) return say('busy', dead[0].id, `${The(dead[0].id)} is down. Requests sent there fail until the health check notices.`);

  // Who is out of workers for reasons of their own?
  const own = (p) => p.busy - p.blocked;
  const stations = nodes.filter((n) => parts[n.id]?.slots && n.kind !== 'worker' && parts[n.id].alive);
  const full = stations.filter((n) => parts[n.id].busy > FULL && own(parts[n.id]) > parts[n.id].busy * WAITING);
  const worst = full.sort((a, b) => parts[b.id].line - parts[a.id].line || parts[b.id].busy - parts[a.id].busy)[0];

  if (worst) {
    const p = parts[worst.id];
    const what = { server: 'request', database: 'query', replica: 'read' }[worst.kind];
    const shielded = nodes.some((n) => n.kind === 'limiter' && parts[n.id]?.refused > 1);
    const storm = metrics.amplification > 2.2 && metrics.errors > 0.3 && !shielded;
    if (storm) return say('broken', worst.id, `Retries turned ${whole(metrics.offered)} requests a second into ${whole(metrics.offered * metrics.amplification)}, so ${the(worst.id)} never catches up.`);
    const held = ofKind(design, 'cache')[0];
    if (held && worst.kind !== 'server' && metrics.hits !== null && metrics.hits < 0.6) return say(hurt ? 'broken' : 'busy', worst.id, `The Cache is cold and answers only ${percent(metrics.hits)} of reads, so the rest land on ${the(worst.id)}.`);
    // Few queries reach a database that every worker is already waiting for.
    // The real line is one step earlier.
    const crowd = worst.kind === 'server' ? null : stations.filter((n) => n.kind === 'server').sort((a, b) => parts[b.id].line - parts[a.id].line)[0];
    if (crowd && parts[crowd.id].line > Math.max(5, p.line)) return say(hurt ? 'broken' : 'busy', worst.id, `${The(worst.id)} is ${percent(p.busy)} busy, and ${whole(parts[crowd.id].line)} requests wait at ${the(crowd.id)} for their turn.`);
    if (p.line < 1) return say('busy', worst.id, `${The(worst.id)} is ${percent(p.busy)} busy. A little more traffic and a line will form.`);
    return say(hurt ? 'broken' : 'busy', worst.id, `${The(worst.id)} is ${percent(p.busy)} busy, so each ${what} waits behind ${others(p.line)}.`);
  }

  const stuck = stations.find((n) => n.kind === 'server' && parts[n.id].busy > FULL);
  if (stuck) {
    const behind = outOf(design, stuck.id).filter((id) => parts[id]?.slots).sort((a, b) => parts[b].busy - parts[a].busy)[0];
    if (behind) return say(hurt ? 'broken' : 'busy', stuck.id, `Every worker at ${the(stuck.id)} is taken, but most of them only wait for ${the(behind)}.`);
  }

  if (metrics.stale > 0.01) return say('busy', ofKind(design, 'replica')[0]?.id ?? ofKind(design, 'cache')[0]?.id ?? null, `The replicas run a moment behind, so ${percent(metrics.stale)} of reads return an old answer.`);

  const [queue] = ofKind(design, 'queue');
  if (queue && !outOf(design, queue.id).length) return say('busy', queue.id, 'The Queue has no Worker, so jobs go in and never come out.');
  if (queue && metrics.oldest > 1000) return say('busy', queue.id, `The Queue holds ${whole(parts[queue.id].line)} jobs and the oldest has waited ${seconds(metrics.oldest)}. Users do not notice.`);

  const [limiter] = ofKind(design, 'limiter');
  if (limiter && parts[limiter.id]?.refused > 1) return say('busy', limiter.id, `The Rate Limiter turns away ${whole(parts[limiter.id].refused)} tries a second, so the rest stay fast.`);

  const refusing = nodes.find((n) => n.kind !== 'limiter' && parts[n.id]?.refused > 1);
  if (refusing) return say('busy', refusing.id, `The line at ${the(refusing.id)} is full, so it turns away ${whole(parts[refusing.id].refused)} requests a second at once.`);

  const busiest = stations.reduce((a, b) => (parts[b.id].busy > (parts[a?.id]?.busy ?? -1) ? b : a), null);
  if (!busiest) return say('calm', null, 'There is no server yet, so there is nobody to answer.');
  if (metrics.offered < 0.1) return say('calm', null, 'No traffic. Turn it up to see the system work.');
  return say('calm', busiest.id, `Almost nothing is waiting. The busiest part is ${the(busiest.id)} at ${percent(parts[busiest.id].busy)}.`);
}
