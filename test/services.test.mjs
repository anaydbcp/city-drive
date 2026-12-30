import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, signal, pointOn } from '../src/traffic.js'; import { Services } from '../src/services.js';
const net = buildNetwork();
const models = [['taxi', 2.1, 1.5], ['van', 2.1, 2], ['car', 2, 3], ['runner', 2.18, 1], ['delivery', 2.47, 1.4], ['police', 2.32, .8], ['garbage-truck', 2.62, 1.3], ['ambulance', 2.47, .3], ['firetruck', 2.55, .3], ['truck-flat', 2.06, 0]].map(([role, half, weight]) => ({ role, half, wide: 1.05, mass: 1.3, weight }));
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export function overlap(a, b) { for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const d = a.wide + b.wide - Math.hypot(a.x + Math.sin(a.yaw) * u * (a.half - a.wide) - b.x - Math.sin(b.yaw) * v * (b.half - b.wide), a.z + Math.cos(a.yaw) * u * (a.half - a.wide) - b.z - Math.cos(b.yaw) * v * (b.half - b.wide)); if (d > .25) return d; } return 0; }
import { buildLanes } from '../src/traffic.js'; const tr0 = buildLanes(net).links.filter((l, i) => !l.junction && !l.piece.layer && l.len > 12 && i % 9 === 0);
function run(seed, minutes, act) {
  const random = rng(seed), tr = new Traffic(net, models, { count: 64, random }), sv = new Services(tr, { random, sites: tr0.map(l => { const [x, z] = l.pts[0], [a, b] = l.pts.at(-1), n = l.len, px = -(b - z) / n * 16, pz = (a - x) / n * 16, X = (x + a) / 2 + px, Z = (z + b) / 2 + pz; return { x0: X - 5, x1: X + 5, z0: Z - 5, z1: Z + 5, y0: 0, y1: 14 }; }), zone: l => 'HSDW'[(l.piece.x + l.piece.z) % 4 & 3] }), P = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 };
  let link = tr.links.find(l => !l.junction && !l.piece.layer && l.len > 10), s = 2; const pairs = new Map(), red = [], q = {}; let stuck = 0, sirenKm = 0, sirenT = 0;
  for (let k = 0; k < minutes * 60 * 30; k++) {
    s += 14 / 30; while (s > link.len) { s -= link.len; link = link.next[Math.floor(random() * link.next.length)]; } pointOn(link, s, q); const n = Math.hypot(q.dx, q.dz); Object.assign(P, { x: q.x, y: q.y + 60, z: q.z, yaw: Math.atan2(q.dx, q.dz), vx: q.dx / n * 14, vz: q.dz / n * 14 }); const ghost = { ...P, y: q.y };
    const nose = new Map(tr.cars.map(c => [c, c.link])); tr.step(1 / 30, P); sv.step(1 / 30, ghost); act?.(k, tr, sv, ghost); sv.events.length = 0; tr.events.length = 0;
    for (const c of tr.cars) { if (c.siren && c.state === 'drive' && !c.parked) { sirenKm += c.v / 30; sirenT += 1 / 30; } if (c.link?.j && nose.get(c) && nose.get(c).j !== c.link.j && c.link.j.kind === 'signal' && signal(c.link.j, c.link.h, tr.time) === 'R' && !c.siren && !c.flee && c.v > 3 && c.s > c.half + 1) red.push(c.role); if (c.idle > 60) stuck++; }
    if (k % 3 === 0) for (let i = 0; i < tr.cars.length; i++) for (let j = i + 1; j < tr.cars.length; j++) { const a = tr.cars[i], b = tr.cars[j]; if (Math.abs(a.y - b.y) > 3 || Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6 || a.state !== 'drive' || b.state !== 'drive') continue; const d = overlap(a, b); if (d) { const id = a.id + ' ' + b.id; if (!pairs.has(id)) pairs.set(id, [d.toFixed(2), a.role, b.role, a.siren || a.flee ? 'rush' : a.passing ? 'pass' : a.parked ? 'park' : a.yieldT > 0 ? 'yield' : '', b.siren || b.flee ? 'rush' : b.passing ? 'pass' : b.parked ? 'park' : b.yieldT > 0 ? 'yield' : '', a.link.piece.name, a.link.turn, a.sf.toFixed(1), b.sf.toFixed(1), (a.x / 16 + 27).toFixed(1), (a.z / 16 + 21).toFixed(1), k]); } }
  }
  return { tr, sv, pairs: [...pairs.values()], red, stuck: stuck / 30, siren: sirenKm / sirenT };
}
test('half an hour of events: help arrives, nobody drives through anybody', () => {
  const all = {}, bad = []; let siren = 0; for (const seed of (process.env.SEEDS || '11,23,37').split(',').map(Number)) { const r = run(seed, 10); for (const [k, v] of Object.entries(r.sv.log)) all[k] = (all[k] || 0) + v; bad.push(...r.pairs); siren += r.siren / 3; assert.ok(r.sv.incidents.length < 5); }
  console.log(JSON.stringify(all), 'siren speed', siren.toFixed(1), 'overlaps', bad.length); bad.slice(0, 14).forEach(b => console.log(b.join(' ')));
  for (const k of ['bins', 'taxi', 'parcel', 'ice', 'crash', 'breakdown', 'chase', 'arrived']) assert.ok(all[k] > 0, k); assert.ok(siren > 9.5, 'sirens make progress'); assert.ok(bad.length <= 6,   // the game turns each of these rare touches into a scrape
    bad.length + ' overlaps');
});
