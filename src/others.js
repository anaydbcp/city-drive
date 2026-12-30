// The other players: the same car as yours in another colour, with a parcel on the roof when they carry one.
import * as THREE from 'three';
import { models, material } from './assets.js';
import { createCarModel } from './car.js';

const PAINT = [[.10, .34, .92], [.98, .70, .06], [.10, .62, .30], [.56, .22, .86], [.94, .94, .97], [.98, .40, .06], [.05, .66, .74], [.96, .30, .62], [.13, .14, .19]];
export class Others {
  constructor(scene) { this.scene = scene; this.cars = new Map(); this.spare = []; this.v = new THREE.Vector3(); }
  async add(o) {
    const c = { o, m: null }; this.cars.set(o.id, c); const k = (o.id - 1) % PAINT.length, i = this.spare.findIndex(s => s.k === k), m = i >= 0 ? this.spare.splice(i, 1)[0] : await createCarModel(PAINT[k]); m.k = k;
    if (!m.box) { const part = models.get('cars/box')[0]; m.box = new THREE.Mesh(part.geometry, material('cars', part.slot)); m.box.castShadow = true; m.box.position.set(0, .93, -.08); m.box.scale.setScalar(.74); m.body.add(m.box); }
    if (this.cars.get(o.id) !== c) { this.spare.push(m); return; } c.m = m; this.scene.add(m.root);
  }
  /** One car drawn before the game starts, so that the first player to turn up does not cost a hitch. */
  async sample() { const m = await createCarModel(PAINT[0]); m.k = 0; m.root.position.set(0, -40, 0); m.root.traverse(o => o.frustumCulled = false); this.spare.push(m); this.scene.add(m.root); return m.root; }
  /** players: who is in the city now. */
  update(players, dt, eye, glow, night) {
    for (const [id, c] of this.cars) if (players.get(id) !== c.o) { this.cars.delete(id); if (c.m) { this.scene.remove(c.m.root); this.spare.push(c.m); } }
    for (const o of players.values()) {
      const c = this.cars.get(o.id); if (!c) { this.add(o); continue; } const m = c.m; if (!m) continue; m.box.visible = !!o.parcel; m.root.visible = Math.hypot(o.x - eye.x, o.z - eye.z) < 900; if (!m.root.visible) continue; m.update(o, o.x, o.y, o.z, o.yaw, dt); m.root.updateMatrixWorld();
      const put = (x, y, z, r, g, b, s) => { const v = this.v.set(x, y, z).applyMatrix4(m.root.matrixWorld); glow.add(v.x, v.y, v.z, r, g, b, s); }; for (const q of [-.54, .54]) { const k = o.braking ? 1.9 : .7 * night; if (k > .03) put(q, .8, -1.98, k, k * .06, k * .03, o.braking ? 1.6 : 1); }
    }
  }
}
