import * as THREE from 'three';
import { U } from './lighting.js';

/** Tyre marks: a ring buffer of quads that slowly fade away. */
export class Skids {
  constructor(scene, max = 5000) {
    this.max = max; this.i = 0; this.last = new Map(); this.g = new THREE.BufferGeometry(); const n = max * 4;
    this.p = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.a = new THREE.BufferAttribute(new Float32Array(n * 3).fill(-1e3), 3).setUsage(THREE.DynamicDrawUsage);   // across, strength, birth
    const ix = new Uint32Array(max * 6); for (let i = 0; i < max; i++) ix.set([0, 1, 2, 1, 3, 2].map(v => v + i * 4), i * 6);
    this.g.setAttribute('position', this.p); this.g.setAttribute('a', this.a); this.g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { t: { value: 0 } },
      vertexShader: 'attribute vec3 a;varying vec2 v;uniform float t;void main(){v=vec2(a.x,a.y*(1.-smoothstep(16.,42.,t-a.z)));vec4 q=viewMatrix*vec4(position,1.);v.y*=1.-smoothstep(120.,260.,-q.z);gl_Position=projectionMatrix*q;}',
      fragmentShader: 'varying vec2 v;void main(){float e=1.-smoothstep(.6,1.,abs(v.x));gl_FragColor=vec4(vec3(.018,.017,.022),e*v.y*.72);}' });
    const mesh = new THREE.Mesh(this.g, this.m); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); this.count = 0;
  }
  /** id: which tyre; strength 0 lifts it off the road. */
  mark(id, x, y, z, strength, time, width = .17) {
    const l = this.last.get(id); if (strength <= 0) { if (l) this.last.delete(id); return; }
    if (!l) { this.last.set(id, { x, y, z, s: 0 }); return; }
    const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); if (d < .22) return; if (d > 3 || Math.abs(y - l.y) > 1) { this.last.set(id, { x, y, z, s: 0 }); return; }
    const nx = -dz / d * width, nz = dx / d * width, i = this.i, Y = .035; this.i = (i + 1) % this.max; this.count++;
    const L = l.lx === undefined ? [l.x - nx, l.z - nz, l.x + nx, l.z + nz] : [l.lx, l.lz, l.rx, l.rz], R = [x - nx, z - nz, x + nx, z + nz];
    this.p.array.set([L[0], l.y + Y, L[1], L[2], l.y + Y, L[3], R[0], y + Y, R[1], R[2], y + Y, R[3]], i * 12); this.a.array.set([-1, l.s, time, 1, l.s, time, -1, strength, time, 1, strength, time], i * 12);
    for (const b of [this.p, this.a]) { b.addUpdateRange(i * 12, 12); b.needsUpdate = true; }
    this.last.set(id, { x, y, z, s: strength, lx: R[0], lz: R[1], rx: R[2], rz: R[3] });
  }
}

/** Pooled particles: smoke and dust (soft, shaded) and sparks (bright). */
export class Particles {
  constructor(scene, ground, max = 4500) {
    this.ground = ground; this.max = max; this.i = 0; this.list = Array.from({ length: max }, () => ({ life: 0 })); this.live = 0;
    const g = this.g = new THREE.BufferGeometry(), at = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.p = at('position', 3); this.c = at('col', 4); this.s = at('s', 2);   // size, glow
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { h: { value: 1 }, amb: U.uAmb, night: U.uNight },
      vertexShader: 'attribute vec4 col;attribute vec2 s;varying vec4 c;varying float g;uniform float h;void main(){c=col;g=s.y;vec4 v=viewMatrix*vec4(position,1.);c.a*=mix(smoothstep(1.2,4.,-v.z),smoothstep(.8,3.2,-v.z),g);gl_PointSize=min(s.x*projectionMatrix[1][1]*h/max(.5,-v.z),h*.7);if(g<.5)v.xyz*=1.-min(.6,s.x*1.7/length(v.xyz));gl_Position=projectionMatrix*v;}',
      fragmentShader: 'varying vec4 c;varying float g;uniform vec3 amb;uniform float night;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;float l=.72+.28*dot(p,vec2(-.6,-.7));if(g>.5){float a=(1.-r);a*=a;gl_FragColor=vec4(c.rgb*(a+exp(-r*14.)*2.)*c.a,0.);}else{float a=c.a*pow(1.-r,1.3);vec3 k=max(amb*.92,vec3(.34,.29,.25)*night);gl_FragColor=vec4(c.rgb*l*k*a,a);}}' });
    this.points = new THREE.Points(g, this.m); this.points.frustumCulled = false; this.points.renderOrder = 6; scene.add(this.points);
  }
  add(o) { const p = this.list[this.i]; this.i = (this.i + 1) % this.max; Object.assign(p, { vx: 0, vy: 0, vz: 0, g: 0, drag: 1, size: 1, grow: 0, r: 1, gr: 1, b: 1, a: 1, glow: 0, life: 1, bounce: false }, o); p.max = p.life; }
  smoke(x, y, z, vx, vz, k = 1, tint = [.86, .87, .92]) { const r = Math.random; this.add({ x: x + (r() - .5) * .4, y: y + .15, z: z + (r() - .5) * .4, vx: vx * .22 + (r() - .5) * 1.6, vy: .5 + r() * 1.1, vz: vz * .22 + (r() - .5) * 1.6, drag: 1.6, size: .7 + r() * .5, grow: 2.6 + r() * 1.5, r: tint[0], gr: tint[1], b: tint[2], a: .34 * k, life: .7 + r() * .7 }); }
  sparks(x, y, z, vx, vz, n) { const r = Math.random; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = 2 + r() * 9; this.add({ x, y, z, vx: vx * .5 + Math.cos(a) * s, vy: 1.5 + r() * 7, vz: vz * .5 + Math.sin(a) * s, g: 24, drag: .5, size: .07 + r() * .08, r: 5, gr: 2.3 + r() * 1.2, b: .7, a: 1, glow: 1, life: .35 + r() * .65, bounce: true }); } }
  flame(x, y, z, vx, vz, k = 1) { const r = Math.random; this.add({ x, y, z, vx: vx * .82 + (r() - .5) * 2, vy: 1.6 + r() * 2.4, vz: vz * .82 + (r() - .5) * 2, drag: 1.1, size: .3 + r() * .35 * k, grow: .5, r: 2.6, gr: .85 + r() * .6, b: .16, a: .75, glow: 1, life: .22 + r() * .3 }); }
  debris(x, y, z, vx, vz, n) { const r = Math.random; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = 1 + r() * 5, k = .10 + r() * .25; this.add({ x, y, z, vx: vx * .5 + Math.cos(a) * s, vy: 2 + r() * 5, vz: vz * .5 + Math.sin(a) * s, g: 22, drag: .4, size: .16 + r() * .2, r: k, gr: k, b: k * 1.1, a: 1, life: .8 + r() * .9, bounce: true }); } }
  step(dt, h) {
    this.m.uniforms.h.value = h; let n = 0; const { p, c, s } = this;
    for (const q of this.list) {
      if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) continue;
      const k = Math.exp(-q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt;
      if (q.bounce && q.vy < 0) { const g = this.ground(q.x, q.z, q.y + 1).y; if (q.y < g + .05) { q.y = g + .05; q.vy *= -.38; q.vx *= .6; q.vz *= .6; } }
      const t = q.life / q.max; p.setXYZ(n, q.x, q.y, q.z); c.setXYZW(n, q.r, q.gr, q.b, q.a * (q.glow ? Math.min(1, t * 2) : t * Math.min(1, (1 - t) * 8 + .25))); s.setXY(n, q.size, q.glow); n++;
    }
    this.live = n; this.g.setDrawRange(0, n); for (const a of [p, c, s]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = n > 0; }
  }
}

/** Camera shake: builds with every knock, dies away smoothly, and rotates as well as shifts. */
export class Shake {
  constructor() { this.trauma = 0; this.t = 0; this.rumble = 0; }
  add(k) { this.trauma = Math.min(1, this.trauma + k); }
  update(dt) { this.t += dt; this.trauma = Math.max(0, this.trauma - dt * (.9 + this.trauma * .7)); }
  noise(s, f) { const t = this.t * f; return (Math.sin(t * 1.13 + s * 7.1) + Math.sin(t * 2.17 + s * 3.7) * .6 + Math.sin(t * 3.71 + s * 1.9) * .35) / 1.95; }
  apply(cam) {
    const q = this.trauma * this.trauma + this.rumble; if (q < 1e-4) return; const f = 17;
    cam.translateX(this.noise(1, f) * q * .62); cam.translateY(this.noise(2, f) * q * .5); cam.rotateZ(this.noise(3, f) * q * .055); cam.rotateX(this.noise(4, f) * q * .026); cam.rotateY(this.noise(5, f) * q * .026);
  }
}
