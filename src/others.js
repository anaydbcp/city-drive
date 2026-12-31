// The other players: the same car as yours, in a colour nothing else in the city wears, with a parcel on the roof when they carry one.
import * as THREE from 'three';
import { models, material } from './assets.js';
import { createCarModel } from './car.js';
import { Kit, BallView } from './kit.js';
import { Ball } from './powers.js';

export const PAINT = [1, .03, .5];
export class Others {
  /** city: the ground and walls their wrecking balls bounce off; blaze(root, car, dt): fire from an exhaust. */
  constructor(scene, city, blaze) { this.scene = scene; this.city = city; this.blaze = blaze; this.cars = new Map(); this.spare = []; this.v = new THREE.Vector3(); }
  async make() {
    const m = await createCarModel(PAINT), part = models.get('cars/box')[0];
    m.box = new THREE.Mesh(part.geometry, material('cars', part.slot)); m.box.castShadow = true; m.box.position.set(0, .93, -.08); m.box.scale.setScalar(.74); m.body.add(m.box); m.kit = new Kit(m);
    return m;
  }
  async add(o) {
    const c = { o, m: null }; this.cars.set(o.id, c); const m = this.spare.pop() || await this.make(); if (this.cars.get(o.id) !== c) { this.spare.push(m); return; } c.m = m; this.scene.add(m.root);
  }
  /** Their wrecking ball swings here by itself: whom it hits is worked out in their own game. */
  drag(c, o, dt) {
    const n = o.kit?.ball || 0; if (!n && !c.ball?.level) return; if (Math.hypot(o.x - (c.wasX ?? o.x), o.z - (c.wasZ ?? o.z)) > 9) { if (c.ball?.level) c.ball.rest(o); if (c.two?.level) c.two.rest(o); } c.wasX = o.x; c.wasZ = o.z;   // put somewhere else: a race, a portal, a jump to another player
    const m = n && o.kit.pair ? n : 0; if (m || c.two?.level) { const t = c.two ??= new Ball(this.city.ground, this.city.solid, .6, 1.4); c.view2 ??= new BallView(this.scene); if (o.vy === undefined) o.vy = 0; t.set(m, o); if (!m) c.view2.hide(); else { for (let q = Math.min(dt, .1); q > 1e-5; q -= 1 / 60) t.step(o, Math.min(q, 1 / 60)); c.view2.update(t.hx, t.hy, t.hz, t.x, t.y, t.z, t.r, t.vx, t.vz, dt); } }
    const b = c.ball ??= new Ball(this.city.ground, this.city.solid); c.view ??= new BallView(this.scene); b.set(n, o); if (!n) return c.view.hide(); if (o.vy === undefined) o.vy = 0;
    for (let t = Math.min(dt, .1); t > 1e-5; t -= 1 / 60) b.step(o, Math.min(t, 1 / 60)); c.view.update(b.hx, b.hy, b.hz, b.x, b.y, b.z, b.r, b.vx, b.vz, dt);
  }
  /** One car drawn before the game starts, so that the first player to turn up does not cost a hitch. */
  async sample() { const m = await this.make(); m.root.position.set(0, -40, 0); m.root.traverse(o => o.frustumCulled = false); this.spare.push(m); this.scene.add(m.root); return m.root; }
  /** players: who is in the city now. */
  update(players, dt, glow, night) {
    for (const [id, c] of this.cars) if (players.get(id) !== c.o) { this.cars.delete(id); if (c.m) { this.scene.remove(c.m.root); c.view?.hide(); c.view2?.hide(); this.spare.push(c.m); } }
    for (const o of players.values()) {
      const c = this.cars.get(o.id); if (!c) { this.add(o); continue; } const m = c.m; if (!m) continue; m.box.visible = !!o.parcel; m.update(o, o.x, o.y, o.z, o.yaw, dt); m.kit.set(o.kit || null); m.kit.update(dt, o.airborne, o.airborne && o.winged); m.root.updateMatrixWorld(); if (o.fire) this.blaze?.(m.root, o, dt); this.drag(c, o, dt);
      const put = (x, y, z, r, g, b, s) => { const v = this.v.set(x, y, z).applyMatrix4(m.root.matrixWorld); glow.add(v.x, v.y, v.z, r, g, b, s); }; for (const q of [-.54, .54]) { const k = o.braking ? 1.9 : .7 * night; if (k > .03) put(q, .8, -1.98, k, k * .06, k * .03, o.braking ? 1.6 : 1); }
    }
  }
}
