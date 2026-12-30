import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U, lit } from './lighting.js';
import { coastlines, wx, wz } from './network.js';

const NOISE = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;

function cloudTexture(n = 256) {   // tileable fractal noise, so clouds cost one lookup per layer
  const d = new Uint8Array(n * n * 4), r = Array.from({ length: 4096 }, (_, i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); });
  const v = (x, y, p, o) => { const i = Math.floor(x), j = Math.floor(y), s = t => t * t * (3 - 2 * t), u = s(x - i), w = s(y - j), g = (a, b) => r[(((a % p + p) % p) * 57 + ((b % p + p) % p) * 131 + o * 977) & 4095]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - w) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * w; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, a = .5; for (let o = 0; o < 6; o++) { const p = 5 << o; s += a * v(x / n * p, y / n * p, p, o); a *= .52; } d.fill(Math.min(255, s / .985 * 255), (y * n + x) * 4, (y * n + x) * 4 + 4); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Looks at different sun heights: [sin(elevation), zenith, middle, horizon, glow, light colour, light strength, ambient]
const LOOKS = [
  [-.30, [.010, .018, .052], [.018, .034, .088], [.048, .066, .135], [.02, .02, .04], [1, .5, .3], 0, [.15, .18, .315]],
  [-.10, [.022, .040, .125], [.070, .085, .220], [.300, .200, .270], [.40, .16, .10], [1, .45, .25], 0, [.25, .27, .46]],
  [.02, [.050, .100, .300], [.260, .240, .430], [.900, .470, .300], [.95, .42, .16], [1, .48, .24], .5, [.56, .50, .62]],
  [.17, [.080, .220, .560], [.380, .470, .720], [.980, .760, .570], [.80, .46, .20], [1, .66, .38], 3.0, [.86, .78, .78]],
  [.45, [.085, .270, .660], [.300, .530, .860], [.790, .850, .920], [.35, .26, .15], [1, .885, .73], 3.5, [1, 1, 1]],
];
const CYCLE = 540;   // seconds for a full day

/** Sun, moon, sky dome, fog and ambient light, all driven by the time of day. */
export class Sky {
  constructor(renderer, scene) {
    this.scene = scene; this.angle = Math.PI * .905; this.dir = new THREE.Vector3(); this.light = new THREE.Vector3(); this.night = 0;
    const c = () => ({ value: new THREE.Color() }); this.u = { sun: { value: this.dir }, zen: c(), mid: c(), hor: c(), glow: c(), noise: { value: cloudTexture() }, t: { value: 0 }, night: { value: 0 }, bake: { value: 0 } };
    const mat = this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: this.u,
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}',
      fragmentShader: /* glsl */`
        varying vec3 d;uniform vec3 sun,zen,mid,hor,glow;uniform sampler2D noise;uniform float t,night,bake;
        float h3(vec3 p){p=fract(p*vec3(.1031,.1127,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
        void main(){
          vec3 v=normalize(d);float y=max(v.y,0.),m=max(dot(v,sun),0.);
          vec3 c=mix(hor,mid,smoothstep(0.,.24,y));c=mix(c,zen,smoothstep(.16,.9,y));
          float az=.5+.5*dot(normalize(v.xz+1e-4),normalize(sun.xz));
          c+=glow*(pow(az,5.)*exp(-y*6.)*.8+.45*pow(m,8.)+.8*pow(m,60.));
          vec2 p=v.xz/(y+.14)*.2+vec2(t*.0011,t*.0004);float n=texture2D(noise,p).r,n2=texture2D(noise,p+normalize(sun.xz)*.022).r;
          float a=smoothstep(.47,.70,n)*smoothstep(.015,.2,y);
          vec3 lit=mix(hor*1.12+glow*.35,vec3(1.12,1.07,1.),smoothstep(.12,.5,sun.y)),shade=mix(mid*.92+.02,vec3(.74,.80,.90),smoothstep(.12,.5,sun.y));
          c=mix(c,mix(shade,lit,clamp(.55+(n-n2)*3.4,0.,1.)),a*mix(.85,.5,night));
          if(night>.02&&bake<.5){
            vec3 q=v*170.,i=floor(q);float s=h3(i);vec3 o=fract(q)-.5;
            c+=vec3(.9,.95,1.)*step(.988,s)*smoothstep(.34,.0,length(o))*(1.2+3.*fract(s*91.))*smoothstep(.02,.3,y)*(1.-a)*night*night;
            vec3 md=normalize(vec3(-sun.x,max(.36,-sun.y),-sun.z));float mm=dot(v,md);
            c+=vec3(.62,.72,.95)*(.10*pow(max(mm,0.),40.)+.25*pow(max(mm,0.),500.))*night;
            c=mix(c,vec3(1.9,1.95,2.05)*(.82+.25*texture2D(noise,v.xy*6.).r),smoothstep(.99895,.99925,mm)*night);
          }
          c+=vec3(1.,.82,.6)*13.*smoothstep(.99925,.9997,m)*smoothstep(-.06,.02,sun.y)*(1.-bake);
          c=mix(c,vec3(dot(c,vec3(.35,.45,.2)))*vec3(1.04,1.,.99),bake*.78);   // lighting uses a greyer sky, so shade is not navy
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.fog = new THREE.Fog(0xffffff, 170, 980);
    this.lamp = new THREE.DirectionalLight(0xffffff, 1); const L = this.lamp, cam = L.shadow.camera; this.R = 125;
    L.castShadow = true; L.shadow.mapSize.set(4096, 4096); cam.left = cam.bottom = -this.R; cam.right = cam.top = this.R; cam.near = 1; cam.far = 700;
    L.shadow.bias = -0.0007; L.shadow.normalBias = 0.09; L.shadow.radius = 1.6;
    // Ambient light is baked once at midday, then tinted through the day
    const keep = this.angle; this.angle = Math.PI * .32; this.apply(); this.u.bake.value = 1; const s = new THREE.Scene(); s.add(this.dome);
    mat.vertexShader = 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0, 0.1, 100).texture; pm.dispose(); scene.environmentIntensity = 0.7;
    mat.vertexShader = 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}'; mat.needsUpdate = true;
    this.u.bake.value = 0; this.angle = keep; scene.add(this.dome, L, L.target, new THREE.HemisphereLight(0xdfe6ff, 0xb5a79a, 0.6)); this.apply();
    this.x = new THREE.Vector3(); this.y = new THREE.Vector3(); this.p = new THREE.Vector3();
  }
  pace(e) { return 2 * Math.PI / CYCLE * (e < -.35 ? 1.5 : Math.abs(e - .05) < .22 ? .55 : 1.1); }
  /** clock: seconds on the city's clock, when it is shared with others; the same hour for everybody. */
  update(dt, clock = null) { this.angle = clock === null ? (this.angle + dt * this.pace(this.dir.y)) % (2 * Math.PI) : this.hour(clock); this.u.t.value += dt; this.apply(); }
  hour(clock) {
    if (!this.day) { const keep = this.angle, day = this.day = [], step = .5; let a = 0; for (; a < 2 * Math.PI; a += step * this.pace(this.dir.y)) { day.push(a); this.angle = a; this.apply(); } day.push(2 * Math.PI); this.angle = keep; this.apply(); }
    const n = this.day.length - 1, t = (clock * 2 % n + n) % n, i = Math.floor(t); return this.day[i] + (this.day[i + 1] - this.day[i]) * (t - i);
  }
  apply() {
    const a = this.angle, d = this.dir.set(-Math.cos(a) * .86, Math.sin(a) * .82, -Math.cos(a) * -.42 - .30 * Math.abs(Math.sin(a)) + .62 * Math.max(0, Math.sin(a))).normalize(), e = d.y, S = THREE.MathUtils.smoothstep;
    let i = 0; while (i < LOOKS.length - 2 && e > LOOKS[i + 1][0]) i++;
    const A = LOOKS[i], Z = LOOKS[i + 1], k = Math.max(0, Math.min(1, (e - A[0]) / (Z[0] - A[0]))), mix = (c, n) => c.setRGB(...A[n].map((v, q) => v + (Z[n][q] - v) * k));
    mix(this.u.zen.value, 1); mix(this.u.mid.value, 2); mix(this.u.hor.value, 3); mix(this.u.glow.value, 4); mix(U.uAmb.value, 7);
    this.night = 1 - S(e, -.02, .20); U.uNight.value = this.night; this.u.night.value = 1 - S(e, -.16, .02);
    this.scene.fog.color.copy(this.u.hor.value).lerp(this.u.mid.value, .25);
    const L = this.lamp;
    if (e > -.04) { mix(L.color, 5); L.intensity = (A[6] + (Z[6] - A[6]) * k) * S(e, -.03, .05); this.light.set(d.x, Math.max(.11, d.y), d.z).normalize(); }
    else { L.color.setRGB(.56, .70, 1); L.intensity = .72 * S(-e, .05, .16); this.light.set(-d.x, Math.max(.36, -d.y), -d.z).normalize(); }
  }
  /** Keep the shadow window over the action, snapped to whole texels so edges stay still. */
  aim(tx, tz) {
    const z = this.light, x = this.x.set(0, 1, 0).cross(z).normalize(), y = this.y.copy(z).cross(x), texel = 2 * this.R / 4096, p = this.p.set(tx, 0, tz), t = this.lamp.target.position;
    const a = Math.round(p.dot(x) / texel) * texel, b = Math.round(p.dot(y) / texel) * texel, d = p.dot(z);
    t.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, d); this.lamp.position.copy(t).addScaledVector(z, 360);
  }
}

/** Distance to the coast (0 at the wall, 1 from REACH metres out) as a texture, so the shallows can fade smoothly. */
function shoreMap() {
  const REACH = 26, coasts = coastlines().map(c => c.map(([x, z]) => [wx(x), wz(z)])), all = coasts.flat(), xs = all.map(q => q[0]), zs = all.map(q => q[1]);
  const x0 = Math.min(...xs) - REACH - 6, z0 = Math.min(...zs) - REACH - 6, size = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0) + REACH + 6, N = 1536, px = size / N, d = new Float32Array(N * N).fill(1);
  for (const p of coasts) p.forEach(([ax, az], i) => {
    const [bx, bz] = p[(i + 1) % p.length], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez; if (l2 < 1e-9) return; const lim = (v, o) => Math.max(0, Math.min(N - 1, Math.floor((v - o) / px)));
    for (let j = lim(Math.min(az, bz) - REACH, z0); j <= lim(Math.max(az, bz) + REACH, z0); j++) for (let k = lim(Math.min(ax, bx) - REACH, x0); k <= lim(Math.max(ax, bx) + REACH, x0); k++) {
      const x = x0 + (k + .5) * px, z = z0 + (j + .5) * px, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)); d[j * N + k] = Math.min(d[j * N + k], Math.hypot(x - ax - ex * t, z - az - ez * t) / REACH);
    }
  });
  const map = new THREE.DataTexture(Uint8Array.from(d, v => Math.round(v * 255)), N, N, THREE.RedFormat); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  return { uShore: { value: map }, uShoreO: { value: new THREE.Vector3(x0, z0, 1 / size) } };
}

export function createWater(scene, level) {
  const time = { value: 0 }, shore = shoreMap();
  const m = lit(new THREE.MeshStandardMaterial({ color: 0x1c6f8f, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.2 }), { extra: s => {
    s.uniforms.uTime = time; Object.assign(s.uniforms, shore);
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_pars_fragment>', 'uniform float uTime;uniform sampler2D uShore;uniform vec3 uShoreO;' + NOISE + `
        float wave(vec2 p){float t=uTime;return vn(p*.11+vec2(t*.22,t*.1))*1.6+vn(p*.27-vec2(t*.3,-t*.17))*.7+vn(p*.63+vec2(-t*.4,t*.52))*.26;}
        #include <map_pars_fragment>`)
      .replace('#include <normal_fragment_maps>', `
        { float e=.35,k=exp(-length(vViewPosition)*.0045);float w0=wave(vW.xz);
          vec3 wn=normalize(vec3(-(wave(vW.xz+vec2(e,0.))-w0)/e*(.12+.5*k),1.,-(wave(vW.xz+vec2(0.,e))-w0)/e*(.12+.5*k)));
          normal=normalize((viewMatrix*vec4(wn,0.)).xyz);
          diffuseColor.rgb*=.82+.28*w0*.5;
          float sd=texture(uShore,(vW.xz-uShoreO.xy)*uShoreO.z).r, sw=clamp(1.-sd-(w0-1.28)*.16*smoothstep(0.,.3,sd),0.,1.);   // waves blur the edge of the shallows
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.060,.330,.400),sw*sw*(3.-2.*sw)*.55); }`);
  } });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), m);
  mesh.position.y = level; mesh.receiveShadow = true; scene.add(mesh);
  return time;
}

const HDR = { type: THREE.HalfFloatType };

// Scene pass: MSAA colour + depth, then half-resolution ambient occlusion rebuilt from depth.
class ScenePass extends Pass {
  constructor(scene, camera) {
    super(); this.scene = scene; this.camera = camera; this.needsSwap = true;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...HDR, samples: 4 });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const half = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.ao = half(); this.ao2 = half();   // r: occlusion, g: linear depth
    const vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    const common = 'uniform sampler2D tDepth;uniform float near,far;varying vec2 vUv;float lin(vec2 u){float z=texture2D(tDepth,u).x*2.-1.;return 2.*near*far/(far+near-z*(far-near));}\n';
    const U = () => ({ tDepth: { value: this.rt.depthTexture }, near: { value: 1 }, far: { value: 1 }, res: { value: new THREE.Vector2() } });
    this.aoMat = new THREE.ShaderMaterial({
      uniforms: { ...U(), tanF: { value: new THREE.Vector2() }, full: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: common + /* glsl */`
        uniform vec2 res,tanF,full;
        vec3 vp(vec2 u){u=(floor(u*full+.25)+.5)/full;float d=lin(u);return vec3((u*2.-1.)*tanF*d,-d);}
        void main(){
          vec3 p=vp(vUv);float d=-p.z;if(d>420.){gl_FragColor=vec4(1.,d,0.,1.);return;}
          vec2 px=1./full;
          vec3 r=vp(vUv+vec2(px.x,0.))-p,l=p-vp(vUv-vec2(px.x,0.)),u=vp(vUv+vec2(0.,px.y))-p,b=p-vp(vUv-vec2(0.,px.y));
          vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b));
          // 4x4 ordered rotation: the 4x4 resolve below averages it out exactly
          ivec2 g=ivec2(gl_FragCoord.xy)&3;int o=((g.x^g.y)&1)*8+(g.y&1)*4+(((g.x^g.y)>>1)&1)*2+((g.y>>1)&1);
          float a0=(float(o)+.5)/16.*6.2831853;
          float R=2.6,occ=0.;vec2 sc=R/(d*tanF)*.5;
          sc*=min(1.,.16/max(sc.x,sc.y));
          for(int i=0;i<14;i++){
            float t=(float(i)+.5)/14.,a=a0+float(i)*2.3999632;
            vec3 q=vp(vUv+vec2(cos(a),sin(a))*t*sc)-p;float L=length(q);
            occ+=max(dot(n,q)/(L+1e-4)-.09-d*.0006,0.)*smoothstep(R*1.7,0.,L);
          }
          gl_FragColor=vec4(mix(clamp(1.-occ/14.*2.7,0.,1.),1.,smoothstep(260.,420.,d)),d,0.,1.);
        }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: this.ao.texture } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`
        uniform sampler2D tAO;
        void main(){
          ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(tAO,0)-1;float d=texelFetch(tAO,p,0).g,s=0.,w=0.;
          for(int x=-2;x<2;x++)for(int y=-2;y<2;y++){vec2 q=texelFetch(tAO,clamp(p+ivec2(x,y),ivec2(0),m),0).rg;float k=max(1e-3,1.-abs(q.g-d)/(.02*d+.15));s+=q.r*k;w+=k;}
          gl_FragColor=vec4(s/w,d,0.,1.);
        }`,
    });
    this.mixMat = new THREE.ShaderMaterial({
      uniforms: { ...U(), tColor: { value: this.rt.texture }, tAO: { value: this.ao2.texture } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: common + /* glsl */`
        uniform sampler2D tColor,tAO;uniform vec2 res;
        void main(){   // the 4x4 blur is centred half a texel low, so the upsample is shifted to match
          float d=lin(vUv),s=0.,w=0.;vec2 g=vUv*res;ivec2 b=ivec2(floor(g)),m=ivec2(res)-1;vec2 f=fract(g);
          for(int x=0;x<2;x++)for(int y=0;y<2;y++){vec2 q=texelFetch(tAO,clamp(b+ivec2(x,y),ivec2(0),m),0).rg;
            float k=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y)*max(1e-3,1.-abs(q.g-d)/(.02*d+.15))+1e-5;s+=q.r*k;w+=k;}
          vec4 c=texture2D(tColor,vUv);
          gl_FragColor=vec4(c.rgb*mix(vec3(.17,.17,.22),vec3(1.),s/w),1.);
        }`,
    });
    this.q = new FullScreenQuad();
  }
  setSize(w, h) {
    const samples = w * h > 2.2e6 ? 2 : 4;   // dense displays need fewer samples
    if (samples !== this.rt.samples) { this.rt.dispose(); this.rt.samples = samples; }
    this.rt.setSize(w, h); for (const t of [this.ao, this.ao2]) t.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    for (const m of [this.aoMat, this.mixMat]) m.uniforms.res.value.set(this.ao.width, this.ao.height);
    this.aoMat.uniforms.full.value.set(w, h);
  }
  render(renderer, write) {
    const c = this.camera, t = Math.tan(c.fov * Math.PI / 360) / c.zoom;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c);
    for (const m of [this.aoMat, this.mixMat]) { m.uniforms.near.value = c.near; m.uniforms.far.value = c.far; }
    this.aoMat.uniforms.tanF.value.set(t * c.aspect, t);
    this.q.material = this.aoMat; renderer.setRenderTarget(this.ao); this.q.render(renderer);
    this.q.material = this.blurMat; renderer.setRenderTarget(this.ao2); this.q.render(renderer);
    this.q.material = this.mixMat; renderer.setRenderTarget(this.renderToScreen ? null : write); this.q.render(renderer);
  }
}

export function createPipeline(renderer, scene, camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { ...HDR, depthBuffer: false }));
  composer.addPass(new ScenePass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.6, 1.05), size = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => size(w / 2, h / 2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.bloom = bloom; return composer;
}
