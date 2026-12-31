import * as THREE from 'three';
import { loadScene, material } from './assets.js';
import { lit, headlamps } from './lighting.js';

const SCALE = 1.5, R = 0.95, SPAN = 0.95, HEIGHT = 1.6;
export const TOP_SPEED = 46, HEFT = 1.25;
const FASTEST = 78;   // beyond this a step would be long enough to jump through a thin wall or miss the foot of a steep ramp
const REACH = 2.6;   // how far above the wheels a surface still counts as ground (steep ramps at full speed need ~1.2)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Everything below is per kilogram of car, in metres and seconds.
const NOSE = 1.2, TAIL = 1.2, BASE = NOSE + TAIL, SPIN = 1.5;   // axles ahead of and behind the middle, and how unwilling the car is to turn
const GRIP = 20, REAR = 1.1, PEAK = .14;      // cornering a tyre can give; the rear pair has a little more; the slip angle where it gives most
const LIFT = .14;                             // how much weight moves between the axles when braking or accelerating
const PULL = 13, POWER = 290, DRAG = .0012, ROLL = 1, ENGINE = 1.4;
const BRAKES = 25, FRONT = .62, STOP = 1.3;             // full braking, and the front axle's part of it
const HOP = 21, LEAP = 24;                               // gravity while the car is off a crest: a little light, so it is felt
const CEILING = 130;                          // as high as wings go
const LOCK = .46, HOLD = .3, GEARS = [0, 9, 17, 26, 36, 99];
const ramp = (v, lo, hi) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
/** Share of a tyre's grip at a slip angle: climbs to 1 at PEAK, then eases off to about .85 when it slides. */
const bite = a => Math.sin(1.35 * Math.atan(2.32 * a / PEAK));
/** The slip angle that gives a wanted share of the grip, so half the steering is half the cornering. */
const lean = k => PEAK / 2.32 * Math.tan(Math.asin(clamp(k, -.985, .985)) / 1.35);

/**
 * The driving model: two axles, each with a tyre that can only give so much grip, shared between turning and braking or pulling.
 * Weight moves forward under braking (the nose bites, the tail goes light) and back under power.
 * Pure state plus step(), so tests can run it without rendering.
 */
export class CarPhysics {
  constructor(ground, colliders, x, z, yaw) {
    Object.assign(this, { ground, colliders, roof: null });
    this.top = TOP_SPEED; this.zeal = 1; this.heft = HEFT; this.thrust = 0; this.most = TOP_SPEED; this.wings = 0;   // what upgrades change: top speed, engine power, weight in a collision, a push from behind and the speed at which that push ends, wings
    this.spawn = [x, z, yaw]; this.reset();
  }
  reset() {
    [this.x, this.z, this.yaw] = this.spawn;
    this.y = this.ground(this.x, this.z, 2).y;
    this.vx = this.vz = this.vy = this.yawRate = this.steer = 0;
    this.pitch = this.roll = this.slip = this.impact = this.climb = 0; this.airborne = this.hop = this.sprung = false; this.touch = 0; this.braking = false; this.landing = 0; this.drift = 0; this.kind = 'road'; this.aim = null;
    this.pedal = this.gas = this.wait = this.shift = this.gear = this.push = this.wheel = this.slideF = this.slideR = 0;
  }
  get speed() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }

  /** Pedals and steering wheel: a key is either down or up, a foot and a pair of hands are not. */
  controls(dt, throttle, steerInput, f, v) {
    const back = throttle < 0 && (f > .3 || this.wait > 0), stop = back || throttle > 0 && f < -.3;
    // The brakes bite at once and then come on harder the longer the key is held: a tap trims the speed, holding it stops the car
    this.pedal = stop ? Math.min(1, Math.max(this.pedal, .5) + 3.6 * dt) : Math.max(0, this.pedal - 9 * dt);
    if (back && f > .3) this.wait = .3; else this.wait = throttle < 0 ? Math.max(0, this.wait - dt) : 0;   // a moment at a standstill before reverse goes in
    this.gas = throttle > 0 && !stop ? Math.min(1, this.gas + 7 * dt) : Math.max(0, this.gas - 12 * dt);
    this.braking = stop && (Math.abs(f) > .3 || this.wait > 0);
    // Quick hands in a car park, calm ones on the highway
    const fast = ramp(v, 6, 42), rate = steerInput && steerInput * this.steer >= 0 ? 9 - 4.8 * fast : 11 - 2 * fast;
    this.steer += (steerInput - this.steer) * (1 - Math.exp(-rate * dt));
    if (this.gear < 4 && f > GEARS[this.gear + 1] - .5) { this.gear++; if (throttle > 0) this.shift = .13; } else if (this.gear && f < GEARS[this.gear] - 3.5) this.gear--;
    this.shift = Math.max(0, this.shift - dt);
  }

  /** What the tyres do to the car in a moment too short for anything to change much. Returns [forward speed, sideways speed]. */
  tyres(dt, f, l, throttle, grass) {
    const v = Math.hypot(f, l), a = Math.abs(f), way = f < 0 ? -1 : 1, mu = grass ? .55 : 1 + .12 * ramp(v, 20, 46);   // air presses the car down at speed
    const front = Math.max(2, GRIP / 2 - LIFT * this.push) * mu, rear = Math.max(2, GRIP / 2 + LIFT * this.push) * mu * REAR;
    // along the car
    let pull = 0, brakeF = 0, brakeR = 0, w = this.yawRate;
    const beta = Math.atan2(l, Math.max(a, 1));
    if (this.pedal > 0 && this.braking) { const b = BRAKES * this.pedal * mu * Math.min(1, a / 1.2 + .25); brakeF = Math.min(b * FRONT, front * STOP * .95); brakeR = Math.min(b * (1 - FRONT), rear * STOP * .85); }   // a tyre holds better along the car than across it
    else if (throttle >= 0) pull = this.gas * Math.min(PULL * (grass ? .7 : 1), POWER / Math.max(a, 1)) * this.zeal * (1 - ramp(f - clamp(this.pitch, 0, .3) * 34, this.top - 1.5, this.top + .8)) * (this.shift ? .45 : 1);
    else if (f <= .3) pull = -11 * Math.max(0, 1 - a / 14);
    pull = clamp(pull, -rear * .95, rear * 1.25);
    // sideways: the wheels are held at an angle to where the nose is really going, so full lock asks for all the front tyres have and never more, and
    // letting go of the key lets them trail, which is what catches a slide
    const going = a > .5 ? Math.atan2(l + NOSE * w, a) : 0, ask = lean(this.steer * (.62 + .38 * ramp(v, 6, 17)));
    let turn = clamp(way > 0 ? going + ask : this.steer * LOCK, -.62, .62); if (this.steer * turn > 0) turn = clamp(turn, -LOCK, LOCK);
    const aF = way > 0 ? going - turn : going, aR = Math.atan2(l - TAIL * w, Math.max(a, .5));
    const spare = (used, most, k) => Math.sqrt(Math.max(.12, 1 - k * Math.min(1, (used / most) ** 2)));   // what is left for turning while the tyre also brakes or pulls
    const sideF = -bite(aF) * front * spare(brakeF, front * STOP, .75), sideR = -bite(aR) * rear * spare(brakeR + Math.abs(pull), brakeR ? rear * STOP : rear, brakeR ? .95 : .62);
    const drag = (ROLL + DRAG * v * v + (throttle > 0 ? 0 : ENGINE * Math.min(1, a / 6)) + (grass ? .0125 * v * v : 0)), hill = 9.8 * Math.sin(this.pitch) * (this.pitch > 0 && f > 0 && !this.braking ? 1 + 1.3 * ramp(v, 14, 34) : 1);   // a downhill is worth more the faster it is taken: it can carry the car past what the engine manages
    // at a walking pace, and in reverse, the wheels simply roll where they point
    const roll = Math.max(1 - ramp(v, 2.5, 7), way < 0 ? (1 - ramp(Math.abs(l), 2, 5)) * (1 - ramp(v, 15, 21)) : 0), dyn = 1 - roll;
    const along = pull - way * (brakeF + brakeR) - sideF * Math.sin(turn) * way * dyn, path = clamp((sideF + sideR) / Math.max(v, 4), -3, 3);
    let w1 = w + (NOSE * sideF * Math.cos(turn) - TAIL * sideR) / SPIN * dt * dyn, l1 = l + (sideF * Math.cos(turn) + sideR - f * w) * dt * dyn, f1 = f + (along + l * w * dyn) * dt;
    if (roll) { const crawl = this.steer * LOCK, k = roll * (1 - Math.exp(-14 * dt)); w1 += (clamp(f * Math.tan(crawl) / BASE, -GRIP / Math.max(a, 1), GRIP / Math.max(a, 1)) - w1) * k; l1 += (w1 * TAIL * .5 - l1) * k; }
    // a slide is caught before it becomes a spin: the wider the angle, the more the car only turns as fast as it is really going round
    const over = Math.max(0, Math.abs(beta) - HOLD); if (over && way > 0) { const calm = path * (1 - Math.min(1, over * 5)); if ((w1 - calm) * beta < 0) w1 -= (w1 - calm) * Math.min(1, over * 60 * dt); }
    // rolling to a stop, and staying there on a slope
    const loss = drag * dt; f1 += hill * dt;
    if (!throttle || this.wait > 0) { if (Math.abs(f1) <= loss + (Math.abs(f) < .4 ? Math.abs(hill) * dt + .02 : 0)) f1 = 0; else f1 -= Math.sign(f1) * loss; } else f1 -= Math.sign(f1) * Math.min(loss, Math.abs(f1));
    if (this.braking && f * f1 < 0) f1 = 0;
    this.push += ((f1 - f) / dt - l * w * dyn - this.push) * (1 - Math.exp(-12 * dt)); this.push = clamp(this.push, -20, 16);
    this.yawRate = w1; this.wheel = roll > .5 ? this.steer * LOCK : turn; this.slideF = dyn * Math.abs(aF) / PEAK; this.slideR = dyn * Math.abs(aR) / PEAK;
    return [f1, l1];
  }

  /** Meet another vehicle as a rigid body, then carry the result back into the driving model. */
  meet(other, collide) {
    const me = { x: this.x, y: this.y, z: this.z, yaw: this.yaw, vx: this.vx, vz: this.vz, w: this.yawRate, mass: this.heft, half: 2, wide: R };
    const c = collide(me, other); if (!c) return null;
    this.x = me.x; this.z = me.z; this.vx = me.vx; this.vz = me.vz; this.yawRate = clamp(me.w, -3.2, 3.2); this.impact = Math.max(this.impact, c.power * .8); return c;
  }

  /** How deeply the car body overlaps anything solid at a given pose. */
  overlap(x, z, yaw) {
    let d = 0;
    for (const o of [SPAN, -SPAN, 0]) { const h = this.colliders.hit(x + Math.sin(yaw) * o, z + Math.cos(yaw) * o, R, this.y, HEIGHT); if (h && h.depth > d) d = h.depth; }
    return d;
  }

  /** The first driving model, kept as it was: grippy, instant, and easy to throw about. Returns [forward speed, sideways speed]. */
  classic(dt, f, l, throttle, steerInput, grass) {
    this.braking = false;
    if (!this.airborne) {
      if (throttle > 0) {
        if (f < -0.3) { f += 48 * dt; this.braking = true; }
        else if (f > this.top) f -= (f - this.top) * .7 * dt; else f += 25 * this.zeal * Math.max(0, 1 - Math.pow(Math.max(0, f) / (grass ? 24 : this.top), 1.7)) * dt;
      } else if (throttle < 0) {
        if (f > 0.3) { f = Math.max(0, f - 48 * dt); this.braking = true; }
        else f -= 17 * Math.max(0, 1 - Math.abs(Math.min(0, f)) / 14) * dt;
      } else {
        const d = (3.5 + Math.abs(f) * 0.28) * dt; f = Math.abs(f) <= d ? 0 : f - Math.sign(f) * d;
      }
      if (grass && Math.abs(f) > 24) f -= Math.sign(f) * 22 * dt;
    }

    this.steer += (steerInput - this.steer) * (1 - Math.exp(-(steerInput ? 7 : 11) * dt));
    const a = Math.abs(f), grip = 44;
    // Holding a sharp turn at speed loosens the tyres; straightening up lets them bite again
    const ramp = (v, lo, hi) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };
    const loose = this.airborne || f < 0 ? 0 : ramp(Math.abs(this.steer), 0.6, 0.97) * ramp(a, 11, 20) * (this.braking ? 1 : 0.85);
    this.drift += (loose - this.drift) * (1 - Math.exp(-(loose > this.drift ? 9 : 4) * dt));
    const want = Math.sign(f) * this.steer * Math.min(a / 6.2, grip / Math.max(a, 1)) * (1 + 0.22 * this.drift);
    this.yawRate += (want - this.yawRate) * (1 - Math.exp(-(this.airborne ? 0.5 : 10) * dt));
    this.yaw += this.yawRate * dt;

    if (!this.airborne) {
      const kept = l * Math.exp(-(9 - 6.9 * this.drift) * dt);
      if (throttle > 0 && f > 0 && f < this.top) f += Math.abs(l - kept) * 0.1 * this.drift;   // power carries the car out of the slide
      l = kept;
    }
    this.wheel = undefined; return [f, l];
  }

  /** Change between the two driving models, also on the move. */
  setMode(old) { this.old = old; this.drift = this.pedal = this.gas = this.wait = this.shift = this.push = this.slideF = this.slideR = 0; this.wheel = old ? undefined : 0; }

  /** Off the ground by itself, whatever is underneath. */
  leap(v) { if (!this.airborne) this.y = Math.max(this.y, this.ground(this.x, this.z, this.y + REACH).y) + .1; this.vy = v + (this.airborne ? 0 : clamp(this.climb, 0, 16)); this.airborne = this.hop = this.sprung = true; this.climb = 0; }   // a road going up gives its own speed as well
  /** On wings, flown with a stick: forward puts the nose down, back pulls it up. The car leans into a turn and the lean is what turns it, tighter when it is slow. Diving gathers speed, climbing costs some. */
  soar(dt, throttle, steerInput, f, v) {
    const n = this.wings, ease = (from, to, rate) => from + (to - from) * (1 - Math.exp(-rate * dt)); this.flew = true;
    if (this.old) { this.steer = ease(this.steer, steerInput, steerInput ? 7 : 11); this.braking = false; } else this.controls(dt, 1, steerInput, Math.max(f, 0), v);
    this.pitch = ease(this.pitch, throttle > 0 ? .6 : throttle < 0 ? -.3 - .07 * n : .1 - .02 * n, 2.6); this.roll = ease(this.roll, -.85 * this.steer, 4.5);
    this.yawRate = ease(this.yawRate, -Math.tan(this.roll) * (.8 + .15 * n) * clamp(40 / Math.max(v, 1), .65, 1.35), 9); const a = this.yawRate * dt; this.yaw += a;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), was = this.vx * c - this.vz * s, side = was * Math.exp(-3.5 * dt), way = this.vx * s + this.vz * c, on = (way < 0 ? -1 : 1) * Math.sqrt(way * way + was * was - side * side), want = Math.min(FASTEST, (this.top + 4 + 2 * n) * (1 + (this.pitch > 0 ? .4 : .45) * this.pitch));   // it follows its nose a moment later
    const go = on + clamp((want - on) * 1.2, -4, 13) * dt; this.vx = s * go + c * side; this.vz = c * go - s * side;
    this.lift = Math.min(-Math.sin(this.pitch) * Math.max(go, 0) - Math.max(0, 14 - go) * .5, (CEILING - this.y) * .6); this.push *= Math.exp(-6 * dt); this.drift = 0;
  }

  step(dt, throttle, steerInput) {
    const x0 = this.x, z0 = this.z, yaw0 = this.yaw;
    const g0 = this.ground(this.x, this.z, this.y + REACH);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let f = this.vx * s + this.vz * c, l = this.vx * c - this.vz * s;   // forward, left
    const grass = !this.airborne && g0.kind === 'grass'; this.kind = g0.kind;

    const soaring = this.airborne && this.wings > 0; if (soaring) this.soar(dt, throttle, steerInput, f, Math.hypot(f, l));
    else if (this.old) [f, l] = this.classic(dt, f, l, throttle, steerInput, grass);
    else { this.controls(dt, throttle, steerInput, f, Math.hypot(f, l)); if (this.airborne) { if (this.hop && !this.aim) { const a = clamp(this.steer * .5, -.5, .5) * dt, q = Math.cos(a), r = Math.sin(a), vx = this.vx; this.vx = vx * q + this.vz * r; this.vz = this.vz * q - vx * r; this.yaw += a; this.yawRate = a / dt; } else { this.yawRate *= Math.exp(-.5 * dt); this.yaw += this.yawRate * dt; } this.push *= Math.exp(-6 * dt); }
    else for (let i = 0; i < 4; i++) { [f, l] = this.tyres(dt / 4, f, l, throttle, grass); this.yaw += this.yawRate * dt / 4; }
    this.drift = ramp(Math.abs(Math.atan2(l, Math.max(4, Math.abs(f)))), .1, .4) * ramp(Math.hypot(f, l), 5, 10); }
    this.slip = l;
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw), free = this.airborne && (!this.old || soaring), wxv = free ? this.vx : (this.old ? s * f + c * l : s2 * f + c2 * l), wzv = free ? this.vz : (this.old ? c * f - s * l : c2 * f - s2 * l);
    this.vx = wxv; this.vz = wzv;
    // In the air a push has nothing to fight, and out of a standing jump it has to be felt at once
    if (this.thrust > 0) { const v = this.vx * s2 + this.vz * c2, a = this.thrust * clamp((Math.min(FASTEST, this.most) - v) / 4, 0, 1) * (this.airborne ? 1 + 1.6 * clamp(1 - v / 25, 0, 1) : 1) * dt; this.vx += s2 * a; this.vz += c2 * a; }
    // A launch pad (see shortcut.js) has set the way and the speed of this jump: the car comes round to it in the first moment and holds it
    if (this.aim) { if (!this.airborne || soaring) this.aim = null; else { const k = 1 - Math.exp(-13 * dt), turn = a => Math.atan2(Math.sin(a), Math.cos(a)), way = Math.atan2(this.vx, this.vz), v = Math.hypot(this.vx, this.vz), a = way + turn(this.aim.yaw - way) * k, n = v + (this.aim.v - v) * k; this.vx = Math.sin(a) * n; this.vz = Math.cos(a) * n; this.yaw += turn(this.aim.yaw - this.yaw) * k; this.yawRate = 0; } }
    this.x += this.vx * dt; this.z += this.vz * dt;

    this.impact *= Math.exp(-6 * dt); this.rub = Math.max(0, (this.rub || 0) - dt);
    let room = this.airborne ? 0.2 : Infinity;   // a tail dropping past a ledge slides off it instead of snapping clear
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const o of [SPAN, -SPAN, 0]) {
        const ox = s2 * o, oz = c2 * o;
        const h = this.colliders.hit(this.x + ox, this.z + oz, R, this.y, HEIGHT);
        if (!h) continue;
        any = true; this.rub = .15; this.rubX = h.nx; this.rubZ = h.nz;   // touching a wall
        const push = Math.min(h.depth, room); room -= push; this.x += h.nx * push; this.z += h.nz * push;
        const vn = this.vx * h.nx + this.vz * h.nz;
        if (vn < 0) {
          this.vx -= 1.22 * vn * h.nx; this.vz -= 1.22 * vn * h.nz;
          this.vx *= 1 - 0.25 * dt; this.vz *= 1 - 0.25 * dt;
          this.impact = Math.max(this.impact, -vn);
          this.yawRate += clamp((oz * h.nx - ox * h.nz) * -vn * 0.035, -1.2, 1.2);
        }
      }
      if (!any) break;
    }
    // In a gap too tight to resolve, refuse any move that would push the car further in.
    const left = this.overlap(this.x, this.z, this.yaw);
    if (!this.airborne && left > 0.03 && left > this.overlap(x0, z0, yaw0)) {
      this.x = x0; this.z = z0; this.yaw = yaw0; this.vx *= 0.5; this.vz *= 0.5; this.yawRate = 0;
    }

    // After a leap there may be a deck overhead: the car bumps its roof instead of coming out on top
    let reach = this.y + REACH; if ((this.sprung || soaring) && this.airborne && this.roof) { const over = this.roof(this.x, this.z, this.y + .5); reach = Math.min(reach, over + .2); if (this.vy > 0 && this.y + HEIGHT > over) { this.y = Math.min(this.y, over - HEIGHT); this.vy = 0; } }
    // Follow the ground, or fall when there is none within reach.
    const at = (df, dl) => this.ground(this.x + s2 * df + c2 * dl, this.z + c2 * df - s2 * dl, reach).y;
    const F = 1.0, L = 0.75;
    const fl = at(F, L), fr = at(F, -L), bl = at(-F, L), br = at(-F, -L), h = (fl + fr + bl + br) / 4;
    // Over a crest at speed the road falls away faster than the car can follow, and for a moment it flies
    const v2 = Math.hypot(this.vx, this.vz), W = .16; this.rest = Math.max(0, (this.rest || 0) - dt);
    const crest = !this.old && !this.airborne && !this.rest && v2 > 22 && this.y - h < 1 && this.y + clamp(this.climb, -14, 7) * W - HOP / 2 * W * W - this.ground(this.x + this.vx * W, this.z + this.vz * W, this.y + REACH).y > .1;
    if (crest) { this.hop = true; this.vy = clamp(this.climb, -14, 7); this.airborne = true; }
    if (this.y - h > 1.0 || (this.airborne && this.y + this.vy * dt > h)) {
      if (!this.airborne) this.hop = false;
      this.airborne = true; if (soaring) this.vy += (this.lift - this.vy) * (1 - Math.exp(-4.5 * dt)); else { this.vy -= (this.sprung ? LEAP : this.hop && this.y - h < 3 ? HOP : 34) * dt; if (this.flew) this.roll *= Math.exp(-3 * dt); } this.y += this.vy * dt; if (this.hop && !soaring) this.pitch += (clamp(Math.atan2(-this.vy, Math.max(12, Math.hypot(this.vx, this.vz))), -.3, .4) - this.pitch) * (1 - Math.exp(-3 * dt));
      if (this.y <= h) { this.touch = -this.vy; this.landing = Math.max(this.landing, -this.vy); this.y = h; this.airborne = this.sprung = false; this.vy = 0; this.rest = .3; this.climb = 0; }
    } else {
      if (this.airborne) this.touch = -this.vy;
      if (this.airborne) this.landing = Math.max(this.landing, this.hop ? Math.max(0, -this.vy - Math.max(0, Math.sin(this.pitch) * Math.hypot(this.vx, this.vz))) : -this.vy);
      if (this.airborne) { this.climb = 0; this.rest = .3; } this.airborne = this.hop = this.sprung = false; this.vy = 0; const was = this.y;
      this.y += (h - this.y) * (1 - Math.exp(-40 * dt)); this.climb += ((this.y - was) / dt - this.climb) * (1 - Math.exp(-22 * dt));
    }
    if (!this.airborne) {
      const k = 1 - Math.exp(-16 * dt);
      this.pitch += (Math.atan2((bl + br - fl - fr) / 2, 2 * F) - this.pitch) * k;
      this.roll += (Math.atan2((fl + bl - fr - br) / 2, 2 * L) - this.roll) * k;
    }
    if (this.y < -20 || !Number.isFinite(this.x + this.y + this.z + this.yaw)) this.reset();
  }
}

/** The kit's sports sedan, with separately moving wheels and body. */
export async function createCarModel(colour, own = false) {
  const src = await loadScene('cars/sedan-sports');
  const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
  model.scale.setScalar(SCALE); root.add(model); model.add(body); root.rotation.order = 'YXZ';
  const paint = material('cars', 'colormap').clone();
  paint.roughness = 0.3; paint.envMapIntensity = 1.15;
  lit(paint, { extra: s => {   // repaint the kit's coral red; other palette colours pass through
    { s.uniforms.uPaint = { value: new THREE.Color(...colour) }; s.fragmentShader = 'uniform vec3 uPaint;\n' + s.fragmentShader; }
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, uPaint*(.25+.75*diffuseColor.r), smoothstep(.4, .6, diffuseColor.r - diffuseColor.g));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .5, .58), smoothstep(.55, .75, min(diffuseColor.r, diffuseColor.b)));   // tinted glass`); headlamps(s, own ? 'uHeadI/3.' : 'uNight');
  } });
  paint.customProgramCacheKey = () => own ? 'own car' : 'another player';
  const wheels = [], parts = [];
  src.traverse(o => { if (o.isMesh) parts.push(o); });
  for (const o of parts) {
    o.material = paint; o.castShadow = o.receiveShadow = true;
    if (o.name.startsWith('wheel')) {
      const pivot = new THREE.Group(); pivot.position.copy(o.position); pivot.rotation.order = 'YXZ';
      const spin = new THREE.Group(); o.position.set(0, 0, 0); spin.add(o); pivot.add(spin); model.add(pivot);
      wheels.push({ pivot, spin, front: o.name.includes('front') });
    } else if (!o.parent.isMesh) body.add(o);   // the spoiler stays attached to the body mesh
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x7a0d0d, emissive: 0xff1a10, emissiveIntensity: 0.25, roughness: 0.4 });
  const lampGeo = new THREE.BoxGeometry(0.2, 0.07, 0.03), lamps = [-0.36, 0.36].map(x => { const m = new THREE.Mesh(lampGeo, lampMat); m.position.set(x, 0.52, -1.285); body.add(m); return m; });

  let bodyPitch = 0, bodyRoll = 0, dPitch = 0, dRoll = 0, prev = 0, surge = 0;
  return {
    root, body, wheels, lamps,
    update(p, x, y, z, yaw, dt) {
      root.position.set(x, y, z); root.rotation.set(p.pitch, yaw, p.roll);
      const v = p.speed, acc = dt > 0 ? clamp((v - prev) / dt, -60, 60) : 0; prev = v;
      surge += (acc - surge) * (1 - Math.exp(-14 * dt));
      // the body rides on springs: it dives, squats and leans, and settles with a small sway
      const nod = clamp(-surge * .0026, -.05, .055), lean = clamp((p.yawRate || 0) * v * .0034, -.08, .08);
      if (p.old) { const k = 1 - Math.exp(-9 * dt); bodyPitch += (clamp(-acc * .0011, -.05, .06) - bodyPitch) * k; bodyRoll += (clamp(p.yawRate * v * .0019, -.085, .085) - bodyRoll) * k; dPitch = dRoll = 0; }
      else for (let t = Math.min(dt, .1); t > 1e-6; t -= 1 / 120) { const h = Math.min(t, 1 / 120); dPitch += ((nod - bodyPitch) * 150 - dPitch * 14) * h; bodyPitch += dPitch * h; dRoll += ((lean - bodyRoll) * 130 - dRoll * 13) * h; bodyRoll += dRoll * h; }
      body.rotation.set(bodyPitch, 0, bodyRoll);
      for (const w of wheels) {
        w.spin.rotation.x = (w.spin.rotation.x + v * dt / (0.3 * SCALE)) % (Math.PI * 2);
        if (w.front) w.pivot.rotation.y = p.wheel !== undefined ? p.wheel : clamp(p.steer * (0.52 - 0.3 * Math.min(1, Math.abs(v) / TOP_SPEED)) + (p.drift || 0) * 1.3 * Math.atan2(p.slip, Math.max(4, Math.abs(v))), -0.6, 0.6);   // counter-steer in a slide
      }
      lampMat.emissiveIntensity += ((p.braking ? 4.5 : 0.25) - lampMat.emissiveIntensity) * (1 - Math.exp(-20 * dt));
    },
  };
}
