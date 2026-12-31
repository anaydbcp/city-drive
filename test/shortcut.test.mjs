import test from 'node:test'; import assert from 'node:assert/strict';
import { buildNetwork } from '../src/network.js'; import { Traffic, pointOn } from '../src/traffic.js'; import { Courier } from '../src/courier.js'; import { CarPhysics } from '../src/car.js'; import { Upgrades } from '../src/upgrades.js'; import { Shortcut } from '../src/shortcut.js';
// The real roads, but nothing beside them: no walls, no railings, open ground in between
const tr = new Traffic(buildNetwork(), [{ half: 2, wide: 1, mass: 1 }], { count: 0 }), cells = new Map(), cell = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
for (const l of tr.links) for (let s = 0; s <= l.len; s += 2) { const p = pointOn(l, s, {}), q = { x: p.x, y: p.y, z: p.z }; for (const a of [-8, 0, 8]) for (const b of [-8, 0, 8]) { const k = cell(p.x + a, p.z + b); cells.get(k)?.push(q) ?? cells.set(k, [q]); } }
const ground = (x, z, top) => { let y = 0, road = false; for (const p of cells.get(cell(x, z)) || []) if (p.y <= top && p.y >= y && Math.hypot(p.x - x, p.z - z) < 4.5) { y = p.y; road = true; } return { y, kind: road ? 'road' : 'paved' }; }, solid = { hit: () => null };
const have = levels => { const up = new Upgrades(); Object.assign(up.levels, levels); up.charge.nitro = 1; return up; }, seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647, roads = tr.links.filter(l => !l.junction && l.len > 14);
/** Look for a jump on so many trips. */
function trips(levels, n, seed = 5, each) {
  const R = seeded(seed), co = new Courier(tr, { random: R }), cut = new Shortcut(co, { ground, solid, roof: () => 1e9 }), up = have(levels), found = []; for (let i = 0; i < n; i++) {
    const l = roads[Math.floor(R() * roads.length)], to = co.places[Math.floor(R() * co.places.length)], at = { link: l, s: l.len / 2 }, far = co.toGo(at, to); if (far < 350 || far > 1800) { i -= far < 1e8 ? 1 : 0; continue; } co.trail = co.lay(at, to); co.target = to; const p = co.trail.pts[0], me = { x: p.x, y: p.y, z: p.z, vx: p.ux * 14, vz: p.uz * 14, airborne: false, old: false };
    let turns = 0; do cut.step(up, me, 50); while ((cut.job || cut.on !== co.trail && !co.trail.jump) && ++turns < 2000); if (co.trail.jump) found.push(co.trail); each?.(co, cut, up, me);
  } return found;
}
test('who can use it, and with what', () => {
  assert.equal(Shortcut.able(have({ cut: 1 })), null); assert.equal(Shortcut.able(have({ springs: 3 })), null); assert.equal(Shortcut.able(have({ cut: 1, springs: 1 })).ways.length, 1); assert.equal(Shortcut.able(have({ cut: 1, springs: 1, glider: 1, twin: 1, nitro: 1 })).ways.length, 8);
  assert.ok(Shortcut.able(have({ cut: 1, springs: 3 })).hop > Shortcut.able(have({ cut: 1, springs: 1 })).hop); assert.equal(trips({ cut: 1, nitro: 3, glider: 3, engine: 3 }, 12).length, 0);
});
test('every jump shown is shorter and can be made, slow and fast, with only what the player has', () => {
  for (const levels of [{ cut: 1, springs: 1 }, { cut: 1, springs: 3, engine: 3 }, { cut: 1, springs: 2, twin: 1, glider: 2, nitro: 1 }]) {
    const all = trips(levels, 24); assert.ok(all.length > 1, 'only ' + all.length); for (const T of all) {
      const j = T.jump; assert.ok(j.gain > 30); if (!levels.twin) assert.ok(!j.way.twin && !j.way.wing && !j.way.nitro); for (let i = 1; i < T.pts.length; i++) assert.ok(T.pts[i].left < T.pts[i - 1].left);
      for (const k of [.6, 1, 1.3]) {   // the real car over the pad
        const can = Shortcut.able(have(levels)), c = new CarPhysics(ground, solid, 0, 0, 0), cut = new Shortcut({ trail: T, tr }, { ground, solid, roof: () => 1e9 }), S = Math.sin(j.face), C = Math.cos(j.face); c.reset(); c.setMode(false); Object.assign(c, { x: j.x, y: j.y, z: j.z, yaw: j.face, vx: S * j.v * k, vz: C * j.v * k, top: can.top, most: can.top + can.over, zeal: can.zeal });
        for (let i = 0; i < 4; i++) c.step(1 / 120, 1, 0); const aim = cut.pad(c); assert.ok(aim); c.aim = aim; c.leap(can.hop); let twin = j.way.twin; for (let t = 0; t < 900 && (t < 5 || c.airborne); t++) { if (c.vy < 1) { if (twin) { twin = 0; c.leap(can.hop * .9); } else if (j.way.wing) c.wings = can.wings; } c.step(1 / 120, 1, 0); }
        assert.ok(Math.hypot(c.x - j.to.x, c.z - j.to.z) < 12 && Math.abs(c.y - j.to.y) < 3, `${k}: ${Math.hypot(c.x - j.to.x, c.z - j.to.z)} m off`);
      }
    }
  }
});
test('the arrows follow what the player has: a jump goes when the springs do', () => {
  let seen = 0; trips({ cut: 1, springs: 3 }, 16, 9, (co, cut, up, me) => { if (!co.trail.jump) return; seen++; const was = up.levels.springs; up.levels.springs = 0; cut.step(up, me); assert.ok(!co.trail?.jump); assert.equal(cut.cue(me, up), null); up.levels.springs = was; cut.step(up, me); }); assert.ok(seen);
});
test('in a race only on the last leg, so the halfway point is never jumped over', () => {
  const R = seeded(5), co = new Courier(tr, { random: R }), cut = new Shortcut(co, { ground, solid, roof: () => 1e9 }), up = have({ cut: 1, springs: 3 }); let last = 0; for (let i = 0; i < 40; i++) {
    const l = roads[Math.floor(R() * roads.length)], [a, b] = [0, 0].map(() => co.places[Math.floor(R() * co.places.length)]), at = { link: l, s: l.len / 2 }; if (a === b || co.toGo(at, a) > 1500 || co.toGo(at, b) > 1500 || co.toGo(at, b) < 350) continue;
    for (const course of [[a, b], [b]]) { co.course = course; co.trail = co.route(at, course); if (!co.trail) continue; const p = co.trail.pts[0], me = { x: p.x, y: p.y, z: p.z, vx: p.ux * 14, vz: p.uz * 14, old: false }; let n = 0; do cut.step(up, me, 50); while (cut.job && ++n < 2000); if (course.length > 1) assert.ok(!co.trail.jump); else if (co.trail.jump) { last++; assert.equal(co.trail.via === b, true); } }
  } assert.ok(last);
});
