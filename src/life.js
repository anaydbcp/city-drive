import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { models } from './assets.js';
import { lit, Glow } from './lighting.js';

const R = Math.random, between = (a, b) => a + R() * (b - a);
const tint = (g, c) => { const n = g.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g = g.index ? g.toNonIndexed() : g; const m = g.attributes.position.count, b = new Float32Array(m * 3); for (let i = 0; i < m; i++) b.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(b, 3)); g.deleteAttribute('uv'); return g; };
const box = (w, h, d, x, y, z, c, r = .05) => tint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(x, y, z), c), tube = (r0, r1, h, x, y, z, c, n = 12) => tint(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), c);
const paint = () => lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }));

/** Street furniture that is not in the kits. */
export function registerStreetModels() {
  const mat = paint(); mat.userData.shared = true;
  models.set('custom/hydrant', [{ material: mat, geometry: mergeGeometries([tube(.24, .28, .12, 0, .06, 0, 0x8b2a22), tube(.17, .19, .62, 0, .4, 0, 0xe04a3a), tube(.2, .2, .08, 0, .68, 0, 0xc23b2e), tint(new THREE.SphereGeometry(.17, 12, 8).translate(0, .73, 0), 0xe04a3a), tube(.05, .05, .1, 0, .93, 0, 0xf2c14e, 6), tint(new THREE.CylinderGeometry(.075, .075, .56, 8).rotateZ(Math.PI / 2).translate(0, .5, 0), 0xf2c14e)]) }]);
  models.set('custom/bin', [{ material: mat, geometry: mergeGeometries([box(.62, .95, .62, 0, .56, 0, 0x3f8f63, .07), box(.7, .12, .72, 0, 1.08, .02, 0x2d6a4a, .05), tint(new THREE.CylinderGeometry(.1, .1, .7, 10).rotateZ(Math.PI / 2).translate(0, .1, -.24), 0x2a2a34)]) }]);
}

/** The police helicopter joins long pursuits, with a searchlight after dark. */
class Helicopter {
  constructor(scene) {
    const g = this.root = new THREE.Group(), m = paint(), BLUE = 0x2f4f9e, WHITE = 0xf1f1f6, DARK = 0x3b3f58; g.rotation.order = 'YXZ';
    const hull = new THREE.Mesh(mergeGeometries([box(2, 1.9, 3.6, 0, 0, .3, WHITE, .7), box(1.8, 1.2, 1.5, 0, .1, 1.6, 0x7fa6d0, .5), box(2.04, .5, 3, 0, -.45, .1, BLUE, .2), box(.5, .55, 4.4, 0, .35, -3.4, WHITE, .2), box(.2, 1.6, .9, 0, 1, -5.3, BLUE, .08), box(1.8, .12, .6, 0, .45, -5, BLUE, .05), box(.8, .5, 1.4, 0, 1.1, 0, DARK, .15), tube(.09, .09, .7, 0, 1.6, 0, DARK), box(.14, .14, 3.6, 1, -1.5, .3, DARK), box(.14, .14, 3.6, -1, -1.5, .3, DARK), box(.1, .8, .1, 1, -1.1, 1.2, DARK), box(.1, .8, .1, -1, -1.1, 1.2, DARK), box(.1, .8, .1, 1, -1.1, -.6, DARK), box(.1, .8, .1, -1, -1.1, -.6, DARK)]), m); hull.castShadow = true; g.add(hull);
    this.rotor = new THREE.Mesh(mergeGeometries([box(9.6, .06, .34, 0, 0, 0, DARK, .02), box(.34, .06, 9.6, 0, 0, 0, DARK, .02)]), m); this.rotor.position.y = 1.95; this.tail = new THREE.Mesh(mergeGeometries([box(.06, 1.7, .16, 0, 0, 0, DARK, .02), box(.06, .16, 1.7, 0, 0, 0, DARK, .02)]), m); this.tail.position.set(.22, 1, -5.35); g.add(this.rotor, this.tail);
    const beam = new THREE.CylinderGeometry(.25, 5.5, 1, 24, 1, true).translate(0, -.5, 0); this.beam = new THREE.Mesh(beam, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying float a;varying vec3 n,v;void main(){a=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float a;varying vec3 n,v;uniform float k;void main(){float e=abs(dot(normalize(n),v));gl_FragColor=vec4(vec3(.8,.9,1.)*e*e*(.12+a*.35)*.3*k,1.);}' })); this.beam.renderOrder = 7; scene.add(g, this.beam); this.on = 0; this.a = 0; g.visible = this.beam.visible = false; this.p = new THREE.Vector3(); this.d = new THREE.Vector3(); this.down = new THREE.Vector3(0, -1, 0);
  }
  step(dt, target, night, glow, time) {
    this.on = Math.max(0, Math.min(1, this.on + (target ? dt / 5 : -dt / 6))); const g = this.root; if (target) this.t = target; g.visible = this.on > 0; this.beam.visible = false; if (!g.visible || !this.t) return; this.a += dt * .42; const far = 1 + (1 - this.on) * 6, x = this.t.x + Math.sin(this.a) * 17 * far, z = this.t.z + Math.cos(this.a) * 17 * far, y = Math.max(this.t.y + 27, 34) + (1 - this.on) * 40, k = this.fresh ? 1 - Math.exp(-1.6 * dt) : 1; this.fresh = true; if (!this.on) this.fresh = false;
    const px = g.position.x, pz = g.position.z; g.position.set(px + (x - px) * k, g.position.y + (y - g.position.y) * k, pz + (z - pz) * k); g.rotation.set(.12, Math.atan2(this.t.x - g.position.x, this.t.z - g.position.z) + .9, .1); this.rotor.rotation.y = time * 31; this.tail.rotation.x = time * 37;
    this.p.set(0, -1.1, 1.6).applyEuler(g.rotation).add(g.position); if (night > .05 && this.on > .5) { this.d.set(this.t.x, this.t.y, this.t.z).sub(this.p); const L = this.d.length(); this.beam.visible = true; this.beam.position.copy(this.p); this.beam.quaternion.setFromUnitVectors(this.down, this.d.divideScalar(L)); this.beam.scale.set(1, L, 1); this.beam.material.uniforms.k.value = night; glow.add(this.p.x, this.p.y, this.p.z, 1.6, 1.7, 2, 3); }
    if (time * 1.4 % 1 < .5) glow.add(g.position.x, g.position.y - 1.2, g.position.z, 2, .15, .1, 2.6); else glow.add(g.position.x, g.position.y + 1.6, g.position.z, .2, .4, 2.2, 2.6);
  }
}

/** Turns what the dispatcher decides into props, fire, water and light. */
export class Life {
  constructor({ scene, city, traffic, services, props, dust, sound, sky, shake, trains }) {
    Object.assign(this, { scene, city, traffic, services, props, dust, sound, sky, shake, trains, geysers: [], later: [], t: 0 });
    this.heli = new Helicopter(scene); this.glow = new Glow(scene, 260);
    const cone = mergeGeometries([tint(new THREE.ConeGeometry(.36, .95, 12).rotateX(Math.PI).translate(0, .5, 0), 0xe0a35a), tint(new THREE.SphereGeometry(.4, 14, 10).translate(0, 1.08, 0), 0xf7b6cc), tint(new THREE.SphereGeometry(.3, 14, 10).translate(0, 1.52, 0), 0xfaf3e4), tint(new THREE.SphereGeometry(.1, 10, 8).translate(0, 1.86, 0), 0xe04a3a)]); this.ice = new THREE.InstancedMesh(cone, paint(), 6); this.ice.castShadow = true; this.ice.frustumCulled = false; this.ice.count = 0; scene.add(this.ice); this.M = new THREE.Matrix4();
    props.onHit = p => { if (p.id === 'custom/hydrant') { this.geysers.push({ x: p.home[0], y: p.home[1], z: p.home[2], t: 15, p }); sound.burstPipe(p.x, p.z, this.eye); } else if (p.id === 'custom/bin') { for (let i = 0; i < 7; i++) dust.debris(p.x, p.y + .8, p.z, 0, 0, 1); } };
    this.spare = props.items.filter(p => p.pool);
  }
  // local frame of a vehicle: right-hand side is +side
  spot(c, side, ahead) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [c.x + s * ahead - k * side, c.z + k * ahead + s * side]; }
  cone(x, y, z) { const p = this.spare.find(q => !q.used); if (!p) return; p.used = 40; Object.assign(p, { x, z, y: this.city.ground(x, z, y + 1).y, rx: 0, rz: 0, vx: 0, vy: 0, vz: 0, live: false }); this.props.write(p); }

  handle(e) {
    const S = this.services;
    if (e.type === 'chore') {
      const c = e.car;
      if (e.kind === 'bins') { this.sound.brakes(c.x, c.z, this.eye); for (const t of [1.6, 4.4]) this.later.push({ t, act: () => { if (!c.parked) return; const [x, z] = this.spot(c, 0, -c.half); this.sound.crusher(x, z, this.eye); for (let i = 0; i < 4; i++) this.dust.smoke(x, c.y + 1.2, z, 0, 0, .4, [.6, .56, .48]); } }); }
      if (e.kind === 'ice') c.jingle = 0;
    }
    if (e.type === 'arrived') {
      const c = e.unit.car; this.sound.brakes(c.x, c.z, this.eye);
      if (e.unit.role === 'police' && e.inc.kind !== 'fire') for (const [a, b] of [[-9, 1.1], [-7.2, -.9], [-5.4, -2.2]]) { const [x, z] = this.spot(c, b, a - c.half + 3); this.cone(x, c.y, z); }
    }
    if (e.type === 'caught') this.sound.whoop(e.car.x, e.car.z, this.eye);
    if (e.type === 'knockout') { const c = e.car, r = Math.random; this.dust.sparks(c.x, c.y + .8, c.z, c.vx, c.vz, 60); this.dust.debris(c.x, c.y + .9, c.z, c.vx, c.vz, 34); for (let i = 0; i < 16; i++) this.dust.smoke(c.x + (r() - .5) * 2, c.y + .6, c.z + (r() - .5) * 2, c.vx, c.vz, 1.1, [.3, .3, .33]); for (let i = 0; i < 14; i++) this.dust.flame(c.x + (r() - .5) * 1.6, c.y + .8, c.z + (r() - .5) * 2.4, c.vx, c.vz, 1); this.shake.add(.35); this.sound.crash(c.x, c.z, this.eye, 24, true); this.sound.dying(c.x, c.z, this.eye); }
    if (e.type === 'whoop') this.sound.whoop(e.car.x, e.car.z, this.eye);
    if (e.type === 'bump') { this.dust.sparks(e.x, e.y, e.z, e.vx, e.vz, 18); this.dust.debris(e.x, e.y, e.z, e.vx, e.vz, 10); this.sound.crash(e.x, e.z, this.eye, 13, true); }
  }
  flames(x, y, z, k, wide, dt) {
    const d = Math.hypot(x - this.eye.x, z - this.eye.z); if (d > 300) return; let n = (8 + 34 * k) * dt * (wide > 2 ? 1.6 : 1); n = Math.floor(n) + (R() < n % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) { const a = between(-wide, wide), b = between(-wide, wide), big = wide > 2 ? 2.1 : 1; if (R() < .62) this.dust.add({ x: x + a * .7, y, z: z + b * .7, vy: between(2, 4.5) * big, vx: between(-.4, .4), vz: between(-.4, .4), size: between(.7, 1.5) * big * (.4 + .6 * k), grow: -.7 * big, r: 2.2, gr: between(.5, 1.05), b: .12, a: .8, glow: 1, life: between(.35, .8) }); else this.dust.add({ x: x + a, y: y + 1, z: z + b, vy: between(2.5, 4.5) * big, vx: between(.3, 1.6), vz: between(-.4, .4), size: between(.7, 1.3) * big, grow: 1.05 * big, r: .2, gr: .19, b: .22, a: (.3 * k + .06), life: between(1.4, 3) * (wide > 2 ? 1.5 : 1), drag: .3 }); }
    this.glow.add(x, y + .8, z, 2 * k * between(.8, 1.1), .9 * k, .2 * k, wide > 2 ? 13 : 6);
  }
  hose(c, dt) {
    const o = this.spot(c, 0, -.2), y0 = c.y + 2.9, t = c.spray, dx = t.x - o[0], dz = t.z - o[1], d = Math.hypot(dx, dz), T = Math.max(.55, d / 21), g = 13; for (let i = 0; i < 6; i++) { const j = () => between(-.05, .05) * d / T * .7, u = R() * dt; this.dust.add({ x: o[0] + dx / T * u, y: y0 + ((t.y - y0) / T + g * T / 2) * u, z: o[1] + dz / T * u, vx: dx / T + j(), vz: dz / T + j(), vy: (t.y - y0) / T + g * T / 2 + j(), g, drag: 0, size: .42, grow: 1.1, r: .74, gr: .89, b: 1, a: .42, life: T * between(.9, 1.05) }); }
    if (R() < dt * 26) this.dust.add({ x: t.x + between(-1, 1), y: t.y, z: t.z + between(-1, 1), vy: 2.4, size: 1.2, grow: 2.4, r: .94, gr: .95, b: 1, a: .3, life: 1.5 });
  }
  step(dt, me, eye) {
    this.t += dt; this.me = me; this.eye = eye; const night = this.sky.night, S = this.services; this.glow.begin(); for (const e of S.events.splice(0)) this.handle(e);
    for (const q of this.later) if ((q.t -= dt) <= 0) q.act(); this.later = this.later.filter(q => q.t > 0);
    for (const c of [...this.traffic.cars, ...this.traffic.guests, ...this.traffic.parked]) {
      if (c.burn > 0 && c.state !== 'tow') { const [x, z] = this.spot(c, 0, c.half * .55); this.flames(x, c.y + 1.3, z, c.burn, .55, dt); } if (c.wreck && !c.burn && R() < dt * 5 || c.steam && c.link && (c.parked || R() < .6) && R() < dt * 12) { const [x, z] = this.spot(c, 0, c.half * .7); const g = c.steam ? .95 : .42; this.dust.add({ x: x + between(-.3, .3), y: c.y + 1.1, z: z + between(-.3, .3), vx: between(-.2, .5), vy: between(1.1, 2), vz: between(-.3, .3), size: between(.35, .7), grow: .8, r: g, gr: g, b: g + .04, a: .32, life: between(.9, 1.7), drag: .4 }); } if (c.spray) this.hose(c, dt);
    }
    for (const i of S.incidents) if (i.kind === 'fire' && i.burn > 0) this.flames(i.x, i.top + .2, i.z, i.burn, Math.min(4.5, (i.site.x1 - i.site.x0) / 3), dt);
    for (const g of this.geysers) { g.t -= dt; const k = Math.min(1, g.t / 3); for (let i = 0; i < 4; i++) this.dust.add({ x: g.x, y: g.y + .1, z: g.z, vx: between(-1.3, 1.3), vz: between(-1.3, 1.3), vy: between(9, 14) * (.35 + .65 * k), g: 17, drag: .1, size: .4, grow: .8, r: .78, gr: .91, b: 1, a: .55, life: between(1, 1.7) }); } this.geysers = this.geysers.filter(g => g.t > 0);
    for (const p of this.props.items) { if (p.pool && p.used) { p.used -= dt; if (p.used <= 0 && !p.live) { p.used = 0; p.y = -60; this.props.write(p); } } else if (!p.pool && p.moved && !p.live && Math.hypot(p.x - me.x, p.z - me.z) > 150 && Math.hypot(p.home[0] - me.x, p.home[2] - me.z) > 150) { [p.x, p.y, p.z, p.yaw] = p.home; p.rx = p.rz = 0; p.moved = false; this.props.write(p); } }
    const h = S.hunt, ch = S.incidents.find(i => i.kind === 'chase' && !i.over && i.t > 6); this.heli.step(dt, h && !h.caught && (S.cost > 50000 || h.t > 25) ? me : ch && Math.hypot(ch.x - me.x, ch.z - me.z) < 260 ? ch.runner : null, night, this.glow, this.t);
    let n = 0; for (const c of this.traffic.cars) if (c.ice && n < 6 && c.role === 'van') { this.M.makeRotationY(c.yaw).setPosition(c.x, c.y + 1.95, c.z); this.ice.setMatrixAt(n++, this.M); if (c.chore?.kind === 'ice' && c.parked) this.sound.jingle(c, eye); } this.ice.count = n; this.ice.instanceMatrix.needsUpdate = true;
    for (const c of this.traffic.cars) if (c.reversing) this.sound.beep(c.x, c.z, eye);
    for (const t of this.trains.list) { const q = t.cars[0]?.mesh.matrix.elements, k = q && { x: q[12], z: q[14] }; if (k && t.v > 4 && Math.hypot(k.x - me.x, k.z - me.z) < 75) this.sound.train(k.x, k.z, eye, t.freight); }
    this.glow.end(); this.sound.ambience({ water: [...this.geysers, ...this.traffic.cars.filter(c => c.spray)], fire: [...S.incidents.filter(i => i.kind === 'fire' && i.burn > 0), ...this.traffic.cars.filter(c => c.burn > 0)], heli: this.heli.on > 0 ? this.heli.root.position : null, sirens: [...this.traffic.cars, ...this.traffic.guests].filter(c => c.siren && c.role !== 'truck-flat') }, eye, this.t);
  }
}
