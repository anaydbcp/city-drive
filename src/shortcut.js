// The Shortcut upgrade: looks for jumps off the road the player is following that land further along it, tries each one out with the
// real driving model and whatever the player owns right now, and lays the trail over the best. The take-off is a launch pad: hopping on it
// sends the car off the right way at the right speed. No rendering, so it can be tested in node.
import { CarPhysics, TOP_SPEED } from './car.js';
import { N } from './upgrades.js';
import { pointOn } from './traffic.js';

const STEP = 4, AHEAD = 260, LEAD = 6;                // metres between the points of the trail; how many of them to look at, and how many to leave the player time for
const WORTH = 35, TRIES = 40, HOLD = 17;              // metres it has to save; how many to try out; cornering to plan for
const LEAN = [0, .22, -.22, .45, -.45, .7, -.7], FALL = 24, SLOW = .5, EARLY = .45;   // how far off the lane a pad may send the car; what share of the planned speed the car has to bring; how many seconds before the pad the key counts
const COST = { twin: 15, wing: 25, nitro: 20 };       // metres more it has to save for every extra key

export class Shortcut {
  /** roof(x, z, y): the underside of whatever is overhead */
  constructor(courier, { ground, solid, roof }) { Object.assign(this, { courier, ground, solid, roof, code: '', on: null, job: null, tried: new Map() }); this.car = new CarPhysics(ground, solid, 0, 0, 0); this.car.roof = roof; }
  /** What this player can do, or null if they cannot jump at all. */
  static able(up, old = false) {
    const l = up.levels; if (!l.cut || !l.springs) return null; const ways = []; for (const nitro of l.nitro ? [0, 1] : [0]) for (const wing of l.glider ? [0, 1] : [0]) for (const twin of l.twin ? [0, 1] : [0]) ways.push({ nitro, wing, twin, cost: nitro * COST.nitro + wing * COST.wing + twin * COST.twin });
    return { hop: N.hop[l.springs], top: TOP_SPEED + N.top[l.engine], zeal: N.zeal[l.engine], over: N.over[l.nitro], wings: l.glider, ways, old };
  }
  /** Up to `ms` milliseconds of looking. up: the player's upgrades; me: their car. In a race only on the last leg, so that no jump leads past the halfway point. */
  step(up, me, ms = .8) {
    const { courier: work } = this, T = work.trail, code = up.code + !!me.old; if (code !== this.code) { this.code = code; this.can = Shortcut.able(up, me.old); this.tried.clear(); this.job = this.on = null; if (T?.jump) this.straight(); return; }
    if (T?.jump && T.at > T.jump.end + 1 && !me.airborne) T.jump = null; if (!this.can || work.course?.length > 1 || !T || T.jump) { this.job = null; return; }
    if (this.on !== T || this.job && T.at > this.job.from + 40) { this.on = T; this.job = this.plan(T, me, up); } if (!this.job) { if (T.at > this.next) this.on = null; return; }
    const end = performance.now() + ms; do { const r = this.job.next(); if (r.done) { this.job = null; if (r.value && work.trail === T && T.at < r.value.at - 3) work.trail = r.value.trail; return; } } while (performance.now() < end);
  }
  /** Back to the ordinary way. */
  straight() { this.courier.trail = null; this.courier.think = 0; }

  /** How fast the player is likely to be at every point: the corners slow them down, and so does the engine. */
  speeds(T, from, to, v) {
    const { pts } = T, { zeal, top } = this.can, most = [], out = []; for (let i = from; i <= to; i++) { const a = pts[Math.max(from, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], turn = Math.abs(Math.atan2(a.ux * b.uz - a.uz * b.ux, a.ux * b.ux + a.uz * b.uz)); most.push(Math.min(top, turn > .02 ? Math.sqrt(HOLD * 2 * STEP / turn) : top)); }
    for (let i = most.length - 2; i >= 0; i--) most[i] = Math.min(most[i], Math.sqrt(most[i + 1] ** 2 + 2 * 14 * STEP)); v = Math.max(12, v); for (let i = 0; i < most.length; i++) { v = Math.min(most[i], v); out.push(v); const a = Math.max(0, Math.min(11, 250 / v) * zeal - 1.5) * Math.max(0, 1 - (v / top) ** 6); v = Math.sqrt(v * v + 2 * a * STEP); } return out;
  }
  /** Every take-off worth a thought, roughly; then the best of them for real. */
  * plan(T, me, up) {
    const { pts } = T, from = T.at, to = Math.min(pts.length - 14, from + AHEAD), found = [], v = this.speeds(T, from, Math.max(from, to), Math.hypot(me.vx, me.vz)), burn = up.charge.nitro > .55 || !!this.sure; this.next = from + AHEAD / 2;
    for (let i = from + LEAD; i <= to; i += 2) for (const lean of LEAN) {
      const s = this.start(T, i, lean, v[i - from]); if (!s) continue; for (const way of this.can.ways) {
        if (way.nitro && (!burn || i - from < 16)) continue; const speed = way.nitro ? Math.min(s.v + 9, this.can.top + this.can.over * .6) : s.v, key = [s.x.toFixed(), s.y.toFixed(), s.z.toFixed(), s.yaw.toFixed(1), (speed / 4).toFixed(), way.nitro + 2 * way.wing + 4 * way.twin, T.site.x, T.site.z].join(); if (this.tried.get(key) === 0) continue;
        const e = this.arc(s, speed, way); if (e) { const gain = T.pts[i].left - e.dist - e.left - way.cost; if (gain > WORTH) found.push({ ...s, i, v: speed, way, gain, key }); } yield;
      }
    }
    found.sort((a, b) => b.gain - a.gain); const seen = []; let n = 0; for (const c of found) { if (n >= TRIES) break; if (seen.some(o => Math.abs(o.i - c.i) < 3 && o.way === c.way && Math.abs(o.yaw - c.yaw) < .1)) continue; const ok = yield* this.prove(c, T); n++; if (!ok) { seen.push(c); if (this.tried.size > 4000) this.tried.clear(); this.tried.set(c.key, 0); continue; } return this.lay(T, c, ok); } return null;
  }
  /** A pad on the lane at point i that turns the car by `lean`, or null if there is no room for one. */
  start(T, i, lean, v) { const p = T.pts[i], yaw = Math.atan2(p.ux, p.uz); return this.clear(p.x, p.y, p.z, yaw) ? { x: p.x, y: p.y, z: p.z, face: yaw, yaw: yaw + lean, v: lean ? Math.min(v, 40) : v } : null; }
  clear(x, y, z, yaw) { const g = this.ground(x, z, y + 1.2); return g.kind === 'road' && Math.abs(g.y - y) < .7 && ![0, 1, -1].some(o => this.solid.hit(x + Math.sin(yaw) * o, z + Math.cos(yaw) * o, .97, g.y + .1, 1.4)); }
  /** A quick look at where a jump comes down, and how much road is left from there. */
  arc(s, v, way) {
    const { hop, wings } = this.can, S = Math.sin(s.yaw), C = Math.cos(s.yaw), dt = .07; let { x, y, z } = s, vy = hop + Math.max(0, Math.min(16, (this.ground(x + S * 2, z + C * 2, y + 1.6).y - this.ground(x - S * 2, z - C * 2, y + 1.6).y) / 4 * v)), twin = way.twin, t = 0;
    for (; t < 7; t += dt) {
      if (twin && vy < 1) { vy = hop * N.twin; twin = 0; } vy -= FALL * dt; if (way.wing && !twin && vy < -(8.5 - 2 * wings)) vy = -(8.5 - 2 * wings); x += S * v * dt; z += C * v * dt; const was = y; y += vy * dt; if (this.solid.hit(x, z, 1, Math.min(y, was) + .1, 1.5)) return null; if (vy > 0) { if (this.roof(x, z, was + .5) < y + 1.7) return null; continue; }
      const g = this.ground(x, z, was + .9); if (y > g.y) continue; if (g.kind !== 'road' || t < .5) return null; const left = this.left(x, g.y, z, s.yaw); return left === null ? null : { x, y: g.y, z, dist: t * v, left };
    } return null;
  }
  /** Metres of road from here to where the trail is going, if there is a lane to follow. */
  left(x, y, z, yaw, site = this.courier.trail?.site) { const at = site && this.courier.tr.laneAt(x, y, z, 5.5, yaw); if (!at) return null; const p = this.where(at); if (Math.abs(p.y - y) > 1.6 || p.ux * Math.sin(yaw) + p.uz * Math.cos(yaw) < .25) return null; const d = this.courier.toGo(at, site); this.at = at; return d < 1e8 ? d : null; }
  where({ link, s }) { const p = pointOn(link, s, {}), L = Math.hypot(p.dx, p.dz) || 1; return { x: p.x, y: p.y, z: p.z, ux: p.dx / L, uz: p.dz / L }; }

  /** The same jump with the real car: slower, faster, askew, earlier, later and beside the middle, with quick and slow fingers. All of them have to come down well. */
  * prove(c, T) {
    let best = null; for (const [k, turn, along, side, late] of [[1, 0, 0, 0, .08], [SLOW, .12, 0, 0, .22], [Math.max(1.4, (this.can.top + this.can.over) / c.v), -.12, 0, 0, 0], [1, 0, 4, 1, .15], [1, 0, -4, -1, 0], [.75, .1, 2, -1, .25], [1.1, -.1, -2, 1, .1]]) { const e = yield* this.fly(c, c.v * k, turn, along, side, late); if (!e) return null; const left = this.left(e.x, e.y, e.z, e.yaw, T.site); if (left === null || left + e.dist > T.pts[c.i].left - WORTH * .6) return null; best ??= { ...e, left, at: this.at }; } return best;
  }
  * fly(c, v, turn, along, side, late) {
    const { car, can } = this, yaw = c.face + turn, S = Math.sin(yaw), C = Math.cos(yaw), path = [], x = c.x + S * along + C * side, z = c.z + C * along - S * side, g = this.ground(x, z, c.y + 1.4); if (g.kind !== 'road' || Math.abs(g.y - c.y) > 1.6) return null; car.setMode(can.old); car.reset();
    Object.assign(car, { x, y: g.y, z, yaw, vx: S * v, vz: C * v, top: can.top, zeal: can.zeal, most: can.top + can.over, wings: 0, thrust: 0, steer: 0, gear: 4, gas: 1 }); for (let i = 0; i < 4; i++) car.step(1 / 120, 1, 0); if (car.impact > 1 || car.airborne) return null; car.impact = car.touch = 0; car.aim = { yaw: c.yaw, v: c.v }; car.leap(can.hop); let twin = c.way.twin, wait = late, dist = 0;
    for (let n = 0; n < 900; n++) {
      if (n % 6 === 0) path.push([car.x, car.y, car.z]); if (car.vy < 1.5 && (wait -= 1 / 120) <= 0) { if (twin) { twin = 0; wait = late; car.leap(can.hop * N.twin); } else if (c.way.wing) car.wings = can.wings; } car.step(1 / 120, 1, 0); dist += Math.hypot(car.vx, car.vz) / 120; if (car.impact > 1.5 || car.y < -1) return null; if (n % 24 === 23) yield; if (car.airborne) continue;
      const land = { x: car.x, y: car.y, z: car.z, yaw: car.yaw, dist, path }; if (this.ground(car.x, car.z, car.y + 1).kind !== 'road') return null; car.wings = 0; const vl = Math.hypot(car.vx, car.vz); for (let i = 0; i < 36; i++) { car.step(1 / 120, -1, 0); if (car.impact > 6 || car.y < land.y - 3) return null; } return vl < 5 ? null : land;
    } return null;
  }
  /** Hopping close to the pad, roughly the right way and at roughly the right speed: this is where to go. */
  pad(car, reach = 4.5) {
    const j = this.courier.trail?.jump; if (!j) return null; const dx = car.x - j.x, dz = car.z - j.z, S = Math.sin(j.face), C = Math.cos(j.face), v = Math.hypot(car.vx, car.vz); return Math.abs(car.y - j.y) < 2.5 && dx * S + dz * C > -reach && dx * S + dz * C < 5 && Math.abs(dx * C - dz * S) < 3.2 && Math.cos(car.yaw - j.face) > .9 && v > j.v * SLOW ? { yaw: j.yaw, v: j.v } : null;
  }

  /** The trail again, now over the jump: along the road, through the air and on from where it comes down. */
  lay(T, c, e) {
    const rest = this.courier.lay(e.at, T.site); if (!rest) return null; const head = T.pts.slice(0, c.i + 1).map(p => ({ ...p }));
    const at = head.length - 1; let run = 0, last = e.path[0]; for (const q of e.path) { run += Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]); if (run >= STEP) { const n = Math.hypot(q[0] - last[0], q[2] - last[2]) || 1; head.push({ x: q[0], y: q[1], z: q[2], ux: (q[0] - last[0]) / n, uz: (q[2] - last[2]) / n, g: q[1] + .5, air: true }); run = 0; } last = q; }
    const end = head.length, all = [...head, ...rest.pts]; let left = rest.pts[0].left; for (let i = end - 1; i >= 0; i--) all[i].left = left += STEP;
    return { at, trail: { pts: all, at: Math.min(T.at, at), site: T.site, via: T.via, end: rest.end, jump: { at, end, x: c.x, y: c.y, z: c.z, face: c.face, yaw: c.yaw, v: c.v, way: c.way, to: { x: e.x, y: e.y, z: e.z, yaw: e.yaw }, gain: c.gain } } };
  }
  /** About to reach the pad: a key pressed now counts when the car is on it. */
  soon(car) {
    const j = this.courier.trail?.jump; if (!j) return false; const dx = j.x - car.x, dz = j.z - car.z, S = Math.sin(j.face), C = Math.cos(j.face), d = dx * S + dz * C, v = Math.hypot(car.vx, car.vz); return d >= 4.5 && d < v * EARLY && Math.abs(car.y - j.y) < 4 && Math.abs(dx * C - dz * S) < 3.2 && Math.cos(car.yaw - j.face) > .8 && v > j.v * SLOW;
  }
  /** Which key is wanted at this moment, if any. */
  cue(car, up) {
    const T = this.courier.trail, j = T?.jump; if (!j) return null; const d = (j.x - car.x) * Math.sin(j.face) + (j.z - car.z) * Math.cos(j.face), v = Math.max(5, Math.hypot(car.vx, car.vz)); if (car.airborne) return !car.aim || car.vy > 1.5 ? null : j.way.twin && !this.flown ? 'springs' : j.way.wing && !car.wings ? 'glider' : null;
    if (Math.hypot(j.x - car.x, j.z - car.z) > 90 || Math.abs(car.y - j.y) > 6) return null; if (j.way.nitro && d > 8 && d < 75 && !up.fire) return 'nitro'; return this.soon(car) || d < v * .1 + 3 && this.pad(car) ? 'springs' : null;
  }
}
