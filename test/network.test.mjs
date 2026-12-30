import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork, DX, DZ, key, unkey, coastline, insidePolygon, LAUNCHES } from '../src/network.js';
const net = buildNetwork();
const BASE = { 'road-straight': [0,2], 'road-crossing': [0,2], 'road-bend': [2,3], 'road-end-round': [0], 'road-intersection': [0,2,3], 'road-intersection-path': [0,2,3], 'road-crossroad': [0,1,2,3], 'road-crossroad-path': [0,1,2,3] };
const out = p => `${p.l}:${p.x},${p.z}:${p.d}`, into = p => `${p.l}:${p.x + DX[p.d]},${p.z + DZ[p.d]}:${(p.d + 2) % 4}`;
const launch = new Set(LAUNCHES.map(([l, x, z, d]) => out({ l, x, z, d })));

test('every port of every piece meets a port of another piece', () => {
  const all = new Set(net.pieces.flatMap(p => p.ports.map(out)));
  for (const p of net.pieces) for (const q of p.ports) assert.ok(all.has(into(q)) || launch.has(out(q)), `${p.name} ${out(q)}`);
});
test('tile rotation matches the connections it must serve', () => {
  for (const p of net.pieces) if (BASE[p.name]) {
    const bits = BASE[p.name].reduce((s, d) => s | 1 << ((d + p.k) % 4), 0);
    assert.equal(bits, net.conn[p.layer].get(p.cells[0]), `${p.name} ${p.layer}:${p.x},${p.z}`);
  }
});
test('the whole network is one connected piece across all levels', () => {
  const at = new Map(net.pieces.flatMap(p => p.ports.map(q => [out(q), p]))), seen = new Set(), todo = [net.pieces.find(p => p.name === 'road-straight')];
  while (todo.length) { const p = todo.pop(); if (seen.has(p.id)) continue; seen.add(p.id); for (const q of p.ports) if (at.has(into(q))) todo.push(at.get(into(q))); }
  assert.equal(seen.size, net.pieces.length);
});
test('all streets are on land', () => {
  const poly = coastline();
  for (const k of net.conn[0].keys()) { const [x, z] = unkey(k); for (const a of [-.6, .6]) for (const b of [-.6, .6]) assert.ok(insidePolygon(x + a, z + b, poly), `${x},${z}`); }
});
test('size', () => { const c = {}; net.pieces.forEach(p => c[p.name] = (c[p.name] || 0) + 1); console.log('cells per level', net.conn.map(m => m.size), c, 'tunnel cells', net.conn.map((m, l) => [...m.keys()].filter(k => (net.top.get(k) || 0) > l).length)); });
