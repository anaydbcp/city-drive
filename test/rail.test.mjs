import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNetwork, unkey, DX, DZ, T, wx, wz } from '../src/network.js';
import { LINES, buildLine, lineCells, railFits, trace, UNDER, TRAIN } from '../src/rail.js';

const net = buildNetwork(), lines = LINES.map(buildLine);
test('both lines close on themselves without a kink', () => LINES.forEach(def => {
  const { end: [x, y, z, d] } = trace(def); assert.deepEqual([x, y, z, d], [wx(def.x), def.y, wz(def.z), def.d], def.name);
}));
test('trains clear every road, ramp, tunnel, hill and windmill', () => lines.forEach(l => {
  for (const [k, [lo, hi]] of lineCells(l)) for (const y of [lo + .02, hi - .02]) assert.ok(railFits(net, ...unkey(k), y) || railFits(net, ...unkey(k), Math.round(y)), unkey(k) + ' at ' + y);
}));
test('the lines never touch each other or themselves', () => {
  const pts = lines.flatMap((l, n) => l.P.map((p, i) => ({ n, i, N: l.N, p })).filter((_, i) => i % 5 === 0));
  for (const a of pts) for (const b of pts) {
    if (a.n === b.n && Math.min(Math.abs(a.i - b.i), a.N - Math.abs(a.i - b.i)) < 60) continue;
    if (Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 6.5) assert.ok(Math.abs(a.p[1] - b.p[1]) > UNDER + TRAIN - .6, JSON.stringify([a, b]));
  }
});
test('gradients are gentle and every platform is level', () => lines.forEach(l => {
  l.P.forEach((p, i) => assert.ok(Math.abs(l.P[(i + 1) % l.N][1] - p[1]) / l.step < .07));
  for (const s of l.stations) { assert.equal(s.cells.length, 3); for (const o of [-20, 0, 20]) assert.ok(Math.abs(l.at(s.s + o)[1] - s.y) < .35, 'platform ' + l.at(s.s + o)[1] + ' ' + s.y); }
}));
