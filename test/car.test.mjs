import test from 'node:test'; import assert from 'node:assert/strict'; import { CarPhysics, TOP_SPEED } from '../src/car.js';
const mk = (v = 0, g = () => ({ y: 0, kind: 'road' })) => { const c = new CarPhysics(g, { hit: () => null }, 0, 0, 0); c.vz = v; return c; }, run = (c, t, gas, turn, f) => { for (let i = 0; i < Math.round(t * 120); i++) { c.step(1 / 120, gas, turn); f?.(c); } return c; }, slide = c => Math.abs(Math.atan2(c.slip, Math.max(3, Math.abs(c.speed)))) * 57.3;
test('the brakes shed speed for a corner without stopping the car', () => {
  const tap = run(mk(30), .25, -1, 0).speed; assert.ok(tap > 21.5 && tap < 25, 'a tap: ' + tap); const half = run(mk(30), .6, -1, 0).speed; assert.ok(half > 11 && half < 16, 'a firm push: ' + half);
  const c = mk(30); let t = 0; while (c.speed > .1) { run(c, 1 / 120, -1, 0); t += 1 / 120; } assert.ok(t > 1 && t < 1.4, 'a full stop: ' + t); run(c, .1, -1, 0); assert.ok(Math.abs(c.speed) < .1, 'reverse waits a moment'); run(c, 2, -1, 0); assert.ok(c.speed < -5, 'and then goes in');
});
test('the faster the car, the wider it turns and the gentler a tap on the keys', () => {
  let last = 1e9, tap = 1e9; for (const v of [10, 20, 30, 45]) { const c = run(mk(v), .7, 0, 1); assert.ok(c.yawRate < last, `turning at ${v}`); last = c.yawRate; const d = run(run(mk(v), .1, 0, 1), .8, 0, 0); assert.ok(d.yaw > .01 && d.yaw < tap, `a tap at ${v}`); tap = d.yaw; }
});
test('braking into a corner starts a drift, power holds it, opposite lock ends it, and holding the keys never spins the car', () => {
  const c = run(mk(28), .1, -1, 0); run(c, .4, -1, 1); let most = 0; run(c, 1.4, 1, 1, c => most = Math.max(most, slide(c))); assert.ok(most > 15 && most < 45, 'drift of ' + most); assert.ok(c.speed > 14, 'still moving'); run(c, .4, 1, -1); run(c, 1.4, 1, 0); assert.ok(slide(c) < 3, 'caught: ' + slide(c));
  for (const v of [12, 20, 30, 45]) for (const gas of [1, 0, -1]) { let worst = 0; run(mk(v), 3, gas, 1, c => { if (c.speed > 6) worst = Math.max(worst, slide(c)); }); assert.ok(worst < 50, `${v} ${gas}: ${worst}`); }
});
test('full lock on the highway carves instead of sliding, and the car runs straight on its own', () => {
  let worst = 0; run(mk(42), 2, 1, 1, c => worst = Math.max(worst, slide(c))); assert.ok(worst < 8, 'slide of ' + worst); const c = run(mk(0), 16, 1, 0); assert.ok(Math.abs(c.x) < 1e-6 && c.speed > TOP_SPEED - 1.5 && c.speed <= TOP_SPEED + 1);
});
test('it stays put on a slope', () => { const c = run(mk(0, (x, z) => ({ y: .3 * z + 50, kind: 'road' })), 5, 0, 0); assert.ok(Math.abs(c.z) < .05); });
test('the old way of driving is still there: brakes that stop at once and a car that swings round', () => {
  const old = v => { const c = mk(v); c.setMode(true); return c; }; assert.ok(run(old(30), .65, -1, 0).speed <= 0, 'stopped'); let t = 0; const c = old(0); while (c.speed < 30) { run(c, 1 / 120, 1, 0); t += 1 / 120; } assert.ok(t > 1.4 && t < 1.7, 'quick off the mark: ' + t); assert.ok(run(old(30), 1, 1, 1).yaw > run(mk(30), 1, 1, 1).yaw * 1.2, 'turns in harder');
  const d = run(old(25), .5, 1, 1); d.setMode(false); run(d, 2, 1, 0); assert.ok(slide(d) < 3 && d.speed > 20, 'changed on the move');
});
