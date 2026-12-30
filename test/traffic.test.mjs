import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, buildLanes, signal, pointOn } from '../src/traffic.js';
const net = buildNetwork(), models = [{ half: 1.9, wide: .97, mass: 1 }, { half: 2.1, wide: 1.1, mass: 1.2 }, { half: 2.55, wide: 1.12, mass: 2.2 }];
let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
test('lane graph: every lane leads somewhere and joins up without a gap', () => {
  const { links, junctions } = buildLanes(net); const kinds = {}; junctions.forEach(j => kinds[j.kind] = (kinds[j.kind] || 0) + 1); console.log(links.length, 'lanes', kinds);
  for (const l of links) { assert.ok(l.next.length); for (const n of l.next) { const a = pointOn(l, l.len), b = pointOn(n, 0); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < .01 && Math.abs(a.y - b.y) < .01, `${l.piece.name}->${n.piece.name}`); } }
});
test('cross traffic never has green together', () => { const j = { offset: 3 }; for (let t = 0; t < 60; t += .1) assert.ok(signal(j, 0, t) === 'R' || signal(j, 1, t) === 'R'); });
test('ten minutes of dense traffic: no collisions, no red lights run, every stop sign honoured, no gridlock', () => {
  const tr = new Traffic(net, models, { count: 260, random }); for (let i = 0; i < 400; i++) if (tr.cars.length < 260) tr.spawn(null, 0, 1e9);
  let hits = 0, red = 0, rolled = 0, moved = 0; let entries = 0; const nose = new Map(), idle = new Map(), low = new Map(), turns = { L: 0, R: 0, S: 0 }, levels = new Set(); let worst = 0, stops = 0; const where = [];
  for (let k = 0; k < 600 * 30; k++) {
    const before = new Map(tr.cars.map(c => [c, c.link])); tr.step(1 / 30, null);
    for (const c of tr.cars) {
      moved += c.v / 30; levels.add(Math.round(c.y / 8));
      const p = before.get(c); if (p && p !== c.link && c.link.j && c.link.j !== p.j) { turns[c.link.turn]++; if (c.link.minor) { stops++; if ((low.get(c) ?? 9) > .4) rolled++; } low.delete(c); }
      const n = c.route[0]; if (n?.j && n.j !== c.link.j) { if (c.link.len - c.s - c.half > 0) nose.set(c, n); else if (nose.get(c) === n) { nose.delete(c); entries++; if (n.j.kind === 'signal' && signal(n.j, n.h, tr.time) === 'R') red++; } }   // bumper crosses the line
      if (n?.minor) low.set(c, Math.min(low.get(c) ?? 9, c.v));
      idle.set(c, c.v < .1 ? (idle.get(c) || 0) + 1 / 30 : 0); if (idle.get(c) > worst) { worst = idle.get(c); where[0] = [c.x / 16 + 27, c.z / 16 + 21, c.y, c.route[0]?.piece.name]; }
    }
    if (k % 3 === 0) for (let i = 0; i < tr.cars.length; i++) for (let j = i + 1; j < tr.cars.length; j++) {
      const a = tr.cars[i], b = tr.cars[j]; if (Math.abs(a.y - b.y) > 3 || Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) continue;
      for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) if (Math.hypot(a.x + Math.sin(a.yaw) * u * (a.half - a.wide) - b.x - Math.sin(b.yaw) * v * (b.half - b.wide), a.z + Math.cos(a.yaw) * u * (a.half - a.wide) - b.z - Math.cos(b.yaw) * v * (b.half - b.wide)) < a.wide + b.wide - .12) { hits++; if (where.length < 8) where.push([a.link.piece.name, b.link.piece.name, a.link.turn, b.link.turn, (a.x / 16 + 27).toFixed(1), (a.z / 16 + 21).toFixed(1), a.y, k]); }
    }
  }
  console.log({ cars: tr.cars.length, hits, red, entries, stops, rolled, km: (moved / 1000).toFixed(0), avg: (moved / 600 / tr.cars.length).toFixed(1), worst: worst.toFixed(0), turns, levels: [...levels] }, JSON.stringify(where));
  assert.equal(hits, 0); assert.equal(red, 0); assert.equal(rolled, 0); assert.ok(worst < 120);
});
test('opposing lanes of the same tile stay well apart', () => {
  const { links } = buildLanes(net); const by = new Map(); for (const l of links) if (!l.junction) { if (!by.has(l.piece)) by.set(l.piece, []); by.get(l.piece).push(l); }
  for (const [p, [a, b]] of by) if (b) { assert.ok(a.len < 43, p.name + a.len); for (const q of a.pts) for (const r of b.pts) assert.ok(Math.hypot(q[0] - r[0], q[1] - r[1]) > 4.5, p.name); }
});
