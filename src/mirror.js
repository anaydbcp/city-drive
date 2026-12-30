// The rear-view mirror: drops in at the top of the picture while it is asked for, so the road ahead stays in view.
import * as THREE from 'three';

const SHAPE = 2.9, OPEN = .16;   // width to height, and seconds to appear
export class Mirror {
  constructor(scene) {
    this.scene = scene; this.k = 0; this.camera = new THREE.PerspectiveCamera(33, SHAPE, .3, 1020); this.frustum = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.size = new THREE.Vector2();
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: this.rt.texture }, box: { value: new THREE.Vector2(1, 1) }, edge: { value: 1 }, a: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 u;uniform sampler2D t;uniform vec2 box;uniform float edge,a;
        void main(){vec2 p=(u-.5)*box;float r=box.y*.17;vec2 q=abs(p)-box*.5+r;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
          vec3 c=texture2D(t,vec2(1.-u.x,u.y)).rgb;c*=1.-.35*smoothstep(-box.y*.16,-edge,d);gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor=vec4(mix(gl_FragColor.rgb,vec3(.137,.149,.247),smoothstep(-edge-1.,-edge,d)),a*smoothstep(.7,-.7,d));}` });   // left and right as in a real mirror, with the same dark edge as the lettering
    this.quad = new THREE.Scene(); const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); plane.frustumCulled = false; this.quad.add(plane); this.flat = new THREE.Camera();
  }
  /** Called before the city is drawn. root: the player's car. */
  aim(want, root, dt) {
    this.k = Math.max(0, Math.min(1, this.k + (want ? dt : -dt) / OPEN)); if (!this.k) return; const c = this.camera; c.position.set(0, 2.1, -1.5).applyMatrix4(root.matrixWorld); c.lookAt(this.v.set(0, 1.25, -14).applyMatrix4(root.matrixWorld)); c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  }
  sees(ball) { return this.k > 0 && this.frustum.intersectsSphere(ball); }
  /** Drawn over the finished picture. left: how far the numbers in the top left corner reach. */
  render(renderer, left, glows) {
    if (!this.k) return; const { x: w, y: h } = renderer.getSize(this.size), dpr = renderer.getPixelRatio(), W = Math.round(Math.max(250, Math.min(680, w * .36))), H = Math.round(W / SHAPE), pw = Math.round(W * dpr), ph = Math.round(H * dpr); if (this.rt.width !== pw || this.rt.height !== ph) this.rt.setSize(pw, ph);
    for (const g of glows) g.value = ph / 2; const auto = renderer.shadowMap.autoUpdate, clear = renderer.autoClear; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true; renderer.setRenderTarget(this.rt); renderer.render(this.scene, this.camera); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto;
    const e = 1 - (1 - this.k) ** 3, top = (w - W) / 2 < left + 14 ? Math.max(58, h * .1) : Math.max(10, h * .018), u = this.mat.uniforms; u.box.value.set(pw, ph); u.edge.value = Math.max(2.5, H * .026) * dpr; u.a.value = e;
    renderer.autoClear = false; renderer.setViewport((w - W) / 2, h - top - H + (1 - e) * (H * .6), W, H); renderer.render(this.quad, this.flat); renderer.setViewport(0, 0, w, h); renderer.autoClear = clear;
  }
}
