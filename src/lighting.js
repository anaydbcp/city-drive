import * as THREE from 'three';
import { T, RISE, LEVELS, CX, CZ, key, unkey, cellX, cellZ } from './network.js';

// Hundreds of street lamps are baked into one top-down texture, one layer per city level.
// Every surface looks itself up in it, so each lamp really lights roads, walls and cars at a fixed cost.
const SIZE = 2112, OX = -1008, OZ = -1104, N = 1536, M = 384;   // cells -36..95 by -48..83
const layers = (data, n) => { const t = new THREE.DataArrayTexture(data, n, n, LEVELS); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const flat = v => layers(new Uint8Array(LEVELS).fill(v), 1);

export const U = {
  uLampMap: { value: flat(0) }, uSkyMap: { value: flat(255) },
  uMapO: { value: new THREE.Vector2(OX, OZ) }, uMapS: { value: 1 / SIZE },
  uNight: { value: 0 }, uAmb: { value: new THREE.Color(1, 1, 1) },
  uHeadP: { value: new THREE.Vector3() }, uHeadD: { value: new THREE.Vector3(0, 0, 1) }, uHeadR: { value: new THREE.Vector3() }, uHeadI: { value: 0 },
};

/** Add city lighting to a standard material. `extra(shader)` may patch it further. */
/** `windows` is true for all-glass materials, or { mask, moving } where `mask` is GLSL that is 1 on glass. */
export function lit(mat, { windows = false, extra } = {}) {
  const mask = windows?.mask;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvW=(modelMatrix*wp).xyz; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2DArray uLampMap,uSkyMap; uniform vec2 uMapO; uniform float uMapS,uNight,uHeadI; uniform vec3 uAmb,uHeadP,uHeadD,uHeadR;
      float wHash(vec3 p){p=fract(p*vec3(.1031,.1127,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec2 mu=(vW.xz-uMapO)*uMapS; vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float lv=clamp(floor((vW.y+.7)/${RISE.toFixed(1)}),0.,${(LEVELS - 1).toFixed(1)}), rel=vW.y-lv*${RISE.toFixed(1)};
        float own=texture(uLampMap,vec3(mu,lv)).r, below=texture(uLampMap,vec3(mu,max(0.,lv-1.))).r*step(.5,lv), vis=texture(uSkyMap,vec3(mu,lv)).r;
        reflectedLight.indirectDiffuse*=uAmb*vis; reflectedLight.indirectSpecular*=uAmb*vis;
        float open=smoothstep(.10,.36,vis); reflectedLight.directDiffuse*=open; reflectedLight.directSpecular*=open;
        float on=max(uNight,smoothstep(.62,.25,vis));
        float lamp=own*(wn.y>0.?mix(.62,1.,wn.y):mix(.62,.22,-wn.y))*(1.-smoothstep(4.,13.,rel))+below*(1.-abs(wn.y))*.62*(1.-smoothstep(4.,13.,rel+8.));
        reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.64,.31)*lamp*on*2.35;
        if(uHeadI>0.)for(float q=-1.;q<2.;q+=2.){ vec3 hv=vW-uHeadP-uHeadR*q; float hd=length(hv); hv/=hd+1e-4;   // one beam from each of the player's headlamps
        float beam=smoothstep(.80,.985,dot(hv,uHeadD))*uHeadI*.6/(1.+hd*hd*.0022)*smoothstep(1.2,3.,hd)*smoothstep(-2.3,-.6,vW.y);   // the quay wall keeps headlights off the sea
        reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.9,.7)*beam*(max(0.,-dot(hv,wn))*.75+.25*max(0.,wn.y)+.04); }
        ${mask && windows.moving ? `totalEmissiveRadiance+=vec3(1.,.78,.46)*kGlass*uNight*.95;` : windows ? `vec3 q=floor(vW*vec3(.30,.36,.30)+wn*.31); float w=wHash(q+7.);
        totalEmissiveRadiance+=mix(vec3(1.,.62,.27),vec3(.66,.82,1.),step(.86,wHash(q+31.)))*smoothstep(.40,.46,w)*(.45+.8*w)*uNight*.82${mask ? '*kGlass' : ''};` : ''}
      }`);
    if (mask) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n float kGlass=${mask};`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.13,kGlass);');
    extra?.(s);
  };
  mat.customProgramCacheKey = () => 'lit' + (mask ? mask + !!windows.moving : windows) + (extra ? extra.toString().length + extra.toString().slice(0, 80) : '');
  return mat;
}

/** The kit paints headlamps in one yellow swatch of its palette. This makes them shine: `on` is GLSL for how brightly. */
export const headlamps = (s, on) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(1.,.74,.26)*step(.1875,vMapUv.x)*step(vMapUv.x,.25)*step(.75,vMapUv.y)*step(vMapUv.y,1.)*3.4*(${on});`); };

export function bakeLamps(lamps) {
  const f = new Float32Array(N * N * LEVELS), px = SIZE / N;
  for (const { x, z, level, power = 1, radius = 19 } of lamps) {
    const cx = (x - OX) / px, cz = (z - OZ) / px, r = radius / px;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(N - 1, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(N - 1, cx + r); i++) {
      const d = ((i + .5 - cx) ** 2 + (j + .5 - cz) ** 2) / (r * r); if (d < 1) f[level * N * N + j * N + i] += power * (.8 * (1 - d) ** 5 + .2 * (1 - d) ** 2);
    }
  }
  const b = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) b[i] = 255 * (1 - Math.exp(-f[i] * 1.15));
  U.uLampMap.value = layers(b, N);
}

/** How much sky each spot on each level can see: open air 1, deep tunnel near 0. */
let skyData = null;
export function bakeSky(net) {
  const cover = Array.from({ length: LEVELS }, () => new Map()), put = (l, k, v) => cover[l].set(k, Math.max(v, cover[l].get(k) || 0));
  for (const [k, t] of net.top) for (let l = 0; l < t; l++) put(l, k, .96);
  for (const p of net.pieces) for (const c of p.cells) { const h = p.spiral ? p.y0 : p.layer; for (let l = 0; l < LEVELS && l < h - .2; l++) put(l, c, h - l > 1.2 ? .5 : .68); }
  net.decks.forEach((d, h) => { for (const c of d) for (let l = 0; l < h; l++) put(l, c, .62); });
  for (const f of net.flows) for (let i = 0; i <= f.N; i += 3) for (let l = 0; l < LEVELS && l * RISE < f.Y[i] - 4; l++) put(l, key(cellX(f.X[i]), cellZ(f.Z[i])), f.Y[i] - l * RISE > 10 ? .36 : .5);
  const b = new Uint8Array(M * M * LEVELS).fill(255), px = SIZE / M;
  for (let l = 0; l < LEVELS; l++) {
    let g = new Float32Array(M * M); for (const [k, v] of cover[l]) { const [cx, cz] = unkey(k), x0 = (cx - CX - .5) * T - OX, z0 = (cz - CZ - .5) * T - OZ; for (let j = Math.floor(z0 / px); j <= (z0 + T) / px; j++) for (let i = Math.floor(x0 / px); i <= (x0 + T) / px; i++) if (i >= 0 && j >= 0 && i < M && j < M && (i + .5) * px >= x0 && (i + .5) * px < x0 + T && (j + .5) * px >= z0 && (j + .5) * px < z0 + T) g[j * M + i] = v; }
    for (let pass = 0; pass < 2; pass++) { const h = new Float32Array(M * M); for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) { let s = 0; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) s += g[(j + a) * M + i + c] * (a && c ? 1 : a || c ? 2 : 4); h[j * M + i] = s / 16; } g = h; }
    for (let i = 0; i < M * M; i++) b[l * M * M + i] = 255 * (1 - g[i]);
  }
  skyData = b; U.uSkyMap.value = layers(b, M);
}
export function skyAt(x, y, z) {
  const i = Math.floor((x - OX) / SIZE * M), j = Math.floor((z - OZ) / SIZE * M), l = Math.max(0, Math.min(LEVELS - 1, Math.floor((y + .7) / RISE)));
  return skyData && i >= 0 && j >= 0 && i < M && j < M ? skyData[l * M * M + j * M + i] / 255 : 1;
}

/** Soft additive light sprites. */
export class Glow {
  constructor(scene, n) {
    this.n = 0; this.max = n; const g = this.g = new THREE.BufferGeometry();
    this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { h: { value: 1 }, k: { value: 1 }, fog: { value: new THREE.Vector2(200, 900) } },
      vertexShader: 'attribute vec4 col;varying vec3 c;uniform float h,k;uniform vec2 fog;void main(){vec4 v=modelViewMatrix*vec4(position,1.);float d=-v.z;c=col.rgb*k*(1.-smoothstep(fog.x,fog.y,d)*.9)*smoothstep(1.,6.,d);v.xyz*=1.-.35/max(d,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(col.w*projectionMatrix[1][1]*h/max(d,1.),h*.5);}',
      fragmentShader: 'varying vec3 c;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;float a=1.-r;gl_FragColor=vec4(c*(a*a*a*.32+exp(-r*42.)*1.5),1.);}' });
    this.points = new THREE.Points(g, this.m); this.points.frustumCulled = false; this.points.renderOrder = 8; scene.add(this.points);
  }
  begin() { this.n = 0; }
  add(x, y, z, r, g, b, size) { if (this.n >= this.max) return; const i = this.n++; this.p.set([x, y, z], i * 3); this.c.set([r, g, b, size], i * 4); }
  end() { this.g.setDrawRange(0, this.n); this.g.attributes.position.needsUpdate = this.g.attributes.col.needsUpdate = true; }
}
