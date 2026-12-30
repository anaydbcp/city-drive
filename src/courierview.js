// What courier work looks like: a painted circle with a light over it, arrows along the road to it, and the parcel itself.
import * as THREE from 'three';
import { models, material } from './assets.js';
import { lit } from './lighting.js';
import { PAD } from './courier.js';

const PICK = new THREE.Color(1, .62, .06), DROP = new THREE.Color(.1, .95, .42), RACE = new THREE.Color(1.7, .07, .05), MARKS = 26, ROOF = [0, .93, -.08], CRATE = .74;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const glass = (uniforms, vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms, vertexShader, fragmentShader, ...extra });

/** One place to stop: the circle on the road, a low curtain of light round it, and a crate floating above. */
class Marker {
  constructor(scene, crate, ghost) {
    this.u = { t: { value: 0 }, near: { value: 0 }, a: { value: 1 }, col: { value: new THREE.Color() } }; const g = this.root = new THREE.Group(), R = PAD.toFixed(2);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(PAD + .2, 64).rotateX(-Math.PI / 2), glass(this.u, 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', `varying vec2 p;uniform vec3 col;uniform float t,near,a;
      float band(float r,float lo,float hi,float w){return smoothstep(lo-w,lo+w,r)*smoothstep(hi+w,hi-w,r);}
      void main(){float r=length(p),w=fwidth(r),an=atan(p.y,p.x)/6.2832;
        float s=abs(fract(an*12.+t*.12)-.5)*2.,f=fwidth(an*12.);f=f>.5?.05:f*2.;
        float outer=band(r,${R}-.34,${R},w),dash=band(r,${R}-1.25,${R}-.72,w)*smoothstep(.36-f,.36+f,s),wave=fract(r/${R}*.5+t*.45);
        float inside=smoothstep(${R}+w,${R}-w,r),pulse=smoothstep(.72,1.,wave)*smoothstep(0.,2.,r);
        float A=max(max(outer*.96,dash*.85),inside*(.11+.10*near+pulse*(.13+.12*near)));gl_FragColor=vec4(col*(1.05+.35*near),A*a);}`, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    pad.position.y = .06; pad.renderOrder = 2;
    const curtain = new THREE.Mesh(new THREE.CylinderGeometry(PAD, PAD, 1, 64, 1, true).translate(0, .5, 0), glass(this.u, 'varying float h;uniform float near;void main(){h=position.y;vec4 v=modelViewMatrix*vec4(position.x,position.y*(1.2+near*.9),position.z,1.);gl_Position=projectionMatrix*v;}', 'varying float h;uniform vec3 col;uniform float near,a;void main(){float k=1.-h;gl_FragColor=vec4(col*1.15,k*k*(.42+.2*near)*a);}', { side: THREE.DoubleSide })); curtain.position.y = .07; curtain.renderOrder = 3;
    this.crate = new THREE.Mesh(crate.geometry, crate.material); this.crate.castShadow = true; this.ghost = new THREE.Mesh(crate.geometry, ghost); this.ghost.renderOrder = 5;
    g.add(pad, curtain, this.crate, this.ghost); scene.add(g); this.show(0);
  }
  show(k) { this.root.visible = k > .01; }
  update(site, kind, open, k, t, inside, eye) {
    this.show(k); if (k <= .01) return; const g = this.root, u = this.u, drop = kind === 'drop'; g.position.set(site.x, site.y, site.z); g.rotation.y = site.yaw; u.t.value = t; u.a.value = k; u.near.value += ((inside ? 1 : 0) - u.near.value) * .15; u.col.value.copy(kind === 'race' ? RACE : drop ? DROP : PICK);
    const d = Math.hypot(site.x - eye.x, site.y - eye.y, site.z - eye.z), far = smooth(30, 260, d);
    const m = drop ? this.ghost : this.crate; this.crate.visible = open && kind === 'pick'; this.ghost.visible = open && drop; m.position.set(0, 3.7 + Math.sin(t * 2.4) * .22, 0); m.rotation.y = t * 1.5; m.scale.setScalar(1.9 * (.4 + .6 * k) * (1 + far * .8));
  }
}

export class CourierView {
  constructor(scene, city, car, dust) {
    this.city = city; this.car = car; this.dust = dust; this.t = 0; this.fly = null; const part = models.get('cars/box')[0], mat = material('cars', part.slot).clone(); mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = mat.map; mat.emissiveIntensity = .3; lit(mat);
    const ghost = lit(new THREE.MeshStandardMaterial({ color: 0x2fe07a, emissive: 0x18b85a, emissiveIntensity: .8, roughness: .5, transparent: true, opacity: .72 }));
    this.markers = Array.from({ length: 8 }, () => new Marker(scene, { geometry: part.geometry, material: mat }, ghost)); this.slots = this.markers.map(() => ({ site: null, k: 0 }));
    this.roof = new THREE.Mesh(part.geometry, mat); this.loose = new THREE.Mesh(part.geometry, mat); for (const m of [this.roof, this.loose]) { m.castShadow = m.receiveShadow = true; m.visible = false; } this.roof.position.set(...ROOF); this.roof.scale.setScalar(CRATE); car.body.add(this.roof); scene.add(this.loose);
    // The trail: arrowheads painted on the road
    const g = new THREE.InstancedBufferGeometry(), w = 1.15, a = .95, b = .86; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, a, w, 0, 0, w, 0, -b, 0, 0, a, w, 0, -b, 0, 0, a - b, 0, 0, a, -w, 0, -b, -w, 0, 0, 0, 0, a, 0, 0, a - b, -w, 0, -b], 3));
    this.where = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4).setUsage(THREE.DynamicDrawUsage); this.way = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('at', this.where); g.setAttribute('way', this.way); g.instanceCount = 0;
    this.u = { t: { value: 0 }, col: { value: new THREE.Color().copy(PICK) } }; this.marks = new THREE.Mesh(g, glass(this.u, `attribute vec4 at,way;varying float k,m;uniform float t;void main(){vec3 f=normalize(vec3(way.x,way.z,way.y)),r=normalize(cross(vec3(0.,1.,0.),f)),u=cross(f,r);
        vec3 p=at.xyz+r*position.x+f*position.z+u*.05;k=at.w;m=pow(.5+.5*sin((way.w*.055+t*.75)*6.2832),6.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, 'varying float k,m;uniform vec3 col;void main(){gl_FragColor=vec4(col*(1.+.55*m),k*(.62+.38*m));}', { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); this.marks.frustumCulled = false; this.marks.renderOrder = 2; scene.add(this.marks);
  }
  level(p) { return p.g ??= this.city.ground(p.x, p.z, p.y + 1.6).y; }
  /** The parcel hops from the circle to the roof, or from the roof to the kerb. */
  hop(site, up) { this.fly = { site, up, t: 0 }; if (!up) this.fly.from = this.roof.getWorldPosition(new THREE.Vector3()); this.roof.visible = false; this.loose.visible = true; }
  /** On the pavement if there is one, otherwise at the edge of the road. */
  kerbside(s) { return s.set ??= [7.15, 5.35].map(d => { const x = s.x - s.uz * d, z = s.z + s.ux * d, y = this.city.ground(x, z, s.y + 1.6).y; return [x, y + .02, z, Math.abs(y - s.y) < .6 && !this.city.solid.hit(x, z, .7, y + .3, .8)]; }).find((p, i) => p[3] || i); }
  /** After an arrest nothing is left on the roof. */
  clear() { this.fly = null; this.roof.visible = this.loose.visible = false; for (const s of this.slots) s.k = 0; }
  glitter(site) { const r = Math.random; for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = .4 + r() * 2.4, gold = r() < .5; this.dust.add({ x: site.x + Math.cos(a) * d, y: site.y + .3 + r() * 1.2, z: site.z + Math.sin(a) * d, vx: Math.cos(a) * 1.4, vy: 3 + r() * 5, vz: Math.sin(a) * 1.4, g: 5, drag: 1.2, size: .12 + r() * .14, r: gold ? 3 : .5, gr: gold ? 1.9 : 3, b: gold ? .3 : 1.2, a: 1, glow: 1, life: .8 + r() * .9 }); } }
  update(work, me, dt, eye) {
    const t = this.t += dt, open = work.course ? work.course.length === 1 ? [{ site: work.course[0], kind: 'race' }] : [] : work.job ? [{ site: work.job.to, kind: 'drop' }] : work.offers.map(o => [Math.hypot(o.from.x - eye.x, (o.from.y - eye.y) * 2, o.from.z - eye.z), o.from]).filter(o => o[0] < 420).sort((a, b) => a[0] - b[0]).slice(0, this.slots.length).map(o => ({ site: o[1], kind: 'pick' }));   // the city is full of parcels: show the nearest
    // Each marker keeps its place until it has faded out
    for (const s of this.slots) { const o = open.find(o => o.site === s.site && o.kind === s.kind); s.want = o ? 1 : 0; if (s.k <= .01 && !o) s.site = null; } for (const o of open) if (!this.slots.some(s => s.site === o.site && s.kind === o.kind)) { const s = this.slots.find(s => !s.site); if (s) { Object.assign(s, { ...o, k: 0, want: 1 }); } }
    this.slots.forEach((s, i) => { const m = this.markers[i]; if (!s.site) { m.show(0); return; } s.k += (s.want - s.k) * (1 - Math.exp(-(s.want ? 5 : 9) * dt)); m.update(s.site, s.kind, !!s.want, s.k, t, work.inside === s.site, eye); });
    const T = work.trail; let n = 0; if (T) {
      this.u.col.value.lerp(work.course ? RACE : work.job ? DROP : PICK, Math.min(1, dt * 8)); const p0 = T.pts[T.at], here = p0.left - ((me.x - p0.x) * p0.ux + (me.z - p0.z) * p0.uz); this.shown = T.site === this.was ? Math.min(1, (this.shown || 0) + dt * 3) : 0; this.was = T.site;
      for (let i = T.at; i < T.pts.length && n < MARKS; i++) { const p = T.pts[i], d = here - p.left; if (d < 5 || p.left < PAD + 1.5) continue; if (d > 92) break; const q = T.pts[Math.min(T.pts.length - 1, i + 1)], o = T.pts[Math.max(0, i - 1)], run = o.left - q.left || 1, k = smooth(5, 11, d) * (1 - smooth(58, 92, d)) * this.shown; this.where.setXYZW(n, p.x, this.level(p), p.z, k * .92); this.way.setXYZW(n, p.ux, p.uz, (this.level(q) - this.level(o)) / run, p.left); n++; }
    }
    this.marks.geometry.instanceCount = n; this.marks.visible = n > 0; this.u.t.value = t; if (n) this.where.needsUpdate = this.way.needsUpdate = true;
    const f = this.fly; if (f) {
      f.t += dt * 2.9; const k = Math.min(1, f.t), roof = (this.a ??= new THREE.Vector3()).set(...ROOF); this.car.body.updateWorldMatrix(true, false); roof.applyMatrix4(this.car.body.matrixWorld); if (f.from) roof.copy(f.from); const bay = f.up ? [f.site.x, f.site.y + 3.7, f.site.z] : this.kerbside(f.site), e = f.up ? k : 1 - k, L = this.loose, z = CRATE * 1.5;
      L.position.set(bay[0] + (roof.x - bay[0]) * e, bay[1] + (roof.y - bay[1]) * e + Math.sin(Math.PI * k) * (f.up ? .5 : 1.7), bay[2] + (roof.z - bay[2]) * e); L.rotation.y = this.car.root.rotation.y + (1 - e) * 3.14; L.scale.setScalar(f.up ? 1.9 + (z - 1.9) * k : z * (1 - smooth(3.4, 4.2, f.t)));
      if (f.up && k === 1) { this.fly = null; L.visible = false; this.roof.visible = true; } if (!f.up && f.t > 4.2) { this.fly = null; L.visible = false; }
    }
    if (work.course) { this.fly = null; this.loose.visible = this.roof.visible = false; this.away = true; } else if (this.away) { this.away = false; this.roof.visible = !!work.job; }   // no parcels to be seen during a race
  }
}
