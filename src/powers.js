// What the upgrades do to the car and to everybody near it. No rendering, so it can be tested in node: what there is to see and hear
// goes out as events. See upgrades.js for what the player has and how much of it is left.
import { UPGRADES, N } from './upgrades.js';
import { Traffic } from './traffic.js';
import { TOP_SPEED } from './car.js';

const PUDDLES = 8, MINES = 9, SHOTS = 10, FUSES = 6, WRECKS = 6, HITCH = 1.9, SWERVE = .28, TURN = .45, PAST = 90, LANES = [4.8, 3.4], near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const BALL = { chain: [0, 4.4, 5, 5.6], r: [0, .6, .74, .9], mass: [0, 1.6, 2.5, 3.6] };
/** The ball on its chain: a weight that can go anywhere the chain lets it. */
export class Ball {
  /** side: how far beside the middle it is hooked on; long: share of the usual chain. */
  constructor(ground, solid, side = 0, long = 1) { Object.assign(this, { ground, solid, side, long, a: 0, level: 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, yaw: 0, w: 0, r: 0, half: 0, wide: 0, mass: 1, down: 0, hx: 0, hy: 0, hz: 0, hits: true }); }
  set(level, car) { if (level === this.level) return; const was = this.level; this.level = level; this.r = this.half = this.wide = BALL.r[level]; this.mass = BALL.mass[level]; if (!was && level) this.rest(car); }
  /** Lying behind the car. */
  rest(car) { const L = BALL.chain[this.level] * this.long * .9 + HITCH; this.x = this.px = car.x - Math.sin(car.yaw) * L; this.z = this.pz = car.z - Math.cos(car.yaw) * L; this.y = this.py = car.y + this.r; this.vx = car.vx; this.vz = car.vz; this.vy = 0; }
  /** whirl: radians a second to go round the car with, instead of being dragged along. */
  step(car, dt, whirl = 0) {
    if (!this.level) return; this.px = this.x; this.py = this.y; this.pz = this.z; const r = this.r, L = BALL.chain[this.level] * this.long, S = Math.sin(car.yaw), C = Math.cos(car.yaw);
    if (whirl) {
      this.a += whirl * dt; const R = 2.3 + r + L * .35, tx = car.x + Math.sin(this.a) * R, tz = car.z + Math.cos(this.a) * R, k = 1 - Math.exp(-13 * dt); this.vx = Math.cos(this.a) * whirl * R + car.vx; this.vz = -Math.sin(this.a) * whirl * R + car.vz; this.vy = 0; this.x += car.vx * dt; this.z += car.vz * dt; this.x += (tx - this.x) * k; this.z += (tz - this.z) * k; this.y += (car.y + r + .35 - this.y) * k;
      this.hx = car.x; this.hy = car.y + 1.5; this.hz = car.z; return;
    } this.a = Math.atan2(this.x - car.x, this.z - car.z);
    const hx = this.hx = car.x - S * HITCH + C * this.side, hy = this.hy = car.y + .55, hz = this.hz = car.z - C * HITCH - S * this.side;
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
    Object.assign(this, { up, car, tr: traffic, sv: services, ground, solid, hooks, random, events: [], puddles: Array.from({ length: PUDDLES }, () => ({ x: 0, y: 0, z: 0, r: 0, left: 0, n: 0 })), slot: 0, mines: Array.from({ length: MINES }, () => ({ x: 0, y: 0, z: 0, left: 0, wait: 0, n: 0 })), laid: 0, shots: Array.from({ length: SHOTS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, left: 0, spent: false })), shot: 0, gun: { yaw: 0, wait: 0, kick: 0 }, fuses: [], gates: [null, null], open: [false, false], gate: 0, ball: new Ball(ground, solid), pair: new Ball(ground, solid, .6, 1.4), past: Array.from({ length: PAST + 1 }, () => ({})), seen: 0, head: 0, beat: 0, spare: 12, row: 0, rowAt: -9, jolt: 0, cloud: 0, hold: 0, warped: false, foot: false, footAt: -9, downAt: -9, twice: false, dash: null, flip: null, back: null, t: 0, slid: 0, off: 0, kick: 0, kicked: 0, shut: 0, mark: -9, pass: 0, struck: -9, wings: false, flown: 0, idle: false });
    car.roof = roof || null;
  }
  /** While the cards are up, and for a moment after: no arrests and no bills. */
  get shield() { return this.shut > 0; }
  /** An arrest: the car is an ordinary one again. The start of a race: everything in use stops, and carries on from the line. */
  rest() { const c = this.car; c.aim = null; this.due = 0; c.top = TOP_SPEED; c.zeal = 1; c.heft = N.heft[0]; c.thrust = 0; c.wings = 0; this.wings = false; this.slid = this.kick = this.pass = this.row = this.cloud = 0; this.dash = this.flip = this.back = null; this.up.douse(); this.up.lit = 0; this.ball.set(0, c); this.pair.set(0, c); this.fuses.length = 0; for (const s of this.shots) s.left = 0; if (this.sv) this.sv.smoke = 0; this.forget(); }
  /** Rewind goes back no further than this: a parcel taken or delivered stays taken or delivered, and a halfway point stays passed. */
  forget() { this.seen = 0; }
  /** A new leg of a race: no portal leads from one to the other, and nothing is taken back. */
  leg() { this.forget(); this.gates = [null, null]; this.gate = 0; }
  clear() { this.up.clear(); this.rest(); this.shut = 0; for (const p of this.puddles) p.left = 0; for (const m of this.mines) m.left = 0; this.gates = [null, null]; this.gate = 0; }

  // ---- the number keys
  press(n) {
    const id = this.up.on(n), { car, up } = this; if (!id || this.idle) return null;
    if (id === 'nitro') { if (!up.light()) return this.say('dud', id); this.say('light'); return id; }
    if (id === 'glider') { if (!car.airborne) return this.say('dud', id); this.wings = !this.wings; this.say('wings', this.wings); return id; }
    if (id === 'springs') {
      if (car.airborne) { if (!up.has('twin') || this.twice) return this.say('dud', id); this.twice = true; car.leap(N.hop[up.has(id)] * N.twin); this.say('hop', 'twin'); return id; }
      if (!up.ready(id)) return this.say('dud', id); if (this.hooks.soon?.(car)) this.due = .6; else this.jump(); return id;
    }
    if (!up.ready(id) || this.back || this.flip && id !== 'oil' && id !== 'mine') return this.say('dud', id);
    const done = { oil: () => this.spill(), emp: () => this.horn(), dash: () => this.sidestep(), flip: () => this.turn(), back: () => this.rewind(), gate: () => this.portal(), mine: () => this.lay(), smoke: () => this.hide() }[id](); if (done === false) return this.say('dud', id); up.spend(id); return id;
  }
  jump() { const { up, car } = this; this.due = 0; if (!up.spend('springs')) return; this.twice = false; car.aim = this.hooks.pad?.(car) || null; car.leap(N.hop[up.has('springs')]); this.say('hop'); }
  release(n) { if (this.up.on(n) === 'nitro') this.up.douse(); }
  say(type, what = null) { this.events.push({ type, what }); return null; }

  // ---- all the time
  /** Every step of the car, right after it has moved. idle: an arrest. */
  step(dt, idle = false) {
    const { up, car } = this, l = up.levels; this.t += dt; this.shut = Math.max(0, this.shut - dt); if (idle) { if (!this.idle) { this.rest(); this.idle = true; } car.touch = 0; return; } this.idle = false;
    this.hold = Math.max(0, this.hold - dt); this.spare = Math.min(12, this.spare + 8 * dt); this.moves(dt); if (this.due > 0) { if (car.airborne) this.due = 0; else if ((this.due -= dt) <= 0 || this.hooks.pad?.(car, 1.5)) this.jump(); }
    const v = Math.abs(car.speed), sliding = !car.airborne && v > 9 && (car.old ? car.drift > .45 : Math.abs(car.slip) > .2 * v); up.step(dt, sliding, car.airborne, Math.min(1, Math.max(0, (v - 22) / 34)));
    if (sliding) { this.slid += dt; this.off = 0; } else if (this.slid && (this.off += dt) > .1) { if (l.drift && this.slid > .6 && !car.airborne) this.boost(N.kick[l.drift] * Math.min(1, .4 + this.slid / 3), Math.min(1, this.slid / 1.8)); this.slid = 0; }
    this.kick = Math.max(0, this.kick - dt); const fire = up.fire, top = car.top = TOP_SPEED + N.top[l.engine]; car.zeal = N.zeal[l.engine]; car.heft = N.heft[l.bull] + (this.t - this.rowAt < N.streak ? N.snow[l.snow] * this.row * .6 : 0); car.thrust = (fire ? N.thrust : 0) + (this.kick > 0 ? this.kicked / .35 : 0); car.most = top + (fire ? N.over[l.nitro] : 0) + (this.kick > 0 ? 8 : 0);
    if (l.hill && !car.airborne && this.foot && car.speed > 4 && car.pitch > .03) { const k = Math.min(1, car.pitch / .3); car.thrust += N.slope[l.hill] * k; car.most = Math.max(car.most, top + (car.old ? 0 : Math.min(.3, car.pitch) * 44) + N.fall[l.hill] * Math.min(1, k * 1.6)); }
    if (this.foot && !this.stood) this.footAt = this.t; this.stood = this.foot; if (car.touch && this.flown > .3) this.downAt = this.t; if (l.tip && this.t - this.downAt < N.timing && this.t - this.footAt < N.timing && !car.airborne) { this.downAt = -9; this.boost(N.tip[l.tip], 1); }
    if (!car.airborne) { this.twice = false; if (this.wings) { this.wings = false; this.say('wings', false); } this.flown = 0; } else this.flown += dt; car.wings = this.wings ? l.glider : 0;
    if (car.touch) { if (l.shock && car.touch > 9) this.quake(car.touch); car.touch = 0; }
    this.ball.set(l.ball, car); this.pair.set(l.pair ? l.ball : 0, car); if (l.ball) {
      if (sliding) { this.whirling = .35; this.way ||= car.yawRate < 0 ? -1 : 1; } else if ((this.whirling = Math.max(0, (this.whirling || 0) - dt)) === 0) this.way = 0; const w = l.whirl && this.whirling > 0 ? N.whirl[l.whirl] * this.way : 0;
      this.ball.step(car, dt, w); this.swing(this.ball); if (l.pair) { if (w) this.pair.a = this.ball.a + Math.PI - w * dt; this.pair.step(car, dt, w); this.swing(this.pair); }
    }
  }
  /** A kick from behind that is over in a moment. */
  boost(v, k) { this.kicked = Math.max(this.kick > 0 ? this.kicked : 0, v); this.kick = .35; this.say('kick', k); }
  /** Chains of any kind draw on the same small store, so that they can never throw a whole street about at once. */
  take() { if (this.spare < 1) return false; this.spare--; return true; }

  // ---- tricks: moves that steer the car by themselves for a moment
  moves(dt) {
    const { car } = this; if (this.dash) {
      const d = this.dash, step = Math.min(dt, d.left), v = d.far / SWERVE, x = car.x + d.x * v * step, z = car.z + d.z * v * step; d.left -= step; if (this.solid.hit(x, z, .98, car.y + .1, 1.4)) this.dash = null; else { car.x = x; car.z = z; if (d.left <= 0) this.dash = null; }
    }
    if (this.flip) { const f = this.flip; f.t = Math.min(TURN, f.t + dt); const k = f.t / TURN, e = k * k * (3 - 2 * k), v = Math.cos(Math.PI * e); car.yaw = f.yaw + f.way * Math.PI * e; car.vx = f.vx * v; car.vz = f.vz * v; car.yawRate = 0; if (k === 1) { this.flip = null; car.steer = 0; } }
    if (this.back) {
      const b = this.back; b.t = Math.min(.6, b.t + dt); const at = b.n * b.t / .6, i = Math.min(b.n - 1, Math.floor(at)), k = at - i, p = this.ago(b.from + i), q = this.ago(b.from + i + 1); car.x = p.x + (q.x - p.x) * k; car.y = p.y + (q.y - p.y) * k; car.z = p.z + (q.z - p.z) * k; car.yaw = p.yaw + Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw)) * k; car.vx = car.vz = car.vy = car.yawRate = 0; car.impact = car.landing = car.touch = 0; car.airborne = false; this.shut = Math.max(this.shut, .05);
      if (b.t >= .6) { Object.assign(car, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, pitch: q.pitch, vx: q.vx, vy: q.vy, vz: q.vz, airborne: q.air, hop: q.air, sprung: q.air, climb: 0 }); this.back = null; this.seen = 0; this.hold = .6; this.shut = Math.max(this.shut, .4); } return;
    }
    if ((this.beat = (this.beat + 1) % 4) === 0) { const last = this.ago(0); if (this.seen && Math.hypot(last.x - car.x, last.z - car.z) > 9) this.seen = 0; const p = this.past[this.head = (this.head + 1) % this.past.length]; p.x = car.x; p.y = car.y; p.z = car.z; p.yaw = car.yaw; p.pitch = car.pitch; p.vx = car.vx; p.vy = car.vy; p.vz = car.vz; p.air = car.airborne; this.seen = Math.min(PAST + 1, this.seen + 1); }
    this.cross();
  }
  ago(i) { const n = this.past.length; return this.past[((this.head - i) % n + n) % n]; }
  /** Where a dash to one side leads: how much room there is, or -1 for a wall, an edge or a car. */
  room(side, far) {
    const { car, tr } = this, S = Math.sin(car.yaw), C = Math.cos(car.yaw), lx = C * side, lz = -S * side; let y = car.y, open = 60;
    for (let i = 1; i <= 8; i++) { const k = Math.min(1, i / 6), t = SWERVE * i / 6, x = car.x + car.vx * t + lx * far * k, z = car.z + car.vz * t + lz * far * k; for (const o of [0, 1.1, -1.1]) if (this.solid.hit(x + S * o, z + C * o, 1, y + .15, 1.4)) return -1; if (!car.airborne) { const g = this.ground(x, z, y + 1.4); if (g.kind === 'water' || Math.abs(g.y - y) > .75) return -1; y = g.y; if (i === 8 && g.kind !== 'road') open -= 25; } }
    for (const list of [tr.cars, tr.guests, tr.parked]) for (const c of list) { if (c.gone || Math.abs(c.y - car.y) > 2.5) continue; const dx = c.x - car.x - lx * far, dz = c.z - car.z - lz * far; if (dx > 60 || dx < -60 || dz > 60 || dz < -60) continue; const f = dx * S + dz * C, l = dx * C - dz * S, f2 = f + ((c.vx - car.vx) * S + (c.vz - car.vz) * C) * SWERVE; if (Math.abs(l) > 1.9 + (c.wide - .9)) continue; const gap = 2.4 + c.half; if (Math.min(f, f2) < gap && Math.max(f, f2) > -gap) return -1; if (f2 > 0) open = Math.min(open, f2 / (1 + Math.max(0, (car.vx - c.vx) * S + (car.vz - c.vz) * C) * .05)); }
    return Math.max(1, open);
  }
  sidestep() {
    const { car } = this; if (this.dash) return false; for (const far of LANES) { const l = this.room(1, far), r = this.room(-1, far); if (l < 0 && r < 0) continue; const side = l > r || l === r && car.steer > 0 ? 1 : -1; this.dash = { x: Math.cos(car.yaw) * side, z: -Math.sin(car.yaw) * side, far, left: SWERVE }; this.say('dash', side); return true; } return false;
  }
  turn() { const { car } = this; if (this.flip) return false; this.flip = { t: 0, yaw: car.yaw, vx: car.vx, vz: car.vz, way: car.steer < 0 ? -1 : 1 }; this.dash = null; this.say('flip'); return true; }
  rewind() { if (this.seen < 12) return false; this.back = { t: 0, n: this.seen - 1, from: 0 }; this.dash = this.flip = null; this.say('back'); return true; }

  // ---- portals
  portal() {
    const { car, gates } = this; if (car.airborne || car.kind === 'water' || this.solid.hit(car.x, car.z, 1, car.y + .1, 1.4) || this.hooks.free?.(car) === false) return false; const i = this.gate, o = gates[1 - i]; if (o && near(o, car) < 14 && Math.abs(o.y - car.y) < 4) return false;
    gates[i] = { x: car.x, y: car.y, z: car.z, yaw: car.yaw }; this.open[i] = false; this.gate = 1 - i; this.say('gate', gates[i]); return true;
  }
  /** Into one, out of the other: just as fast, and the same way through. */
  cross() {
    const [a, b] = this.gates, { car } = this; if (!a || !b) return; for (let i = 0; i < 2; i++) {
      const g = this.gates[i], o = this.gates[1 - i], dx = car.x - g.x, dz = car.z - g.z, d = dx * dx + dz * dz; if (d > 36 || Math.abs(car.y - g.y) > 4) { this.open[i] = true; continue; } if (!this.open[i] || Math.abs(car.y - g.y) > 2.6) continue; const ahead = dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw), side = dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw); if (Math.abs(side) > 2.7 || Math.abs(ahead) > 1.2) continue;
      const t = o.yaw - g.yaw, q = Math.cos(t), r = Math.sin(t), vx = car.vx; this.say('cross', [{ ...g }, { ...o }]); car.x = o.x; car.z = o.z; car.y = this.ground(o.x, o.z, o.y + 1.4).y; car.vx = vx * q + car.vz * r; car.vz = car.vz * q - vx * r; car.yaw += t; car.airborne = false; car.vy = car.climb = 0; this.moved(); this.open[i] = true; this.warped = true; return;
    }
  }
  /** The car is suddenly somewhere else: Rewind does not go back across that, and nothing that was under way carries on. */
  moved() { const { car } = this; this.dash = this.flip = this.back = car.aim = null; this.seen = this.due = 0; this.hold = .7; this.open[0] = this.open[1] = false; if (this.ball.level) this.ball.rest(car); if (this.pair.level) this.pair.rest(car); }
  hide() { const s = N.cloud[this.up.has('smoke')]; this.cloud = s; this.sv.smoke = s; this.say('smoke'); return true; }
  /** Half as often: near misses, and who is driving through the oil. */
  slow(dt, extra = []) {
    const { car, up, tr } = this; if (!up.has('oil')) for (const p of this.puddles) if (p.own) p.left = 0; if (!up.has('mine')) for (const m of this.mines) if (m.own) m.left = 0; if (!up.has('gate') && (this.gates[0] || this.gates[1])) this.gates = [null, null]; if (!up.has('smoke') && this.cloud) this.cloud = this.sv.smoke = 0; if (up.has('nitro') && !this.idle) {
      if (this.pass > 0 && (this.pass -= dt) <= 0 && this.struck < this.mark) { up.fill(N.miss); this.say('miss'); }
      if (!car.airborne && Math.abs(car.speed) > 14) for (const list of [tr.cars, extra]) for (const c of list) { const dx = c.x - car.x, dz = c.z - car.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || c.brushed > this.t || Math.abs(c.y - car.y) > 1.5) continue; const d = Math.hypot(dx, dz); if (d < 3.7 && Math.hypot(c.vx - car.vx, c.vz - car.vz) > 13) { c.brushed = this.t + 5; if (this.pass <= 0) { this.pass = .3; this.mark = this.t; } } }
    }
    for (const p of this.puddles) {
      if (p.left <= 0) continue; p.left -= dt; for (const c of tr.cars) { const dx = c.x - p.x, dz = c.z - p.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || c.v < 4 || c.air || c.state === 'tow' || c.oiled > this.t || Math.abs(c.y - p.y) > 1.6 || dx * dx + dz * dz > (p.r + c.wide * .6) ** 2) continue; this.slip(c); }
    }
    this.cloud = Math.max(0, this.cloud - dt); this.jolt -= dt; this.fields(dt); if (this.idle) return; if (up.has('saw')) this.shear(extra); this.fire(dt, extra); if (up.has('boom')) for (const c of this.sv.beaten || []) if (!c.blown && c.burn > 0) { c.blown = true; this.light(c); }
  }
  touched(c) { this.struck = this.t; if (c) c.links = 0; }
  /** Every hit that counts, whether by the car or by a ball. */
  strike(c, power) {
    const { up } = this; if (up.has('snow')) { this.row = this.t - this.rowAt < N.streak ? Math.min(N.row, this.row + 1) : 1; this.rowAt = this.t; if (this.row > 1) this.say('row', { c, n: this.row }); }
    if (up.has('volt')) this.arc(c); if (up.has('boom') && power > 8 && !c.hunting) this.light(c);
  }

  // ---- oil and electricity
  spill() { const { car, up } = this, x = car.x - Math.sin(car.yaw) * 3.1, z = car.z - Math.cos(car.yaw) * 3.1; const p = this.pour(x, car.y, z, 2.3 + .35 * up.has('oil')); if (p) { p.own = true; this.say('oil', p); this.hooks.tell?.({ k: 'oil', x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), r: +p.r.toFixed(1) }); } }
  pour(x, y, z, r) { const g = this.ground(x, z, y + 1.6); if (g.kind === 'water') return null; const p = this.puddles[this.slot = (this.slot + 1) % PUDDLES]; Object.assign(p, { x, y: g.y, z, r, left: N.slick, own: false }); p.n++; return p; }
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
    const l = this.up.has('bull'); if (this.idle || hit.power < 3.5 || c.state === 'tow' || c.shoved > this.t) return; c.shoved = this.t + .6; this.strike(c, hit.power); const more = N.snow[this.up.has('snow')] * Math.max(0, this.row - 1); if (!l && !more) return; const { car } = this, d = near(c, car) || 1, k = hit.power * (N.shove[l] + more * .7); c.vx += (c.x - car.x) / d * k; c.vz += (c.z - car.z) / d * k; c.w += (this.random() - .5) * l * 1.6;
    this.tr.launch(c, 1.4 * l + more * 4 + hit.power * .22, hit.power > 12 && (l > 1 || more > .8) ? this.random() < .5 ? 1 : -1 : 0); this.events.push({ type: 'ram', what: hit });
  }
  /** One car has just knocked into another. Returns how many are in the chain now. */
  bounce(c, o, hit) {
    const l = this.up.has('pinball'), n = (c.links || 0) + 1; if (!l || this.idle || n > N.links[l] || hit.power < 2.4 || o.state === 'tow' || o.pinned > this.t || !this.take()) return 0; o.links = n; o.pinned = this.t + 1.2; if (o.state !== 'parked') this.tr.crash(o);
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
  swing(b) {
    const { tr } = this; for (const list of [tr.cars, tr.parked, tr.guests]) for (let i = list.length - 1; i >= 0; i--) {
      let c = list[i]; const dx = c.x - b.x, dz = c.z - b.z; if (dx > 5 || dx < -5 || dz > 5 || dz < -5 || c.gone || c.state === 'tow' || Math.abs(c.y + .7 - b.y) > 1.9) continue;
      const v = Math.hypot(b.vx - c.vx, b.vz - c.vz), y = b.y; b.y = c.y; b.w = 0;
      if (c.guest || v < 2.5 && c.state !== 'parked') { const hit = Traffic.collide(b, SOLID(c)); b.y = y; if (!hit || !c.guest || hit.power < 2.5 || !(c = this.hooks.adopt?.(c))) continue; c.vx += hit.nx * hit.power * .7; c.vz += hit.nz * hit.power * .7; this.smack(c, hit, b); continue; }
      const hit = Traffic.collide(b, c); b.y = y; if (!hit) continue; if (c.state === 'parked') { c.moved = true; c.asleep = false; c.by = 0; } if (hit.power < 1.5) continue; this.smack(c, hit, b);
    }
  }
  smack(c, hit, b = this.ball) { const l = b.level; hit.vx = b.vx; hit.vz = b.vz; if (!(c.shoved > this.t)) { c.shoved = this.t + .6; this.strike(c, hit.power); } if (c.state !== 'parked') this.tr.crash(c, hit.power); this.tr.launch(c, 1.5 * l + hit.power * .25, hit.power > 14 && l > 1 ? 1 : 0); this.events.push({ type: 'smack', what: hit }); this.hooks.blame?.(c, hit.power, true); }
  /** Knock one over from a distance: every kind of car comes loose. `power` over 13 makes the police sit still for a moment. */
  toss(c, x, z, push, up, power = 14) { if (c.guest && !(c = this.hooks.adopt?.(c))) return null; const d = Math.hypot(c.x - x, c.z - z) || 1; if (c.state === 'parked') { c.moved = true; c.asleep = false; c.by = 0; } else this.tr.crash(c, power); c.vx += (c.x - x) / d * push; c.vz += (c.z - z) / d * push; c.w += (this.random() - .5) * 5; if (up) this.tr.launch(c, up, 0); return c; }
  /** Everybody within reach, each only once, and only as long as the store lasts. */
  around(x, y, z, R, but, hit) {
    const { tr } = this; for (const list of [tr.cars, tr.parked, tr.guests]) for (let i = list.length - 1; i >= 0; i--) { const c = list[i]; if (!c) continue; const dx = c.x - x, dz = c.z - z; if (c === but || dx > R || dx < -R || dz > R || dz < -R || c.gone || c.state === 'tow' || Math.abs(c.y - y) > 3) continue; const k = 1 - Math.hypot(dx, dz) / R; if (k > 0 && this.take()) hit(c, k); }
  }
  /** Spikes on the wheels: whoever is right beside the car is shoved away. */
  shear(extra) {
    const { car, tr } = this, l = this.up.has('saw'), S = Math.sin(car.yaw), C = Math.cos(car.yaw); if (Math.abs(car.speed) < 6) return; for (const list of [tr.cars, extra]) for (let i = list.length - 1; i >= 0; i--) {
      let c = list[i]; const dx = c.x - car.x, dz = c.z - car.z; if (dx > 6 || dx < -6 || dz > 6 || dz < -6 || c.sawn > this.t || c.state === 'tow' || Math.abs(c.y - car.y) > 1.6) continue; const f = dx * S + dz * C, q = dx * C - dz * S, turned = Math.abs(Math.sin(c.yaw - car.yaw)), wide = c.wide + (c.half - c.wide) * turned; if (Math.abs(f) > 1.6 + c.half * .7 || Math.abs(q) < .7 || Math.abs(q) > .95 + wide + N.spikes[l]) continue;
      if (c.guest && !(c = this.hooks.adopt?.(c))) continue; c.sawn = this.t + 1; const side = Math.sign(q), v = N.shear[l]; if (c.state === 'parked') continue; tr.crash(c, 0); c.vx += C * side * v; c.vz -= S * side * v; c.w += side * (this.random() + .6) * 1.6; this.say('saw', { x: car.x + C * side * 1.2 + S * f * .5, y: car.y + .4, z: car.z - S * side * 1.2 + C * f * .5 }); this.hooks.blame?.(c, 3);
    }
  }
  /** Lightning: from the car that was hit to the nearest one, and on from there. */
  arc(from) {
    if (this.jolt > 0) return; this.jolt = .3; const l = this.up.has('volt'), done = [from], { tr, car } = this; for (let n = 0; n < N.arcs[l]; n++) {
      let best = null, bd = N.spark[l]; for (const list of [tr.cars, tr.guests, tr.parked]) for (const c of list) { if (c.gone || c.state === 'tow' || Math.abs(c.y - from.y) > 5) continue; const d = near(c, from); if (d < bd && !done.includes(c)) { bd = d; best = c; } } if (!best || !this.take()) return;
      const c = this.toss(best, from.x, from.z, 2.5, 3, 0); done.push(best); if (!c) continue; if (c.hunting) { c.stun = Math.max(c.stun, 1.2); c.out = this.t + 1.2; } c.dead = .7; this.say('arc', { a: { x: from.x, y: from.y + .9, z: from.z }, b: { x: c.x, y: c.y + .9, z: c.z } }); this.hooks.blame?.(c, 2.6); from = c;
    }
  }
  /** Volatile: a wreck catches fire, and a moment later it goes off. */
  light(c, deep = 0) { if (this.fuses.length >= FUSES || c.fused || c.guest) return; c.fused = true; this.fuses.push({ c, left: N.fuse, deep }); }
  burst({ c, deep }) {
    c.fused = false; const l = this.up.has('boom'); if (!l || c.gone) return; const R = N.blast[l], { x, y, z } = c, ruins = this.ruins = (this.ruins || []).filter(q => q.wreck && this.tr.cars.includes(q)); this.say('boom', { x, y, z, r: R }); this.hooks.tell?.({ k: 'boom', x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), r: R });
    if (c.state === 'crash' && !c.siren && ruins.length < WRECKS) { Object.assign(c, { wreck: true, lost: true, hazard: true, burn: 1, still: 0 }); ruins.push(c); this.sv.beaten?.push(c); c.blown = true; } if (c.state === 'crash' || c.state === 'parked') this.tr.launch(c, 7, 1);
    this.around(x, y, z, R, c, (o, k) => { const q = this.toss(o, x, z, 5 + 11 * k, 3 + 6 * k); if (!q) return; this.hooks.blame?.(q, 2.4 + 3 * k); if (deep < l && k > .3 && !q.hunting && this.random() < .7) this.light(q, deep + 1); });
  }

  // ---- mines, tennis balls and everything else with a clock of its own
  lay() { const { car } = this, x = car.x - Math.sin(car.yaw) * 3.4, z = car.z - Math.cos(car.yaw) * 3.4, m = this.bury(x, car.y, z); if (!m) return false; m.own = true; this.say('mine', m); this.hooks.tell?.({ k: 'lay', x: +m.x.toFixed(1), y: +m.y.toFixed(1), z: +m.z.toFixed(1), n: this.up.has('mine') }); return true; }
  bury(x, y, z, level = this.up.has('mine')) { const g = this.ground(x, z, y + 1.6); if (g.kind === 'water' || Math.abs(g.y - y) > 2) return null; const m = this.mines[this.laid = (this.laid + 1) % MINES]; Object.assign(m, { x, y: g.y, z, left: N.lies, wait: .5, level, own: false, by: 0 }); m.n++; return m; }
  /** Gone off in somebody else's game. */
  defuse(x, z) { for (const m of this.mines) if (m.left > 0 && Math.hypot(m.x - x, m.z - z) < 1) { m.left = 0; this.say('bang', m); } }
  fields(dt) {
    const { tr } = this; for (const m of this.mines) {
      if (m.left <= 0) continue; m.left -= dt; if ((m.wait -= dt) > 0) continue; for (const c of tr.cars) {
        const dx = c.x - m.x, dz = c.z - m.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || c.v < 1.5 || c.air || c.state === 'tow' || Math.abs(c.y - m.y) > 1.6 || dx * dx + dz * dz > (1 + c.half * .75) ** 2) continue; m.left = 0; this.say('bang', m); this.hooks.tell?.({ k: 'bang', x: +m.x.toFixed(1), z: +m.z.toFixed(1) });
        const up = N.toss[m.level || 1]; if (c.hunting && this.sv.hunt?.cars.includes(c)) this.sv.knockout(c, 14); c.vx *= .5; c.vz *= .5; this.toss(c, m.x, m.z, 3, up); this.hooks.blame?.(c, 5); this.around(m.x, m.y, m.z, 5.5, c, (o, k) => { const q = this.toss(o, m.x, m.z, 4 + 6 * k, 3 + 4 * k); if (q) this.hooks.blame?.(q, 3); }); break;
      }
    }
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; if ((f.left -= dt) > 0) continue; this.fuses.splice(i, 1); this.burst(f); }
  }
  /** The turret looks for the police first, then for whoever is in the way ahead. */
  fire(dt, extra) {
    const { car, tr, gun } = this, l = this.up.has('turret'); if (l) {
      const S = Math.sin(car.yaw), C = Math.cos(car.yaw), R = N.range[l]; let best = null, bs = 1e9; for (const list of [tr.cars, extra]) for (const c of list) { const dx = c.x - car.x, dz = c.z - car.z; if (dx > R || dx < -R || dz > R || dz < -R || c.tagged > this.t || c.wreck || c.state === 'tow' || c.parked || Math.abs(c.y - car.y) > 3) continue; const d = Math.hypot(dx, dz), chased = c.hunting && !c.stun; if (d > R || d < 3 || !chased && (dx * S + dz * C) / d < .9) continue; const s = d - (chased ? 100 : 0); if (s < bs) { bs = s; best = c; } }
      gun.kick = Math.max(0, gun.kick - dt * 5); gun.wait -= dt; const t = best ? near(best, car) / 50 : 0, x = best ? best.x + best.vx * t - car.x : S, z = best ? best.z + best.vz * t - car.z : C, turn = Math.atan2(x, z) - car.yaw - gun.yaw, off = Math.atan2(Math.sin(turn), Math.cos(turn)); gun.yaw += Math.max(-9 * dt, Math.min(9 * dt, off));
      if (best && gun.wait <= 0 && Math.abs(off) < .12) { gun.wait = N.every[l]; gun.kick = 1; best.tagged = this.t + 1.4; const d = Math.hypot(x, z), T = d / 50, s = this.shots[this.shot = (this.shot + 1) % SHOTS]; Object.assign(s, { x: car.x + x / d * 1.3, y: car.y + 1.75, z: car.z + z / d * 1.3, vx: x / d * 50, vz: z / d * 50, vy: (best.y + .8 - car.y - 1.75) / T + 5 * T, left: 2.2, spent: false }); this.say('shot', s); }
    }
    for (const s of this.shots) {
      if (s.left <= 0) continue; s.left -= dt; s.vy -= (s.spent ? 18 : 10) * dt; const x0 = s.x, z0 = s.z; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const g = this.ground(s.x, s.z, s.y + .6); if (s.y < g.y + .2) { s.y = g.y + .2; s.vy = Math.abs(s.vy) * .6; s.vx *= .7; s.vz *= .7; } if (this.solid.hit(s.x, s.z, .2, s.y, .1)) { s.x = x0; s.z = z0; s.vx *= -.4; s.vz *= -.4; s.spent = true; } if (s.spent) continue;
      for (const list of [tr.cars, extra]) { for (let i = list.length - 1; i >= 0; i--) { let c = list[i]; const dx = c.x - s.x, dz = c.z - s.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || Math.abs(c.y + .8 - s.y) > 1.5 || c.state === 'tow') continue; const S = Math.sin(c.yaw), C = Math.cos(c.yaw), f = dx * S + dz * C, q = dx * C - dz * S; if (Math.abs(f) > c.half + .4 || Math.abs(q) > c.wide + .4) continue; if (c.guest && !(c = this.hooks.adopt?.(c))) continue;
        const a = Math.sin(car.yaw), b = Math.cos(car.yaw), off = (c.x - car.x) * b - (c.z - car.z) * a, side = off ? Math.sign(off) : 1, k = N.shot[l || 1] * Math.min(1, 1.4 / c.mass); tr.crash(c, 0); if (c.hunting) { c.stun = Math.max(c.stun, .7); c.out = this.t + .7; } c.vx += b * side * k + s.vx * .05; c.vz += -a * side * k + s.vz * .05; c.w += side * 2.4; tr.launch(c, 2.6, 0); s.spent = true; s.vx *= -.25; s.vz *= -.25; s.vy = 6; s.left = Math.min(s.left, 1.2); this.say('bonk', { x: s.x, y: s.y, z: s.z }); break; } if (s.spent) break; }
    }
  }
}
/** A stand-in to bump against without moving the real one. */
const dummy = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, w: 0, mass: 1, half: 1, wide: 1 }, SOLID = c => { for (const k in dummy) dummy[k] = c[k]; return dummy; };
export { UPGRADES, N };
