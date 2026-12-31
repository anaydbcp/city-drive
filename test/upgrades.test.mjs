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
test('a race and an arrest are driven in an ordinary car', () => { const { car, up, p } = rig(); get(up, 'engine', 'nitro', 'bull', 'ball', 'springs'); run(p, car, .1); assert.ok(p.ball.level); p.step(1 / 120, true); assert.equal(car.top, TOP_SPEED); assert.equal(car.thrust, 0); assert.equal(p.ball.level, 0); assert.equal(p.press(1), null); assert.equal(p.press(2), null); assert.ok(!car.airborne); p.step(1 / 120); assert.ok(car.top > TOP_SPEED && p.ball.level, 'and back'); });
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
