// What the upgrades look like: parts bolted to the car, the ball on its chain, oil on the road and rings running out along the ground.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './lighting.js';

const DARK = 0x2b2f48, STEEL = 0xaab0c8, PALE = 0xe8e4da, RED = 0xe2574c, YELLOW = 0xf2c14e, BLUE = 0x3f8ff0, TEAL = 0x2fa7a0;
let skin = null; const metal = () => skin ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .1 }));
const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const box = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c), rod = (r, r2, l, x, y, z, c, rx = 0, rz = 0, n = 8) => paint(new THREE.CylinderGeometry(r, r2, l, n).rotateX(rx).rotateZ(rz).translate(x, y, z), c), pair = f => [...f(-1), ...f(1)];
// In the car's own units: 1.5 m each, the nose towards +z
const PARTS = {
  engine: n => [...pair(s => [rod(.05 + n * .012, .05 + n * .012, .24, s * .24, .24, -1.32, STEEL, Math.PI / 2), rod(.034 + n * .01, .034 + n * .01, .02, s * .24, .24, -1.445, 0x111320, Math.PI / 2), ...(n > 1 ? [box(.05, .2 + n * .05, .1, s * .4, .72 + n * .02, -1.12, DARK)] : [])]), ...(n > 1 ? [box(1.16 + n * .06, .045, .26, 0, .82 + n * .05, -1.14, n > 2 ? RED : DARK, .12), ...pair(s => [box(.04, .16, .3, s * (.58 + n * .03), .82 + n * .05, -1.14, YELLOW)])] : []), ...(n > 2 ? [box(.34, .1, .34, 0, .62, .78, DARK, .1), box(.26, .05, .02, 0, .64, .96, 0x111320)] : [])],
  nitro: n => pair(s => Array.from({ length: n > 2 ? 2 : 1 }, (_, i) => { const r = .06 + n * .012, x = s * (.66 + r), y = .24 + i * r * 2.1; return [rod(r, r, .5, x, y, -.02, BLUE, Math.PI / 2), rod(.025, r, .08, x, y, .27, STEEL, Math.PI / 2), rod(r * 1.06, r * 1.06, .05, x, y, .1, PALE, Math.PI / 2), rod(r * 1.06, r * 1.06, .05, x, y, -.14, PALE, Math.PI / 2)]; }).flat()),
  bull: n => [...pair(s => [box(.07, .34 + n * .04, .07, s * .3, .36, 1.4, DARK), ...(n > 1 ? [box(.07, .3, .07, s * .58, .36, 1.36, DARK)] : [])]), ...Array.from({ length: n }, (_, i) => box(1 + n * .1, .07, .08, 0, .24 + i * .14, 1.45, n > 2 ? RED : STEEL)), ...(n > 2 ? pair(s => [box(.12, .22, .3, s * .66, .32, 1.26, DARK, 0, s * .5)]) : [])],
  ball: () => [box(.12, .08, .14, 0, .3, -1.3, DARK), rod(.05, .05, .12, 0, .36, -1.34, STEEL)],
  oil: () => [rod(.1, .1, .26, .42, .36, -1.36, DARK, 0, Math.PI / 2), box(.05, .21, .21, .42, .36, -1.36, YELLOW)],
  emp: n => [rod(.05, .11 + n * .02, .24, -.3, .72, .86, TEAL, -Math.PI / 2), box(.05, .16, .05, -.3, .62, .8, DARK), rod(.085 + n * .02, .085 + n * .02, .012, -.3, .72, .984, 0x111320, Math.PI / 2)],
};
const COIL = () => mergeGeometries([[-.5, .8], [.5, .8], [-.5, -.8], [.5, -.8]].flatMap(([x, z]) => [...Array.from({ length: 5 }, (_, i) => rod(.12, .12, .05, x, -.1 - i * .2, z, i % 2 ? STEEL : YELLOW, i % 2 ? .16 : -.16, 0, 8)), rod(.06, .06, 1, x, -.5, z, DARK), box(.3, .06, .3, x, -1, z, RED)]));
const WING = s => { const flip = g => { if (s > 0) return g; g.scale(-1, 1, 1); for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) { const x = [a.getX(i), a.getY(i), a.getZ(i)]; a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, ...x); } return g; }; return flip(mergeGeometries([paint(new THREE.ExtrudeGeometry(new THREE.Shape([[0, -.42], [1.5, -.52], [1.62, -.3], [1.3, .1], [0, .42]].map(p => new THREE.Vector2(...p))), { depth: .05, bevelEnabled: false }).rotateX(-Math.PI / 2), PALE), box(.05, .1, .52, 1.55, .03, .34, RED), box(1.3, .03, .1, .68, .065, .1, TEAL)])); };
const shared = {}, once = (k, f) => shared[k] ??= f();

/** The parts on one car: the player's own or another player's. */
export class Kit {
  constructor(model) {
    const add = (g, to = model.body) => { const m = new THREE.Mesh(g, metal()); m.castShadow = m.receiveShadow = true; m.visible = false; to.add(m); return m; };
    this.parts = add(new THREE.BufferGeometry()); this.coils = add(once('coil', COIL), model.body.parent); this.wings = [1, -1].map(s => { const m = add(once('wing' + s, () => WING(s))); m.position.set(s * .56, .5, .05); return m; }); this.code = ''; this.fold = this.coil = 0; this.levels = null;
  }
  /** levels: { engine: 0..3, ... } or null for a plain car. */
  set(levels) {
    this.levels = levels; let code = ''; if (levels) for (const k in PARTS) code += levels[k] || 0; if (code === this.code) return; this.code = code;
    const list = levels ? Object.keys(PARTS).flatMap(k => levels[k] ? [once(k + levels[k], () => mergeGeometries(PARTS[k](levels[k])))] : []) : []; if (this.own) this.parts.geometry.dispose(); this.own = list.length > 1; if (list.length) this.parts.geometry = this.own ? mergeGeometries(list) : list[0]; this.parts.visible = list.length > 0;
  }
  update(dt, flying, soaring) {
    const l = this.levels, k = r => 1 - Math.exp(-r * dt); this.fold += ((soaring && l?.glider ? 1 : 0) - this.fold) * k(14); this.coil += ((flying && l?.springs && !soaring ? 1 : 0) - this.coil) * k(flying ? 20 : 12);
    this.coils.visible = this.coil > .02; if (this.coils.visible) { this.coils.position.y = .14; this.coils.scale.set(1, .05 + this.coil * .5, 1); } for (let i = 0; i < 2; i++) { const w = this.wings[i], s = i ? 1 : -1; w.visible = this.fold > .02; if (w.visible) { w.scale.set(.1 + .9 * this.fold, 1, .3 + .7 * this.fold); w.rotation.z = -s * (.16 - (1 - this.fold) * 1.2); } }
  }
}

const LINKS = 9;
/** A ball on a chain. */
export class BallView {
  constructor(scene) {
    this.ball = new THREE.Mesh(once('ball', () => mergeGeometries([paint(new THREE.IcosahedronGeometry(1, 1), DARK), ...[[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => paint(new THREE.IcosahedronGeometry(.2, 0).translate(x * .94, y * .94, z * .94), STEEL))])), metal());
    this.chain = new THREE.InstancedMesh(once('link', () => paint(new THREE.TorusGeometry(.13, .045, 4, 6).scale(.72, 1, 1), STEEL)), metal(), LINKS); this.chain.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.chain.frustumCulled = false; for (const m of [this.ball, this.chain]) { m.castShadow = m.receiveShadow = true; m.visible = false; scene.add(m); }
    this.M = new THREE.Matrix4(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.d = new THREE.Vector3(); this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.turn = new THREE.Quaternion(); this.s = new THREE.Vector3(1, 1, 1); this.roll = new THREE.Vector3();
  }
  hide() { this.ball.visible = this.chain.visible = false; }
  /** From the hitch at (hx, hy, hz) to a ball of radius r. */
  update(hx, hy, hz, x, y, z, r, vx, vz, dt) {
    this.ball.visible = this.chain.visible = true; this.ball.position.set(x, y, z); this.ball.scale.setScalar(r); const v = Math.hypot(vx, vz); if (v > .2) this.ball.quaternion.premultiply(this.turn.setFromAxisAngle(this.roll.set(vz / v, 0, -vx / v), v * dt / r));
    this.a.set(hx, hy, hz); this.d.set(x, y, z).sub(this.a); const L = this.d.length() || 1; this.d.multiplyScalar(1 / L); this.b.set(x, y, z).addScaledVector(this.d, -r); this.q.setFromUnitVectors(UP, this.d); const sag = Math.min(.5, Math.max(0, 5 - L) * .25);
    for (let i = 0; i < LINKS; i++) { const k = (i + .5) / LINKS; this.p.lerpVectors(this.a, this.b, k); this.p.y -= Math.sin(k * Math.PI) * sag; this.M.compose(this.p, i % 2 ? this.turn.copy(this.q).multiply(HALF) : this.q, this.s.set(1, Math.max(.8, (L - r) / LINKS / .2), 1)); this.chain.setMatrixAt(i, this.M); } this.chain.instanceMatrix.needsUpdate = true;
  }
}
const UP = new THREE.Vector3(0, 1, 0), HALF = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2);

/** Puddles of oil, and rings of light that run out along the ground. */
export class Ground {
  constructor(scene, ground, puddles) {
    this.ground = ground; this.puddles = puddles; const shape = new THREE.Shape(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * 6.2832, r = 1 - .16 * (i % 3 === 1) - .08 * (i % 2); return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); })), g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const slick = lit(new THREE.MeshStandardMaterial({ color: 0x07060c, roughness: .42, envMapIntensity: .25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); this.spots = puddles.map(() => { const m = new THREE.Mesh(g, slick); m.receiveShadow = true; m.visible = false; scene.add(m); return { m, n: 0, k: 0 }; }); this.v = new THREE.Vector3();
    const wall = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, .5, 0); this.waves = Array.from({ length: 4 }, () => { const u = { col: { value: new THREE.Color() }, a: { value: 0 } }, m = new THREE.Mesh(wall, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: 'varying float h;void main(){h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float h;uniform vec3 col;uniform float a;void main(){float k=1.-h;gl_FragColor=vec4(col*a*(k*k*k+.9*smoothstep(.9,1.,k)),1.);}' })); m.renderOrder = 4; m.visible = false; m.frustumCulled = false; scene.add(m); return { m, u, t: 1, r: 1, T: 1, h: 1 }; }); this.next = 0;
  }
  wave(x, y, z, r, colour, T = .5, h = 2.2) { const w = this.waves[this.next = (this.next + 1) % this.waves.length]; Object.assign(w, { t: 0, r, T, h }); w.m.position.set(x, y + .05, z); w.u.col.value.setRGB(...colour); w.m.visible = true; }
  update(dt) {
    for (const w of this.waves) { if (!w.m.visible) continue; w.t += dt / w.T; if (w.t >= 1) { w.m.visible = false; continue; } const k = 1 - (1 - w.t) ** 2.4; w.m.scale.set(.6 + w.r * k, w.h * (1 - w.t * .6), .6 + w.r * k); w.u.a.value = (1 - w.t) ** 1.3; }
    for (let i = 0; i < this.puddles.length; i++) {
      const p = this.puddles[i], s = this.spots[i]; if (p.left <= 0) { if (s.m.visible) s.m.visible = false; continue; } if (s.n !== p.n) { s.n = p.n; s.k = 0; const y = (a, b) => this.ground(p.x + a, p.z + b, p.y + 1.2).y; this.v.set(y(-1, 0) - y(1, 0), 2, y(0, -1) - y(0, 1)).normalize(); s.m.quaternion.setFromUnitVectors(UP, this.v); s.m.position.set(p.x, p.y + .03, p.z); s.m.visible = true; }
      s.k += (1 - s.k) * (1 - Math.exp(-7 * dt)); s.m.scale.setScalar(Math.max(.01, p.r * s.k * Math.min(1, p.left / 1.5)));
    }
  }
}
