import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, pointOn } from '../src/traffic.js';
const net = buildNetwork(), models = [{ half: 1.95, wide: 1.05, mass: 1 }, { half: 2.1, wide: 1.05, mass: 1.2 }, { half: 2.55, wide: 1.05, mass: 2.2 }], BASE = +(process.env.SEED || 5);
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647, FPS = 60;
const depth = (a, b) => { let m = 0; for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) m = Math.max(m, a.wide + b.wide - Math.hypot(a.x + Math.sin(a.yaw) * u * (a.half - a.wide) - b.x - Math.sin(b.yaw) * v * (b.half - b.wide), a.z + Math.cos(a.yaw) * u * (a.half - a.wide) - b.z - Math.cos(b.yaw) * v * (b.half - b.wide))); return m; };
/** The player follows a lane backwards at `speed`, or stands in it. Every 40 s it moves to another street. */
function run(seed, speed, seconds, flip = 1) {
  const random = rng(seed), tr = new Traffic(net, models, { count: 90, random, near: 60, far: 300 }), P = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, half: 2, wide: .95 }, q = {}, meets = new Map(), touch = new Map(), clash = [], wait = new Map(); let link, s, worst = 0, off = 0, where = null;
  const place = () => { do link = tr.links[Math.floor(random() * tr.links.length)]; while (link.junction || link.len < 12 || link.piece.name === 'road-end-round' || !speed && (link.next[0].j || link.prev[0].j)); s = link.len / 2; };
  place(); for (let i = 0; i < 90; i++) tr.spawn(null, 0, 1e9);
  for (let k = 0; k < seconds * FPS; k++) {
    if (k % (40 * FPS) === 0) { for (let i = 0; i < 40; i++) { place(); pointOn(link, s, q); if (!tr.cars.some(c => Math.hypot(c.x - q.x, c.z - q.z) < 45)) break; } wait.clear(); }
    s -= speed / FPS; while (s < 0) { if (!link.prev.length) { place(); break; } link = link.prev.find(l => l.turn === 'S') || link.prev[0]; s += link.len; } pointOn(link, s, q); const n = Math.hypot(q.dx, q.dz); Object.assign(P, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(-q.dx * flip, -q.dz * flip), vx: -q.dx / n * speed, vz: -q.dz / n * speed });
    tr.step(1 / FPS, P);
    for (const c of tr.cars) {
      if (c.state !== 'drive') continue; const m = c.meet; if (m) { if (!meets.has(m)) meets.set(m, { car: c, first: m.first, side: 0, back: false, left: null, links: 0, last: c.link }); const r = meets.get(m); if (m.side) r.side = m.side; r.end = k; }
      if (Math.abs(c.sf) > 5.05) off++;
      if (Math.abs(c.y - P.y) < 2 && Math.hypot(c.x - P.x, c.z - P.z) < 6) { const d = depth(c, P); if (d > .1 && c.v > 1.5 && (c.meet?.side || !speed)) touch.set(c.id, [d.toFixed(2), c.meet?.side, c.v.toFixed(1), c.sf.toFixed(1), c.link.piece.name]); }
      const d = Math.hypot(c.x - P.x, c.z - P.z); if (!speed) { const w = c.v < .3 && d < 45 && (c.meet || c.queue > 0 && c.link.piece.layer === link.piece.layer) ? (wait.get(c.id) || 0) + 1 / FPS : 0; wait.set(c.id, w); if (w > worst) { worst = w; where = [c.link.piece.name, d.toFixed(0), JSON.stringify(c.meet), c.sf.toFixed(1), c.link.j?.kind, c.route[0]?.j?.kind, 'P', link.piece.name, k]; } }
    }
    if (k % 6 === 0) for (const a of tr.cars) if (Math.abs(a.sf) > .5 || a.meet) for (const b of tr.cars) if (a !== b && Math.abs(a.y - b.y) < 2.5 && Math.abs(a.x - b.x) < 6 && Math.abs(a.z - b.z) < 6 && a.state === 'drive' && b.state === 'drive') { const d = depth(a, b); if (d > .15) { const id = Math.min(a.id, b.id) + ' ' + Math.max(a.id, b.id); if (!clash.some(c => c.id === id)) clash.push({ id, d: d.toFixed(2), sf: [a.sf.toFixed(1), b.sf.toFixed(1)], v: [a.v.toFixed(1), b.v.toFixed(1)], meet: [!!a.meet?.side, !!b.meet?.side], back2: a.back2, at: a.link.piece.name, k }); } }
    for (const r of meets.values()) if (!r.car.meet && r.end < k && !r.back) { if (Math.abs(r.car.sf) < .3) r.back = true; }
  }
  const all = [...meets.values()].filter(r => r.end < (seconds - 12) * FPS), round = all.filter(r => r.side);
  return { speed, met: all.length, stop: all.filter(r => r.first === 'stop').length, go: all.filter(r => r.first === 'round').length, went: round.length, kerb: round.filter(r => r.side > 0).length, notBack: round.filter(r => !r.back && tr.cars.includes(r.car) && !r.car.meet).length, touch: [...touch.values()], clash, worst, where, off };
}
const total = rs => rs.reduce((t, r) => { for (const k of ['met', 'stop', 'go', 'went', 'kerb', 'notBack', 'off']) t[k] = (t[k] || 0) + r[k]; t.touch.push(...r.touch); t.clash.push(...r.clash); if (r.worst > t.worst) { t.worst = r.worst; t.where = r.where; } return t; }, { touch: [], clash: [], worst: 0 });
const show = (name, t) => console.log(name, JSON.stringify({ ...t, touch: t.touch.length, clash: t.clash.length }), t.touch.slice(0, 6).map(x => x.join('/')).join('  '), t.clash.slice(0, 5).map(c => JSON.stringify(c)).join('\n  '));
test('driving on the wrong side: some stop, some go round, and nobody else gets hit', () => {
  const sum = []; for (const v of [6, 12, 20, 32]) { const t = total([1, 2].map(i => run(BASE + i * 101 + v, v, 200))); show(v + ' m/s', t); sum.push(t); }
  const t = total(sum); assert.ok(t.met > 40, 'enough encounters'); const share = t.go / t.met; assert.ok(share > .45 && share < .8, 'share ' + share); assert.ok(t.went > t.met * .2, 'some really get round'); assert.ok(t.stop > t.met * .2);
  assert.ok(t.touch.length <= t.went * .12, t.touch.length + ' of ' + t.went + ' touched the player while going round'); assert.ok(t.clash.length <= Math.max(1, t.went * .02), t.clash.length + ' clashes in ' + t.went); assert.equal(t.notBack, 0); assert.equal(t.off, 0);
});
test('a player stopped in the lane is passed, whichever way it faces', () => {
  for (const [name, flip] of [['facing them', 1], ['facing along', -1]]) { const t = total([1, 2].map(i => run(BASE + i * 77 + (flip > 0 ? 0 : 40), 0, 280, flip))); show(name, t); assert.ok(t.met > 8); assert.ok(t.went > t.met * .6, 'got round ' + t.went + '/' + t.met); assert.ok(t.worst < 30, 'longest wait ' + t.worst.toFixed(0) + ' ' + t.where); assert.equal(t.touch.length, 0); assert.ok(t.clash.length <= 1); assert.equal(t.notBack, 0); }
});
