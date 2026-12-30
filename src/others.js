// Everybody who plays drives the same car, in a colour nothing else in the city wears, with a white line round it, and a parcel on the roof
// when they carry one. The outline shows through anything in the way and never gets too small to see, so friends can find each other.
import * as THREE from 'three';
import { models, material } from './assets.js';
import { createCarModel } from './car.js';

export const PAINT = [1, .03, .5];
const WHITE = [.93, .95, 1], LINE = .0062, FAR = 80;   // beyond this many metres the outline stops shrinking
/** One solid shape made of everything the car consists of, with rounded normals so that it can be swollen evenly. */
function shapeOf(root) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), pos = [], sum = new Map(), key = i => pos.slice(i, i + 3).map(n => Math.round(n * 200)).join();
  root.traverse(o => { if (!o.isMesh) return; m.multiplyMatrices(inv, o.matrixWorld); const p = o.geometry.attributes.position, x = o.geometry.index; for (let i = 0; i < (x ? x.count : p.count); i++) { v.fromBufferAttribute(p, x ? x.getX(i) : i).applyMatrix4(m); pos.push(v.x, Math.max(v.y, .09), v.z); } });   // nothing below the road
  for (let i = 0; i < pos.length; i += 9) { v.fromArray(pos, i); a.fromArray(pos, i + 3).sub(v); b.fromArray(pos, i + 6).sub(v); a.cross(b).normalize(); for (let j = i; j < i + 9; j += 3) { const k = key(j), s = sum.get(k); if (s) s.add(a); else sum.set(k, a.clone()); } }
  const nor = []; for (let i = 0; i < pos.length; i += 3) { const s = v.copy(sum.get(key(i))).normalize(); nor.push(s.x, s.y, s.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const flat = (colour, swell, through = true) => new THREE.ShaderMaterial({
  depthTest: !through, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(...colour) } },
  vertexShader: `void main(){vec4 o=modelViewMatrix*vec4(0.,.6,0.,1.);float far=max(1.,length(o.xyz)/(${FAR.toFixed(1)}*projectionMatrix[1][1]*.6));
    vec4 v=modelViewMatrix*vec4(position,1.);v.xyz=o.xyz+(v.xyz-o.xyz)*far;vec4 p=projectionMatrix*v;vec2 n=normalize((modelViewMatrix*vec4(normal,0.)).xy+1e-5);
    p.xy+=n*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.)*${swell.toFixed(4)}*p.w;gl_Position=${through ? 'vec4(p.xy,0.,p.w)' : 'p'};}`,   // no depth: it is drawn over the city, and the car itself then goes on top wherever it can be seen
  fragmentShader: 'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.);}' });

/** The white line for the player's own car, which has no need to be seen through walls. */
export function outline(m) { const q = new THREE.Mesh(shapeOf(m.root), flat(WHITE, LINE, false)); q.frustumCulled = false; q.renderOrder = 1.7; m.root.add(q); }

export class Others {
  constructor(scene) { this.scene = scene; this.cars = new Map(); this.spare = []; this.v = new THREE.Vector3(); this.line = flat(WHITE, LINE); this.fill = flat([.9, .015, .36], 0); }
  async make() {
    const m = await createCarModel(PAINT), part = models.get('cars/box')[0]; this.shape ??= shapeOf(m.root); m.root.traverse(o => { if (o.isMesh) o.renderOrder = 1.6; });
    m.box = new THREE.Mesh(part.geometry, material('cars', part.slot)); m.box.castShadow = true; m.box.position.set(0, .93, -.08); m.box.scale.setScalar(.74); m.box.renderOrder = 1.6; m.body.add(m.box);
    for (const [mat, order] of [[this.line, 1.2], [this.fill, 1.4]]) { const q = new THREE.Mesh(this.shape, mat); q.frustumCulled = false; q.renderOrder = order; m.root.add(q); } return m;
  }
  async add(o) {
    const c = { o, m: null }; this.cars.set(o.id, c); const m = this.spare.pop() || await this.make(); if (this.cars.get(o.id) !== c) { this.spare.push(m); return; } c.m = m; this.scene.add(m.root);
  }
  /** One car drawn before the game starts, so that the first player to turn up does not cost a hitch. */
  async sample() { const m = await this.make(); m.root.position.set(0, -40, 0); m.root.traverse(o => o.frustumCulled = false); this.spare.push(m); this.scene.add(m.root); return m.root; }
  /** players: who is in the city now. */
  update(players, dt, glow, night) {
    for (const [id, c] of this.cars) if (players.get(id) !== c.o) { this.cars.delete(id); if (c.m) { this.scene.remove(c.m.root); this.spare.push(c.m); } }
    for (const o of players.values()) {
      const c = this.cars.get(o.id); if (!c) { this.add(o); continue; } const m = c.m; if (!m) continue; m.box.visible = !!o.parcel; m.update(o, o.x, o.y, o.z, o.yaw, dt); m.root.updateMatrixWorld();
      const put = (x, y, z, r, g, b, s) => { const v = this.v.set(x, y, z).applyMatrix4(m.root.matrixWorld); glow.add(v.x, v.y, v.z, r, g, b, s); }; for (const q of [-.54, .54]) { const k = o.braking ? 1.9 : .7 * night; if (k > .03) put(q, .8, -1.98, k, k * .06, k * .03, o.braking ? 1.6 : 1); }
    }
  }
}
