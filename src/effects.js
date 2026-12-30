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
      vertexShader: 'attribute vec3 a;varying vec2 v;varying float g;uniform float t;void main(){g=step(1.01,a.y)*exp(-(t-a.z)*2.2);v=vec2(a.x,min(a.y,1.)*(1.-smoothstep(16.,42.,t-a.z)));vec4 q=viewMatrix*vec4(position,1.);v.y*=1.-smoothstep(120.,260.,-q.z);gl_Position=projectionMatrix*q;}',
      fragmentShader: 'varying vec2 v;varying float g;void main(){float e=1.-smoothstep(.6,1.,abs(v.x));gl_FragColor=vec4(mix(vec3(.018,.017,.022),vec3(5.,1.1+1.4*g,.25*g)*g,smoothstep(.04,.3,g)),e*v.y*mix(.72,1.,g));}' });
    const mesh = new THREE.Mesh(this.g, this.m); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh); this.count = 0;
  }
  /** id: which tyre; strength 0 lifts it off the road. Above 1 the metal glows for a moment; `up` draws it on a wall instead. */
  mark(id, x, y, z, strength, time, width = .17, up = false) {
    const l = this.last.get(id); if (strength <= 0) { if (l) this.last.delete(id); return; }
    if (!l) { this.last.set(id, { x, y, z, s: 0 }); return; }
    const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); if (d < .22) return; if (d > 3 || Math.abs(y - l.y) > 1) { this.last.set(id, { x, y, z, s: 0 }); return; }
    const nx = up ? 0 : -dz / d * width, nz = up ? 0 : dx / d * width, H = up ? width : 0, i = this.i, Y = up ? 0 : .035; this.i = (i + 1) % this.max; this.count++;
    const L = l.lx === undefined ? [l.x - nx, l.z - nz, l.x + nx, l.z + nz] : [l.lx, l.lz, l.rx, l.rz], R = [x - nx, z - nz, x + nx, z + nz];
    this.p.array.set([L[0], l.y + Y - H, L[1], L[2], l.y + Y + H, L[3], R[0], y + Y - H, R[1], R[2], y + Y + H, R[3]], i * 12); this.a.array.set([-1, l.s, time, 1, l.s, time, -1, strength, time, 1, strength, time], i * 12);
    for (const b of [this.p, this.a]) { b.addUpdateRange(i * 12, 12); b.needsUpdate = true; }
    this.last.set(id, { x, y, z, s: strength, lx: R[0], lz: R[1], rx: R[2], rz: R[3] });
  }
}

const PUFF = 0, GLOW = 1, SPARK = 2, SHARD = 3, RING = 4, STRIDE = 20, SMALLEST = .02;

/**
 * Smoke, flames, sparks, splinters and shock rings, all in one draw call.
 * A particle is written once, when it is born: where it starts, how fast, and when it will first touch the ground. The graphics card works
 * out where it is from then on, so a thousand of them cost the processor nothing at all from frame to frame.
 */
export class Particles {
  constructor(scene, ground, max = 4500) {
    this.ground = ground; this.max = max; this.i = 0; this.time = 0; this.last = -1; this.lo = max; this.hi = -1; this.eye = null;
    const g = this.g = new THREE.BufferGeometry(), b = this.b = new THREE.InterleavedBuffer(new Float32Array(max * STRIDE).fill(-1e3), STRIDE).setUsage(THREE.DynamicDrawUsage), at = (n, k, o) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, k, o));
    at('position', 3, 0); at('k', 4, 3); at('vel', 3, 7); at('col', 4, 10); at('s', 4, 14); at('hit', 2, 18);   // k: birth, life, gravity, drag; s: size, growth, kind, seed; hit: moment and height of the first bounce
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { h: { value: 1 }, t: { value: 0 }, wind: { value: new THREE.Vector3() }, amb: U.uAmb, night: U.uNight },
      vertexShader: `attribute vec4 k,col,s;attribute vec3 vel;attribute vec2 hit;varying vec4 c;varying vec4 q;varying float kind;uniform float h,t;uniform vec3 wind;
        vec3 go(vec3 p,vec3 v,float t,out vec3 w){float e=exp(-k.w*t),f=(1.-e)/k.w;w=vec3(v.x*e,v.y*e-k.z*f,v.z*e);return p+vec3(v.x*f,(v.y+k.z/k.w)*f-k.z*t/k.w,v.z*f);}
        void main(){float a=t-k.x;if(a<0.||a>=k.y){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
        vec3 w,p=go(position,vel,min(a,hit.x),w);if(a>hit.x){p=go(p,vec3(w.x*.6,w.y*-.38,w.z*.6),a-hit.x,w);if(p.y<hit.y){p.y=hit.y;w*=.2;}}
        kind=s.z;float l=1.-a/k.y,z=max(0.,s.x+s.y*a);c=col;vec4 v=viewMatrix*vec4(p,1.);float d=max(.5,-v.z),f=projectionMatrix[1][1]*h/d;
        if(kind<.5){c.a*=l*min(1.,(1.-l)*8.+.25)*smoothstep(2.,11.,-v.z);v.xyz*=1.-min(.6,z*1.7/length(v.xyz));q=vec4(cos(s.w),sin(s.w),s.w,1.-l);}
        else if(kind<1.5){c.a*=min(1.,l*2.)*smoothstep(.8,3.2,-v.z);q=vec4(1.,0.,s.w,1.-l);}
        else if(kind<2.5){c.a*=min(1.,l*2.)*smoothstep(.8,3.2,-v.z);c.gb*=mix(vec2(.45,.2),vec2(1.),l);vec3 r=mat3(viewMatrix)*(w-wind)*.026;vec2 o=(r.xy+v.xy/d*r.z)*f;float n=length(o),e=z*f*.8;q=vec4(n>.01?o/n:vec2(1.,0.),(n+e)/e,0.);z=(n+e)/f;}
        else if(kind<3.5){c.a*=min(1.,l*5.);float r=s.w+a*(6.+3.*fract(s.w*7.))*step(a,hit.x*2.2+.01);q=vec4(cos(r),sin(r),cos(r*1.7+s.w),0.);}
        else{c.a*=l*l;v.xyz*=1.-min(.6,z*.6/length(v.xyz));q=vec4(clamp(abs(normalize(v.xyz*mat3(viewMatrix)).y),.12,1.),0.,0.,1.-l);}
        gl_PointSize=min(z*f,h*.8);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying vec4 c;varying vec4 q;varying float kind;uniform vec3 amb;uniform float night;void main(){vec2 p=gl_PointCoord*2.-1.;p.y=-p.y;vec3 k=max(amb*.92,vec3(.34,.29,.25)*night);
        if(kind<.5){float r=dot(p,p);if(r>1.)discard;vec2 u=vec2(p.x*q.x-p.y*q.y,p.x*q.y+p.y*q.x);float n=sin(u.x*4.1+q.z)*sin(u.y*4.7-q.z)+.5*sin(u.x*8.3-q.z*2.)*sin(u.y*7.6+q.z*3.);r+=n*.2*(1.-r)+q.w*.12*n;float a=c.a*smoothstep(1.,.05,r),l=.74+.3*dot(p,vec2(-.45,.72))+n*.07;gl_FragColor=vec4(c.rgb*l*k*a,a);}
        else if(kind<1.5){float r=dot(p,p);if(r>1.)discard;float a=1.-r;a*=a;gl_FragColor=vec4(c.rgb*(a+exp(-r*14.)*2.)*c.a,0.);}
        else if(kind<2.5){vec2 u=vec2(dot(p,q.xy),(p.y*q.x-p.x*q.y)*q.z);u.x=max(0.,abs(u.x)*q.z-q.z+1.);float r=dot(u,u);if(r>1.)discard;float a=1.-r;gl_FragColor=vec4(c.rgb*(a*a+exp(-r*9.)*1.6)*c.a*(.45+.55*clamp(dot(p,q.xy)+.7,0.,1.)),0.);}
        else if(kind<3.5){vec2 u=vec2(p.x*q.x-p.y*q.y,p.x*q.y+p.y*q.x);float w=.25+.5*abs(q.z);if(abs(u.x)+u.y*.35>.85||abs(u.y)>w)discard;gl_FragColor=vec4(c.rgb*k*(.6+1.1*max(0.,q.z))*c.a,c.a);}
        else{p.y/=q.x;float r=length(p);if(r>1.)discard;float a=smoothstep(.62-.3*(1.-q.w),.93,r)*smoothstep(1.,.93,r)*c.a;gl_FragColor=vec4(c.rgb*k*a,a);}}` });
    this.points = new THREE.Points(g, this.m); this.points.frustumCulled = false; this.points.renderOrder = 6; this.points.visible = false; scene.add(this.points);
  }
  add(o) {
    const { x, y, z, vx = 0, vy = 0, vz = 0, g = 0, size = 1, grow = 0, r = 1, gr = 1, b = 1, a = 1, glow = 0, life = 1, bounce = false, kind = glow ? bounce ? SPARK : GLOW : PUFF } = o, k = Math.max(SMALLEST, o.drag ?? 1), i = this.i; this.i = (i + 1) % this.max;
    let tb = 1e3, yb = -1e3; if (bounce) { const rise = t => { const q = (1 - Math.exp(-k * t)) / k; return y + (vy + g / k) * q - g * t / k; }, to = h => { let t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, y - h)))) / g; for (let n = 0; n < 2; n++) t -= (rise(t) - h) / Math.min(-1, vy * Math.exp(-k * t) - g * (1 - Math.exp(-k * t)) / k); return Math.max(0, t); }; yb = this.ground(x, z, y + 1).y + .05; tb = to(yb); if (tb < life) { const q = (1 - Math.exp(-k * tb)) / k, h = this.ground(x + vx * q, z + vz * q, Math.max(y, yb) + 1).y + .05; if (Math.abs(h - yb) > .04) tb = to(yb = h); } }
    this.b.array.set([x, y, z, this.time, life, g, k, vx, vy, vz, r, gr, b, a, size, grow, kind, Math.random() * 6.28, tb, yb], i * STRIDE); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); this.last = Math.max(this.last, this.time + life);
  }
  smoke(x, y, z, vx, vz, k = 1, tint = [.86, .87, .92]) { const r = Math.random; this.add({ x: x + (r() - .5) * .4, y: y + .15, z: z + (r() - .5) * .4, vx: vx * .22 + (r() - .5) * 1.6, vy: .5 + r() * 1.1, vz: vz * .22 + (r() - .5) * 1.6, drag: 1.6, size: .7 + r() * .5, grow: 2.6 + r() * 1.5, r: tint[0], gr: tint[1], b: tint[2], a: .34 * k, life: .7 + r() * .7 }); }
  /** heat 0..1 takes them from orange to nearly white. */
  sparks(x, y, z, vx, vz, n, heat = 0) { const r = Math.random; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = 2 + r() * (9 + 4 * heat); this.add({ x, y, z, vx: vx * .5 + Math.cos(a) * s, vy: 1.5 + r() * (7 + 3 * heat), vz: vz * .5 + Math.sin(a) * s, g: 24, drag: .5, size: .07 + r() * .08, r: 5 + heat, gr: 2.3 + r() * 1.2 + heat * 1.8, b: .7 + heat * 2.6, glow: 1, life: .35 + r() * .65, bounce: true }); } }
  flame(x, y, z, vx, vz, k = 1) { const r = Math.random; this.add({ x, y, z, vx: vx * .82 + (r() - .5) * 2, vy: 1.6 + r() * 2.4, vz: vz * .82 + (r() - .5) * 2, drag: 1.1, size: .3 + r() * .35 * k, grow: .5, r: 2.6, gr: .85 + r() * .6, b: .16, a: .75, glow: 1, life: .22 + r() * .3 }); }
  debris(x, y, z, vx, vz, n) { const r = Math.random; for (let i = 0; i < n; i++) { const a = r() * 6.28, s = 1 + r() * 5, k = .10 + r() * .25, glass = r() < .3; this.add({ x, y, z, vx: vx * .5 + Math.cos(a) * s, vy: 2 + r() * 5, vz: vz * .5 + Math.sin(a) * s, g: 22, drag: .4, size: .16 + r() * .2, r: glass ? .6 : k, gr: glass ? .85 : k, b: glass ? .95 : k * 1.1, life: .8 + r() * .9, bounce: true, kind: SHARD }); } }
  /** A ring of dust running out along the ground. */
  ring(x, y, z, k = 1) { this.add({ x, y: y + .12, z, size: 1.5, grow: 13 + 13 * k, r: .95, gr: .93, b: .9, a: .3 + .3 * k, life: .3 + .22 * k, kind: RING }); }
  splash(x, y, z, k = 1) { const r = Math.random; for (let i = 0; i < 70 * k; i++) { const a = r() * 6.28, s = 1 + r() * 6, up = r(); this.add({ x: x + Math.cos(a), y, z: z + Math.sin(a), vx: Math.cos(a) * s, vy: 5 + up * 13 * k, vz: Math.sin(a) * s, g: 19, drag: .25, size: .35 + r() * .5, grow: .9, r: .82, gr: .93, b: 1, a: .6, life: .8 + up * .9 }); } for (const n of [.5, 1]) this.ring(x, y, z, n); }
  /** Air rushing past: a pale streak that stands still while the car goes by. */
  rush(x, y, z, k) { this.add({ x, y, z, size: .035, r: .75, gr: .85, b: 1, a: .3 * k, life: .5, kind: SPARK }); }
  step(dt, h, eye) {
    const { t, wind } = this.m.uniforms; this.time += dt; t.value = this.time; this.m.uniforms.h.value = h;
    if (eye) { if (dt && this.eye) { wind.value.subVectors(eye, this.eye).divideScalar(dt); if (wind.value.lengthSq() > 1e4) wind.value.set(0, 0, 0); } (this.eye ??= new THREE.Vector3()).copy(eye); }
    this.points.visible = this.time < this.last; if (this.hi < 0) return; this.b.clearUpdateRanges(); this.b.addUpdateRange(this.lo * STRIDE, (this.hi - this.lo + 1) * STRIDE); this.b.needsUpdate = true; this.lo = this.max; this.hi = -1;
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
