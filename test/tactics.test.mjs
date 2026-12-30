import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, pointOn } from '../src/traffic.js'; import { Services } from '../src/services.js';
const net = buildNetwork(), models = [['taxi', 2.1, 2], ['car', 2, 4], ['delivery', 2.47, 1], ['police', 2.32, .8]].map(([role, half, weight]) => ({ role, half, wide: 1.05, mass: 1.3, weight })), rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** The player drives along the lanes at v and is never touched, so a hunt goes on for as long as it can. */
function hunt(cost, seconds, { v = 24, seed = 5, inView = false, each = () => {} } = {}) {
  const random = rng(seed), tr = new Traffic(net, models, { count: 40, random }), sv = new Services(tr, { random, wild: false, visible: () => inView, sight: () => true }), p = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 }, q = {};
  let l = tr.links.find(l => !l.junction && !l.piece.layer && l.len > 14), s = 2; const move = (dt, v) => { s += v * dt; while (s > l.len) { s -= l.len; l = l.next.find(n => n.turn === 'S') || l.next[0]; } pointOn(l, s, q); const n = Math.hypot(q.dx, q.dz) || 1; Object.assign(p, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.dx, q.dz), vx: q.dx / n * v, vz: q.dz / n * v }); };
  const step = v => { move(1 / 30, v); tr.step(1 / 30, { ...p, y: p.y + 50 }); sv.step(1 / 30, p); sv.events.length = tr.events.length = 0; };
  for (let k = 0; k < 90; k++) step(v); sv.debt = cost; sv.offence(5000, { role: 'police' }); for (let k = 0; k < seconds * 30 && sv.hunt; k++) { step(v); if (sv.hunt) each(sv.hunt, p, sv, tr); }
  return { tr, sv, p, step };
}
test('tactics: one car that rams at first, then a nudge from the side, then roles, then roadblocks', () => {
  for (const [cost, tier, most, roles] of [[5000, 0, 1, []], [25000, 1, 2, ['pit']], [60000, 2, 4, ['front', 'left', 'cut']], [150000, 3, 8, ['front', 'left', 'cut']]]) {
    const seen = new Set(); let peak = 0, blocks = 0; for (const seed of [5, 8, 13]) { const { sv } = hunt(cost, 40, { seed, each: h => { h.cars.forEach(c => seen.add(c.tactic)); peak = Math.max(peak, h.cars.length); } }); assert.equal(sv.tier(), tier); blocks += sv.log.roadblock || 0; }
    assert.ok(peak <= most + (tier < 3), `${cost}: ${peak} cars`); for (const r of roles) assert.ok(seen.has(r), `${cost}: ${r}`); if (!tier) assert.deepEqual([...seen].filter(t => t && t !== 'ram'), []); assert.equal(blocks > 0, tier === 3, `${cost}: ${blocks} roadblocks`);
  }
});
test('roadblocks: far enough ahead, never on top of anybody, never where the player can see them being set up', () => {
  let n = 0; for (const seed of [5, 8, 13, 21]) { let last = null; hunt(150000, 40, { seed, each: (h, p, sv, tr) => { if (!h.block || h.block === last) return; last = h.block; n++; for (const c of h.block.cars) { assert.ok(Math.hypot(c.x - p.x, c.z - p.z) > 50, 'room to react'); for (const o of tr.cars) if (o !== c && Math.abs(o.y - c.y) < 3) assert.ok(Math.hypot(o.x - c.x, o.z - c.z) > 4.2, 'on top of ' + o.role); } } }); }
  assert.ok(n > 3, n + ' roadblocks'); assert.equal(hunt(150000, 30, { inView: true }).sv.log.roadblock, undefined);
});
test('the end of a big hunt: everybody back in a lane, and the traffic moves', () => {
  for (const seed of [5, 8, 13]) {
    const { sv, tr, p, step } = hunt(150000, 22, { seed }); const cars = [...(sv.hunt?.cars || [])]; assert.ok(cars.length > 3); sv.release(); sv.calm = 1e9; for (const c of cars) assert.ok(!c.hunting && !c.post && !c.siren);
    for (let k = 0; k < 40 * 30; k++) step(10); assert.equal(tr.cars.filter(c => c.state === 'hound').length, 0); for (const c of cars) if (tr.cars.includes(c)) assert.ok(['drive', 'rejoin', 'uturn'].includes(c.state), c.state); assert.ok(tr.cars.filter(c => c.idle > 30 && !c.parked).length < 4, 'traffic moves');
  }
});
