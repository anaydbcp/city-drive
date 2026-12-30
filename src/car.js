import * as THREE from 'three';
import { loadScene, material } from './assets.js';
import { lit, headlamps } from './lighting.js';

const SCALE = 1.5, R = 0.95, SPAN = 0.95, HEIGHT = 1.6;
export const TOP_SPEED = 46;
const REACH = 2.6;   // how far above the wheels a surface still counts as ground (steep ramps at full speed need ~1.2)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Arcade driving model. Pure state plus step(), so tests can run it without rendering. */
export class CarPhysics {
  constructor(ground, colliders, x, z, yaw) {
    Object.assign(this, { ground, colliders });
    this.spawn = [x, z, yaw]; this.reset();
  }
  reset() {
    [this.x, this.z, this.yaw] = this.spawn;
    this.y = this.ground(this.x, this.z, 2).y;
    this.vx = this.vz = this.vy = this.yawRate = this.steer = 0;
    this.pitch = this.roll = this.slip = this.impact = 0; this.airborne = false; this.braking = false; this.landing = 0; this.drift = 0; this.kind = 'road';
  }
  get speed() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }

  /** Meet another vehicle as a rigid body, then carry the result back into the driving model. */
  meet(other, collide) {
    const me = { x: this.x, y: this.y, z: this.z, yaw: this.yaw, vx: this.vx, vz: this.vz, w: this.yawRate, mass: 1.25, half: 2, wide: R };
    const c = collide(me, other); if (!c) return null;
    this.x = me.x; this.z = me.z; this.vx = me.vx; this.vz = me.vz; this.yawRate = clamp(me.w, -3.2, 3.2); this.impact = Math.max(this.impact, c.power * .8); return c;
  }

  /** How deeply the car body overlaps anything solid at a given pose. */
  overlap(x, z, yaw) {
    let d = 0;
    for (const o of [SPAN, -SPAN, 0]) { const h = this.colliders.hit(x + Math.sin(yaw) * o, z + Math.cos(yaw) * o, R, this.y, HEIGHT); if (h && h.depth > d) d = h.depth; }
    return d;
  }

  step(dt, throttle, steerInput) {
    const x0 = this.x, z0 = this.z, yaw0 = this.yaw;
    const g0 = this.ground(this.x, this.z, this.y + REACH);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let f = this.vx * s + this.vz * c, l = this.vx * c - this.vz * s;   // forward, left
    const grass = !this.airborne && g0.kind === 'grass'; this.kind = g0.kind;

    this.braking = false;
    if (!this.airborne) {
      if (throttle > 0) {
        if (f < -0.3) { f += 48 * dt; this.braking = true; }
        else f += 25 * Math.max(0, 1 - Math.pow(Math.max(0, f) / (grass ? 24 : TOP_SPEED), 1.7)) * dt;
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
      if (throttle > 0 && f > 0 && f < TOP_SPEED) f += Math.abs(l - kept) * 0.1 * this.drift;   // power carries the car out of the slide
      l = kept;
    }
    this.slip = l;
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    // Velocity is carried over in world space, which is what makes the tail step out in fast corners.
    const wxv = s * f + c * l, wzv = c * f - s * l;
    this.vx = wxv; this.vz = wzv;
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

    // Follow the ground, or fall when there is none within reach.
    const at = (df, dl) => this.ground(this.x + s2 * df + c2 * dl, this.z + c2 * df - s2 * dl, this.y + REACH).y;
    const F = 1.0, L = 0.75;
    const fl = at(F, L), fr = at(F, -L), bl = at(-F, L), br = at(-F, -L), h = (fl + fr + bl + br) / 4;
    if (this.y - h > 1.0 || (this.airborne && this.y + this.vy * dt > h)) {
      this.airborne = true; this.vy -= 34 * dt; this.y += this.vy * dt;
      if (this.y <= h) { this.landing = Math.max(this.landing, -this.vy); this.y = h; this.airborne = false; this.vy = 0; }
    } else {
      if (this.airborne) this.landing = Math.max(this.landing, -this.vy);
      this.airborne = false; this.vy = 0;
      this.y += (h - this.y) * (1 - Math.exp(-40 * dt));
    }
    if (!this.airborne) {
      const k = 1 - Math.exp(-16 * dt);
      this.pitch += (Math.atan2((bl + br - fl - fr) / 2, 2 * F) - this.pitch) * k;
      this.roll += (Math.atan2((fl + bl - fr - br) / 2, 2 * L) - this.roll) * k;
    }
    if (this.y < -20 || !Number.isFinite(this.x + this.y + this.z + this.yaw)) this.reset();
  }
}

/** The kit's red sports sedan, with separately moving wheels and body. */
export async function createCarModel(colour = null) {
  const src = await loadScene('cars/sedan-sports');
  const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
  model.scale.setScalar(SCALE); root.add(model); model.add(body); root.rotation.order = 'YXZ';
  const paint = material('cars', 'colormap').clone();
  paint.roughness = 0.3; paint.envMapIntensity = 1.15;
  lit(paint, { extra: s => {   // deepen the kit's coral red to a proper red; other palette colours pass through
    if (colour) { s.uniforms.uPaint = { value: new THREE.Color(...colour) }; s.fragmentShader = 'uniform vec3 uPaint;\n' + s.fragmentShader; }
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, ${colour ? 'uPaint*(.25+.75*diffuseColor.r)' : 'vec3(diffuseColor.r * .86, diffuseColor.g * .18, diffuseColor.b * .4)'}, smoothstep(.4, .6, diffuseColor.r - diffuseColor.g));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .5, .58), smoothstep(.55, .75, min(diffuseColor.r, diffuseColor.b)));   // tinted glass`); headlamps(s, colour ? 'uNight' : 'uHeadI/3.');
  } });
  if (colour) paint.customProgramCacheKey = () => 'another player';   // same code for every colour but the player's own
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

  let bodyPitch = 0, bodyRoll = 0, prev = 0;
  return {
    root, body, wheels, lamps,
    update(p, x, y, z, yaw, dt) {
      root.position.set(x, y, z); root.rotation.set(p.pitch, yaw, p.roll);
      const v = p.speed, acc = dt > 0 ? clamp((v - prev) / dt, -60, 60) : 0; prev = v;
      const k = 1 - Math.exp(-9 * dt);
      bodyPitch += (clamp(-acc * 0.0011, -0.05, 0.06) - bodyPitch) * k;
      bodyRoll += (clamp(p.yawRate * v * 0.0019, -0.085, 0.085) - bodyRoll) * k;
      body.rotation.set(bodyPitch, 0, bodyRoll);
      for (const w of wheels) {
        w.spin.rotation.x = (w.spin.rotation.x + v * dt / (0.3 * SCALE)) % (Math.PI * 2);
        if (w.front) w.pivot.rotation.y = clamp(p.steer * (0.52 - 0.3 * Math.min(1, Math.abs(v) / TOP_SPEED)) + p.drift * 1.3 * Math.atan2(p.slip, Math.max(4, Math.abs(v))), -0.6, 0.6);   // counter-steer in a slide
      }
      lampMat.emissiveIntensity += ((p.braking ? 4.5 : 0.25) - lampMat.emissiveIntensity) * (1 - Math.exp(-20 * dt));
    },
  };
}
