import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, LANE, pointOn } from '../src/traffic.js'; import { Services } from '../src/services.js';
const net = buildNetwork(), models = [{ half: 1.95, wide: 1.05, mass: 1 }, { half: 2.1, wide: 1.05, mass: 1.2 }, { half: 2.55, wide: 1.05, mass: 2.2 }], FPS = 60, COUNT = 66;
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** A player driving about town at `speed`; each(tr, player, step) looks on. */
function town(seed, speed, seconds, each) {
  const random = rng(seed), tr = new Traffic(net, models, { count: COUNT, random, near: 70, far: 330, busy: true }), P = { half: 2, wide: .95 }, q = {}; let link = tr.spawnable[Math.floor(random() * tr.spawnable.length)], s = 1;
  const go = dt => { s += speed * dt; while (s > link.len) { s -= link.len; link = link.next[Math.floor(random() * link.next.length)]; } pointOn(link, s, q); const n = Math.hypot(q.dx, q.dz); Object.assign(P, { x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.dx, q.dz), vx: q.dx / n * speed, vz: q.dz / n * speed }); }; go(0);
  for (let i = 0; i < 400 && tr.cars.length < COUNT; i++) tr.spawn(P, 26, 330); for (let k = 0; k < seconds * FPS; k++) { go(1 / FPS); tr.step(1 / FPS, P, () => false); each(tr, P, k); } return tr;
}
test('traffic jams form ahead of the player, both kinds, and clear by themselves', () => {
  const peaks = { stall: [], rush: [] }; let left = 0, held = 0;
  for (const seed of [3, 17, 29]) {
    let jam = null, peak = 0; const over = [];
    town(seed, 10, 300, (tr, P, k) => {
      if (tr.jam !== jam) { if (jam) { peaks[jam.kind].push(peak); over.push({ at: k, cars: tr.cars.filter(c => c.v < 1.5 && jam.lane.includes(c.link)).map(c => [c, c.x, c.z]) }); } jam = tr.jam; peak = 0; }
      if (jam && k % 10 === 0) peak = Math.max(peak, tr.cars.filter(c => c.v < 1.5 && jam.lane.includes(c.link)).length);
      for (const o of over) if (k - o.at === 60 * FPS) for (const [c, x, z] of o.cars) { held++; if (tr.cars.includes(c) && Math.hypot(c.x - x, c.z - z) < 20) left++; }
    });
  }
  console.log(JSON.stringify(peaks), { held, left }); const all = [...peaks.stall, ...peaks.rush].sort((a, b) => a - b);
  assert.ok(peaks.stall.length > 2 && peaks.rush.length > 2); assert.ok(all[all.length >> 1] >= 7, 'a real queue: ' + all); assert.ok(held > 30); assert.ok(left <= held * .03, `${left} of ${held} still there a minute later`);
});
test('a queue comes to rest from the front to the back, and moves off one car after another', () => {
  const tr = new Traffic(net, models, { count: 0, random: rng(5) }), ok = l => l.piece.name === 'road-straight' && !l.junction && l.speed >= 15 && l.next.length === 1, run = tr.spawnable.map(l => { const r = [l]; while (r.length < 7 && ok(r.at(-1)) && !r.includes(r.at(-1).next[0])) r.push(r.at(-1).next[0]); return r; }).find(r => r.length === 7 && r.every(ok)); assert.ok(run, 'a long straight');
  const cars = [5, 4, 3, 2, 1, 0].map(i => tr.spawn(null, 0, 1e9, null, { link: run[i], s: 8, tries: 1, type: 0 })); assert.ok(cars.every(Boolean)); cars[0].v = 0; cars[0].stall = 14; cars.forEach(c => c.stuck = -99);   // nobody overtakes here
  const rest = [], off = []; let warned = 0; for (let k = 0; k < 40 * FPS; k++) { tr.step(1 / FPS, null); cars.forEach((c, i) => { if (c.v < .1) rest[i] ??= k / FPS; if (rest[i] !== undefined && k / FPS > 13 && c.v > .5) off[i] ??= k / FPS; if (i && c.warn) warned++; }); }
  console.log('at rest', rest.map(t => t.toFixed(1)).join(' '), '| off again', off.map(t => t.toFixed(1)).join(' ')); assert.equal(off.length, 6); assert.ok(warned > 0, 'hazard lights at the tail');
  for (let i = 1; i < 6; i++) { assert.ok(rest[i] > rest[i - 1], 'the queue grows backwards'); const lag = off[i] - off[i - 1]; assert.ok(lag > .2 && lag < 4, 'lag ' + lag); }
});
test('no jam lasts for good, nobody runs into anybody, there is always a way past, and horns are rare', () => {
  let worst = 0, most = 0, horns = 0, seconds = 0; const hits = new Set();
  for (const seed of [41, 53, 67]) {
    const idle = new Map(), honked = []; town(seed, 14, 400, (tr, P, k) => {
      most = Math.max(most, tr.cars.length); for (const e of tr.events.splice(0)) if (e.type === 'horn' && !e.car.meet && !e.car.dodge) honked.push(k / FPS);
      for (const c of tr.cars) { const t = c.v < .1 && c.state === 'drive' ? (idle.get(c.id) || 0) + 1 / FPS : 0; idle.set(c.id, t); worst = Math.max(worst, t); assert.ok(!(c.stall > 0) || !c.link.taken, 'never on a parcel'); }
      if (k % 6 === 0) for (let i = 0; i < tr.cars.length; i++) for (let j = i + 1; j < tr.cars.length; j++) { const a = tr.cars[i], b = tr.cars[j]; if (Math.abs(a.x - b.x) < 6 && Math.abs(a.z - b.z) < 6 && Math.abs(a.y - b.y) < 2) { const hit = Traffic.collide({ ...a }, { ...b }); if (hit && hit.depth > .3) hits.add(`${seed}:${a.id}/${b.id}`); } }
    }); horns += honked.length; seconds += 400; for (let i = 1; i < honked.length; i++) assert.ok(honked[i] - honked[i - 1] > 5, 'two at once');
  }
  console.log({ worst: worst.toFixed(0), most, horns, seconds, hits: [...hits] }); assert.ok(worst < 120, 'longest wait ' + worst); assert.ok(most <= COUNT + 18); assert.ok(horns < seconds / 40); assert.ok(hits.size <= 1); assert.ok(LANE * 2 - 2 * 1.05 > 1.9 + .5, 'a car fits between two queues');
});
test('a car knocked out of its lane in the middle of a queue finds its way back in', () => {
  const tr = new Traffic(net, models, { count: 0, random: rng(5) }), l = tr.spawnable.find(l => l.len > 15 && !l.next[0].j && l.next[0].len > 15 && !l.next[0].next[0].j && l.next[0].next[0].len > 15), run = [l.next[0].next[0], l.next[0], l], [a, b, c] = run.map(link => tr.spawn(null, 0, 1e9, null, { link, s: 8, tries: 1, type: 0 }));
  a.v = 0; a.stall = 40; for (const q of [a, b, c]) q.stuck = -99; for (let k = 0; k < 10 * FPS; k++) tr.step(1 / FPS, null); assert.ok(b.v < .1 && c.v < .1 && Math.hypot(b.x - c.x, b.z - c.z) < 9, 'a tight queue');
  tr.crash(b); let back = null; for (let k = 0; k < 20 * FPS; k++) { tr.step(1 / FPS, null); if (b.state === 'drive') back ??= k / FPS; } assert.ok(back !== null && back < 15, 'back after ' + back);
});
test('with sirens, breakdowns and knocks as well, and the player parked by the road, everything comes loose again', () => {
  const kinds = [['taxi', 2, 2], ['van', 2.1, 2], ['car', 2, 5.3], ['delivery', 2.47, 1.3], ['police', 2.32, .9], ['garbage-truck', 2.62, 1.3], ['ambulance', 2.47, .35], ['firetruck', 2.55, .35], ['truck-flat', 2.06, 0], ['runner', 2.18, 0]].map(([role, half, weight]) => ({ role, half, weight, wide: 1.05, mass: half > 2.4 ? 2.3 : 1.3 }));
  let seen = 0, long = 0, worst = 0; for (const seed of [17, 53]) {
    const random = rng(seed), tr = new Traffic(net, kinds, { count: COUNT, random, near: 70, far: 330, busy: true }), sv = new Services(tr, { random, zone: l => 'HSDW'[(l.piece.x + l.piece.z) % 4 & 3] }); let l; do l = tr.spawnable[Math.floor(random() * tr.spawnable.length)]; while (l.next[0].j || l.prev[0]?.j || l.piece.layer);
    const q = pointOn(l, l.len / 2), n = Math.hypot(q.dx, q.dz), P = { x: q.x - q.dz / n * 7, y: q.y, z: q.z + q.dx / n * 7, yaw: Math.atan2(q.dx, q.dz), vx: 0, vz: 0 }, view = p => Math.hypot(p.x - P.x, p.z - P.z) < 160 && (p.x - P.x) * Math.sin(P.yaw) + (p.z - P.z) * Math.cos(P.yaw) > 0, at = new Map(); sv.visible = view; for (let i = 0; i < 400 && tr.cars.length < COUNT; i++) tr.spawn(P, 26, 330);
    for (let k = 0; k < 420 * FPS; k++) {
      tr.step(1 / FPS, P, view); sv.step(1 / FPS, P); tr.events.length = sv.events.length = 0;
      for (const c of tr.cars) if (c.state === 'drive' && !c.parked && c.v > 2) for (const o of tr.cars) if (o !== c && (o.state === 'drive' || o.state === 'crash') && (c.siren || !o.siren) && Math.abs(c.y - o.y) < 2 && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) { const hit = Traffic.collide({ ...c }, { ...o }); if (hit && hit.depth > .3) { tr.crash(o); Traffic.collide(c, o); c.v = Math.hypot(c.vx, c.vz); } }   // as main.js does it
      if (k % FPS === 0) for (const c of tr.cars) { const a = at.get(c); if (!a || Math.hypot(c.x - a[0], c.z - a[1]) > 1 || c.parked || c.wreck || c.state === 'tow' || c.state === 'hound') { at.set(c, [c.x, c.z, k]); continue; } const t = (k - a[2]) / FPS; seen++; if (t > 120) long++; worst = Math.max(worst, t); }
    }
  }
  console.log({ worst: worst.toFixed(0), overTwoMinutes: (long / seen * 100).toFixed(2) + '%' }); assert.ok(worst < 270, 'longest ' + worst); assert.ok(long < seen * .02);
});
test('a step stays cheap with the jams in it', () => {
  const T = []; const now = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; }; let t = now(); town(11, 18, 90, (tr, P, k) => { if (k % 600 === 599) { const n = now(); T.push((n - t) / 600); t = n; } }); T.sort((a, b) => a - b); console.log('ms a step', T.map(v => v.toFixed(2)).join(' ')); assert.ok(T[T.length >> 1] < 2, 'median ' + T[T.length >> 1]);
});
