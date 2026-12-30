import test from 'node:test'; import assert from 'node:assert/strict';
import { World, pack, unpack, whereabouts, F, M } from '../src/shared.js'; import { PLACES } from '../src/places.js'; import { Net } from '../src/net.js'; import { buildNetwork } from '../src/network.js'; import { Traffic } from '../src/traffic.js'; import { Courier } from '../src/courier.js'; import { Wanted } from '../src/wanted.js';
const rng = seed => { seed = seed * 7654321 % 2147483647 || 1; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }, at = i => ({ x: PLACES[i][0] + 30, y: PLACES[i][1], z: PLACES[i][2], job: null });
const gap = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 3, a[2] - b[2]);

test('one purse for everybody: damage adds up, a delivery clears it, and an arrest ends the run for all', () => {
  const w = new World(PLACES, { random: rng(1) }); assert.ok(w.charge(300)); assert.ok(w.charge(500, w.epoch)); assert.equal(w.money, -800); const old = w.epoch; w.settle(); assert.deepEqual([w.money, w.total, w.parcels], [0, 800, 1]); assert.ok(!w.charge(900, old), 'damage from before the delivery is wiped out with the rest'); assert.equal(w.money, 0);
  for (const bad of [NaN, Infinity, -5, 0, '70', null]) assert.ok(!w.charge(bad)); w.charge(1e9); assert.equal(w.money, -50000); w.drive(1000); w.drive(3000); assert.equal(w.time, 2); const run = w.run; assert.deepEqual(w.bust(run), { money: -50000, total: 50800, parcels: 1, time: 2 }); assert.equal(w.bust(run), null, 'two arrests at once end one run'); assert.deepEqual([w.money, w.total, w.parcels, w.time], [0, 0, 0, 0]);
});
test('the clock runs while anybody drives, once and not once for each, and stops when all of them stand still', () => {
  const w = new World(PLACES); for (let t = 0; t <= 10000; t += 100) { w.drive(t); w.drive(t + 30); w.drive(t + 60); } assert.ok(Math.abs(w.time - 10) < .2, 'time ' + w.time); assert.ok(w.rolling(12000)); assert.ok(!w.rolling(16000)); w.drive(90000); assert.ok(w.time < 10.2); w.drive(91000); assert.ok(Math.abs(w.time - 11) < .2);
});
test('parcels: enough for everybody, near everybody, spread out, and nobody can take one twice', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const random = rng(seed), w = new World(PLACES, { random }), n = seed * 4, people = Array.from({ length: n }, () => at(Math.floor(random() * PLACES.length))); w.fill(people); assert.ok(w.offers.size >= Math.min(44, 22 + n * 3), `${w.offers.size} for ${n}`);
    const list = w.list(); for (const [i, a, b] of list) { assert.notEqual(PLACES[a][3], PLACES[b][3], 'goes to another level'); for (const [j, c] of list) assert.ok(i === j || gap(PLACES[a], PLACES[c]) >= 100); } for (const p of people) assert.ok(list.some(o => gap(PLACES[o[1]], [p.x, p.y, p.z]) < 440), 'one within reach');
    const id = list[0][0]; assert.ok(w.take(id)); assert.equal(w.take(id), null); assert.ok(w.fill(people)); assert.ok(!w.offers.has(id)); assert.ok(!w.fill(people), 'nothing to do');
    const copy = new World(PLACES, { saved: JSON.parse(JSON.stringify(w.save())) }); assert.deepEqual(copy.save(), w.save(), 'survives being put away');
  }
});
test('cars arrive as they were sent, to within a few centimetres', () => {
  const random = rng(7), r = m => (random() * 2 - 1) * m, me = { x: 412.37, y: 40.2, z: -388.1, yaw: 9.7, pitch: .2, roll: -.1, vx: -44.2, vz: 12.5, w: 1.4, steer: -.6, slip: 5.5, squeal: .5, flags: M.brake | M.parcel };
  const cars = Array.from({ length: 100 }, (_, i) => ({ id: i * 300, type: i % 14, x: r(700), y: r(50), z: r(700), yaw: r(3.1), pitch: r(.4), vx: r(46), vz: r(46), w: r(4), burn: random(), flags: i % 2 ? F.siren | F.asleep : F.crash })), b = pack(me, cars), q = unpack(b, 1); assert.ok(b.length < 2600); const close = (a, c, e) => assert.ok(Math.abs(a - c) <= e, `${a} ${c}`);
  close(q.p.x, me.x, .02); close(q.p.z, me.z, .02); close(q.p.vx, me.vx, .01); close(Math.cos(q.p.yaw), Math.cos(me.yaw), .001); assert.equal(q.p.flags, me.flags); assert.equal(q.cars.length, 100); q.cars.forEach((c, i) => { close(c.x, cars[i].x, .02); close(c.y, cars[i].y, .01); close(c.vx, cars[i].vx, .26); assert.deepEqual([c.id, c.type, c.flags], [cars[i].id, cars[i].type, cars[i].flags]); });
});
/** A line to a server that only writes down what it is told. */
const line = (hooks = {}) => { let t = 1e12; const said = []; let ws; class Socket { constructor() { ws = this; this.readyState = 1; } send(m) { said.push(typeof m === 'string' ? JSON.parse(m) : m); } close() {} } const kinds = [{ half: 2, wide: 1, mass: 1.3, role: 'car' }, { half: 2.3, wide: 1, mass: 1.4, role: 'police' }], net = new Net('ws://x', kinds, hooks, { Socket, now: () => t }); return { net, said, hear: m => ws.onmessage({ data: m instanceof Uint8Array ? m.buffer : JSON.stringify(m) }), pass: ms => { t += ms; }, drop: () => ws.onclose() }; };
const S = (o = {}) => ({ m: 0, d: 0, p: 0, c: 0, g: 0, e: 1, r: 1, a: 0, ...o }), idle = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, yawRate: 0, steer: 0, slip: 0, squeal: 0, speed: 0 };
test('own damage shows at once and is never counted twice or lost, whatever others do meanwhile', () => {
  const { net, said, hear, pass } = line(); hear({ t: 'hi', id: 1, now: 1e12, s: S({ m: -100, d: 100 }), o: [], tr: null }); net.charge(50); assert.equal(net.counters.money, -150); pass(300); net.report(idle, [], []); const d = said.find(m => m.t === 'd'); assert.equal(d.a, 50); net.charge(20); assert.equal(net.counters.money, -170);
  hear({ t: 's', now: 1e12, ...S({ m: -600, d: 600, a: 0 }) }); assert.equal(net.counters.money, -670, 'somebody else broke something'); hear({ t: 's', now: 1e12, ...S({ m: -650, d: 650, a: d.q }) }); assert.equal(net.counters.money, -670); assert.equal(net.counters.total, 670);
  net.drop(); assert.deepEqual([net.counters.money, net.counters.parcels], [0, 1], 'clear at once'); hear({ t: 's', now: 1e12, ...S({ m: -670, d: 670, a: 9 }) }); assert.equal(net.counters.money, 0, 'late news from before'); hear({ t: 's', now: 1e12, ...S({ m: 0, d: 670, p: 1, e: 2, a: 9 }) }); net.charge(30); assert.deepEqual([net.counters.money, net.counters.total, net.counters.parcels], [-30, 700, 1]);
  hear({ t: 's', now: 1e12, ...S({ e: 3, r: 2, a: 9 }) }); assert.equal(net.counters.money, 0, 'an arrest elsewhere wipes it');
});
test('others drive smoothly here, vanish when they leave, and a car that is hit changes hands', () => {
  const { net, said, hear, drop } = line(); hear({ t: 'hi', id: 1, now: 1e12, s: S(), o: [], tr: null }); let x = 0; const send = () => { const b = pack({ ...idle, w: 0, x, z: 5, yaw: Math.PI / 2, vx: 20, vz: 0, flags: 8 }, [{ id: 7, type: 1, flags: F.siren | F.hunting, x: x - 10, y: 0, z: 5, yaw: Math.PI / 2, pitch: 0, vx: 20, vz: 0, w: 0 }]), out = new Uint8Array(b.length + 3); out[0] = 1; out[1] = 2; out[2] = b.length - 1 >> 8; out[3] = b.length - 1 & 255; out.set(b.subarray(1), 4); hear(out); };
  let last = null, worst = 0; for (let i = 0; i < 180; i++) { if (i % 6 === 0) send(); net.step(1 / 60); x += 20 / 60; const o = net.players.get(2); if (last !== null) worst = Math.max(worst, Math.abs(o.x - last - 20 / 60)); last = o.x; assert.ok(Math.abs(o.x - x) < 1, `behind by ${x - o.x}`); } assert.ok(worst < .05, 'jumps ' + worst);
  const [g] = net.guests.values(); assert.ok(g.hunting && g.siren && g.role === 'police'); net.claim(g); assert.equal(net.guests.size, 0); assert.deepEqual(said.at(-1), { t: 'x', to: 2, k: 'mine', i: 7 }); send(); assert.equal(net.guests.size, 0, 'not back at once'); hear({ t: 'out', id: 2 }); assert.equal(net.players.size, 0); send(); assert.equal(net.players.size, 1); drop(); assert.equal(net.players.size, 0); assert.equal(net.clock, null); net.leave();
});
test('talks often in company and hardly at all alone', () => {
  const { net, said, hear, pass } = line(); hear({ t: 'hi', id: 1, now: 1e12, s: S(), o: [], tr: null }); const count = (me, sec) => { said.length = 0; for (let i = 0; i < sec * 60; i++) { pass(1000 / 60); net.report(me, [], []); } return said.length; }; const driving = { ...idle, speed: 20 }; assert.ok(count(idle, 60) <= 13); assert.ok(count(driving, 60) <= 76); net.players.set(2, { id: 2, x: 30, y: 0, z: 0 }); assert.ok(count(driving, 10) >= 85); assert.equal(net.hidden = true, true); assert.equal(count(driving, 5), 0);
});
test('the police go by what a player has broken alone: shared debt, and what others do, make no difference', () => {
  const w = new Wanted(); w.prop('custom/hydrant'); assert.deepEqual([w.own, w.debt], [900, 900]); w.follow({ money: -90000, total: 95000, parcels: 2, time: 60 }); assert.deepEqual([w.own, w.debt], [900, 90000], 'somebody else has been busy'); w.follow({ money: 0, total: 95000, parcels: 3, time: 61 }); assert.equal(w.own, 900, "somebody else's delivery"); w.settle(); assert.equal(w.own, 0, 'their own'); w.prop('custom/bin'); assert.equal(w.own, 90); w.clear(); assert.equal(w.own, 0);
});
test('traffic makes way for cars run by other games, and does not pile up where players meet', () => {
  const net = buildNetwork(), models = [{ role: 'car', half: 2, wide: 1.05, mass: 1.3, weight: 1 }], tr = new Traffic(net, models, { count: 1, random: rng(3) }), l = tr.links.find(l => l.len > 14 && !l.junction && l.next[0].len > 14 && !l.next[0].junction), c = tr.spawn(null, 0, 1e9, null, { link: l, s: 3, tries: 1 }), p = l.next[0].pts[1];
  tr.others = [{ x: p[0], y: l.y1, z: p[1], yaw: c.yaw, vx: 0, vz: 0, half: 2, wide: .95, player: true }]; c.route = [l.next[0]]; let near = 1e9; for (let i = 0; i < 60 * 6; i++) { tr.step(1 / 60, null, () => false); near = Math.min(near, Math.hypot(c.x - p[0], c.z - p[1])); } assert.ok(near > 2.9, 'stops behind another player: ' + near);
  const busy = new Traffic(net, models, { count: 40, random: rng(4) }), me = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 }; for (let i = 0; i < 300; i++) busy.step(1 / 30, me, () => false); assert.ok(busy.cars.length >= 38); busy.guests = busy.cars.slice(0, 40).map((q, i) => ({ ...q, x: 60 + i, y: 300, z: 60, guest: true })); for (let i = 0; i < 900; i++) busy.step(1 / 30, me, () => false); assert.ok(busy.cars.length < 20, 'thinned out: ' + busy.cars.length);
});
test('the list of places the server works from is the city as it is', () => {
  const co = new Courier(new Traffic(buildNetwork(), [{ half: 2, wide: 1 }], { count: 0 })), all = new Set(co.table().map(p => p.join())); const known = PLACES.filter(p => all.has(p.join())).length; assert.equal(known, PLACES.length); assert.ok(known < all.size, 'spots under bridges belong out of the list: make it in the browser');
});
test('the server reads a player to be where they are, so that a parcel can be picked up and set down anywhere', () => {
  for (const [x, y, z] of PLACES) { const p = whereabouts(pack({ ...idle, w: 0, flags: 0, x, y, z }, [])); assert.ok(Math.hypot(p.x - x, p.y - y, p.z - z) < .05, `${x},${z} read as ${p.x},${p.z}`); }
});
test('the game numbers the places exactly as the server does', () => {
  const co = new Courier(new Traffic(buildNetwork(), [{ half: 2, wide: 1 }], { count: 0 }), { list: PLACES }); assert.deepEqual(co.table(), PLACES);
});
