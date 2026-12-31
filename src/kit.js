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
  pair: () => [box(.1, .07, .12, .4, .22, -1.32, DARK), rod(.04, .04, .1, .4, .28, -1.35, STEEL)],
  dash: n => pair(s => [box(.1, .14 + n * .02, .3, s * .67, .3, -.52, DARK), ...[-.09, .09].map(z => rod(.05 + n * .008, .035, .1, s * .75, .3, -.52 + z, STEEL, 0, -s * Math.PI / 2))]),
  mine: () => [box(.24, .16, .2, -.42, .34, -1.36, DARK), rod(.09, .11, .06, -.42, .34, -1.48, RED, Math.PI / 2)],
  smoke: n => pair(s => [rod(.05 + n * .01, .05 + n * .01, .34, s * .5, .74, -.98, DARK), rod(.065 + n * .01, .065 + n * .01, .05, s * .5, .92, -.98, PALE)]),
  turret: () => [rod(.15, .19, .1, 0, 1, .3, DARK, 0, 0, 10)],
  oil: () => [rod(.1, .1, .26, .42, .36, -1.36, DARK, 0, Math.PI / 2), box(.05, .21, .21, .42, .36, -1.36, YELLOW)],
  emp: n => [rod(.05, .11 + n * .02, .24, -.3, .72, .86, TEAL, -Math.PI / 2), box(.05, .16, .05, -.3, .62, .8, DARK), rod(.085 + n * .02, .085 + n * .02, .012, -.3, .72, .984, 0x111320, Math.PI / 2)],
};
const GUN = () => mergeGeometries([box(.2, .16, .26, 0, .03, 0, YELLOW), rod(.055, .065, .34, 0, .05, .28, DARK, Math.PI / 2), rod(.08, .08, .07, 0, .05, .44, STEEL, Math.PI / 2)]);
const SAW = (n, s) => { const r = .13 + n * .012, out = s * .15; return mergeGeometries([rod(r, r, .05, out, 0, 0, DARK, 0, Math.PI / 2, 10), rod(s > 0 ? .1 : 0, s > 0 ? 0 : .1, .16 + n * .07, out + s * (.08 + n * .035), 0, 0, STEEL, 0, Math.PI / 2, 6), ...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * 6.2832; return paint(new THREE.ConeGeometry(.045, .1 + n * .035, 5).rotateZ(-s * Math.PI / 2).translate(out + s * (.05 + n * .018), Math.cos(a) * r * .8, Math.sin(a) * r * .8), STEEL); })]); };
const COIL = () => mergeGeometries([[-.5, .8], [.5, .8], [-.5, -.8], [.5, -.8]].flatMap(([x, z]) => [...Array.from({ length: 5 }, (_, i) => rod(.12, .12, .05, x, -.1 - i * .2, z, i % 2 ? STEEL : YELLOW, i % 2 ? .16 : -.16, 0, 8)), rod(.06, .06, 1, x, -.5, z, DARK), box(.3, .06, .3, x, -1, z, RED)]));
const WING = s => { const flip = g => { if (s > 0) return g; g.scale(-1, 1, 1); for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) { const x = [a.getX(i), a.getY(i), a.getZ(i)]; a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, ...x); } return g; }; return flip(mergeGeometries([paint(new THREE.ExtrudeGeometry(new THREE.Shape([[0, -.42], [1.5, -.52], [1.62, -.3], [1.3, .1], [0, .42]].map(p => new THREE.Vector2(...p))), { depth: .05, bevelEnabled: false }).rotateX(-Math.PI / 2), PALE), box(.05, .1, .52, 1.55, .03, .34, RED), box(1.3, .03, .1, .68, .065, .1, TEAL)])); };
const shared = {}, once = (k, f) => shared[k] ??= f();

/** The parts on one car: the player's own or another player's. */
export class Kit {
  constructor(model) {
    const add = (g, to = model.body) => { const m = new THREE.Mesh(g, metal()); m.castShadow = m.receiveShadow = true; m.visible = false; to.add(m); return m; };
    this.parts = add(new THREE.BufferGeometry()); this.coils = add(once('coil', COIL), model.body.parent); this.wings = [1, -1].map(s => { const m = add(once('wing' + s, () => WING(s))); m.position.set(s * .56, .5, .05); return m; }); this.gun = add(once('gun', GUN)); this.gun.position.set(0, 1.09, .3); this.saws = [1, 2, 3].map(n => model.wheels.map(w => add(once('saw' + n + Math.sign(w.pivot.position.x), () => SAW(n, Math.sign(w.pivot.position.x))), w.spin))); this.code = ''; this.fold = this.coil = 0; this.levels = null;
  }
  /** levels: { engine: 0..3, ... } or null for a plain car. */
  set(levels) {
    this.levels = levels; let code = ''; if (levels) for (const k in PARTS) code += levels[k] || 0; if (code === this.code) return; this.code = code;
    const list = levels ? Object.keys(PARTS).flatMap(k => levels[k] ? [once(k + levels[k], () => mergeGeometries(PARTS[k](levels[k])))] : []) : []; if (this.own) this.parts.geometry.dispose(); this.own = list.length > 1; if (list.length) this.parts.geometry = this.own ? mergeGeometries(list) : list[0]; this.parts.visible = list.length > 0; this.gun.visible = !!levels?.turret;
  }
  /** gun: { yaw, kick } of the turret. */
  update(dt, flying, soaring, gun = null) {
    const saw = this.levels?.saw || 0; if (saw !== this.saw) { this.saw = saw; this.saws.forEach((l, n) => l.forEach(m => m.visible = n + 1 === saw)); } if (this.gun.visible) { this.gun.rotation.y = gun?.yaw || 0; this.gun.position.z = .3 - .1 * (gun?.kick || 0) * Math.cos(this.gun.rotation.y); }
   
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

const FLOW = 'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', shine = (u, fragmentShader, extra) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: FLOW, fragmentShader, ...extra }), LOW = { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 };
const GATES = [[.15, .75, 1.7], [1.7, .62, .1]], BOLTS = 10, KINKS = 7;
/** Portals, mines, tennis balls, lightning, and the marks on the road that a shortcut starts and ends with. */
export class Tricks {
  constructor(scene, ground, powers) {
    Object.assign(this, { scene, ground, powers, t: 0, M: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) });
    // Portals: two of the player's own, and those of anybody close by
    const hoop = new THREE.TorusGeometry(2.7, .2, 6, 8).rotateZ(Math.PI / 8), disc = new THREE.CircleGeometry(2.6, 8).rotateZ(Math.PI / 8); this.gates = Array.from({ length: 8 }, (_, i) => { const u = { t: { value: 0 }, col: { value: new THREE.Color(...GATES[i % 2]) }, a: { value: 1 } }, g = new THREE.Group(), rim = new THREE.Mesh(hoop, lit(new THREE.MeshStandardMaterial({ color: DARK, emissive: new THREE.Color(...GATES[i % 2]), emissiveIntensity: .55, roughness: .4 }))), film = new THREE.Mesh(disc, shine(u, 'varying vec2 p;uniform float t,a;uniform vec3 col;void main(){vec2 q=p*2.-1.;float r=length(q),k=.5+.5*sin(atan(q.y,q.x)*4.+r*9.-t*5.);gl_FragColor=vec4(col*(.35+.9*k*k+.8*smoothstep(.6,1.,r)),a*(.22+.5*r*r+.18*k));}')); rim.castShadow = true; film.renderOrder = 4; g.add(rim, film); g.visible = false; scene.add(g); return { g, u, k: 0 }; });
    const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.visible = false; scene.add(o); return o; };
    this.mines = inst(mergeGeometries([rod(.62, .8, .26, 0, .13, 0, DARK, 0, 0, 8), rod(.4, .5, .12, 0, .3, 0, STEEL, 0, 0, 8), ...Array.from({ length: 4 }, (_, i) => box(.16, .12, .3, Math.sin(i * Math.PI / 2) * .74, .2, Math.cos(i * Math.PI / 2) * .74, YELLOW, 0, i * Math.PI / 2))]), metal(), powers.mines.length); this.eyes = inst(new THREE.IcosahedronGeometry(.17, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .35, .2) }), powers.mines.length);
    this.shots = inst(new THREE.IcosahedronGeometry(.27, 1), lit(new THREE.MeshStandardMaterial({ color: 0xd6f23a, emissive: 0x9ab81a, emissiveIntensity: .5, roughness: .8 })), powers.shots.length); this.shots.castShadow = true;
    // Lightning: two crossed ribbons to a bolt, bent anew every frame
    this.bolts = Array.from({ length: BOLTS }, () => ({ t: 0, a: null, b: null })); this.next = 0; const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(BOLTS * KINKS * 12 * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); this.flash = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.4, 5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); this.flash.frustumCulled = false; this.flash.visible = false; this.flash.renderOrder = 6; scene.add(this.flash);
    // A shortcut: where to jump, and where that ends
    this.u = { t: { value: 0 }, col: { value: new THREE.Color() }, a: { value: 0 } }; this.pad = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6).rotateX(-Math.PI / 2).rotateY(Math.PI), shine(this.u, 'varying vec2 p;uniform float t,a;uniform vec3 col;void main(){vec2 q=vec2(abs(p.x*2.-1.),p.y);float e=max(smoothstep(.9,.92,q.x),max(smoothstep(.07,.05,q.y),smoothstep(.93,.95,q.y))),y=fract((q.y+q.x*.22)*3.-t*1.6),c=smoothstep(.45,.5,y)*smoothstep(1.,.95,y)*step(q.x,.8);gl_FragColor=vec4(col*1.25,a*max(e*.95,c*.85+.12));}', LOW));
    this.spot = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.5, 8).rotateX(-Math.PI / 2), shine(this.u, 'uniform float a;uniform vec3 col;void main(){gl_FragColor=vec4(col*1.1,a*.7);}', LOW)); for (const m of [this.pad, this.spot]) { m.visible = false; m.renderOrder = 2; scene.add(m); }
  }
  bolt(a, b) { Object.assign(this.bolts[this.next = (this.next + 1) % BOLTS], { t: .26, a, b }); }
  /** Flat on the road, along the way it slopes. */
  flat(m, x, y, z, yaw) { const h = (a, b) => this.ground(x + a, z + b, y + 1.4).y; this.a.set(h(-1.5, 0) - h(1.5, 0), 3, h(0, -1.5) - h(0, 1.5)).normalize(); m.quaternion.setFromUnitVectors(UP, this.a).multiply(this.q.setFromAxisAngle(UP, yaw)); m.position.set(x, this.ground(x, z, y + 1.4).y + .06, z); }
  /** others: portals of other players [[x, y, z, yaw], ...] in pairs; jump: the shortcut on the trail; tone: the colour of its arrows */
  update(dt, others, jump, tone) {
    const t = this.t += dt, { powers: p, M, s } = this; for (let i = 0; i < this.gates.length; i++) {
      const v = this.gates[i], o = i < 2 ? p.gates[i] : others[i - 2]; if (!o) { if (v.g.visible) { v.g.visible = false; v.k = 0; } continue; } const own = i < 2, x = own ? o.x : o[0], y = own ? o.y : o[1], z = own ? o.z : o[2]; if (v.x !== x || v.z !== z) { v.x = x; v.z = z; v.k = 0; } v.g.visible = true; v.k += (1 - v.k) * (1 - Math.exp(-8 * dt)); v.g.position.set(x, y + 2.05, z); v.g.rotation.y = own ? o.yaw : o[3]; v.g.scale.set(Math.max(.01, v.k), Math.max(.01, v.k), 1); v.u.t.value = t; v.u.a.value = !own || p.gates[1 - i] ? 1 : .35;
    }
    this.q.identity(); let n = 0; for (const m of p.mines) if (m.left > 0) { M.compose(this.a.set(m.x, m.y, m.z), this.q, s.setScalar(Math.min(1, m.left * 2))); this.mines.setMatrixAt(n, M); M.compose(this.a.set(m.x, m.y + .4, m.z), this.q, s.setScalar(.6 + .6 * (Math.sin(t * 9 + m.x) > .2))); this.eyes.setMatrixAt(n++, M); } this.mines.visible = this.eyes.visible = n > 0; if (n) { this.mines.count = this.eyes.count = n; this.mines.instanceMatrix.needsUpdate = this.eyes.instanceMatrix.needsUpdate = true; }
    n = 0; for (const b of p.shots) if (b.left > 0) { M.compose(this.a.set(b.x, b.y, b.z), this.q, s.setScalar(Math.min(1, b.left * 4))); this.shots.setMatrixAt(n++, M); } this.shots.visible = n > 0; if (n) { this.shots.count = n; this.shots.instanceMatrix.needsUpdate = true; } s.setScalar(1);
    n = 0; for (const b of this.bolts) { if (b.t <= 0) continue; b.t -= dt; this.zigzag(b, n++); } this.flash.visible = n > 0; if (n) { this.flash.geometry.setDrawRange(0, n * KINKS * 12); this.pos.needsUpdate = true; }
    const a = this.u.a; a.value += ((jump ? 1 : 0) - a.value) * (1 - Math.exp(-7 * dt)); if (jump && jump !== this.jump) { this.jump = jump; this.flat(this.pad, jump.x, jump.y, jump.z, jump.yaw); this.flat(this.spot, jump.to.x, jump.to.y, jump.to.z, jump.to.yaw); a.value = 0; } this.pad.visible = this.spot.visible = a.value > .02; if (jump) this.u.col.value.copy(tone); this.u.t.value = t;
  }
  zigzag(b, slot) {
    const { a, b: e } = b, P = this.pos.array, w = .16 * Math.min(1, b.t * 6) + .03, r = Math.random, dx = e.x - a.x, dy = e.y - a.y, dz = e.z - a.z, L = Math.hypot(dx, dz) || 1, sx = -dz / L, sz = dx / L; let i = slot * KINKS * 36, x0 = a.x, y0 = a.y, z0 = a.z;
    for (let k = 1; k <= KINKS; k++) { const q = k / KINKS, j = k < KINKS ? 1 : 0, o = (r() - .5) * 1.5 * j, u = ((r() - .5) * 1.2 + Math.sin(q * Math.PI) * .9) * j, x = a.x + dx * q + sx * o, y = a.y + dy * q + u, z = a.z + dz * q + sz * o; for (let f = 0; f < 2; f++) for (let c = 0; c < 6; c++) { const far = c === 1 || c === 2 || c === 4, d = c === 0 || c === 1 || c === 3 ? -w : w; P[i++] = (far ? x : x0) + (f ? sx * d : 0); P[i++] = (far ? y : y0) + (f ? 0 : d); P[i++] = (far ? z : z0) + (f ? sz * d : 0); } x0 = x; y0 = y; z0 = z; }
  }
}
