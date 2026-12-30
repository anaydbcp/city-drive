import * as THREE from 'three';
import { models, material, bounds } from './assets.js';

const KINDS = [['tire', 1.5], ['door', 1.3], ['bumper', 1.3], ['plate-a', 1.2], ['plate-b', 1.2], ['plate-small-a', 1.3], ['plate-small-b', 1.3], ['spoiler-a', 1.2], ['door-window', 1.3], ['bolt', 1.5]].map(([n, s]) => ({ id: 'cars/debris-' + n, s })), EACH = 9, LIFE = 9;
export const WRECKAGE = KINDS.map(k => k.id);

/** Bits of car that come off in a crash, bounce, roll and lie in the road for a while. A fixed number of them, and nothing is drawn or worked out once they are gone. */
export class Wreckage {
  constructor(scene, ground) {
    this.ground = ground; this.live = 0; this.n = 0; this.M = new THREE.Matrix4(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.D = new THREE.Quaternion(); this.X = new THREE.Vector3();
    this.sets = KINDS.map(({ id, s }) => {
      const [part] = models.get(id), box = bounds(id), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), geometry = part.geometry.clone().translate(-c.x, -c.y, -c.z), mesh = new THREE.InstancedMesh(geometry, material('cars', part.slot), EACH);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh); const flat = Math.min(size.x, size.y, size.z) * s / 2, lay = size.x < size.y && size.x < size.z ? new THREE.Vector3(1, 0, 0) : size.z < size.y ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      return { mesh, s, flat, lay, wheel: id.endsWith('tire'), next: 0, parts: Array.from({ length: EACH }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), to: new THREE.Quaternion(), axis: new THREE.Vector3(), w: 0, rest: false })) };
    });
  }
  /** `n` parts off a car at (x, y, z) that was going (vx, vz). */
  shed(x, y, z, vx, vz, n) {
    const r = Math.random; for (; n > 0; n--) { const set = this.sets[r() * this.sets.length | 0], p = set.parts[set.next]; set.next = (set.next + 1) % EACH; const a = r() * 6.28, k = 2 + r() * 6; if (p.life <= 0) this.live++; Object.assign(p, { life: LIFE + r() * 3, x: x + Math.cos(a) * .5, y: y + .3 + r() * .5, z: z + Math.sin(a) * .5, vx: vx * (.45 + r() * .5) + Math.cos(a) * k, vy: 5 + r() * 7, vz: vz * (.45 + r() * .5) + Math.sin(a) * k, w: 6 + r() * 14, rest: false }); p.axis.set(r() - .5, r() - .5, r() - .5).normalize(); p.q.setFromAxisAngle(p.axis, a); }
  }
  step(dt) {
    if (!this.live || !dt) return; let live = 0;
    for (const set of this.sets) {
      let n = 0; for (const p of set.parts) {
        if (p.life <= 0) continue; if ((p.life -= dt) <= 0) continue; live++;
        if (!p.rest) {
          p.vy -= 24 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.q.premultiply(this.D.setFromAxisAngle(p.axis, p.w * dt));
          if (p.vy < 0) { const g = this.ground(p.x, p.z, p.y + 1); if (g.kind === 'water' && p.y < g.y) { p.life = 0; continue; } if (g.kind !== 'water' && p.y < g.y + set.flat) { p.y = g.y + set.flat; const v = Math.hypot(p.vx, p.vz); if (p.vy < -2.4) { p.vy *= set.wheel ? -.6 : -.36; const k = set.wheel ? .9 : .66; p.vx *= k; p.vz *= k; p.w *= .7; } else { p.vy = 0; const k = Math.max(0, 1 - 9 * dt / Math.max(v, .01)); p.vx *= k; p.vz *= k; p.w = 0; this.X.copy(set.lay).applyQuaternion(p.q); p.to.setFromUnitVectors(this.X, this.X.y < 0 ? DOWN : UP).multiply(p.q); p.q.slerp(p.to, Math.min(1, 14 * dt)); if (v < .3 && Math.abs(this.X.y) > .995) p.rest = true; } } }
        }
        this.S.setScalar(set.s * Math.min(1, p.life * 1.6)); set.mesh.setMatrixAt(n++, this.M.compose(this.P.set(p.x, p.y, p.z), p.q, this.S));
      }
      set.mesh.count = n; set.mesh.visible = n > 0; if (n) set.mesh.instanceMatrix.needsUpdate = true;
    }
    this.live = live;
  }
}
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
