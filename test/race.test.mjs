import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic } from '../src/traffic.js'; import { Courier } from '../src/courier.js'; import { Race } from '../src/race.js';
const net = buildNetwork(), tr = new Traffic(net, [{ half: 2, wide: 1, mass: 1 }], { count: 0 });
/** Two or more games joined by a line with a delay. */
function world(n = 2, delay = .08, seed = 5) {
  let t = 100, r = seed; const R = () => (r = r * 16807 % 2147483647) / 2147483647, post = [], g = Array.from({ length: n }, (_, i) => { const me = { id: i + 1, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, taken: false }, co = new Courier(tr, { random: R }), a = { me, co, out: [], poses: [], busy: false, on: true, picks: 0 }; co.onPick = () => a.picks++;
    a.race = new Race(co, { say: m => post.push({ at: t + delay * (.6 + .8 * R()), by: i + 1, m }), clock: () => a.on ? t : null, id: () => i + 1, busy: () => a.busy, mode: () => a.old, begin: (p, old) => { a.poses.push(p); a.drives = old; Object.assign(me, p); }, end: q => a.out.push(q) }, R); return a; });
  const spot = g[0].co.places[40]; g.forEach((a, i) => Object.assign(a.me, { x: spot.x + i * 4, y: spot.y, z: spot.z }));
  const players = a => new Map(g.filter(b => b !== a && b.on).map(b => { b.me.taken = b.race.taken; return [b.me.id, b.me]; }));
  const step = (sec, each) => { for (let k = 0; k < Math.round(sec * 60); k++) { t += 1 / 60; for (const p of post.splice(0)) if (p.at > t) post.push(p); else { const { to, ...m } = p.m, a = g[to - 1]; if (a?.on && g[p.by - 1].on !== null) a.race.hear({ ...m, by: p.by }, a.me, players(a)); } each?.(t); for (const a of g) { a.race.step(1 / 60, a.me, players(a)); a.co.step(1 / 60, a.me); } } };
  return { g, step, post, now: () => t };
}
const same = (a, b, why) => assert.ok(a === b, why || 'the same one');   // comparing whole road networks in a message takes for ever
const half = (w, ...who) => { for (const a of who) if (a.co.course.length > 1) jump(a, a.co.course[0]); w.step(.1); };
const jump = (a, s) => Object.assign(a.me, { x: s.x, y: s.y, z: s.z });
test('one press puts both side by side, level, facing the same way, and holds them until the same moment', () => {
  for (let seed = 1; seed < 14; seed++) { const w = world(2, .08, seed), [a, b] = w.g; w.step(.5); assert.equal(a.race.offer, 2); assert.equal(b.race.offer, 1); assert.ok(a.race.ask(a.me)); w.step(.5); assert.ok(a.race.on && b.race.on); const p = a.poses[0], q = b.poses[0], d = Math.hypot(p.x - q.x, p.z - q.z); assert.ok(d > 4 && d < 6, 'gap ' + d); assert.equal(p.yaw, q.yaw); assert.ok(Math.abs((q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw)) < .01, 'level'); same(a.co.course.at(-1), a.race.on.site); assert.equal(a.co.course.length, 2); assert.equal(a.co.places.indexOf(a.race.on.site), b.co.places.indexOf(b.race.on.site)); assert.equal(a.race.on.at, b.race.on.at);
    const seen = []; w.step(5, () => { const c = a.race.count; assert.equal(c, b.race.count); if (c && c !== seen.at(-1)) seen.push(c); }); assert.deepEqual(seen, [3, 2, 1]); assert.ok(!a.race.held && !b.race.held); for (const x of [a, b]) { same(x.co.target, x.co.course[0]); const T = x.co.trail.pts; assert.ok(T[0].left > 1350 && T[0].left < 1900, 'long but not too long: ' + T[0].left); assert.equal(T.at(-1).left, 0); let up = 0, down = 0; T.forEach((p, i) => { if (!i) return; const q = T[i - 1], d = p.y - q.y; if (d > 0) up += d; else down -= d; assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 9 && p.left <= q.left, 'one unbroken trail'); }); assert.ok(up > 14 && down > 14, `up ${up} and down ${down}`); } }
});
test('first across the line wins, however close and however slow the connection', () => {
  for (const delay of [.03, .15, .5]) for (const gap of [.02, .1, .4, 2]) for (const first of [0, 1]) { const w = world(2, delay, 3), g = w.g; w.step(.3); g[0].race.ask(g[0].me); w.step(5); const s = g[0].race.on.site; half(w, ...g); jump(g[first], s); w.step(gap); jump(g[1 - first], s); w.step(3); assert.deepEqual([g[first].out, g[1 - first].out], [['win'], ['lose']], `${delay} ${gap} ${first}`); assert.ok(!g[0].co.course && !g[1].co.course); w.step(5); assert.equal(g[0].race.offer, 2, 'another go'); }
});
test('both drive the way the challenger does', () => { for (const [x, y] of [[true, false], [false, true]]) { const { g: [a, b], step } = world(2); a.old = x; b.old = y; step(.3); a.race.ask(a.me); step(1); assert.deepEqual([a.drives, b.drives], [x, x]); } });
test('both pressing at once makes one race, and nobody gets into a third', () => {
  const w = world(3), [a, b, c] = w.g; w.step(.3); a.race.offer = 2; b.race.offer = 1; a.race.ask(a.me); b.race.ask(b.me); w.step(1); assert.equal(a.race.on.rival, 2); assert.equal(b.race.on.rival, 1); same(a.race.on.site, a.co.places[b.co.places.indexOf(b.race.on.site)]); assert.equal(a.race.on.at, b.race.on.at); same(c.race.on, null); assert.equal(c.race.offer, null, 'they are taken');
  c.race.offer = 1; c.race.ask(c.me); w.step(1); same(c.race.on, null); assert.equal(a.race.on.rival, 2);
});
test('parcels wait during a race and are still there afterwards', () => {
  const w = world(2), [a, b] = w.g; w.step(.3); const o = a.co.offers[0]; a.co.take(o); a.picks = 0; w.step(.2); jump(a, a.co.places[40]); a.race.ask(a.me) || (w.step(.3), a.race.ask(a.me)); w.step(5); assert.ok(a.race.on); jump(a, o.to); w.step(.3); same(a.co.job, o, 'not delivered'); jump(b, b.co.offers[0].from); w.step(.3); assert.equal(b.picks, 0); jump(a, a.co.places[40]); half(w, b); jump(b, b.race.on.site); w.step(1); assert.equal(a.out[0], 'lose'); w.step(1); same(a.co.job, o); same(a.co.target, o.to, 'the arrows lead to it again');
});
test('leaving gives the race away, a lost line ends it quietly, and somebody busy cannot be dragged in', () => {
  let w = world(2), [a, b] = w.g; w.step(.3); a.race.ask(a.me); w.step(5); b.race.quit(); w.step(1); assert.deepEqual([a.out, b.out], [['win'], [null]]);
  w = world(2); [a, b] = w.g; w.step(.3); a.race.ask(a.me); w.step(5); b.on = false; w.step(3); assert.deepEqual([a.out, b.out], [['win'], [null]]);
  w = world(2); [a, b] = w.g; w.step(.3); b.busy = true; a.race.ask(a.me); w.step(1); assert.ok(!a.race.on && !b.race.on && !a.race.asked); assert.equal(b.poses.length, 0);
});
test('nonsense from another player is ignored', () => {
  const w = world(2), [a, b] = w.g; w.step(.3); const P = new Map([[2, b.me]]); for (const m of [{}, { a: -1, l: 0, b: 3 }, { a: 1, l: 9, b: 3 }, { a: 1, l: 0, b: 1e9 }, { a: 1, l: 0, b: 3, at: 1e9 }, { a: '1', l: 0, b: 3 }, { a: 1, l: 'map', b: 3 }, { a: 1, l: 0, b: 3, c: 3 }, { a: 1, l: 0, b: 3, c: 'x' }, { a: 1, l: 0, b: 3, c: undefined }]) a.race.hear({ at: w.now() + 4, c: 60, ...m, s: 'set', by: 2 }, a.me, P); a.race.hear({ s: 'done', by: 2, at: 1 }, a.me, P); a.race.hear({ s: 'lost', by: 2 }, a.me, P); same(a.race.on, null); assert.equal(a.poses.length, 0); b.me.x += 300; a.race.hear({ s: 'set', by: 2, a: 1, l: 0, c: 60, b: 90, at: w.now() + 4 }, a.me, P); same(a.race.on, null, 'too far away');
  b.me.x -= 300; a.race.ask(a.me); w.step(5); a.race.hear({ s: 'done', by: 7, at: 1 }, a.me, P); assert.ok(a.race.on); a.race.hear({ s: 'lost', by: 2 }, a.me, P); assert.ok(a.race.on, 'has not finished');
});
test('the finish only counts after the halfway point, wherever the short cut leads', () => {
  const w = world(2), [a, b] = w.g; w.step(.3); a.race.ask(a.me); w.step(5); const s = a.race.on.site; jump(a, s); w.step(1); assert.ok(a.race.on && a.race.on.mine === null); half(w, a); assert.equal(a.co.course.length, 1); w.step(.3); same(a.co.target, s); jump(a, s); w.step(2); assert.deepEqual([a.out, b.out], [['win'], ['lose']]);
});
