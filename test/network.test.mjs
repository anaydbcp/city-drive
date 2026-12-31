import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork, DX, DZ, key, unkey, coastlines, insidePolygon, LAUNCHES } from '../src/network.js';
import { LINES, MILLS, buildLine } from '../src/rail.js'; import { flowClashes, onFlow } from '../src/flow.js';
const net = buildNetwork(), pieces = [...net.pieces, ...net.flowPieces];
const BASE = { 'road-straight': [0,2], 'road-crossing': [0,2], 'road-bend': [2,3], 'road-end-round': [0], 'road-intersection': [0,2,3], 'road-intersection-path': [0,2,3], 'road-crossroad': [0,1,2,3], 'road-crossroad-path': [0,1,2,3] };
const out = p => `${p.l}:${p.x},${p.z}:${p.d}`, into = p => `${p.l}:${p.x + DX[p.d]},${p.z + DZ[p.d]}:${(p.d + 2) % 4}`;
const launch = new Set(LAUNCHES.map(([l, x, z, d]) => out({ l, x, z, d })));

test('every port of every piece meets a port of another piece', () => {
  const all = new Set(pieces.flatMap(p => p.ports.map(out)));
  for (const p of pieces) for (const q of p.ports) assert.ok(all.has(into(q)) || launch.has(out(q)), `${p.name} ${out(q)}`);
});
test('tile rotation matches the connections it must serve', () => {
  for (const p of net.pieces) if (BASE[p.name]) {
    const bits = BASE[p.name].reduce((s, d) => s | 1 << ((d + p.k) % 4), 0);
    assert.equal(bits, net.conn[p.layer].get(p.cells[0]), `${p.name} ${p.layer}:${p.x},${p.z}`);
  }
});
test('the whole network is one connected piece across all levels', () => {
  const at = new Map(pieces.flatMap(p => p.ports.map(q => [out(q), p]))), seen = new Set(), todo = [pieces.find(p => p.name === 'road-straight')];
  while (todo.length) { const p = todo.pop(); if (seen.has(p.id)) continue; seen.add(p.id); for (const q of p.ports) if (at.has(into(q))) todo.push(at.get(into(q))); }
  assert.equal(seen.size, pieces.length);
});
test('all streets are on land', () => {
  const polys = coastlines();
  for (const k of net.conn[0].keys()) { const [x, z] = unkey(k); for (const a of [-.6, .6]) for (const b of [-.6, .6]) assert.ok(polys.some(p => insidePolygon(x + a, z + b, p)), `${x},${z}`); }
});
test('size', () => { const c = {}; net.pieces.forEach(p => c[p.name] = (c[p.name] || 0) + 1); console.log('cells per level', net.conn.map(m => m.size), c, 'tunnel cells', net.conn.map((m, l) => [...m.keys()].filter(k => (net.top.get(k) || 0) > l).length)); });
test('the open roads keep clear of every other road, hill, railway and windmill', () => assert.deepEqual(flowClashes(net, net.flows, LINES.map(buildLine), MILLS), []));
test('the open roads can be driven: no kinks, no cliffs, bends wide enough to take at speed, level where they meet the streets', () => {
  let km = 0; for (const f of net.flows) {
    km += f.len / 1000; for (let i = 1; i < f.N; i++) { assert.ok(Math.abs(f.curve[i]) < 1 / 45, `${f.name} bend ${1 / f.curve[i]}`); assert.ok(Math.abs(f.Y[i + 1] - f.Y[i]) / f.step < .4, `${f.name} slope`); assert.ok(Math.abs(f.curve[i + 1] - f.curve[i]) < .009 || i > f.N - 2, `${f.name} kink at ${i}`); }
    for (const [i, l] of [[0, f.from[0]], [f.N, f.to[0]]]) { assert.equal(f.Y[i], l * 8); assert.ok(Math.abs(f.bank[i]) < .02); assert.ok(Math.abs(f.Y[i] - f.Y[i ? i - 1 : 1]) < .15); }
    for (let i = 2; i < f.N; i += 7) for (const o of [-7, 0, 7]) { const h = onFlow(f, Math.max(0, i - 9), Math.min(f.N, i + 9), f.X[i] - f.uz[i] * o, f.Z[i] + f.ux[i] * o); assert.ok(h && Math.abs(h[0] - f.Y[i] - o * f.bank[i]) < .12 && Math.abs(h[1] - o) < .1, `${f.name} ${i} ${o} ${h}`); }
  }
  assert.ok(km > 4, km + ' km');
});
test('no terrace corner stands in a roundabout, and no floor with railings lies across a raised bend', () => {
  for (const p of net.pieces) for (const c of p.cells) {
    const [x, z] = unkey(c); if (p.name === 'road-roundabout') assert.equal(net.topAt(x, z), 0, `terrace over the circle at ${x},${z}`);
    if (p.name === 'road-curve' && net.topAt(x, z) < p.layer) assert.equal(net.floorAt(p.layer, x, z), false, `floor across the bend at ${p.layer}:${x},${z}`);
  }
});
