import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, pointOn } from '../src/traffic.js'; import { Services } from '../src/services.js'; import { Wanted } from '../src/wanted.js';
const net = buildNetwork(), rng = seed => { seed = seed * 7654321 % 2147483647 || 1; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const models = [['taxi', 2.1, 3], ['car', 2, 4], ['delivery', 2.47, 1], ['police', 2.32, 1.2], ['truck-flat', 2.06, 0]].map(([role, half, weight]) => ({ role, half, wide: 1.05, mass: 1.3, weight }));
const at = (l, s, v, back = 1) => { const q = pointOn(l, s, {}), n = Math.hypot(q.dx, q.dz) * back; return { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.dx / n, q.dz / n), vx: q.dx / n * v, vz: q.dz / n * v, kind: 'road', airborne: false }; };

test('bill: harder knocks and dearer vehicles cost more, one charge per knock, and being hit is free', () => {
  const w = new Wanted(), a = w.vehicle('cars/sedan', 1, 5), b = w.vehicle('cars/sedan', 2, 20), c = w.vehicle('cars/firetruck', 3, 20); assert.ok(a > 0 && b > a * 5 && c > b * 2); assert.equal(w.debt, a + b + c); assert.equal(w.vehicle('cars/sedan', 2, 20), 0);
  assert.equal(w.vehicle('cars/sedan', 4, 1.5), 0); assert.ok(w.building(10) > 0); assert.equal(w.prop('custom/hydrant'), 900);
  const me = { x: 0, z: 0, vx: 0, vz: 20 }; assert.equal(Wanted.share(me, { x: 0, z: 4, vx: 0, vz: 0 }), 1); assert.equal(Wanted.share({ ...me, vz: 0 }, { x: 0, z: 4, vx: 0, vz: -20 }), 0); assert.ok(Math.abs(Wanted.share(me, { x: 0, z: 4, vx: 0, vz: -20 }) - .5) < .01); assert.equal(Wanted.share(me, { x: 0, z: -4, vx: 0, vz: 30 }), 0);
});
test('scraping a wall: the price climbs all the way along, by distance, and stops when the car does', () => {
  const told = [], w = new Wanted(a => a > 0 && told.push(a)); const run = (v, sec) => { const was = w.debt; let last = was, gap = 0, most = 0; for (let i = 0; i < sec * 120; i++) { w.t += 1 / 120; w.scrape(v / 120); gap += 1 / 120; if (w.debt > last) { last = w.debt; gap = 0; } most = Math.max(most, gap); } return [w.debt - was, most]; };
  const [slow] = run(10, 3), [fast, gap] = run(30, 3); assert.ok(Math.abs(slow - 660) <= 20, slow); assert.ok(Math.abs(fast - 1980) <= 20, fast); assert.ok(gap < .1, 'climbs without pauses');
  const was = w.debt; for (let i = 0; i < 300; i++) w.drag('cars/van', .1); const van = w.debt - was; for (let i = 0; i < 300; i++) w.drag('cars/firetruck', .1); assert.ok(Math.abs(van - 1350) <= 20, van); assert.ok(w.debt - was - van > van * 2, 'dearer vehicles cost more to drag');
  assert.equal(run(0, 3)[0], 0); assert.ok(told.length >= 7, 'the police hear about it'); w.frozen = true; assert.equal(run(20, 1)[0], 0);
});
const scene = (cost, { facing = 1, seed = 3, d = 30 } = {}) => {   // one police car, the player d metres in front of (or behind) it
  const tr = new Traffic(net, models, { count: 0, random: rng(seed) }), sv = new Services(tr, { random: rng(seed + 1), wild: false }), l = tr.spawnable.find(l => !l.piece.layer && l.len > 14); const c = tr.spawn(null, 0, 1e9, null, { type: 3, link: l, s: 8, tries: 1 }); tr.count = 1;
  const p = { ...at(l, 8, 0), x: c.x + Math.sin(c.yaw) * d * facing, z: c.z + Math.cos(c.yaw) * d * facing, vx: Math.sin(c.yaw) * 12, vz: Math.cos(c.yaw) * 12 }; sv.debt = cost; sv.player = p; return { tr, sv, c, p };
};
test('police: a big bill is enough on sight, a small one needs something bad in front of them, and only in front of them', () => {
  const look = (cost, o) => { let n = 0; for (let i = 0; i < 40; i++) { const { sv } = scene(cost, { ...o, seed: 3 + i * 7 }); for (let k = 0; k < 6; k++) sv.chasePlayer(.26); n += !!sv.hunt; } return n; };
  const rate = [0, 5000, 15000, 25000, 40000].map(c => look(c)); console.log('chased on sight out of 40 at $0, 5k, 15k, 25k, 40k:', rate.join(' ')); assert.equal(rate[0], 0); assert.equal(rate[1], 0); assert.ok(rate[2] > 2 && rate[3] > rate[2] && rate[4] === 40); assert.equal(look(50000, { facing: -1 }), 0); assert.equal(look(50000, { d: 90 }), 0);
  const act = (cost, amount, o) => { const { sv } = scene(cost, o); sv.offence(amount); return !!sv.hunt; }; assert.ok(act(150, 150)); assert.ok(!act(80, 80)); assert.ok(act(4000, 80)); assert.ok(!act(4000, 1000, { facing: -1 }));
  const { sv } = scene(50000); sv.sight = () => false; for (let k = 0; k < 6; k++) sv.chasePlayer(.26); assert.ok(!sv.hunt, 'not through a building');
});
test('pursuit: more cars for a bigger bill, being hit by one while stopped means being caught, and it can be shaken off', () => {
  const chase = (cost, v, minutes = 1.2) => { const random = rng(21), tr = new Traffic(net, models, { count: 40, random }), sv = new Services(tr, { random, wild: false }); let l = tr.spawnable.find(l => !l.piece.layer && l.len > 14), s = 2, most = 0, caught = 0, t = 0; const me = at(l, s, v); for (let i = 0; i < 200; i++) tr.spawn(me, 26, 330); sv.onCaught = () => { caught ||= t; }; sv.debt = cost; const p = {};
    for (; t < minutes * 60 && !caught; t += 1 / 30) { s += v / 30; while (s > l.len) { s -= l.len; l = l.next.find(n => n.turn === 'S') || l.next[0]; } Object.assign(p, at(l, s, v)); tr.step(1 / 30, { ...p, y: p.y + 50 }); sv.step(1 / 30, p); for (const c of sv.hunt?.cars || []) { const g = { ...p, w: 0, mass: 1.25, half: 2, wide: .95 }, share = Wanted.share(p, c), hit = Traffic.collide(g, c); if (hit) { tr.crash(c, hit.power); sv.rammed(c, hit.power, share, 1 / 30); } } if (!sv.hunt && t < 3) { sv.offence(5000, { role: 'police' }); } most = Math.max(most, sv.hunt?.cars.length || 0); } return { most, caught: +caught.toFixed(1), log: sv.log }; };
  const small = chase(1000, 14), big = chase(110000, 14), still = chase(5000, 0), quick = chase(5000, 44); console.log(JSON.stringify({ small, big, still, quick })); assert.ok(big.most > small.most && big.most >= 3); assert.ok(still.caught > 0); assert.equal(quick.caught, 0); assert.ok(quick.log.escaped > 0);
});
