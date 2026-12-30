import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { lit } from './lighting.js';

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
export const models = new Map();       // "kit/name" -> [{ geometry, slot }]
const materials = new Map();           // "kit|slot|variant" -> material
const slotSource = new Map();          // "kit|slot" -> source material
const variantMaps = new Map();

export async function loadModels(list) {
  await Promise.all(list.map(async id => {
    const gltf = await loader.loadAsync(`models/${id}.glb`);
    const kit = id.split('/')[0];
    gltf.scene.updateMatrixWorld(true);
    const bySlot = new Map();
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const slot = o.material.name, sk = kit + '|' + slot;
      if (!slotSource.has(sk)) slotSource.set(sk, o.material);
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
      if (!bySlot.has(slot)) bySlot.set(slot, []);
      bySlot.get(slot).push(g);
    });
    models.set(id, [...bySlot].map(([slot, gs]) => ({ slot, geometry: gs.length > 1 ? mergeGeometries(gs) : gs[0] })));
  }));
}

export async function loadVariants(list) {
  await Promise.all(list.map(async ([kit, v]) => {
    const t = await texLoader.loadAsync(`models/${kit}/Textures/${v}.png`);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
    variantMaps.set(kit + '|' + v, t);
  }));
}

export async function loadScene(id) { return (await loader.loadAsync(`models/${id}.glb`)).scene; }

function recolour(kit, src, variant) {
  const t = variantMaps.get(`${kit}|${variant}`).clone(); for (const p of ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'channel']) t[p] = src.map[p];
  t.offset.copy(src.map.offset); t.repeat.copy(src.map.repeat); t.rotation = src.map.rotation; t.needsUpdate = true; return t;
}

// These kits paint their glass on the shared palette texture: this is the swatch it sits on.
const swatch = (u0, u1, v0, v1) => `step(${u0.toFixed(4)},vMapUv.x)*step(vMapUv.x,${u1.toFixed(4)})*step(${v0.toFixed(4)},vMapUv.y)*step(vMapUv.y,${v1.toFixed(4)})`;
const GLASS = { commercial: { mask: swatch(.625, .75, .25, .5) }, suburban: { mask: swatch(.625, .75, .25, .5) }, train: { mask: swatch(0, .125, .75, 1), moving: true }, watercraft: { mask: swatch(0, .125, .75, 1), moving: true } };

/** variant 'road' is for carriageways: grey in the streets, red-edged up on the decks, fading from one to the other on the way up so that no join ever shows. */
export function material(kit, slot, variant = '', unlitGlass = false) {
  const id = `${kit}|${slot}|${variant}|${unlitGlass}`;
  if (!materials.has(id)) {
    const src = slotSource.get(`${kit}|${slot}`), glass = /specular/.test(slot), raised = variant === 'road' && recolour(kit, src, 'variation-a');
    const m = new THREE.MeshStandardMaterial({
      map: src.map, metalness: glass ? 0.25 : 0, roughness: glass ? 0.12 : kit === 'cars' ? 0.42 : 0.82,
      side: kit === 'roads' ? THREE.FrontSide : THREE.DoubleSide,
    });
    m.shadowSide = THREE.DoubleSide;
    lit(m, { windows: GLASS[kit] || (glass && !unlitGlass), extra: variant === 'road' ? s => {
      s.uniforms.uRaised = { value: raised }; s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform sampler2D uRaised;').replace('#include <map_fragment>', 'diffuseColor*=mix(texture2D(map,vMapUv),texture2D(uRaised,vMapUv),smoothstep(.4,3.2,vW.y));');
    } : kit !== 'industrial' ? undefined : s => {   // lift the near-black cladding so facades keep their detail
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb * 1.55 + .012, diffuseColor.rgb, smoothstep(.03, .2, dot(diffuseColor.rgb, vec3(.3, .5, .2))));`);
    } });
    if (variant && variant !== 'road') m.map = recolour(kit, src, variant);
    materials.set(id, m);
  }
  return materials.get(id);
}

export function bounds(id) {
  const b = new THREE.Box3();
  for (const p of models.get(id)) { p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox); }
  return b;
}

/** Collects placements, then emits one InstancedMesh per geometry, material and map chunk. */
export class Instancer {
  spots = {};   // where every model stands, for checking the city in development
  constructor(chunk = 176) { this.chunk = chunk; this.groups = new Map(); this.small = []; }
  addGeometry(id, geometry, mat, matrix, color, opts = {}) {
    const e = matrix.elements;
    const k = `${id}|${mat.uuid}|${Math.floor(e[12] / this.chunk)},${Math.floor(e[14] / this.chunk)}|${opts.range || 0}`;   // things that may vanish at a distance never take others with them
    if (!this.groups.has(k)) this.groups.set(k, { geometry, mat, items: [], opts });
    this.groups.get(k).items.push([matrix.clone(), color]);
  }
  add(id, matrix, variant = '', opts) {
    if (import.meta.env.DEV) { const e = matrix.elements; (this.spots[id] ??= []).push([e[12], e[13], e[14], Math.atan2(e[8], e[10])]); }
    const kit = id.split('/')[0];
    models.get(id).forEach((p, i) => this.addGeometry(id + i, p.geometry, material(kit, p.slot, variant, /solar|container/.test(id)), matrix, null, opts));
  }
  build(scene) {
    // Models that appear only a few times in a chunk are baked together: one draw per material instead of one per model
    const baked = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (const [key, { geometry, mat, items, opts }] of this.groups) {
      if (items.length > 7 || !mat.map || items.some(i => i[1])) continue;
      const e = items[0][0].elements, k = [mat.uuid, Math.floor(e[12] / this.chunk), Math.floor(e[14] / this.chunk), opts.range || 0, opts.cast !== false].join('|');
      if (!baked.has(k)) baked.set(k, { mat, opts, P: [], N: [], W: [], I: [], n: 0 });
      const o = baked.get(k), { position: p, normal: n, uv } = geometry.attributes, ix = geometry.index;
      for (const [m] of items) {
        nm.getNormalMatrix(m); const flip = m.determinant() < 0, cnt = ix ? ix.count : p.count;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); o.P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); o.N.push(v.x * 127, v.y * 127, v.z * 127); o.W.push(uv.getX(i), uv.getY(i)); }
        for (let i = 0; i < cnt; i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2; o.I.push(o.n + a, o.n + (flip ? c : b), o.n + (flip ? b : c)); }
        o.n += p.count;
      }
      this.groups.delete(key);
    }
    for (const { mat, opts, P, N, W, I } of baked.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(W), 2)); g.setIndex(I);
      const m = new THREE.Mesh(g, mat); m.castShadow = opts.cast !== false; m.receiveShadow = true; g.computeBoundingSphere(); m.matrixAutoUpdate = false; scene.add(m); if (opts.range) this.small.push([m, opts.range]);
    }
    for (const { geometry, mat, items, opts } of this.groups.values()) {
      const m = new THREE.InstancedMesh(geometry, mat, items.length); opts.range ??= 0;
      items.forEach(([mx, c], i) => { m.setMatrixAt(i, mx); if (c) m.setColorAt(i, c); });
      m.castShadow = opts.cast !== false; m.receiveShadow = true;
      m.computeBoundingSphere(); m.matrixAutoUpdate = false;
      scene.add(m); if (opts.range) this.small.push([m, opts.range]);
    }
  }
  /** Skip small details that are too far away to notice. */
  cull(p) { for (const [m, r] of this.small) { const s = m.boundingSphere || m.geometry.boundingSphere; m.visible = p.distanceTo(s.center) - s.radius < r; } }
}

/** Rasterised top surface of a model in its own space: `n` samples per tile. */
export function heightmap(id, n = 40) {
  const b = bounds(id), w = Math.round((b.max.x - b.min.x) * n) + 1, h = Math.round((b.max.z - b.min.z) * n) + 1;
  const data = new Float32Array(w * h).fill(-1);
  for (const { geometry } of models.get(id)) {
    const p = geometry.attributes.position, ix = geometry.index, cnt = ix ? ix.count : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const [a, c, d] = [0, 1, 2].map(o => ix ? ix.getX(i + o) : i + o);
      const ax = p.getX(a), az = p.getZ(a), ay = p.getY(a), bx = p.getX(c), bz = p.getZ(c), by = p.getY(c), qx = p.getX(d), qz = p.getZ(d), qy = p.getY(d);
      const det = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(det) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx, qx) - b.min.x) * n)), x1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx, qx) - b.min.x) * n));
      const z0 = Math.max(0, Math.floor((Math.min(az, bz, qz) - b.min.z) * n)), z1 = Math.min(h - 1, Math.ceil((Math.max(az, bz, qz) - b.min.z) * n));
      for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
        const X = b.min.x + xx / n, Z = b.min.z + zz / n;
        const u = ((bz - qz) * (X - qx) + (qx - bx) * (Z - qz)) / det, v = ((qz - az) * (X - qx) + (ax - qx) * (Z - qz)) / det;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const y = u * ay + v * by + (1 - u - v) * qy, j = zz * w + xx;
        if (y > data[j]) data[j] = y;
      }
    }
  }
  return { data, w, h, n, x0: b.min.x, z0: b.min.z };
}

export function sampleHeight(m, x, z) {
  const fx = (x - m.x0) * m.n, fz = (z - m.z0) * m.n;
  if (fx < 0 || fz < 0 || fx > m.w - 1 || fz > m.h - 1) return -1;
  const i = Math.min(m.w - 2, Math.floor(fx)), j = Math.min(m.h - 2, Math.floor(fz)), u = fx - i, v = fz - j, d = m.data;
  const a = d[j * m.w + i], b = d[j * m.w + i + 1], c = d[(j + 1) * m.w + i], e = d[(j + 1) * m.w + i + 1];
  if (a < 0 || b < 0 || c < 0 || e < 0) return Math.max(a, b, c, e);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v;
}

/** Ground footprint of a model as a few rectangles, so L-shaped buildings have no invisible walls. */
export function footprint(id, n = 22) {
  const b = bounds(id), sx = (b.max.x - b.min.x) / n, sz = (b.max.z - b.min.z) / n, g = new Uint8Array(n * n);
  for (const { geometry } of models.get(id)) {
    const p = geometry.attributes.position, ix = geometry.index, cnt = ix ? ix.count : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const t = [0, 1, 2].map(o => { const q = ix ? ix.getX(i + o) : i + o; return [p.getX(q), p.getZ(q)]; });
      const det = (t[1][1] - t[2][1]) * (t[0][0] - t[2][0]) + (t[2][0] - t[1][0]) * (t[0][1] - t[2][1]);
      if (Math.abs(det) < 1e-9) continue;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        if (g[z * n + x]) continue;
        const X = b.min.x + (x + .5) * sx, Z = b.min.z + (z + .5) * sz;
        const u = ((t[1][1] - t[2][1]) * (X - t[2][0]) + (t[2][0] - t[1][0]) * (Z - t[2][1])) / det;
        const v = ((t[2][1] - t[0][1]) * (X - t[2][0]) + (t[0][0] - t[2][0]) * (Z - t[2][1])) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) g[z * n + x] = 1;
      }
    }
  }
  const rects = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    if (!g[z * n + x]) continue;
    let x1 = x; while (x1 + 1 < n && g[z * n + x1 + 1]) x1++;
    let z1 = z; outer: while (z1 + 1 < n) { for (let q = x; q <= x1; q++) if (!g[(z1 + 1) * n + q]) break outer; z1++; }
    for (let a = z; a <= z1; a++) for (let q = x; q <= x1; q++) g[a * n + q] = 0;
    if ((x1 - x + 1) * (z1 - z + 1) >= 3) rects.push([b.min.x + x * sx, b.min.z + z * sz, b.min.x + (x1 + 1) * sx, b.min.z + (z1 + 1) * sz]);
  }
  return rects;
}
