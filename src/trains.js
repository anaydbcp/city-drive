import * as THREE from 'three';
import { models, material } from './assets.js';
import { lit } from './lighting.js';
import { LINES } from './rail.js';

const RS = 2.5, E = n => 'train/train-electric-' + n, C = n => 'train/train-carriage-' + n;
// Noses point along +z in the kit, so the last vehicle of a passenger train runs backwards
const SETS = {
  city: [[E('subway-a'), E('subway-b'), E('subway-c'), '-' + E('subway-a')], [E('city-a'), E('city-c'), E('city-c'), '-' + E('city-a')], [E('square-a'), E('square-b'), E('square-c'), '-' + E('square-a')]],
  coast: [[E('bullet-a'), E('bullet-b'), E('bullet-c'), E('bullet-b'), '-' + E('bullet-a')], ['train/train-diesel-a', C('container-blue'), C('container-red'), C('tank-large'), C('container-green'), C('lumber'), C('coal'), C('box'), C('tank')], [E('double-a'), E('double-b'), E('double-c'), E('double-b'), '-' + E('double-a')]],
};
export const TRAIN_MODELS = [...new Set(Object.values(SETS).flat(2).map(n => n.replace(/^-/, '')))];
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();

/** Trains run round the two lines, call at every platform and keep their distance from the one in front. */
export class Trains {
  constructor(scene, lines) {
    this.list = []; this.cars = [];
    lines.forEach((line, n) => SETS[LINES[n].name].forEach((set, i, all) => {
      const t = { line, s: line.len * i / all.length + 60, v: 0, wait: 0, freight: set[0].includes('diesel'), done: null, cars: [] }; let back = 0;
      for (const id of set) {
        const rev = id[0] === '-', name = id.replace(/^-/, ''), part = models.get(name)[0]; part.geometry.computeBoundingBox(); const b = part.geometry.boundingBox, half = (b.max.z - b.min.z) / 2 * RS, mid = (b.max.z + b.min.z) / 2 * RS * (rev ? -1 : 1);
        const mesh = new THREE.Mesh(part.geometry, material('train', part.slot)); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; scene.add(mesh);
        t.cars.push({ mesh, back: back + half, half, rev, mid }); back += half * 2 + .22;
      }
      t.len = back; this.list.push(t);
    }));
    this.step(0);
  }
  step(dt) {
    for (const t of this.list) {
      const { line } = t; let gap = 1e9; for (const o of this.list) if (o !== t && o.line === line) gap = Math.min(gap, ((o.s - o.len - t.s) % line.len + line.len) % line.len);
      let target = t.freight ? 13 : 19; target = Math.min(target, Math.sqrt(Math.max(0, 2.6 * (gap - 45))));
      if (t.wait > 0) { t.wait -= dt; target = 0; }
      else if (!t.freight) for (const st of line.stations) {   // stop with the middle of the train at the middle of the platform
        const to = ((st.s + t.len / 2 - t.s) % line.len + line.len) % line.len; if (st === t.done && (to < 60 || to > line.len - 60)) continue;
        if (to < 260) target = Math.min(target, Math.sqrt(2 * 1.5 * to) + .25); if (to < .5) { t.wait = 6; t.done = st; target = 0; t.v = 0; }
      }
      t.v += Math.max(-3.2 * dt, Math.min(1.5 * dt, target - t.v)); t.v = Math.max(0, t.v); t.s = (t.s + t.v * dt) % line.len;
    }
  }
  /** Where every train is, for the others in the city, and the other way round. */
  tell() { return this.list.map(t => [+t.s.toFixed(2), +t.v.toFixed(2), +t.wait.toFixed(2), t.line.stations.indexOf(t.done)]); }
  hear(list, late = 0) {
    if (list.length !== this.list.length) return; this.list.forEach((t, i) => { const [s, v, wait, done] = list[i], L = t.line.len; if (![s, v, wait].every(Number.isFinite)) return; let d = (s - t.s + (v > 0 ? v * late : 0)) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; t.s = ((t.s + (Math.abs(d) > 12 ? d : d * .25)) % L + L) % L; t.v = v; t.wait = wait; t.done = t.line.stations[done] || null; });
  }
  /** Place every vehicle on its two bogies. */
  update(glow, night) {
    for (const t of this.list) t.cars.forEach((c, i) => {
      const s = t.s - c.back, f = t.line.at(s + c.half * .62), r = t.line.at(s - c.half * .62); Z.set(f[0] - r[0], f[1] - r[1], f[2] - r[2]).normalize(); if (c.rev) Z.negate(); X.set(Z.z, 0, -Z.x).normalize(); Y.crossVectors(Z, X);
      const m = c.mesh.matrix, k = c.rev ? -1 : 1; m.makeBasis(X.multiplyScalar(RS), Y.multiplyScalar(RS), Z.multiplyScalar(RS)); const off = -c.mid * k * (c.rev ? -1 : 1) / RS; m.setPosition((f[0] + r[0]) / 2 + Z.x * off, (f[1] + r[1]) / 2 + Z.y * off, (f[2] + r[2]) / 2 + Z.z * off); c.mesh.matrixWorldNeedsUpdate = true;
      const lead = i === 0, tail = i === t.cars.length - 1; if (glow && (lead || tail)) { const d = (lead ? 1 : -1) * (c.half + .1), p = t.line.at(s + d), sx = X.x / RS, sz = X.z / RS, w = .35 + 1.2 * night; for (const q of [-.85, .85]) if (lead) glow.add(p[0] + sx * q, p[1] + 1.55, p[2] + sz * q, 1.3 * w, 1.15 * w, .85 * w, 2.6); else glow.add(p[0] + sx * q, p[1] + 1.55, p[2] + sz * q, .9 * w, .06, .04, 1.7); }
    });
  }
}

/** Boats sailing closed courses, with a wake behind the moving ones. */
export class Boats {
  constructor(scene, fleet, level) {
    this.level = level; this.list = fleet.map(b => {
      const part = models.get(b.id)[0], mesh = new THREE.Mesh(part.geometry, material('watercraft', part.slot)); part.geometry.computeBoundingBox(); mesh.scale.setScalar(b.size); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
      const curve = new THREE.CatmullRomCurve3(b.course.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); curve.arcLengthDivisions = 400;
      const box = part.geometry.boundingBox, wake = new THREE.Mesh(wakeShape((box.max.x - box.min.x) / 2 * b.size * .8, (box.max.z - box.min.z) * b.size * (.8 + b.speed * .09)), wakeMat()); wake.renderOrder = 2; scene.add(wake);
      return { ...b, mesh, wake, curve, len: curve.getLength(), stern: box.min.z * b.size * .82, phase: b.start * 20 };
    });
  }
  update(time) {
    for (const b of this.list) {
      const u = ((b.start + time * b.speed / b.len) % 1 + 1) % 1, p = b.curve.getPointAt(u), d = b.curve.getTangentAt(u), yaw = Math.atan2(d.x, d.z), w = time * .9 + b.phase, soft = 3 / (3 + b.size);
      b.mesh.position.set(p.x, this.level - b.draught + Math.sin(w) * .16 * soft, p.z); b.mesh.rotation.set(Math.sin(w * .8) * .03 * soft - b.speed * .003, yaw, Math.sin(w * 1.1 + 1) * .05 * soft, 'YXZ');
      b.wake.position.set(p.x + d.x * b.stern, this.level + .06, p.z + d.z * b.stern); b.wake.rotation.y = yaw;
    }
  }
}
let wakeM; const wakeMat = () => wakeM ??= lit(new THREE.MeshStandardMaterial({ color: 0xeaf6fa, vertexColors: true, transparent: true, depthWrite: false, roughness: 1 }));
function wakeShape(half, len) {   // two foaming arms spreading from the stern, fading out behind
  const P = [], C = [], I = [], n = 14, across = [-1, -.72, -.4, 0, .4, .72, 1], a = [0, .55, .16, .3, .16, .55, 0];
  for (let j = 0; j <= n; j++) { const f = j / n, w = half * (1 + f * 2.1); across.forEach((q, i) => { P.push(q * w, 0, -f * len); C.push(1, 1, 1, a[i] * (1 - f) ** 1.6 * (i === 3 ? 1 - f : 1)); }); }
  const m = across.length; for (let j = 0; j < n; j++) for (let i = 0; i < m - 1; i++) { const q = j * m + i; I.push(q, q + 1, q + m, q + 1, q + m + 1, q + m); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setIndex(I.reverse()); g.computeVertexNormals(); } return g;
}
