import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadScene, material } from './assets.js';
import { Glow, U, lit, headlamps } from './lighting.js';
import { signal } from './traffic.js';

const SCALE = 1.5;
// Where the light bars sit on the roofs
const BEACON = { police: { x: .32, z: -.1 }, ambulance: { x: .5, z: .75 }, firetruck: { x: .5, z: 1.05, red: true }, 'truck-flat': { x: .4, z: .45, amber: true } };

/** Load traffic vehicles: body and wheels apart, plus the sizes the simulation needs. */
export async function loadVehicles(ids) {
  return Promise.all(ids.map(async id => {
    const s = await loadScene(id); s.updateMatrixWorld(true); const body = [], wheels = [], spare = [];
    s.traverse(o => {
      if (!o.isMesh) return; const g = o.geometry.clone(); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
      if (o.name === 'wheel-back') spare.push(g.applyMatrix4(o.matrixWorld));   // the spare on an SUV's tailgate never turns
      else if (o.name.startsWith('wheel')) wheels.push({ g, m: o.matrixWorld.clone(), front: o.name.includes('front') }); else body.push(g.applyMatrix4(o.matrixWorld));
    });
    const shell = mergeGeometries(body); shell.computeBoundingBox(); const geometry = spare.length ? mergeGeometries([shell, ...spare]) : shell, b = shell.boundingBox, one = b.max.x * SCALE;
    return { id, geometry, wheels, b, half: Math.max(b.max.z, -b.min.z) * SCALE, wide: Math.min(1.05, one), mass: b.max.z - b.min.z > 3 ? 2.3 : b.max.y > 1.35 ? 1.4 : 1.05, r: wheels[0] ? new THREE.Vector3().setFromMatrixPosition(wheels[0].m).y * SCALE : .45 };
  }));
}

export class TrafficView {
  constructor(scene, kinds, max) {
    const paint = lit(material('cars', 'colormap').clone(), { extra: s => {   // headlamps that can be switched on for each vehicle
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lamp;varying float vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp=lamp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp;'); headlamps(s, 'vLamp');
    } });
    this.kinds = kinds; this.sets = kinds.map(k => {
      const mk = (g, n, mat = material('cars', 'colormap')) => { const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; scene.add(m); return m; };
      const shell = k.geometry.clone(), lamp = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); shell.setAttribute('lamp', lamp);
      return { max, lamp, body: mk(shell, max, paint), wheels: k.wheels.map(w => mk(w.g, max)), n: 0 };
    });
    this.glow = new Glow(scene, 900);
    // Coloured light that beacons throw on the road
    this.splash = new THREE.InstancedMesh(new THREE.CircleGeometry(9, 28).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: U.uNight }, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, vertexShader: 'varying vec2 u;varying vec3 c;void main(){u=uv*2.-1.;c=instanceColor;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying vec3 c;uniform float k;void main(){float a=max(0.,1.-dot(u,u));gl_FragColor=vec4(c*a*a*(.07+.19*k),1.);}' }), 24);
    this.splash.setColorAt(0, new THREE.Color()); this.splash.frustumCulled = false; this.splash.renderOrder = 3; scene.add(this.splash); this.sc = new THREE.Color(); this.up = new THREE.Quaternion(); this.M = new THREE.Matrix4(); this.W = new THREE.Matrix4(); this.A = new THREE.Matrix4(); this.E = new THREE.Euler(0, 0, 0, 'YXZ'); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(SCALE, SCALE, SCALE); this.roll = new Map(); this.v = new THREE.Vector3();
    // Pools of light on the road ahead of each car
    const g = new THREE.PlaneGeometry(7, 15, 1, 1).rotateX(-Math.PI / 2).translate(0, .1, 8.6);
    this.beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: U.uNight }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 u;varying float f;void main(){u=uv;vec4 v=viewMatrix*instanceMatrix*vec4(position,1.);f=1.-smoothstep(140.,320.,-v.z);gl_Position=projectionMatrix*v;}',
      fragmentShader: 'varying vec2 u;varying float f;uniform float k;void main(){float x=(u.x-.5)*2.,y=u.y;float w=.34+y*.6;float a=exp(-pow(abs(x)/w,2.)*2.6)*smoothstep(0.,.16,1.-y)*smoothstep(0.,.1,y)*(1.-y*.72);gl_FragColor=vec4(vec3(1.,.9,.72)*a*.20*k*f,1.);}' });
    this.beams = new THREE.InstancedMesh(g, this.beamMat, max); this.beams.frustumCulled = false; this.beams.renderOrder = 3; scene.add(this.beams);
  }
  /** players: other people's cars, which throw a pool of light as well. */
  update(cars, time, dt, eye, night, players = []) {
    const { M, W, A, E, Q, P, S, v, glow } = this; for (const s of this.sets) s.n = 0; glow.begin(); let nb = 0, ns = 0;
    for (const c of cars) {
      const k = this.kinds[c.type], s = this.sets[c.type], d = Math.hypot(c.x - eye.x, c.z - eye.z); if (d > 420 || s.n >= s.max) continue;
      const spin = ((this.roll.get(c.id) || 0) + (c.state === 'drive' ? c.v : c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw)) * dt / k.r) % 6.2832; this.roll.set(c.id, spin);
      const jolt = c.state === 'crash' ? Math.sin(time * 34) * Math.min(.03, c.v * .003) : 0;
      const over = c.air && c.roll || 0, side = -Math.sin(over) * .8; M.compose(P.set(c.x - Math.cos(c.yaw) * side, c.y + .8 * (1 - Math.cos(over)), c.z + Math.sin(c.yaw) * side), Q.setFromEuler(E.set(c.pitch + (c.brake && c.v > 1 ? .012 : 0), c.yaw, jolt + over)), S); s.body.setMatrixAt(s.n, M); s.lamp.setX(s.n, c.state === 'parked' || c.beaten ? 0 : night);
      k.wheels.forEach((w, i) => { W.copy(M).multiply(w.m); if (d < 120) W.multiply(A.makeRotationX(spin)); s.wheels[i].setMatrixAt(s.n, W); }); s.n++;
      if (d > 330 || c.state === 'parked' && !c.wreck) continue;
      const on = Math.max(night, 0), put = (x, y, z, r, g, b, size) => { v.set(x, y, z).applyMatrix4(M); glow.add(v.x, v.y, v.z, r, g, b, size); }, b = k.b, X = .43;
      if (on > .05) for (const x of [-X, X]) put(x, .44, b.min.z - .02, .75 * on, .05 * on, .03 * on, .95);
      if (c.brake) for (const x of [-X, X]) put(x, .47, b.min.z - .02, 1.9, .10, .05, 1.35);
      if (c.blink && (time * 1.6 + c.id * .37) % 1 < .55 || (c.state === 'crash' || c.hazard || c.warn) && (time * 1.6) % 1 < .55) for (const x of c.state === 'crash' || c.hazard || c.warn ? [-.55, .55] : [c.blink * .55]) { put(x, .45, b.max.z, 1.9, .85, .08, 1.15); put(x, .45, b.min.z, 1.9, .85, .08, 1.15); }
      const bar = c.beacon && BEACON[c.role];
      if (bar) { const f = (time * 2.6 + c.id * .31) % 1, left = f < .5, blink = (f * 6) % 1 < .62 ? 1 : .15; for (const [i, x] of [-1, 1].entries()) if (bar.amber || (i === 0) === left) { const q = bar.amber ? [2.6, 1.3, .1] : (bar.red ? 0 : i) ? [.25, .5, 3.2] : [3.2, .2, .15], z = bar.z + (bar.amber && left ? .15 : 0); for (const u of [x * bar.x, x * bar.x * .55]) put(u, b.max.y + .02, z, q[0] * blink, q[1] * blink, q[2] * blink, 2.2); put(x * bar.x, b.max.y + .06, z, q[0] * blink * .5, q[1] * blink * .5, q[2] * blink * .5, bar.amber ? 3 : 4.5); if (ns < 24) { v.set(x * 1.6, 0, 0).applyMatrix4(M); this.splash.setMatrixAt(ns, W.makeTranslation(v.x, c.y + .14, v.z)); this.splash.setColorAt(ns++, this.sc.setRGB(q[0] * blink * .5, q[1] * blink * .5, q[2] * blink * .5).multiplyScalar(bar.amber ? .45 : 1)); } } }
      if (on > .05 && d < 320 && nb < this.beams.instanceMatrix.count) { this.beams.setMatrixAt(nb++, W.compose(P, Q, v.set(1, 1, 1))); }
    }
    if (night > .05) for (const o of players) if (nb < this.beams.instanceMatrix.count && Math.hypot(o.x - eye.x, o.z - eye.z) < 320) this.beams.setMatrixAt(nb++, W.compose(P.set(o.x, o.y, o.z), Q.setFromEuler(E.set(o.pitch, o.yaw, o.roll)), v.set(1, 1, 1)));
    for (const s of this.sets) s.lamp.needsUpdate = true; for (const s of this.sets) for (const m of [s.body, ...s.wheels]) { m.count = s.n; m.instanceMatrix.needsUpdate = true; }
    this.beams.count = nb; this.beams.instanceMatrix.needsUpdate = true; this.beams.visible = night > .05; this.splash.count = ns; this.splash.instanceMatrix.needsUpdate = this.splash.instanceColor.needsUpdate = true; glow.end();
    if (this.roll.size > 400) { const ids = new Set(cars.map(c => c.id)); for (const i of this.roll.keys()) if (!ids.has(i)) this.roll.delete(i); }
  }
}

/** Working traffic-light lenses. */
export class SignalView {
  constructor(scene, signals) {
    this.signals = signals; const g = new THREE.SphereGeometry(1, 12, 8), n = signals.length * 3; this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ fog: true }), n); this.mesh.frustumCulled = false;
    const M = new THREE.Matrix4(), c = new THREE.Color(0); signals.forEach((s, i) => s.lens.forEach((p, q) => { M.makeScale(s.r, s.r, s.r).setPosition(...p); this.mesh.setMatrixAt(i * 3 + q, M); this.mesh.setColorAt(i * 3 + q, c); }));
    this.state = signals.map(() => ''); this.glow = new Glow(scene, 260); this.c = c; scene.add(this.mesh);
  }
  update(time, eye, night) {
    const ON = { R: [0, 3.2, .16, .10], Y: [1, 3, 1.5, .1], G: [2, .15, 2.6, .9] }, OFF = [[.10, .012, .01], [.09, .06, .01], [.01, .07, .03]]; let dirty = false; this.glow.begin();
    this.signals.forEach((s, i) => {
      const g = signal(s.j, s.h, time); if (g !== this.state[i]) { this.state[i] = g; dirty = true; for (let q = 0; q < 3; q++) this.mesh.setColorAt(i * 3 + q, q === ON[g][0] ? this.c.setRGB(...ON[g].slice(1)) : this.c.setRGB(...OFF[q])); }
      const p = s.lens[ON[g][0]]; if ((p[0] - eye.x) ** 2 + (p[2] - eye.z) ** 2 < 260 ** 2) { const k = .28 + .3 * night; this.glow.add(p[0] - Math.cos(s.h * Math.PI / 2) * .1, p[1], p[2] + Math.sin(s.h * Math.PI / 2) * .1, ON[g][1] * k, ON[g][2] * k, ON[g][3] * k, 1.5); }
    });
    if (dirty) this.mesh.instanceColor.needsUpdate = true; this.glow.end();
  }
}

/** Street lamps: glowing heads and faint shafts of light, switched by the time of day. */
export function createLampView(scene, bulbs) {
  const night = new Glow(scene, bulbs.length), always = new Glow(scene, bulbs.length), beacon = new Glow(scene, bulbs.length), cones = bulbs.filter(b => b.cone);
  for (const g of [night, always, beacon]) g.begin();
  for (const b of bulbs) (b.red ? beacon : b.always ? always : night).add(b.x, b.y, b.z, ...(b.red ? [1.8, .12, .08] : [1.25, .86, .46]), b.s);
  for (const g of [night, always, beacon]) g.end();
  const g = new THREE.CylinderGeometry(.35, 5.2, 9.6, 14, 1, true).translate(0, -4.8, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: U.uNight },
    vertexShader: 'varying float a;varying vec3 n,v;void main(){a=uv.y;vec4 p=viewMatrix*instanceMatrix*vec4(position,1.);n=normalize(mat3(viewMatrix)*normal);v=normalize(-p.xyz);a*=(1.-smoothstep(60.,170.,-p.z))*smoothstep(3.,14.,-p.z);gl_Position=projectionMatrix*p;}',
    fragmentShader: 'varying float a;varying vec3 n,v;uniform float k;void main(){float e=abs(dot(normalize(n),v));gl_FragColor=vec4(vec3(1.,.72,.40)*a*a*e*e*.085*k,1.);}' });
  const mesh = new THREE.InstancedMesh(g, m, cones.length), M = new THREE.Matrix4(); cones.forEach((b, i) => mesh.setMatrixAt(i, M.makeTranslation(b.x, b.y, b.z))); mesh.frustumCulled = false; mesh.renderOrder = 7; scene.add(mesh);
  return { glows: [night, always, beacon], update(n, t) { night.m.uniforms.k.value = n; night.points.visible = mesh.visible = n > .01; always.m.uniforms.k.value = .8; beacon.m.uniforms.k.value = (.25 + .75 * n) * (t * .7 % 1 < .5 ? 1 : .12); } };
}
