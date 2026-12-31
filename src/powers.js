// What the upgrades do to the car and to everybody near it. No rendering, so it can be tested in node: what there is to see and hear
// goes out as events. See upgrades.js for what the player has and how much of it is left.
import { UPGRADES, N } from './upgrades.js';
import { Traffic } from './traffic.js';
import { TOP_SPEED } from './car.js';

const PUDDLES = 8, HITCH = 1.9, near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const BALL = { chain: [0, 4.4, 5, 5.6], r: [0, .6, .74, .9], mass: [0, 1.6, 2.5, 3.6] };
/** The ball on its chain: a weight that can go anywhere the chain lets it. */
export class Ball {
  constructor(ground, solid) { Object.assign(this, { ground, solid, level: 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, w: 0, r: 0, half: 0, wide: 0, mass: 1, down: 0, hx: 0, hy: 0, hz: 0, hits: true }); }
  set(level, car) { if (level === this.level) return; const was = this.level; this.level = level; this.r = this.half = this.wide = BALL.r[level]; this.mass = BALL.mass[level]; if (!was && level) this.rest(car); }
  /** Lying behind the car. */
  rest(car) { const L = BALL.chain[this.level] * .9 + HITCH; this.x = this.px = car.x - Math.sin(car.yaw) * L; this.z = this.pz = car.z - Math.cos(car.yaw) * L; this.y = this.py = car.y + this.r; this.vx = car.vx; this.vz = car.vz; this.vy = 0; }
  step(car, dt) {
    if (!this.level) return; this.px = this.x; this.py = this.y; this.pz = this.z; const r = this.r, L = BALL.chain[this.level], hx = this.hx = car.x - Math.sin(car.yaw) * HITCH, hy = this.hy = car.y + .55, hz = this.hz = car.z - Math.cos(car.yaw) * HITCH;
    this.vy -= 26 * dt; const drag = Math.exp(-(this.down ? .9 : .12) * dt); this.vx *= drag; this.vz *= drag; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.down = 0;
    const g = this.ground(this.x, this.z, this.y - r + 1.4); if (this.y - r < g.y && g.kind !== 'water') { this.y = g.y + r; if (this.vy < 0) this.vy *= this.vy < -4 ? -.3 : 0; this.down = 1; }
    const h = this.solid?.hit(this.x, this.z, r, this.y - r, r * 1.6); if (h) { this.x += h.nx * h.depth; this.z += h.nz * h.depth; const v = this.vx * h.nx + this.vz * h.nz; if (v < 0) { this.vx -= 1.5 * v * h.nx; this.vz -= 1.5 * v * h.nz; } }
    const dx = this.x - hx, dy = this.y - hy, dz = this.z - hz, d = Math.hypot(dx, dy, dz); if (d > 22) return this.rest(car); if (d <= L) return;   // slack
    const nx = dx / d, ny = dy / d, nz = dz / d; this.x = hx + nx * L; this.y = Math.max(hy + ny * L, this.down ? this.y : -99); this.z = hz + nz * L;
    const out = (this.vx - car.vx) * nx + (this.vy - car.vy) * ny + (this.vz - car.vz) * nz; if (out > 0) { this.vx -= out * nx; this.vy -= out * ny; this.vz -= out * nz; }
  }
}

export class Powers {
  /** hooks: adopt(guest) -> a car this game runs from now on, or null; blame(car, power): the player did that; tell(message) to the players nearby */
  constructor(up, car, traffic, services, { ground, solid, roof, hooks = {}, random = Math.random }) {
    Object.assign(this, { up, car, tr: traffic, sv: services, ground, solid, hooks, random, events: [], puddles: Array.from({ length: PUDDLES }, () => ({ x: 0, y: 0, z: 0, r: 0, left: 0, n: 0 })), slot: 0, ball: new Ball(ground, solid), t: 0, slid: 0, off: 0, kick: 0, kicked: 0, shut: 0, mark: -9, pass: 0, struck: -9, wings: false, flown: 0, idle: false });
    car.roof = roof || null;
  }
  /** While the cards are up, and for a moment after: no arrests and no bills. */
  get shield() { return this.shut > 0; }
  /** An arrest: the car is an ordinary one again. The start of a race: everything in use stops, and carries on from the line. */
  rest() { const c = this.car; c.top = TOP_SPEED; c.zeal = 1; c.heft = N.heft[0]; c.thrust = 0; c.wings = 0; this.wings = false; this.slid = this.kick = this.pass = 0; this.up.douse(); this.up.lit = 0; this.ball.set(0, c); }
  clear() { this.up.clear(); this.rest(); this.shut = 0; for (const p of this.puddles) p.left = 0; }

  // ---- the number keys
  press(n) {
    const id = this.up.on(n), { car, up } = this; if (!id || this.idle) return null;
    if (id === 'nitro') { if (!up.light()) return this.say('dud', id); this.say('light'); return id; }
    if (id === 'glider') { if (!car.airborne) return this.say('dud', id); this.wings = !this.wings; this.say('wings', this.wings); return id; }
    if (id === 'springs') { if (car.airborne || !up.ready(id)) return this.say('dud', id); up.spend(id); car.leap(N.hop[up.has(id)]); this.say('hop'); return id; }
    if (id === 'oil') { if (!up.spend(id)) return this.say('dud', id); this.spill(); return id; }
    if (!up.spend(id)) return this.say('dud', id); this.horn(); return id;
  }
  release(n) { if (this.up.on(n) === 'nitro') this.up.douse(); }
  say(type, what = null) { this.events.push({ type, what }); return null; }

  // ---- all the time
  /** Every step of the car, right after it has moved. idle: an arrest. */
  step(dt, idle = false) {
    const { up, car } = this, l = up.levels; this.t += dt; this.shut = Math.max(0, this.shut - dt); if (idle) { if (!this.idle) { this.rest(); this.idle = true; } car.touch = 0; return; } this.idle = false;
    const v = Math.abs(car.speed), sliding = !car.airborne && v > 9 && (car.old ? car.drift > .45 : Math.abs(car.slip) > .2 * v); up.step(dt, sliding, car.airborne);
    if (sliding) { this.slid += dt; this.off = 0; } else if (this.slid && (this.off += dt) > .1) { if (l.drift && this.slid > .6 && !car.airborne) { this.kick = .35; this.kicked = N.kick[l.drift] * Math.min(1, .4 + this.slid / 3); this.say('kick', Math.min(1, this.slid / 1.8)); } this.slid = 0; }
    this.kick = Math.max(0, this.kick - dt); const fire = up.fire, top = car.top = TOP_SPEED + N.top[l.engine]; car.zeal = N.zeal[l.engine]; car.heft = N.heft[l.bull]; car.thrust = (fire ? N.thrust : 0) + (this.kick > 0 ? this.kicked / .35 : 0); car.most = top + (fire ? N.over[l.nitro] : 0) + (this.kick > 0 ? 8 : 0);
    if (!car.airborne) { if (this.wings) { this.wings = false; this.say('wings', false); } this.flown = 0; } else this.flown += dt; car.wings = this.wings ? l.glider : 0;
    if (car.touch) { if (l.shock && car.touch > 9) this.quake(car.touch); car.touch = 0; }
    this.ball.set(l.ball, car); if (l.ball) { this.ball.step(car, dt); this.swing(); }
  }
  /** Half as often: near misses, and who is driving through the oil. */
  slow(dt, extra = []) {
    const { car, up, tr } = this; if (up.has('nitro') && !this.idle) {
      if (this.pass > 0 && (this.pass -= dt) <= 0 && this.struck < this.mark) { up.fill(N.miss); this.say('miss'); }
      if (!car.airborne && Math.abs(car.speed) > 14) for (const list of [tr.cars, extra]) for (const c of list) { const dx = c.x - car.x, dz = c.z - car.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || c.brushed > this.t || Math.abs(c.y - car.y) > 1.5) continue; const d = Math.hypot(dx, dz); if (d < 3.7 && Math.hypot(c.vx - car.vx, c.vz - car.vz) > 13) { c.brushed = this.t + 5; if (this.pass <= 0) { this.pass = .3; this.mark = this.t; } } }
    }
    for (const p of this.puddles) {
      if (p.left <= 0) continue; p.left -= dt; for (const c of tr.cars) { const dx = c.x - p.x, dz = c.z - p.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || c.v < 4 || c.air || c.state === 'tow' || c.oiled > this.t || Math.abs(c.y - p.y) > 1.6 || dx * dx + dz * dz > (p.r + c.wide * .6) ** 2) continue; this.slip(c); }
    }
  }
  touched(c) { this.struck = this.t; if (c) c.links = 0; }

  // ---- oil and electricity
  spill() { const { car, up } = this, x = car.x - Math.sin(car.yaw) * 3.1, z = car.z - Math.cos(car.yaw) * 3.1; const p = this.pour(x, car.y, z, 2.3 + .35 * up.has('oil')); if (p) { this.say('oil', p); this.hooks.tell?.({ k: 'oil', x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), r: +p.r.toFixed(1) }); } }
  pour(x, y, z, r) { const g = this.ground(x, z, y + 1.6); if (g.kind === 'water') return null; const p = this.puddles[this.slot = (this.slot + 1) % PUDDLES]; Object.assign(p, { x, y: g.y, z, r, left: N.slick }); p.n++; return p; }
  slip(c) {
    c.oiled = this.t + 3; const way = this.random() < .5 ? -1 : 1; if (c.hunting || c.homing) { this.tr.unleash(c); c.stun = Math.max(c.stun, 2.2); c.slick = 1.5; c.out = this.t + 2.4; c.w = way * 4.6; } else { this.tr.crash(c); if (c.state !== 'crash') return; c.w = way * 3.8; }
    this.events.push({ type: 'slip', what: c });
  }
  horn() { const n = this.up.has('emp'); this.zap(this.car.x, this.car.y, this.car.z, N.emp[n], N.stall[n]); this.hooks.tell?.({ k: 'emp', x: +this.car.x.toFixed(1), y: +this.car.y.toFixed(1), z: +this.car.z.toFixed(1), n }); }
  /** Every police car within reach comes to a stop. */
  zap(x, y, z, reach, secs) {
    let n = 0; for (const c of this.tr.cars) if (c.role === 'police' && !c.wreck && Math.hypot(c.x - x, c.z - z) < reach && Math.abs(c.y - y) < 14) { n++; c.out = this.t + secs; c.dead = secs; if (c.hunting && !c.post || c.state === 'hound') { this.tr.unleash(c); c.stun = Math.max(c.stun, secs); } else if (c.state === 'drive') c.stall = Math.max(c.stall, secs); }
    this.events.push({ type: 'emp', what: { x, y, z, reach, n } }); return n;
  }

  // ---- brute force
  /** A car that has been hit goes further than it should. */
  ram(c, hit) {
    const l = this.up.has('bull'); if (!l || this.idle || hit.power < 3.5 || c.state === 'tow' || c.shoved > this.t) return; c.shoved = this.t + .6; const { car } = this, d = near(c, car) || 1, k = hit.power * N.shove[l]; c.vx += (c.x - car.x) / d * k; c.vz += (c.z - car.z) / d * k; c.w += (this.random() - .5) * l * 1.6;
    this.tr.launch(c, 1.4 * l + hit.power * .22, hit.power > 12 && l > 1 ? this.random() < .5 ? 1 : -1 : 0); this.events.push({ type: 'ram', what: hit });
  }
  /** One car has just knocked into another. Returns how many are in the chain now. */
  bounce(c, o, hit) {
    const l = this.up.has('pinball'), n = (c.links || 0) + 1; if (!l || this.idle || n > N.links[l] || hit.power < 2.4 || o.state === 'tow' || o.pinned > this.t) return 0; o.links = n; o.pinned = this.t + 1.2; if (o.state !== 'parked') this.tr.crash(o);
    const d = near(c, o) || 1, k = 3 + hit.power * .45 + n; o.vx += (o.x - c.x) / d * k; o.vz += (o.z - c.z) / d * k; this.tr.launch(o, 3 + n * .8 + hit.power * .18, n > 2 ? this.random() < .5 ? 1 : -1 : 0); this.events.push({ type: 'pin', what: { x: hit.x, y: hit.y, z: hit.z, n } }); return n;
  }
  /** Coming down hard: everything around goes the other way. */
  quake(speed) {
    const { car, tr } = this, l = this.up.has('shock'), R = N.ring[l], f = Math.min(1.4, speed / 16), hit = c => {
      if (c.gone || c.state === 'tow' || Math.abs(c.y - car.y) > 2.5) return; const dx = c.x - car.x, dz = c.z - car.z; if (dx > R || dx < -R || dz > R || dz < -R) return; const d = Math.hypot(dx, dz) || 1, k = 1 - d / R; if (k <= 0) return; if (c.guest && !(c = this.hooks.adopt?.(c))) return;
      const power = (5 + 15 * k) * f; if (c.state === 'parked') { c.moved = true; c.asleep = false; c.by = 0; } else tr.crash(c, 14); c.vx += dx / d * power; c.vz += dz / d * power; c.w += (this.random() - .5) * 5; tr.launch(c, (3 + 6 * k) * f, 0); this.hooks.blame?.(c, power * .6);
    };
    for (const c of [...tr.cars]) hit(c); for (const c of tr.parked) hit(c); for (const c of [...tr.guests]) hit(c); this.events.push({ type: 'quake', what: { x: car.x, y: car.y, z: car.z, r: R, k: f } });
  }
  /** Whatever the ball runs into. */
  swing() {
    const b = this.ball, { tr } = this; for (const list of [tr.cars, tr.parked, tr.guests]) for (let i = list.length - 1; i >= 0; i--) {
      let c = list[i]; const dx = c.x - b.x, dz = c.z - b.z; if (dx > 5 || dx < -5 || dz > 5 || dz < -5 || c.gone || c.state === 'tow' || Math.abs(c.y + .7 - b.y) > 1.9) continue;
      const v = Math.hypot(b.vx - c.vx, b.vz - c.vz), y = b.y; b.y = c.y; b.w = 0;
      if (c.guest || v < 2.5 && c.state !== 'parked') { const hit = Traffic.collide(b, SOLID(c)); b.y = y; if (!hit || !c.guest || hit.power < 2.5 || !(c = this.hooks.adopt?.(c))) continue; c.vx += hit.nx * hit.power * .7; c.vz += hit.nz * hit.power * .7; this.smack(c, hit); continue; }
      const hit = Traffic.collide(b, c); b.y = y; if (!hit) continue; if (c.state === 'parked') { c.moved = true; c.asleep = false; c.by = 0; } if (hit.power < 1.5) continue; this.smack(c, hit);
    }
  }
  smack(c, hit) { const b = this.ball, l = b.level; if (c.state !== 'parked') this.tr.crash(c, hit.power); this.tr.launch(c, 1.5 * l + hit.power * .25, hit.power > 14 && l > 1 ? 1 : 0); this.events.push({ type: 'smack', what: hit }); this.hooks.blame?.(c, hit.power, true); }
}
/** A stand-in to bump against without moving the real one. */
const dummy = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0, mass: 1, half: 1, wide: 1 }, SOLID = c => { for (const k in dummy) dummy[k] = c[k]; return dummy; };
export { UPGRADES, N };
