import test from 'node:test'; import assert from 'node:assert/strict';
import { Upgrades, KEYS, UPGRADES, IDS, N } from '../src/upgrades.js'; import { Powers } from '../src/powers.js'; import { CarPhysics, TOP_SPEED } from '../src/car.js'; import { vehicle } from '../src/traffic.js';
const rng = seed => { seed = seed * 7654321 % 2147483647 || 1; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
/** Deliver until this one is on a card, and take it. */
const get = (up, ...ids) => { for (const id of ids) for (let n = 0; ; n++) { assert.ok(n < 500, 'never offered: ' + id); up.pending = 1; up.next(); const i = up.offer.indexOf(id); if (i >= 0) { up.choose(i); break; } up.offer = null; } up.pending = 0; up.offer = null; return up; };

/** Play a run until nothing is offered any more. */
const play = (seed, choose, each) => { const up = new Upgrades(rng(seed)); let picks = 0; for (; ;) { up.deliver(); if (!up.offer) return { up, picks }; each?.(up); assert.ok(up.choose(choose(up))); assert.ok(++picks < 90); } };
/** Everything still possible has been taken: the four keys, and whatever does not hang on a key that was not. */
const spent = up => { assert.equal(up.keys.length, KEYS); for (const id of IDS) { const u = UPGRADES[id], shut = u.key && !up.keys.includes(id) || u.needs && !up.has(u.needs); assert.equal(up.has(id), shut ? 0 : u.most, id); } };
test('three different cards, never one that is full or not yet allowed, and never a fifth key', () => {
  const kinds = new Set(); for (let seed = 1; seed < 80; seed++) {
    const { up, picks } = play(seed, up => Math.floor(up.random() * up.offer.length), up => {
      const l = up.offer; assert.ok(l.length <= 3 && new Set(l).size === l.length); assert.equal(l.length, Math.min(3, up.open().length));
      for (const id of l) { const u = UPGRADES[id]; assert.ok(up.has(id) < u.most, id + ' is full'); if (u.needs) assert.ok(up.has(u.needs), `${id} without ${u.needs}`); if (u.key && !up.has(id)) assert.ok(up.keys.length < KEYS, 'a fifth key: ' + id); }
    }); spent(up); kinds.add([...up.keys].sort().join()); assert.equal(picks, IDS.reduce((n, id) => n + up.has(id), 0)); assert.equal(up.pending, 0, 'nothing left to pick, nothing owed');
  } assert.ok(kinds.size > 3, 'different builds');
});
test('number keys go in the order the upgrades came in, whatever that is', () => {
  for (const order of [['nitro', 'springs', 'glider', 'oil'], ['emp', 'oil', 'springs', 'nitro'], ['springs', 'glider', 'emp', 'nitro']]) { const up = new Upgrades(rng(3)); get(up, 'engine'); order.forEach((id, i) => { get(up, id); if (i % 2) get(up, id, 'bull'); assert.equal(up.on(i + 1), id); }); assert.deepEqual(up.keys, order); assert.equal(up.on(5), null); assert.ok(up.open().every(id => !UPGRADES[id].key || up.has(id))); assert.ok(up.open().some(id => UPGRADES[id].key), 'the four can still grow'); }
});
test('Express: in time two picks, too late one', () => {
  const up = get(new Upgrades(rng(8)), 'express'); up.start(1000); assert.ok(Math.abs(up.clock.left - 60) < 1e-9); for (let i = 0; i < 59; i++) up.step(1); assert.ok(up.deliver()); assert.equal(up.pending, 2); up.choose(0); assert.ok(up.offer, 'the second pick'); up.choose(0); assert.equal(up.offer, null);
  up.start(1000); for (let i = 0; i < 61; i++) up.step(1); assert.ok(!up.deliver()); assert.equal(up.pending, 1); up.choose(0); assert.equal(up.offer, null); const none = new Upgrades(rng(8)); none.start(1000); assert.equal(none.clock, null); assert.ok(!none.deliver());
});
test('an arrest takes everything', () => { const { up, p, car } = rig(); get(up, 'springs', 'nitro', 'ball', 'engine', 'bull', 'express'); up.start(400); up.pending = 1; up.next(); run(p, car, .1); assert.ok(car.top > TOP_SPEED); p.clear(); assert.ok(!up.any && !up.offer && !up.clock && !up.keys.length && !up.pending); assert.equal(car.top, TOP_SPEED); assert.equal(car.heft, 1.25); assert.equal(p.ball.level, 0); });
test('nitro empties, and sliding, flying and near misses fill it', () => {
  const up = get(new Upgrades(rng(2)), 'nitro'); up.light(); let t = 0; while (up.fire) { up.step(.01); t += .01; } assert.ok(Math.abs(t - N.tank[1]) < .05, t + ' s'); assert.ok(!up.light(), 'empty'); up.douse(); up.step(1, true); assert.ok(up.charge.nitro > .3); up.step(1, false, true); assert.ok(up.charge.nitro > .6); up.step(5); assert.ok(up.charge.nitro < .7, 'nothing else does');
  up.light(); up.douse(); up.step(.1); assert.ok(up.fire, 'a tap lasts a moment'); for (let i = 0; i < 50; i++) up.step(.01); assert.ok(!up.fire);
});
test('levels travel as a short word and nothing else gets in', () => { const up = get(new Upgrades(rng(4)), 'nitro', 'nitro', 'ball'); assert.deepEqual(Upgrades.read(up.code), up.levels); for (const bad of [null, 7, '', '4'.repeat(12), 'x'.repeat(12), '1'.repeat(99), '-1']) assert.equal(Upgrades.read(bad), null); });

// ---- on the road
function rig({ old = false, roof = null, cars = [], ground = () => ({ y: 0, kind: 'road' }) } = {}) {
  const car = new CarPhysics(ground, { hit: () => null }, 0, 0, 0); car.setMode(old); const up = new Upgrades(rng(1)), blamed = [], tr = { cars, parked: [], guests: [], launched: [], crash(c) { if (c.hunting) this.unleash(c); else c.state = 'crash'; }, unleash(c) { c.state = 'hound'; }, launch(c, vy) { this.launched.push(c); c.up = vy; return true; } };
  return { car, up, tr, blamed, p: new Powers(up, car, tr, {}, { ground, solid: { hit: () => null }, roof, random: rng(9), hooks: { blame: (c, n) => blamed.push([c, n]) } }) };
}
const run = (p, car, t, gas = 0, turn = 0, each) => { for (let i = 0; i < Math.round(t * 120); i++) { car.step(1 / 120, gas, turn); p.step(1 / 120); each?.(); } }, body = o => vehicle({ mass: 1.3, half: 2, wide: 1, ...o });
test('a bigger engine is faster in both ways of driving, and nitro faster still', () => {
  for (const old of [false, true]) { let last = 0; for (const n of [0, 1, 2, 3]) { const { car, up, p } = rig({ old }); if (n) get(up, ...Array(n).fill('engine')); run(p, car, 20, 1); assert.ok(car.speed > last + 2.5, `${old} ${n}: ${car.speed}`); assert.ok(car.speed < TOP_SPEED + N.top[n] + 1.5); last = car.speed; if (n === 3) { get(up, 'nitro', 'nitro', 'nitro'); p.press(1); let most = 0; run(p, car, 3.4, 1, 0, () => most = Math.max(most, car.speed)); assert.ok(most > last + 8 && most < 78.1, 'nitro ' + most); run(p, car, 12, 1); assert.ok(car.speed < last + 2.5, `${old} settles again: ${car.speed}`); } } }
});
test('springs clear a car, not a bridge overhead, and need a moment before the next hop', () => {
  for (const old of [false, true]) { let was = 0; for (const n of [1, 2, 3]) { const { car, up, p } = rig({ old }); get(up, ...Array(n).fill('springs')); let top = 0; run(p, car, 1, 1); p.press(1); assert.ok(car.airborne); run(p, car, 2, 1, 0, () => top = Math.max(top, car.y)); assert.ok(top > was + 1.5 && top > 4, `${n}: ${top}`); was = top; assert.ok(!car.airborne); }
    const { car, up, p } = rig({ old, roof: () => 4, ground: (x, z, m) => ({ y: m >= 4.5 ? 4.5 : 0, kind: 'road' }) }); get(up, 'springs', 'springs', 'springs'); p.press(1); let top = 0; run(p, car, 2, 0, 0, () => top = Math.max(top, car.y)); assert.ok(top < 2.6 && car.y < .1, 'stays under it: ' + top); }
  const { car, up, p } = rig(); get(up, 'springs'); p.press(1); run(p, car, 1.4); assert.ok(!car.airborne); p.press(1); assert.ok(!car.airborne, 'not yet'); run(p, car, 2); p.press(1); assert.ok(car.airborne);
});
test('wings: only in the air, slower down, and the car goes where it points', () => {
  for (const old of [false, true]) { const fly = wings => { const { car, up, p } = rig({ old, ground: (x, z, m) => ({ y: m > 39 && z < 10 ? 40 : 0, kind: 'road' }) }); get(up, 'springs', 'glider'); p.press(2); assert.ok(!car.wings, 'not on the ground'); car.y = 40; car.vz = 35; p.press(1); run(p, car, .5); if (wings) p.press(2); let t = 0, x = 0; while (car.airborne && t < 30) { run(p, car, .1, 0, wings ? 1 : 0); t += .1; x = Math.max(x, Math.abs(car.x)); } assert.ok(!car.wings, 'folded away again'); return { t, x }; }, a = fly(false), b = fly(true); assert.ok(b.t > a.t * 2, `${old}: ${a.t} ${b.t}`); assert.ok(b.x > 20); }
  for (const old of [false, true]) { const fly = stick => { const { car, up, p } = rig({ old }); get(up, 'springs', 'glider'); car.y = 40; car.vz = 40; car.airborne = true; p.press(2); run(p, car, 1, stick); return car; }, level = fly(0), up = fly(-1), down = fly(1); assert.ok(up.y > 44 && down.y < level.y - 4, 'back climbs, forward dives'); assert.ok(level.speed > 45, 'and it is quicker than falling'); }
});
test('nitro in the air moves the car, even out of a standing jump', () => {
  for (const old of [false, true]) { const { car, up, p } = rig({ old }); get(up, 'springs', 'nitro'); p.press(1); p.press(2); run(p, car, .5); assert.ok(car.speed > 14, `${old}: ${car.speed}`); }
});
test('a long slide pays off when it ends, a short one does not', () => {
  for (const [t, more] of [[.3, 0], [2, 4]]) { const { car, up, p } = rig(); get(up, 'drift'); car.vz = 30; p.slid = t; run(p, car, .13, 0); const v = car.speed; run(p, car, .4, 0); assert.ok(more ? car.speed > v + more * .5 : car.speed < v, `${t}: ${v} ${car.speed}`); }
});
test('bull bar: they fly further and the player loses less', () => {
  let slow = 0, far = 0; for (const n of [0, 1, 3]) { const c = body({ z: 3.6 }), { car, up, p } = rig({ cars: [c] }); if (n) get(up, ...Array(n).fill('bull')); run(p, car, .01); car.vz = 25; car.z = .5; const hit = car.meet(c, Collide); assert.ok(hit); p.ram(c, hit); assert.ok(car.vz > slow && c.vz > far, `${n}: ${car.vz} ${c.vz}`); slow = car.vz; far = c.vz; }
});
test('shockwave: only after a hard landing, only close by, always outwards', () => {
  const cars = [body({ id: 1, x: 5 }), body({ id: 2, x: -8 }), body({ id: 3, x: 40 }), body({ id: 4, x: 4, y: 8 })], { car, up, p, blamed } = rig({ cars }); get(up, 'springs', 'shock'); car.touch = 5; p.step(1 / 120); assert.equal(blamed.length, 0); p.press(1); run(p, car, 2); assert.equal(blamed.length, 2); assert.ok(cars[0].vx > 3 && cars[1].vx < -1 && !cars[2].vx && !cars[3].vx);
});
test('pinball: a chain of launches that ends', () => {
  const { up, p, tr } = rig(); get(up, 'pinball', 'pinball'); let c = body({ id: 0 }); const seen = []; for (let i = 1; i < 9; i++) { const o = body({ id: i, z: i * 3 }); seen.push(p.bounce(c, o, { power: 8, x: 0, y: 0, z: 0 })); c = o; } assert.deepEqual(seen, [1, 2, 3, 4, 0, 1, 2, 3]); assert.ok(tr.launched.length); assert.equal(p.bounce(body({}), body({}), { power: 1 }), 0, 'a nudge starts nothing');
});
test('wrecking ball: stays on its chain, swings wide in a turn, and hits what it meets', () => {
  const { car, up, p } = rig(); get(up, 'ball'); car.vz = 25; let far = 0, wide = 0; run(p, car, 1.2, 1); run(p, car, 2, 1, 1, () => { const b = p.ball, d = Math.hypot(b.x - b.hx, b.y - b.hy, b.z - b.hz); far = Math.max(far, d); wide = Math.max(wide, Math.abs((b.x - car.x) * Math.cos(car.yaw) - (b.z - car.z) * Math.sin(car.yaw))); assert.ok(b.y > .4); }); assert.ok(far < 4.7, 'chain ' + far); assert.ok(wide > 1.2, 'swing ' + wide);
  const c = body({ x: 0, z: -4.5 }), r = rig({ cars: [c] }); get(r.up, 'ball'); run(r.p, r.car, .02); r.p.ball.x = 4; r.p.ball.z = -4.5; r.p.ball.vx = -20; run(r.p, r.car, .2); assert.equal(r.blamed.length, 1); assert.ok(c.vx < -5 && c.state === 'crash');
});
test('oil and the horn stop the police, and the horn waits for a delivery', () => {
  const cop = body({ id: 1, z: -3.1, v: 20, vz: 20, role: 'police', hunting: true }), far = body({ id: 2, z: 300, role: 'police', hunting: true }), van = body({ id: 3, x: 6, role: 'van' }), { car, up, p } = rig({ cars: [cop, far, van] }); get(up, 'oil', 'emp'); p.press(1); assert.ok(p.puddles.some(q => q.left > 0)); p.slow(1 / 60); assert.ok(cop.stun > 2 && Math.abs(cop.w) > 4 && cop.state === 'hound'); p.press(1); assert.equal(p.puddles.filter(q => q.left > 0).length, 1, 'one at a time'); run(p, car, N.oil + .1); p.press(1); assert.equal(p.puddles.filter(q => q.left > 0).length, 2);
  p.press(2); assert.equal(cop.stun, N.stall[1]); assert.ok(!far.stun && !van.stun && !van.stall); cop.stun = 0; p.press(2); assert.equal(cop.stun, 0, 'spent'); up.deliver(); p.press(2); assert.ok(cop.stun > 0);
});
test('an arrest is driven out in an ordinary car, and a race starts with nothing in use', () => { const { car, up, p } = rig(); get(up, 'engine', 'nitro', 'bull', 'ball', 'springs'); run(p, car, .1); assert.ok(p.ball.level); p.step(1 / 120, true); assert.equal(car.top, TOP_SPEED); assert.equal(car.thrust, 0); assert.equal(p.ball.level, 0); assert.equal(p.press(1), null); assert.equal(p.press(2), null); assert.ok(!car.airborne); p.step(1 / 120); assert.ok(car.top > TOP_SPEED && p.ball.level, 'and back'); });
import { Traffic } from '../src/traffic.js'; const Collide = Traffic.collide;
test('a run played until nothing is left: three cards, two, one, then none, and an arrest starts it all again', () => {
  const first = want => up => Math.max(0, up.offer.findIndex(id => want.includes(id))), pick = rng(77); for (const [seed, how] of [[1, () => 0], [2, up => up.offer.length - 1], [3, first(['oil', 'emp'])], [4, first(['springs', 'glider', 'shock'])], [5, first(['engine', 'bull'])], [6, up => Math.floor(pick() * up.offer.length)]]) {
    const seen = []; const { up } = play(seed, how, up => seen.push(up.offer.length)); spent(up); assert.deepEqual([...new Set(seen)], [3, 2, 1]); assert.deepEqual(seen, [...seen].sort((a, b) => b - a), 'never more cards again');
    up.deliver(); assert.ok(!up.offer && !up.pending); up.clear(); assert.deepEqual(up.keys, []); up.deliver(); assert.equal(up.offer.length, 3);
  }
});
test('Express earns two but only one is left: one', () => {
  const up = new Upgrades(rng(3)); for (const id of IDS) up.levels[id] = UPGRADES[id].most; up.levels.engine = 2; up.start(100); assert.ok(up.deliver()); assert.deepEqual(up.offer, ['engine']); assert.equal(up.choose(1), null); assert.equal(up.choose(0), 'engine'); assert.ok(!up.offer && !up.pending);
});

// ---- the second lot
const street = (p, car, cars, t, gas = 1, turn = 0) => { let odd = 0; for (let i = 0; i < Math.round(t * 120); i++) { p.foot = gas > 0; car.step(1 / 120, gas, turn); p.step(1 / 120); if (odd ^= 1) { p.slow(1 / 60); for (const c of cars) { c.x += c.vx / 60; c.z += c.vz / 60; c.v = Math.hypot(c.vx, c.vz); } } } }, far = c => Math.hypot(c.x, c.z);
test('Afterburner: only at speed, and longer every time', () => {
  let was = 0; for (const n of [0, 1, 2, 3]) { const up = get(new Upgrades(rng(2)), 'nitro', ...Array(n).fill('burn')), time = speed => { up.charge.nitro = 1; up.light(); let t = 0; while (up.fire) { up.step(.01, false, false, speed); t += .01; } return t; }; assert.ok(Math.abs(time(0) - N.tank[1]) < .05); const t = time(1); assert.ok(t > was); was = t; } assert.ok(was < N.tank[1] * 3);
});
test('Perfect launch: the gas has to go down just as the car lands', () => {
  const land = wait => { const { car, up, p } = rig(); get(up, 'springs', 'tip'); street(p, car, [], 1.5); p.press(1); street(p, car, [], .4, 0); let t = 0; while (car.airborne) { street(p, car, [], 1 / 60, 0); } street(p, car, [], wait, 0); p.events.length = 0; street(p, car, [], .3); return p.events.some(e => e.type === 'kick'); };
  assert.ok(land(.05)); assert.ok(!land(.5)); const { car, up, p } = rig(); get(up, 'springs', 'tip'); street(p, car, [], 1.5); p.press(1); p.events.length = 0; street(p, car, [], 2); assert.ok(!p.events.some(e => e.type === 'kick'), 'not by keeping it down');
});
test('Downhill demon: faster down a slope, no faster on the flat', () => {
  const top = (n, slope, old) => { const { car, up, p } = rig({ old, ground: (x, z) => ({ y: -z * slope, kind: 'road' }) }); get(up, ...Array(n).fill('hill')); car.reset = () => {}; let m = 0; for (let i = 0; i < 26; i++) { street(p, car, [], .5); if (car.y < -15) { car.y += car.z * slope; car.z = 0; } m = Math.max(m, car.speed); } return m; }; for (const old of [false, true]) { assert.ok(Math.abs(top(3, 0, old) - top(0, 0, old)) < .5); assert.ok(top(1, .25, old) > top(0, .25, old) + 3); assert.ok(top(3, .25, old) > top(1, .25, old) + 3); assert.ok(top(3, .25, old) < 78.6); }
});
test('Double jump: one more in the air, once', () => {
  const { car, up, p } = rig(); get(up, 'springs', 'twin'); assert.equal(up.keys.length, 1); let top = 0; p.press(1); run(p, car, .5, 0, 0, () => top = Math.max(top, car.y)); assert.equal(p.press(1), 'springs'); run(p, car, .4, 0, 0, () => top = Math.max(top, car.y)); assert.ok(top > 7); assert.equal(p.press(1), null); run(p, car, 3); assert.ok(!car.airborne);
});
test('Saw wheels: beside the car only', () => {
  const { car, up, p, tr } = rig(); get(up, 'saw'); const side = body({ x: 2.6, z: 0 }), ahead = body({ x: 0, z: 9 }), wide = body({ x: 6, z: 0 }); tr.cars.push(side, ahead, wide); car.vz = 20; for (const c of tr.cars) c.vz = 20; p.slow(1 / 60); assert.ok(side.vx > 5); assert.ok(!ahead.vx && !wide.vx);
});
test('Lightning: every hit, to as many as the level says, near ones first', () => {
  for (const n of [1, 3]) { const { up, p, tr } = rig(); get(up, ...Array(n).fill('volt')); const l = Array.from({ length: 9 }, (_, i) => body({ x: i * 5, z: 4 })); tr.cars.push(...l); p.t = 9; p.ram(l[0], { power: 6 }); const hit = l.filter(c => c.dead); assert.equal(hit.length, N.arcs[n]); assert.deepEqual(hit, l.slice(1, 1 + N.arcs[n])); assert.equal(p.events.filter(e => e.type === 'arc').length, N.arcs[n]); }
});
test('Second ball and Hammer spin: on its own chain, and all the way round while sliding', () => {
  const { car, up, p } = rig(); get(up, 'ball', 'pair', 'whirl'); run(p, car, 2, 1); assert.ok(p.ball.level && p.pair.level && Math.hypot(p.ball.x - p.pair.x, p.ball.z - p.pair.z) > .8); const seen = new Set(); for (let i = 0; i < 360; i++) { car.step(1 / 120, 1, 1); car.slip = 9; p.step(1 / 120); const a = Math.atan2(p.ball.x - car.x, p.ball.z - car.z); if (i > 60) seen.add(Math.floor((a + Math.PI) / (Math.PI / 4))); assert.ok(Math.hypot(p.ball.x - car.x, p.ball.z - car.z) < 9); } assert.ok(seen.size >= 8, 'all round');
});
test('Volatile: it goes off, sets off others, and stops', () => {
  const { up, p, tr, car } = rig(); get(up, 'boom', 'boom', 'boom'); const l = Array.from({ length: 60 }, (_, i) => body({ x: 40 + i % 10 * 4, z: Math.floor(i / 10) * 5 })); tr.cars.push(...l); p.t = 9; p.ram(l[22], { power: 14 }); let booms = 0, most = 0; for (let i = 0; i < 600; i++) { const n = tr.launched.length; p.step(1 / 60); p.slow(1 / 60); most = Math.max(most, tr.launched.length - n); booms += p.events.filter(e => e.type === 'boom').length; p.events.length = 0; } assert.ok(booms > 1 && booms < 24, booms + ' bangs'); assert.ok(most <= 14, most + ' at once'); assert.equal(p.fuses.length, 0); assert.ok(l.filter(c => c.wreck).length <= 6);
});
test('Snowball: stronger with every hit in the row, and forgotten after a while', () => {
  const { up, p, car } = rig(); get(up, 'snow', 'snow'); const push = () => { const c = body({ x: 0, z: 4 }); p.ram(c, { power: 8 }); return c.vz; }; const l = [0, 1, 2, 3].map(() => { p.t += 1; return push(); }); assert.equal(l[0], 0); assert.ok(l[1] > 0 && l[2] > l[1] && l[3] > l[2]); for (let i = 0; i < 30; i++) { p.t += 1; push(); } assert.ok(push() <= 8 * .2 * 9 * .7 + 1e-6); p.t += 9; assert.equal(push(), 0);
});
test('Turret: hits who is ahead, leaves alone who is behind, and sends no bill', () => {
  const { up, p, tr, car, blamed } = rig(); get(up, 'turret', 'turret'); const ahead = body({ x: 1, z: 22 }), behind = body({ x: 0, z: -15 }); tr.cars.push(ahead, behind); for (let i = 0; i < 240; i++) p.slow(1 / 60); assert.ok(p.events.some(e => e.type === 'bonk')); assert.ok(ahead.vx > 3); assert.ok(!behind.vx && !behind.vz); assert.equal(blamed.length, 0);
});
test('Sideways jets: to the clear side, never into a wall, over an edge or into a car', () => {
  const go = ({ cars = [], wall = null, edge = null, steer = 0 }) => { const { car, up, p, tr } = rig({ cars, ground: x => ({ y: edge && x * edge > 2 ? -8 : 0, kind: 'road' }) }); if (wall) p.solid = { hit: x => x * wall > 3 ? { nx: -wall, nz: 0, depth: .1 } : null }; get(up, 'dash'); car.vz = 20; car.steer = steer; const ok = p.press(1); run(p, car, .5); return [ok, car.x]; };
  assert.ok(go({ steer: 1 })[1] > 4); assert.ok(go({ wall: 1, steer: 1 })[1] < -4); assert.ok(go({ edge: -1 })[1] > 4); const c = x => body({ x, z: 1, vz: 20 }); assert.ok(go({ cars: [c(4.8)], steer: 1 })[1] < -4); assert.ok(go({ cars: [c(-4.8)] })[1] > 4); const [ok, x] = go({ cars: [c(4.8), c(-4.8)] }); assert.equal(ok, null); assert.ok(Math.abs(x) < .1, 'nowhere to go'); assert.equal(go({ wall: 1, edge: -1 })[0], null);
});
test('Handbrake flip: the other way round at the same speed', () => { for (const old of [false, true]) { const { car, up, p } = rig({ old }); get(up, 'flip'); run(p, car, 3, 1); const v = car.speed, yaw = car.yaw; p.press(1); run(p, car, .5, 1); assert.ok(Math.abs(Math.cos(car.yaw - yaw) + 1) < .01); assert.ok(Math.abs(car.speed - v) < 2, `${v} ${car.speed}`); assert.ok(car.vz < 0); } });
test('Rewind: three seconds, or back to the last parcel, never past it', () => {
  const { car, up, p } = rig(); get(up, 'back'); run(p, car, 5, 1); const was = car.z; let then; run(p, car, 3, 1, .2); p.press(1); run(p, car, .7, 0); assert.ok(Math.abs(car.z - was) < 12, `${car.z} ${was}`); assert.ok(car.speed > 10); assert.equal(p.press(1), null, 'needs time');
  run(p, car, 3, 1); const at = car.z; p.forget(); run(p, car, .5, 1); up.charge.back = 1; p.press(1); run(p, car, .7, 0); assert.ok(car.z >= at - .5); p.forget(); up.charge.back = 1; assert.equal(p.press(1), null, 'nothing to go back to');
});
test('Portals: in one, out of the other, as fast, both ways, and not at once back again', () => {
  const { car, up, p } = rig(); get(up, 'gate'); run(p, car, .1); p.press(1); assert.equal(up.keys[0], 'gate'); up.charge.gate = 1; assert.equal(p.press(1), null, 'not on top of each other'); Object.assign(car, { x: 200, z: 50, yaw: Math.PI / 2 }); p.seen = 0; assert.equal(p.press(1), 'gate'); Object.assign(car, { x: 0, z: -20, yaw: 0, vx: 0, vz: 30 }); let n = 0; for (let i = 0; i < 120; i++) { car.step(1 / 120, 1, 0); p.step(1 / 120); if (p.warped) { n++; p.warped = false; assert.ok(p.hold > .5); } } assert.equal(n, 1); assert.ok(car.x > 205 && Math.abs(car.z - 50) < 2 && car.vx > 28, `${car.x} ${car.z} ${car.vx}`); assert.equal(p.seen < 60, true);
  Object.assign(car, { x: 220, z: 50, yaw: -Math.PI / 2, vx: -30, vz: 0 }); for (let i = 0; i < 100; i++) { car.step(1 / 120, 1, 0); p.step(1 / 120); } assert.ok(car.z < -2 && Math.abs(car.x) < 2 && car.vz < -28, 'and back the other way'); p.clear(); assert.deepEqual(p.gates, [null, null]);
});
test('Mines: whoever follows, not the one who laid it', () => {
  const { car, up, p, tr } = rig(); get(up, 'mine', 'mine'); const c = body({ x: 0, z: -40, vz: 20, v: 20 }); tr.cars.push(c); run(p, car, .1); p.press(1); assert.equal(up.charge.mine, 1); street(p, car, [c], 1, 0); assert.equal(tr.launched.length, 0); street(p, car, [c], 1.5, 0); assert.equal(tr.launched.length, 1); assert.ok(p.mines.every(m => m.left <= 0));
});
test('an arrest leaves nothing of the second lot either', () => {
  const { car, up, p } = rig(); get(up, 'gate', 'mine', 'smoke', 'ball', 'pair', 'turret', 'boom', 'twin'.length ? 'springs' : ''); up.keys.forEach((id, i) => p.press(i + 1)); p.light(body({})); run(p, car, .1); p.clear(); assert.ok(!p.gates[0] && p.mines.every(m => m.left <= 0) && !p.ball.level && !p.pair.level && !p.fuses.length && !p.cloud && !p.sv.smoke && !up.any && !up.keys.length); up.deliver(); up.choose(0);
});

test('a new leg of a race: no portal leads across it and nothing is taken back', () => {
  const { car, up, p } = rig(); get(up, 'gate', 'back'); run(p, car, 2, 1); assert.ok(p.press(1)); run(p, car, 2, 1); assert.ok(p.gates[0]); p.leg(); assert.deepEqual(p.gates, [null, null]); assert.equal(p.press(2), null); run(p, car, 1, 1); assert.ok(p.press(2)); });
test('straight after a jump to another player Rewind and Portals do not reach back', () => {
  const { car, up, p } = rig(); get(up, 'gate', 'back', 'ball'); run(p, car, 3, 1); assert.ok(p.press(1)); run(p, car, 1, 1); Object.assign(car, { x: 500, z: -300, vx: 0, vz: 0 }); p.moved(); assert.ok(Math.hypot(p.ball.x - 500, p.ball.z + 300) < 15); assert.equal(p.press(2), null); run(p, car, 1, 1); assert.ok(p.press(2)); run(p, car, .7); assert.ok(Math.hypot(car.x - 500, car.z + 300) < 15); assert.ok(p.hold > 0); });
