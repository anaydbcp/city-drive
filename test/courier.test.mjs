import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, pointOn } from '../src/traffic.js'; import { Services } from '../src/services.js'; import { Wanted } from '../src/wanted.js'; import { Courier } from '../src/courier.js'; import { clock } from '../src/stats.js';
const net = buildNetwork(), rng = seed => { seed = seed * 7654321 % 2147483647 || 1; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const models = [['car', 2, 4], ['police', 2.32, 1.2], ['truck-flat', 2.06, 0]].map(([role, half, weight]) => ({ role, half, wide: 1.05, mass: 1.3, weight }));
const setup = (seed = 1) => { const tr = new Traffic(net, models, { count: 0, random: rng(seed) }), co = new Courier(tr, { random: rng(seed + 50) }), l = tr.links.find(l => l.len > 14 && !l.junction), p = pointOn(l, 4, {}); return { tr, co, me: { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.dx, p.dz), vx: 0, vz: 0, airborne: false } }; };
const metres = (far, site) => Math.min(...site.lanes.map(l => (far.get(l) ?? 1e9) + site.s)), same = (a, b, why) => assert.ok(a === b, why || 'the same one');   // comparing whole road networks in a message takes for ever
const goto = (me, s, { side = 0, turn = 0, v = 0 } = {}) => { const yaw = s.yaw + turn; Object.assign(me, { x: s.x - s.uz * side, y: s.y, z: s.z + s.ux * side, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v }); };

test('money: damage makes it negative, and a delivery puts it back to exactly zero', () => {
  const told = [], w = new Wanted(a => told.push([a, w.debt])); assert.equal(w.debt, 0); for (const n of [1, 12]) { let cost = 0; for (let i = 0; i < n; i++) cost += w.vehicle('cars/sedan', i + n * 100, 20); assert.equal(w.money, -cost); assert.equal(w.debt, cost); w.settle(); assert.equal(w.money, 0); assert.equal(w.debt, 0); assert.deepEqual(told.at(-1), [0, 0]); }
  w.settle(); assert.equal(w.money, 0, 'nothing owed'); w.prop('custom/bin'); assert.equal(w.debt, 90); w.frozen = true; w.settle(); assert.equal(w.debt, 90, 'not under arrest');
});
test('every offer can be driven, and is far enough to be a trip', () => {
  for (let seed = 1; seed <= 12; seed++) { const { tr, co, me } = setup(seed); co.step(.02, me); assert.ok(co.offers.length >= 20, 'parcels all over the city'); const at = tr.laneAt(me.x, me.y, me.z, 60, me.yaw), far = co.spread([[at.link, at.s]]), near = Math.min(...co.offers.map(o => metres(far, o.from))); assert.ok(near < 900, 'one parcel close by: ' + near); for (const a of co.offers) for (const b of co.offers) assert.ok(a === b || Math.hypot(a.from.x - b.from.x, a.from.z - b.from.z) + Math.abs(a.from.y - b.from.y) * 3 >= 99, 'spread out');
    for (const o of co.offers) { const trip = metres(co.spread(o.from.lanes.map(l => [l, o.from.s])), o.to); assert.ok(trip > 150 && trip < 6000, 'metres ' + trip); assert.ok(metres(far, o.from) < 1e8, 'can be reached'); } }
});
test('all six levels get their share, and a parcel always goes to another level', () => {
  const { co, me } = setup(4), from = [0, 0, 0, 0, 0, 0], to = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 90; i++) { co.step(.3, me); assert.ok(new Set(co.offers.map(o => o.from.level)).size >= 5, 'nearly every level on offer'); const o = co.offers[i % 7]; from[o.from.level]++; to[o.to.level]++; assert.notEqual(o.from.level, o.to.level); goto(me, o.from); co.step(.02, me); same(co.job, o); goto(me, o.to); co.step(.02, me); }
  assert.ok(Math.min(...from) >= 6 && Math.min(...to) >= 6, `from ${from} to ${to}`);
});
test('driving through the circle is enough: any way round, any speed, anywhere in it', () => {
  const { co, me } = setup(3), got = []; co.onPick = o => got.push(['pick', o]); co.onDrop = o => got.push(['drop', o]); co.step(.3, me); let n = 0;
  const through = (s, turn, side, v) => { goto(me, s, { turn, v }); me.x += -Math.cos(me.yaw) * side - Math.sin(me.yaw) * 40; me.z += Math.sin(me.yaw) * side - Math.cos(me.yaw) * 40; for (let i = 0; i < 80 / v * 60; i++) { me.x += me.vx / 60; me.z += me.vz / 60; co.step(1 / 60, me); } };
  for (const turn of [0, .8, Math.PI / 2, 2.4, Math.PI, -Math.PI / 2]) for (const side of [-6, 0, 6]) for (const v of [2, 20, 46]) { const o = co.offers[n++ % 5]; got.length = 0; through(o.from, turn, side, v); assert.ok(got.length === 1 && got[0][0] === 'pick' && got[0][1] === o); through(o.to, -turn, -side, v); assert.ok(got[1]?.[0] === 'drop' && got[1][1] === o); same(co.job, null); }
  const o = co.offers[1]; got.length = 0; goto(me, o.from, { side: 10 }); co.step(1 / 60, me); assert.equal(got.length, 0, 'outside'); goto(me, o.from); me.y += 8; co.step(1 / 60, me); assert.equal(got.length, 0, 'on another level');
  goto(me, o.from); co.step(1 / 60, me); assert.ok(co.job); co.reset(); same(co.job, null); co.step(1, me); assert.ok(co.offers.length >= 20);
});
test('out of debt the police let go, and in debt they are back', () => {
  const tr = new Traffic(net, models, { count: 40, random: rng(9) }), sv = new Services(tr, { random: rng(9), wild: false }), l = tr.links.find(l => l.len > 14 && !l.junction), p = pointOn(l, 4, {}), me = { x: p.x, y: p.y, z: p.z, yaw: 0, vx: 12, vz: 0 }, step = n => { for (let i = 0; i < n; i++) { tr.step(1 / 30, me, () => false); sv.step(1 / 30, me); } };
  step(60); sv.offence(5000, { role: 'police' }); assert.equal(sv.hunt, null, 'nothing owed'); sv.debt = 9000; sv.offence(5000, { role: 'police' }); assert.ok(sv.hunt); step(5); assert.ok(sv.hunt); sv.debt = 0; step(2); assert.equal(sv.hunt, null); assert.ok(!tr.cars.some(c => c.hunting));
});
test('ramming police cars puts them out of action, being rammed by them does not, and a replacement takes its time', () => {
  const tr = new Traffic(net, models, { count: 40, random: rng(9) }), sv = new Services(tr, { random: rng(9), wild: false }), l = tr.links.find(l => l.len > 14 && !l.junction), p = pointOn(l, 4, {}), me = { x: p.x, y: p.y, z: p.z, yaw: 0, vx: 20, vz: 0 }, step = n => { for (let i = 0; i < n; i++) { tr.step(1 / 30, me, () => false); sv.step(1 / 30, me); } };
  step(60); sv.debt = 9000; sv.offence(5000, { role: 'police' }); let c = sv.hunt.cars[0]; for (let i = 0; i < 2; i++) { sv.rammed(c, 12, .1, .01); step(20); } assert.ok(sv.hunt?.cars.includes(c), 'its own doing'); for (let i = 0; i < 2; i++) { sv.rammed(c, 12, 1, .01); step(15); }
  assert.ok(c.beaten && c.wreck && !c.hunting && c.state === 'crash'); assert.equal(sv.hunt, null, 'the only one'); assert.ok(sv.calm > 9); step(90); assert.equal(c.state, 'crash'); tr.crash(c, 9); step(5); assert.equal(c.state, 'crash', 'stays down when bumped'); assert.ok(!c.siren);
  sv.calm = 0; sv.debt = 60000; sv.offence(5000, { role: 'police' }); step(30 * 16); const h = sv.hunt; if (h && h.cars.length > 1) { const n = h.cars.length; c = h.cars[0]; sv.rammed(c, 30, 1, .01); assert.ok(c.beaten); assert.equal(sv.hunt.cars.length, n - 1); assert.ok(h.more >= h.t + 11); }
});
test('the trail leads along the lanes to the nearest parcel, then to where it is going', () => {
  for (let seed = 1; seed <= 8; seed++) { const { tr, co, me } = setup(seed); co.step(.2, me); for (let round = 0; round < 6; round++) {
    const check = () => { const T = co.trail; assert.ok(T, 'a trail'); assert.ok(co.sites().includes(T.site)); same(T.site, co.target); const end = T.pts.at(-1); assert.ok(Math.hypot(end.x - T.site.x, end.z - T.site.z) < 5 && Math.abs(end.y - T.site.y) < 1.5, 'ends in the circle'); assert.ok(Math.hypot(T.pts[0].x - me.x, T.pts[0].z - me.z) < 22, 'starts at the car');
      for (let i = 1; i < T.pts.length; i++) { const a = T.pts[i - 1], b = T.pts[i]; assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 6 && Math.abs(a.y - b.y) < 1.6, 'no gaps'); assert.equal(a.left - b.left, 4); } };
    check(); let aim = null; for (let i = 0, n = 0; n < 900 && !co.job; i++, n++) { const p = co.trail.pts[Math.min(i, co.trail.pts.length - 1)]; Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.ux, p.uz), vx: p.ux * 20, vz: p.uz * 20 }); aim = co.target; co.step(.2, me); if (co.trail?.site !== aim && !co.job) i = -1; } const o = co.job; assert.ok(o, 'following it gets there'); same(o.from, aim);
    co.step(.2, me); check(); same(co.target, o.to); const done = co.done; for (let i = 0; i < 900 && co.done === done; i++) { const T = co.trail, p = T.pts[Math.min(T.pts.length - 1, T.at + 1)]; Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.ux, p.uz), vx: p.ux * 20, vz: p.uz * 20 }); co.step(.2, me); } assert.equal(co.done, done + 1); co.step(.2, me); } }
});
test('the run: timed from setting off, damage adds up across deliveries, and all of it ends with an arrest', () => {
  const w = new Wanted(); w.tick(5, false); assert.equal(w.time, 0); w.tick(1, true); w.tick(2, false); assert.equal(w.time, 3); w.prop('custom/bin'); w.settle(); w.prop('custom/bin'); assert.deepEqual([w.parcels, w.total, w.debt], [1, 180, 90]);
  w.frozen = true; w.tick(9, true); assert.equal(w.time, 3); w.frozen = false; w.tick(1, true); for (let i = 0; i < 60; i++) w.tick(1, false); assert.ok(w.time < 10, 'parking does not keep the run going'); w.clear(); assert.deepEqual([w.time, w.parcels, w.total, w.money], [0, 0, 0, 0]); w.tick(1, false); assert.equal(w.time, 0);
  assert.deepEqual([0, 59.9, 61, 754, 3723].map(clock), ['0:00', '0:59', '1:01', '12:34', '1:02:03']);
});
test('deep in debt: cars wait ahead on the player\'s own road, the route leads to the drop-off, and a lost chase starts again', () => {
  const tr = new Traffic(net, models, { count: 30, random: rng(5) }), sv = new Services(tr, { random: rng(6), wild: false }), co = new Courier(tr, { random: rng(8) }), l = tr.links.find(l => l.len > 14 && !l.junction), p = pointOn(l, 4, {}), n = Math.hypot(p.dx, p.dz), me = { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.dx, p.dz), vx: p.dx / n * 30, vz: p.dz / n * 30 };
  sv.player = me; assert.deepEqual([0, 13e3, 41e3, 101e3, 201e3].map(d => (sv.debt = d, sv.tier())), [0, 1, 2, 3, 4]); co.step(.2, me); const to = co.offers[2].to, at = { link: l, s: 4 }; co.toGo(at, to); sv.goal = to; const way = sv.predict(at, 5000); assert.ok(way.some(r => to.lanes.includes(r.link)), 'finds the drop-off'); sv.debt = 20e3; assert.ok(!sv.predict(at, 300).some(r => !r.link), 'and at small debts only guesses');
  sv.debt = 250e3; const step = k => { for (let i = 0; i < k; i++) { tr.step(1 / 30, me, () => false); sv.step(1 / 30, me); } }; step(30 * 14); assert.ok(sv.hunt, 'nobody had to see anything'); for (let i = 0; i < 40 && !sv.log['waiting ahead']; i++) step(30); assert.ok(sv.log['waiting ahead'] > 0); sv.release(); assert.equal(sv.hunt, null); step(30 * 18); assert.ok(sv.hunt, 'and they start again');
});
