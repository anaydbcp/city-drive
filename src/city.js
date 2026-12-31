import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { T, RISE, LEVELS, wx, wz, cellX, cellZ, CX, CZ, DX, DZ, key, unkey, buildNetwork, coastlines, insidePolygon, isAvenue, LAUNCHES } from './network.js';
import { models, material, bounds, Instancer, heightmap, sampleHeight, footprint } from './assets.js';
import { Colliders } from './collide.js';
import { lit, bakeLamps, bakeSky } from './lighting.js';
import { buildLanes } from './traffic.js';
import { WRECKAGE } from './wreckage.js';
import { onFlow, flowCells, HALF, DECK } from './flow.js';
import { layFlows, lighthouse } from './flowview.js';
import { LINES, MILLS, UNDER, TRAIN, buildLine, lineCells } from './rail.js';
import { layRails } from './railview.js';
import { buildHarbours, HARBOUR_MODELS } from './harbour.js';
import { TRAIN_MODELS } from './trains.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const CURB = 0.02 * T, B = 11, WATER = -2.6, SLAB = 0.9;
const SIN = [0, 1, 0, -1], COS = [1, 0, -1, 0];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const BUILDINGS = 'abcdefghijklmnopqrst'.split('').map(c => 'industrial/building-' + c);
const VEHICLES = ['taxi', 'van', 'truck', 'suv', 'suv-luxury', 'hatchback-sports', 'delivery', 'police', 'garbage-truck', 'truck-flat', 'delivery-flat', 'ambulance', 'firetruck'].map(n => 'cars/' + n);
const PROPS = [...WRECKAGE, 'cars/cone', 'cars/box', 'roads/construction-barrier', 'roads/construction-light'];
const SHOPS = 'abcdefghijk'.split('').map(c => 'commercial/building-' + c), BLOCKS = 'eijklmn'.split('').map(c => 'commercial/building-' + c), SKY = 'abcde'.split('').map(c => 'commercial/building-skyscraper-' + c);
// Where each house has its front door and garage, measured along the front of the model
const HOUSES = { a: [0], b: [.25], c: [0, -.41], d: [.17, -.64], e: [0], f: [.06, -.34], g: [-.07], h: [0], i: [.4, -.4], j: [-.03], k: [-.19], l: [-.25], m: [.06, -.33], n: [-.13, .46], o: [.4, -.41], p: [.4, -.36], q: [0, -.42], r: [-.14], s: [-.04, -.44], t: [0], u: [.07, .46] };
const GARDEN = ['fence', 'path-long', 'driveway-long', 'planter', 'tree-large', 'tree-small'].map(n => 'suburban/' + n), STREET = ['detail-parasol-a', 'detail-parasol-b', 'detail-overhang-wide'].map(n => 'commercial/' + n);
const WAGONS = ['box', 'coal', 'container-blue', 'container-green', 'container-red', 'dirt', 'flatbed', 'flatbed-wood', 'lumber', 'tank', 'tank-large', 'wood'].map(n => 'train/train-carriage-' + n);
// Everything on wheels: [model, what it does, how common it is in traffic]
export const FLEET = [['taxi', 'taxi', 2], ['van', 'van', 2], ['sedan', 'car', 1.4], ['suv', 'car', 1], ['suv-luxury', 'car', 1], ['hatchback-sports', 'car', 1], ['truck', 'car', .9], ['delivery', 'delivery', 1.3], ['delivery-flat', 'car', .4], ['police', 'police', .9], ['garbage-truck', 'garbage-truck', 1.3], ['ambulance', 'ambulance', .35], ['firetruck', 'firetruck', .35], ['truck-flat', 'truck-flat', 0], ['hatchback-sports', 'runner', 0]];
export const TRAFFIC_MODELS = FLEET.map(([n]) => 'cars/' + n);
export const MODEL_LIST = [...new Set([
  ...['road-straight', 'road-crossing', 'road-bend', 'road-curve', 'road-end-round', 'road-intersection', 'road-intersection-path', 'road-crossroad', 'road-crossroad-path', 'road-roundabout', 'road-slant-curve', 'road-straight-barrier',
    'bridge-pillar-wide', 'light-curved', 'light-curved-double', 'light-square', 'light-square-double', 'traffic-light-hanging', 'road-sign-stop', 'road-sign-street', 'road-sign-warning', 'sign-highway', 'sign-highway-wide', 'sign-highway-detailed', 'dumpster', 'electricity-pole-single', 'electricity-wires-wide'].map(n => 'roads/' + n),
  ...BUILDINGS, ...['chimney-large', 'chimney-medium', 'chimney-basic', 'water-tower', 'detail-tank', 'detail-tank-large', 'windmill', 'windmill-low', 'shipping-container-a', 'shipping-container-b', 'shipping-container-c', 'solar-panel-landscape-group', 'solar-panel-portrait-group'].map(n => 'industrial/' + n),
  ...VEHICLES, ...TRAFFIC_MODELS, ...PROPS, ...SHOPS, ...BLOCKS, ...SKY, ...Object.keys(HOUSES).map(n => 'suburban/building-type-' + n), ...GARDEN, ...STREET, ...WAGONS, ...TRAIN_MODELS, ...HARBOUR_MODELS, 'train/spline-segment', 'train/track-detailed',
])];

/** Triangles for one custom surface: flat quads with a colour each. */
class Quads {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(a, b, c, d, n, k) { for (const q of [a, b, c, a, c, d]) { this.p.push(...q); this.n.push(...n); this.c.push(k.r, k.g, k.b); } }
  up(x0, z0, x1, z1, y, k) { this.add([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], k); }
  down(x0, z0, x1, z1, y, k) { this.add([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], k); }
  /** The side of tile (cx, cz) facing direction d. */
  side(cx, cz, d, y0, y1, k) { const nx = DX[d], nz = DZ[d], t = T / 2, ex = wx(cx) + nx * t, ez = wz(cz) + nz * t, tx = nz * t, tz = -nx * t; this.add([ex - tx, y1, ez - tz], [ex - tx, y0, ez - tz], [ex + tx, y0, ez + tz], [ex + tx, y1, ez + tz], [nx, 0, nz], k); }
  mesh(scene, mat, cast) {
    const g = new THREE.BufferGeometry(), f = (n, a) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); f('position', this.p); f('normal', this.n); f('color', this.c);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !!cast; scene.add(m); return m;
  }
}

const GLSL_NOISE = `float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vv(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}`;
const inject = (s, decl, colour) => { s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', decl + '\n#include <map_pars_fragment>').replace('#include <color_fragment>', '#include <color_fragment>\n' + colour); };

export function buildCity(scene) {
  let seed = 20260; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)], between = (a, b) => a + (b - a) * rnd();
  const net = buildNetwork(), lanes = buildLanes(net), polys = coastlines(), onLand = (x, z) => polys.some(p => insidePolygon(x, z, p)), solid = new Colliders(), inst = new Instancer(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  const place = (x, y, z, k, s = 1, sy = s) => M.compose(V(x, y, z), Q.setFromAxisAngle(UP, k * Math.PI / 2), V(s, sy, s));
  const { topAt, roadAt, solidAt, floorAt, inSpiral, flows } = net;
  const overs = new Map(); for (const f of flows) for (const [k, runs] of flowCells(f)) { if (!overs.has(k)) overs.set(k, []); for (const [a, b] of runs) overs.get(k).push({ flow: f, a, b, low: Math.min(...f.Y.slice(a, b + 1)) - 1 }); }
  /** Height of the lowest open road over a spot (or within `m` metres of it) above `y`, or null. */
  const flowAt = (x, z, m = 0, y = -99) => { let h = null; for (const [a, b] of m ? [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]] : [[0, 0]]) for (const o of overs.get(key(cellX(x + a), cellZ(z + b))) || []) { const q = onFlow(o.flow, o.a, o.b, x + a, z + b); if (q && q[0] > y && (h === null || q[0] < h)) h = q[0]; } return h; };
  const SMALL = { range: 230 }, MID = { range: 420 }, FAR = {};
  const lamps = [], bulbs = [], signals = [];
  const lines = LINES.map(buildLine), rails = new Map(); for (const l of lines) for (const [k, [a, b]] of lineCells(l)) { const e = rails.get(k); rails.set(k, e ? [Math.min(e[0], a), Math.max(e[1], b)] : [a, b]); }
  const railOver = (l, x, z, h = 11) => { const e = rails.get(key(x, z)); return !!e && e[0] > l * RISE && e[0] - UNDER < l * RISE + h; };

  const wallMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), { extra: s => inject(s, GLSL_NOISE, `
    { float along=vW.x+vW.z,up=vW.y/8.; vec2 q=vec2(along/4.,fract(up)*3.),fw=fwidth(vec2(along/4.,vW.y*.375)),g=abs(fract(q-.5)-.5);
      vec2 l=1.-smoothstep(vec2(.012),vec2(.012)+fw*1.4,g);float j=max(l.x,l.y)*(1.-smoothstep(.15,.5,max(fw.x,fw.y)));
      diffuseColor.rgb*=(.92+.1*hh(floor(q)+floor(up)*7.))*(1.-.22*j)*(.9+.2*vv(vec2(along,vW.y)*.18)); }`) });
  const flatMat = lit(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
  const glassMat = lit(new THREE.MeshStandardMaterial({ color: 0x38507c, roughness: 0.14, metalness: 0.25 }), { windows: true });
  const screenMat = lit(new THREE.MeshStandardMaterial({ color: 0x7fa6d0, roughness: .16 }));   // platform screens and shelters: glass that never lights up like an office
  const stripMat = lit(new THREE.MeshStandardMaterial({ color: 0xfff0d4, emissive: 0xffd9a0, emissiveIntensity: 1.7 }));
  const cube = new THREE.BoxGeometry(1, 1, 1), drum = new THREE.CylinderGeometry(1, 1, 1, 48, 1), col = c => new THREE.Color(c);
  const block = (x, y0, z, w, h, d, colour, mat = flatMat, opts = Math.max(w, h, d) > 5 ? FAR : MID, yaw = 0) => { M.compose(V(x, y0 + h / 2, z), Q.setFromAxisAngle(UP, yaw), V(w, h, d)); inst.addGeometry('cube', cube, mat, M, colour, opts); };
  const CONCRETE = col(0xb4b8d0), DARK = col(0x6d7392), CREAM = col(0xd9d4d2), BRICK = col(0xc98d74), SAND = col(0xd8b48c), RED = col(0xd9604c);
  const hillColour = (x, z) => x < 12 ? (z < 10 ? SAND : BRICK) : x > 50 ? CREAM : SAND;

  // ------------------------------------------------------------------ roads
  const hmaps = new Map(), surfaces = new Map(), at = (k, v) => { if (!surfaces.has(k)) surfaces.set(k, []); surfaces.get(k).push(v); };
  const undersides = new Map();
  const underside = (id, src) => {
    if (!undersides.has(id)) {
      const g = src.clone().scale(1, -2.6, 1), ix = Array.from(g.index ? g.index.array : range(0, g.attributes.position.count - 1));
      for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
      g.setIndex(ix); g.computeVertexNormals(); undersides.set(id, g);
    }
    return undersides.get(id);
  };
  const QUARTER = RISE / 2, spiralRise = (lx, lz) => 1 - Math.max(0, Math.min(1, Math.atan2(lx + 1, 1 - lz) / (Math.PI / 2)));   // 0 at the foot of a quarter turn, 1 at its top
  const helix = g => { g = g.clone(); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + spiralRise(p.getX(i), p.getZ(i)) * QUARTER / T); return g; };
  const curveGeo = models.get('roads/road-curve'), helixTop = curveGeo.map(p => helix(p.geometry)), helixUnder = helix(underside('roads/road-curve', curveGeo[0].geometry));
  // Ramps between decks: keep the road surface, drop the solid wedge and hang a slim slab under it
  const slim = () => {
    const src = models.get('roads/road-slant-curve')[0].geometry.toNonIndexed(), hm = heightmap('roads/road-slant-curve'), prof = x => sampleHeight(hm, Math.max(-.999, Math.min(.999, x)), .2) - .01, P = [], N = [], W = [], p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv;
    for (let i = 0; i < p.count; i += 3) if ([0, 1, 2].every(j => p.getY(i + j) > prof(p.getX(i + j)) - .035)) for (let j = i; j < i + 3; j++) { P.push(p.getX(j), p.getY(j), p.getZ(j)); N.push(n.getX(j), n.getY(j), n.getZ(j)); W.push(u.getX(j), u.getY(j)); }
    const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); top.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); top.setAttribute('uv', new THREE.Float32BufferAttribute(W, 2));
    const q = [], quad = (a, b, c, d) => q.push(...a, ...b, ...c, ...a, ...c, ...d), lo = x => prof(x) - .055, hi = x => prof(x) + .02, m = 24;
    for (let i = 0; i < m; i++) { const a = -1 + 2 * i / m, b = -1 + 2 * (i + 1) / m; quad([a, lo(a), -.5], [b, lo(b), -.5], [b, lo(b), .5], [a, lo(a), .5]); quad([a, lo(a), .5], [b, lo(b), .5], [b, hi(b), .5], [a, hi(a), .5]); quad([b, lo(b), -.5], [a, lo(a), -.5], [a, hi(a), -.5], [b, hi(b), -.5]); }
    const under = new THREE.BufferGeometry(); under.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); under.computeVertexNormals(); return { top, under };
  };
  let slimRamp;
  const floating = p => p.spiral || p.cells.some(c => (net.top.get(c) || 0) < p.layer);
  for (const p of net.pieces) {
    const id = 'roads/' + (p.spiral ? 'road-curve' : p.name); p.y = (p.spiral ? p.y0 : p.layer) * RISE;
    place(wx(p.x), p.y, wz(p.z), p.k, T);
    if (p.spiral) { curveGeo.forEach((q, i) => inst.addGeometry('helix' + i, helixTop[i], material('roads', q.slot, 'road'), M)); inst.addGeometry('helix-under', helixUnder, flatMat, M, CONCRETE); }
    else if (p.ramp && p.layer && floating(p)) { slimRamp ??= slim(); inst.addGeometry('slim', slimRamp.top, material('roads', models.get(id)[0].slot, 'road'), M); inst.addGeometry('slim-under', slimRamp.under, flatMat, M, CONCRETE); }
    else {
      inst.add(id, M, 'road');
      if (p.layer && floating(p) && !p.ramp) inst.addGeometry('under-' + id, underside(id, models.get(id)[0].geometry), flatMat, M, CONCRETE);
    }
    if (!hmaps.has(id)) hmaps.set(id, heightmap(id));
    p.h = hmaps.get(id); for (const c of p.cells) at(c, p);
    if (p.layer && !p.ramp && !p.spiral && p.name !== 'road-curve' && floating(p)) { for (const c of p.cells) at(c, { floor: p.y, kind: 'road' }); if (p.name === 'road-bend' || p.name === 'road-end-round') block(wx(p.x), p.y - .5, wz(p.z), T, .48, T, CONCRETE); }   // rounded tiles leave open corners
  }

  // ------------------------------------------------- the lie of the land
  const land = new Set(), grass = new Set(), plates = [];   // plates: [level, x, z] flat ground beside the roads
  const PARKS = [[28, 22, 32, 27], [5, 22, 8, 27], [46, 22, 52, 27], [28, 2, 32, 7], [40, 35, 49, 38], [54, -3, 59, 3], [-10, 9, -6, 13], [61, 22, 66, 27], [-4, 35, 3, 38], [21, 9, 23, 13], [11, 73, 16, 79], [31, 78, 39, 79], [25, -41, 28, -39], [36, -37, 39, -35]];
  const HILL_PARKS = [[3, 58, 9, 62, 14], [2, -6, 27, -4, 30], [1, 3, -10, 5, -8], [1, -4, -14, -1, -11], [2, 40, 17, 41, 19], [1, 54, 6, 54, 19], [1, 59, 19, 66, 19], [3, 27, 71, 33, 73], [2, 23, 69, 26, 71], [2, 34, 73, 37, 75], [1, 31, -41, 33, -35], [2, 44, -41, 46, -35]];
  const inCity = (x, z) => z > 40 ? x > 10 && x < 45 && z > 64 && z < 80 : z < -20 ? x > 24 && x < 48 && z > -42 && z < -34 : x > -11 && x < 67 && z > -15 && z < 39 && !(x < -5 && z < -11) && !(x > 60 && z < -11);
  const lawn = (l, x, z) => l ? HILL_PARKS.some(([q, a, b, c, d]) => q === l && x >= a && x <= c && z >= b && z <= d) : !inCity(x, z) || PARKS.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d);
  const cellKey = (l, x, z) => l * 1e6 + key(x, z), flatCell = new Map();
  // A patchwork of neighbourhoods: Downtown, Shops, Homes and Works, each turning up in many places and never beside itself for long
  const seeds = ['HWSHDSHW', 'SDHSWHSD', 'WHSDSDHS', 'HSWDDSWH', 'SWHSWHDS', 'WSDHSWSH'].flatMap((row, j) => [...row].map((kind, i) => ({ kind, x: [-7, 3, 13, 23, 33, 43, 53, 63][i] + ((i * 7 + j * 5) % 5 - 2) * .9, z: [-11, -2, 7, 16, 25, 34][j] + ((i * 3 + j * 11) % 5 - 2) * .7, tint: (i * 5 + j * 3) % 12 })));
  seeds.push(...[['H', 14, 67], ['S', 25, 65.5], ['D', 36, 65.5], ['H', 43, 68], ['S', 43, 77], ['H', 25, 78.5], ['H', 20, 70], ['S', 36, 70], ['D', 28, -36], ['H', 28, -40], ['S', 38, -40], ['H', 46, -36]].map(([kind, x, z], i) => ({ kind, x, z, tint: i * 5 % 12 })));   // the islands are for living and shopping, with no works
  const nearest = (x, z, up) => { let b = null, m = 1e9; for (const s of seeds) { if ((s.z > 50) !== (z > 50) || (s.z < -20) !== (z < -20)) continue; const d = Math.hypot(s.x - x, (s.z - z) * 1.1); if (d < m) { m = d; b = s; } } return up && b.kind === 'W' ? { ...b, kind: 'H' } : b; };
  const hoods = new Map(), hood = (l, x, z) => hoods.get(cellKey(l, x, z)), kindAt = (l, x, z) => hood(l, cellX(x), cellZ(z))?.kind || 'W';
  const tops = new Quads(), walls = new Quads(), t = T / 2, GREEN = col(0x7fb35a), PAVE = col(0xa7abc4), KERB = col(0xc3c5e4), WARM = col(0xb9b0b4), TURF = col(0x8bbd62), PLAZA = col(0xb4b2c2);
  for (const poly of polys) { const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]); for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++) if ([-.5, .5].every(a => [-.5, .5].every(b => insidePolygon(x + a, z + b, poly)))) land.add(key(x, z)); }
  const cellsAll = [...new Set([...land, ...net.top.keys()])];
  {   // whole blocks share one character; only very large ones are divided
    const flat = k => { const [x, z] = unkey(k), l = topAt(x, z); return !roadAt(l, x, z) && !lawn(l, x, z); }, seen = new Set();
    for (const k0 of cellsAll) if (!seen.has(k0) && flat(k0)) {
      const l = topAt(...unkey(k0)), block = [k0]; seen.add(k0);
      for (const k of block) { const [x, z] = unkey(k); for (let d = 0; d < 4; d++) { const n = key(x + DX[d], z + DZ[d]); if (!seen.has(n) && (land.has(n) || net.top.has(n)) && topAt(x + DX[d], z + DZ[d]) === l && flat(n)) { seen.add(n); block.push(n); } } }
      const mx = block.reduce((a, k) => a + unkey(k)[0], 0) / block.length, mz = block.reduce((a, k) => a + unkey(k)[1], 0) / block.length, one = block.length < 60 && nearest(mx, mz, l);
      for (const k of block) { const [x, z] = unkey(k); hoods.set(cellKey(l, x, z), one || nearest(x, z, l)); }
    }
  }
  const WALK = 2.4;   // pavement in front of lawns
  const local = (p, x, z) => { const dx = x / T - (p.x - CX), dz = z / T - (p.z - CZ), c = COS[p.k], s = SIN[p.k]; return [dx * c - dz * s, dx * s + dz * c]; };
  const sweeps = p => p.spiral && p.h, spiralY = (p, x, z) => { const [lx, lz] = local(p, x, z), h = sampleHeight(p.h, lx, lz); return h < 0 ? 99 : p.y + h * T + spiralRise(lx, lz) * QUARTER; };
  /** Does an open road or the foot of a spiral lie on the ground (height y) at this spot? There the turf and paving, which stand a kerb higher, have to make way. */
  const laid = (x, z, y) => (overs.get(key(cellX(x), cellZ(z))) || []).some(o => { const q = onFlow(o.flow, o.a, o.b, x, z); return q && Math.abs(q[0] - y) < 1; }) || (surfaces.get(key(cellX(x), cellZ(z))) || []).some(p => sweeps(p) && Math.abs(spiralY(p, x, z) - y) < 1);
  /** One tile of flat ground: turf or paving, with a pavement along any road beside it and a kerb. */
  const plate = (k, l, x, z, c) => {
    const X = wx(x), Z = wz(z), y = l * RISE;
    const soft = c === GREEN || c === TURF, near = (a, b) => soft && (!!roadAt(l, x + a, z + b) || laid(X + a * T, Z + b * T, y)), xs = [X - t, X - t + WALK, X + t - WALK, X + t], zs = [Z - t, Z - t + WALK, Z + t - WALK, Z + t];
    const walk = [0, 1, 2].map(j => [0, 1, 2].map(i => near(i - 1, 0) && i !== 1 || near(0, j - 1) && j !== 1 || near(i - 1, j - 1) && i !== 1 && j !== 1));
    const S = .8, n = T / S, spot = i => (i + .5) * S - t, cut = (overs.has(k) || surfaces.get(k)?.some(sweeps)) && range(0, n * n - 1).some(i => laid(X + spot(i % n), Z + spot(Math.floor(i / n)), y)), third = i => i < 3 ? 0 : i >= n - 3 ? 2 : 1;
    at(k, { floor: y + CURB, cut, kind: soft ? 'grass' : 'paved', walk: walk.flat().some(Boolean) && { walk, X, Z } }); plates.push([l, x, z]); flatCell.set(cellKey(l, x, z), c === GREEN ? 'grass' : c === TURF ? 'yard' : 'paved');
    if (cut) {
      if (l) tops.up(X - t, Z - t, X + t, Z + t, y - .05, WARM); for (let j = 0; j < n; j++) for (let i = 0; i < n;) { const of = i => laid(X + spot(i), Z + spot(j), y) ? 0 : walk[third(j)][third(i)] ? 2 : 1, w = of(i), i0 = i; while (i < n && of(i) === w) i++; if (w) tops.up(X - t + i0 * S, Z - t + j * S, X - t + i * S, Z - t + (j + 1) * S, y + CURB - .012, w === 2 ? (l ? WARM : PAVE) : c); }
    } else if (walk.flat().some(Boolean)) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) tops.up(xs[i], zs[j], xs[i + 1], zs[j + 1], y + CURB - .012, walk[j][i] ? (l ? WARM : PAVE) : c); else tops.up(X - t, Z - t, X + t, Z + t, y + CURB - .012, c);
    for (let d = 0; d < 4; d++) { const nx = x + DX[d], nz = z + DZ[d]; if (roadAt(l, nx, nz) || (!l && !land.has(key(nx, nz))) || net.decks[l].has(k) && !floorAt(l, nx, nz)) {
      const y0 = y - .06, y1 = y + CURB - .012, tint = soft ? KERB : c, p = (u, h) => [X + DX[d] * t + DZ[d] * u, h, Z + DZ[d] * t - DX[d] * u]; if (!cut) { tops.side(x, z, d, y0, y1, tint); continue; }
      for (let i = 0; i < n; i++) if (!laid(X + DX[d] * (t - .1) + DZ[d] * spot(i), Z + DZ[d] * (t - .1) - DX[d] * spot(i), y)) { const a = spot(i) - S / 2, b = a + S; tops.add(p(a, y1), p(a, y0), p(b, y0), p(b, y1), [DX[d], 0, DZ[d]], tint); } } }
  };
  for (const k of cellsAll) {
    const [x, z] = unkey(k), top = topAt(x, z), X = wx(x), Z = wz(z);
    for (let l = 0; l <= top; l++) {
      const road = roadAt(l, x, z), hollow = l < top;
      if (hollow && !road) continue;                       // solid hill
      const y = l * RISE, zone = hood(l, x, z)?.kind, c = lawn(l, x, z) ? GREEN : zone === 'H' ? TURF : l ? WARM : zone === 'D' || zone === 'S' ? PLAZA : PAVE;
      if (road) { at(k, { floor: y, kind: 'paved' }); if (l) tops.up(X - t, Z - t, X + t, Z + t, y - .05, WARM); }
      else {
        plate(k, l, x, z, c);
      }
    }
    for (let l = 0; l < top; l++) {
      const y0 = l * RISE, y1 = y0 + RISE, c = hillColour(x, z);
      if (solidAt(l, x, z)) {
        let open = false;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d], nz = z + DZ[d]; if (solidAt(l, nx, nz)) continue; open = true;
          walls.side(x, z, d, y0 - .1, roadAt(l + 1, x, z) || laid(X + DX[d] * (t - .1), Z + DZ[d] * (t - .1), y1) ? y1 - .05 : y1 + CURB - .012, c);   // never up through a road that leaves the hill
          const inside = topAt(nx, nz) > l, ex = X + DX[d] * t, ez = Z + DZ[d] * t, w = d % 2 ? T : .5, dp = d % 2 ? .5 : T, ramp = roadAt(l, nx, nz)?.ramp;
          if (inside || ramp) continue;
          // Cornice, pilasters and, on some stretches, rooms dug into the hillside
          block(ex + DX[d] * .1, y1 - .75, ez + DZ[d] * .1, w, .8, dp, CREAM);
          const ox = DZ[d] * (t - .6), oz = -DX[d] * (t - .6); block(ex + ox, y0, ez + oz, d % 2 ? 1.1 : .7, RISE - .75, d % 2 ? .7 : 1.1, CREAM);
          if ((x * 5 + z * 3 + l * 7) % 5 < 3) for (const o of [-4.2, 0, 4.2]) {
            const gx = ex + DZ[d] * (o - .5), gz = ez - DX[d] * (o - .5);
            block(gx, y0 + 1.7, gz, d % 2 ? 3 : .3, 3.7, d % 2 ? .3 : 3, null, glassMat); block(gx + DX[d] * .12, y0 + 1.3, gz + DZ[d] * .12, d % 2 ? 3.5 : .4, .4, d % 2 ? .4 : 3.5, CREAM, flatMat, SMALL);
            block(gx + DX[d] * .35, y0 + 5.4, gz + DZ[d] * .35, d % 2 ? 3.5 : .9, .3, d % 2 ? .9 : 3.5, o ? RED : DARK, flatMat, SMALL);
          }
        }
        if (open) solid.box(X - t, Z - t, X + t, Z + t, y0 - 1, y1 - 1.2);
      } else {   // a road runs through the hill here
        walls.down(X - t, Z - t, X + t, Z + t, y1 - SLAB, CONCRETE);
        block(X, y1 - SLAB - .22, Z, roadAt(l, x, z).k % 2 ? .5 : 7, .24, roadAt(l, x, z).k % 2 ? 7 : .5, null, stripMat);
        bulbs.push({ x: X, y: y1 - SLAB - .5, z: Z, always: true, s: 3.2 }); lamps.push({ x: X, z: Z, level: l, power: .95, radius: 15 });
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d], nz = z + DZ[d]; if (topAt(nx, nz) > l) continue;
          const ex = X + DX[d] * (t - .35), ez = Z + DZ[d] * (t - .35);
          block(ex, y1 - 2.3, ez, d % 2 ? T : 1.1, 2.35, d % 2 ? 1.1 : T, CREAM); block(ex + DX[d] * .5, y1 - 2.3, ez + DZ[d] * .5, d % 2 ? T : .3, .5, d % 2 ? .3 : T, RED, flatMat);
          for (const o of [-1, 1]) block(ex + DZ[d] * o * (t - .15), y0, ez + DX[d] * o * (t - .15), d % 2 ? .9 : 1.3, RISE - 2.3, d % 2 ? 1.3 : .9, CREAM);
        }
      }
    }
  }
  net.decks.forEach((d, l) => { for (const k of d) {   // parks on stilts over the water
    const [x, z] = unkey(k), X = wx(x), Z = wz(z), y = l * RISE; if (roadAt(l, x, z)) continue; plate(k, l, x, z, GREEN); block(X, y - 1.1, Z, T, 1.12, T, CONCRETE);
  } });
  buildGround(scene, polys, tops); walls.mesh(scene, wallMat, true);

  const nothing = { y: WATER - 2, kind: 'water' };
  for (const [k, list] of overs) for (const o of list) at(k, o);
  /** Highest surface at (x, z) that is not above yMax. */
  const ground = (x, z, yMax) => {
    const list = surfaces.get(key(cellX(x), cellZ(z))); let y = -99, kind = '';
    if (list) for (const p of list) {
      if (p.floor !== undefined) { if (p.cut && laid(x, z, p.floor - CURB)) continue; if (p.floor <= yMax && p.floor > y) { y = p.floor; kind = p.kind; if (p.walk) { const f = v => v < WALK - t ? 0 : v > t - WALK ? 2 : 1; if (p.walk.walk[f(z - p.walk.Z)][f(x - p.walk.X)]) kind = 'paved'; } } continue; }
      if (p.flow) { if (p.low > yMax) continue; const q = onFlow(p.flow, p.a, p.b, x, z); if (q) { const Y = q[0] + (Math.abs(q[1]) > .4 * T ? .02 : .01) * T; if (Y <= yMax && Y > y) { y = Y; kind = 'road'; } } continue; }
      if (p.y > yMax) continue;
      const [lx, lz] = local(p, x, z), h = sampleHeight(p.h, lx, lz); if (h < 0) continue;
      const Y = p.y + h * T + (p.spiral ? spiralRise(lx, lz) * QUARTER : 0); if (Y <= yMax && Y > y) { y = Y; kind = 'road'; }
    }
    if (y > -99) return { y, kind };
    return onLand(x / T + CX, z / T + CZ) ? { y: 0, kind: 'paved' } : nothing;
  };
  /** Lowest thing overhead, so the camera never pokes through a deck or tunnel roof. */
  const ceiling = (x, z, y) => {
    const cx = cellX(x), cz = cellZ(z), k = key(cx, cz); let c = 1e9; const top = topAt(cx, cz);
    for (let l = 0; l < top; l++) { const v = (l + 1) * RISE - SLAB; if (v > y && roadAt(l, cx, cz)) c = Math.min(c, v); }
    for (const p of surfaces.get(k) || []) if (p.floor === undefined && !p.flow && !p.ramp && p.y - .5 > y) c = Math.min(c, p.y - .5);
    if (overs.has(k)) { const h = flowAt(x, z, 0, y + DECK); if (h !== null) c = Math.min(c, h - DECK); }
    if (net.decks[1].has(k) && RISE - 1.2 > y) c = Math.min(c, RISE - 1.2);
    if (rails.has(k)) for (const l of lines) for (let i = 0; i < l.N; i += 3) { const q = l.P[i]; if (q[1] - UNDER > y && Math.abs(q[0] - x) < 3.4 && Math.abs(q[2] - z) < 3.4) c = Math.min(c, q[1] - UNDER - .3); }
    return c;
  };

  // --------------------------------------------------------------- barriers
  const bar = (() => {   // one side of the kit's barrier, laid along +x with the road on +z
    const g = models.get('roads/road-straight-barrier')[0].geometry.toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, P = [], N = [], W = [];
    for (let i = 0; i < p.count; i += 3) {
      if ((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) < 0) continue;
      for (let j = i; j < i + 3; j++) { P.push(p.getZ(j), p.getY(j), 0.5 - p.getX(j)); N.push(n.getZ(j), n.getY(j), -n.getX(j)); W.push(uv.getX(j), uv.getY(j)); }
    }
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(W, 2));
    return o;
  })();
  const barrier = (a, b, variant, y0, extra = 0, over = 0) => {    // a, b: world points with the road to the right of a->b
    const d = b.clone().sub(a), flat = Math.hypot(d.x, d.z), n = V(-d.z / flat, 0, d.x / flat), mid = a.clone().add(b).multiplyScalar(0.5);
    M.makeBasis(d.clone().multiplyScalar(1 + extra / flat), V(0, T, 0), n.clone().multiplyScalar(T)).setPosition(mid);
    inst.addGeometry('bar', bar, material('roads', 'colormap', variant), M, null, MID);
    const o = 0.025 * T; solid.segment(a.x + n.x * o, a.z + n.z * o, b.x + n.x * o, b.z + n.z * o, 0.024 * T, y0, Math.max(a.y, b.y) + 0.08 * T + over);
  };
  const outerArc = range(0, 14).map(i => i / 14 * Math.PI / 2).map(a => [-1 + 2 * Math.sin(a), 1 - 2 * Math.cos(a)]), innerArc = range(0, 10).map(i => (1 - i / 10) * Math.PI / 2).map(a => [-1 + Math.sin(a), 1 - Math.cos(a)]);
  const rampLines = [range(0, 16).map(i => [-1 + i / 8, -.504]), range(0, 16).map(i => [1 - i / 8, .504])];
  for (const p of net.pieces) {
    const onHill = !floating(p); if (!(p.ramp || p.spiral || (p.layer && p.name === 'road-curve' && !onHill))) continue;
    const c = COS[p.k], s = SIN[p.k];
    const pt = ([lx, lz]) => V(wx(p.x) + (lx * c + lz * s) * T, p.y + (p.ramp ? sampleHeight(p.h, Math.max(-.999, Math.min(.999, lx)), 0.2) * T - 0.01 * T : p.spiral ? spiralRise(lx, lz) * QUARTER : 0), wz(p.z) + (-lx * s + lz * c) * T);
    for (const l of p.ramp ? rampLines : [outerArc, innerArc]) for (let i = 1; i < l.length; i++) barrier(pt(l[i - 1]), pt(l[i]), 'variation-a', p.spiral && p.y0 === p.layer ? p.y - 8 : p.y - 1, p.ramp ? 0 : 0.12);
    if (p.ramp) { const a = pt([1, -.5]), b = pt([1, .5]); solid.segment(a.x, a.z, b.x, b.z, 0.3, p.y - 1, p.y + RISE - 1.2); }
  }
  // Railings along every edge of every raised floor
  for (let l = 1; l < LEVELS; l++) {
    for (const k of new Set([...net.covered[l].keys(), ...net.top.keys(), ...net.decks[l]])) {
      const [x, z] = unkey(k); if (!floorAt(l, x, z) || roadAt(l, x, z)?.ramp) continue;
      const bits = net.conn[l].get(k) || 0, hill = topAt(x, z) >= l;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], nz = z + DZ[d]; if (bits & 1 << d || floorAt(l, nx, nz) || solidAt(l, nx, nz)) continue;
        const deckCurve = roadAt(l, nx, nz); if (deckCurve && !deckCurve.ramp && (net.conn[l].get(key(nx, nz)) || 0) & 1 << (d + 2) % 4) continue;
        const ex = wx(x) + DX[d] * t, ez = wz(z) + DZ[d] * t, tx = DZ[d] * t, tz = -DX[d] * t, y = l * RISE;
        barrier(V(ex + tx, y, ez + tz), V(ex - tx, y, ez - tz), hill && !roadAt(l, x, z) ? '' : 'variation-a', y - 1);
      }
    }
  }
  for (const poly of polys) for (let i = 0; i < poly.length; i++) {   // quay wall round the whole coast
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], len = Math.hypot(bx - ax, bz - az); if (len < 1e-6) continue;
    const n = Math.max(1, Math.round(len)), f = t => V(wx(ax + (bx - ax) * t), -0.02, wz(az + (bz - az) * t));
    for (let j = 0; j < n; j++) { const m = f((j + .5) / n), low = q => { const h = flowAt(q.x, q.z); return h !== null && h < 3; }; if (low(m)) continue; const a = f(j / n), b = f((j + 1) / n); if (!low(a) && !low(b)) { barrier(a, b, '', -4, len < 1 ? 0.1 : 0); continue; }   // open where a road goes out to sea
      const cut = (p, q) => { let u = 0, v = 1; for (let i = 0; i < 12; i++) { const c = (u + v) / 2; if (low(p.clone().lerp(q, c))) v = c; else u = c; } return p.clone().lerp(q, u); }; if (low(b)) barrier(a, cut(a, b), '', -4); else barrier(cut(b, a), b, '', -4); }
  }

  // ------------------------------- free space, tracked separately per level
  const G = 2, OX = -1008, OZ = -1104, GW = 1056, occ = range(0, LEVELS - 1).map(() => new Uint8Array(GW * GW).fill(1)), room = range(0, LEVELS - 1).map(() => new Uint8Array(GW * GW).fill(255));   // blocked cells, and the headroom above each
  const cells = (l, x0, z0, x1, z1, f) => { const o = occ[l]; for (let j = Math.floor((z0 - OZ) / G); j < Math.ceil((z1 - OZ) / G); j++) for (let i = Math.floor((x0 - OX) / G); i < Math.ceil((x1 - OX) / G); i++) if (i >= 0 && j >= 0 && i < GW && j < GW && f(o, j * GW + i) === false) return false; return true; };
  const keep = (l, x0, z0, x1, z1) => cells(l, x0, z0, x1, z1, (o, q) => { o[q] = 1; });
  const free = (l, x0, z0, x1, z1, h = 0) => cells(l, x0, z0, x1, z1, (o, q) => !o[q] && room[l][q] >= h);
  const headroom = (l, x0, z0, x1, z1) => { let h = 255; cells(l, x0, z0, x1, z1, (o, q) => { h = Math.min(h, room[l][q]); }); return h; };
  for (const [l, x, z] of plates) cells(l, wx(x) - t, wz(z) - t, wx(x) + t, wz(z) + t, (o, q) => { o[q] = 0; });
  for (const p of net.pieces) for (const c of p.cells) {
    const [x, z] = unkey(c), base = topAt(x, z), m = 1.5;
    for (let l = 0; l < LEVELS; l++) {
      const a = [wx(x) - t - m, wz(z) - t - m, wx(x) + t + m, wz(z) + t + m]; if (p.spiral || (p.ramp && l === p.layer)) keep(l, ...a);
      else if (l < p.layer) cells(l, ...a, (o, q) => { room[l][q] = Math.min(room[l][q], (p.layer - l) * RISE - 1.6); });
    }
  }
  for (const f of flows) for (let i = 0; i <= f.N; i++) {   // nothing may reach up into an open road, or stand where it comes down
    const x = f.X[i], z = f.Z[i], w = HALF + 1.2; for (let l = 0; l < LEVELS && l * RISE < f.Y[i] + 5; l++) { const h = f.Y[i] - DECK - .6 - l * RISE; cells(l, x - w, z - w, x + w, z + w, (o, q) => { if (h < 2.5) o[q] = 1; else room[l][q] = Math.min(room[l][q], h); }); }
  }
  for (const line of lines) {
    const under = (x, z, w, y) => { for (let l = 0; l < LEVELS && l * RISE < y; l++) cells(l, x - w, z - w, x + w, z + w, (o, q) => { room[l][q] = Math.min(room[l][q], Math.max(0, y - UNDER - 1 - l * RISE)); }); };
    line.P.forEach(([x, y, z], i) => { if (i % 3 === 0) under(x, z, 4.4, y); }); for (const st of line.stations) for (const c of st.cells) under(c.x, c.z, 8, st.y);
  }
  for (const [l, x, z] of plates) for (let d = 0; d < 4; d++) {   // keep off cliff edges and hill faces
    const nx = x + DX[d], nz = z + DZ[d], m = 1.3; if (floorAt(l, nx, nz) || (!l && !solidAt(l, nx, nz))) continue;
    const ex = wx(x) + DX[d] * t, ez = wz(z) + DZ[d] * t; keep(l, ex - (d % 2 ? t : m), ez - (d % 2 ? m : t), ex + (d % 2 ? t : m), ez + (d % 2 ? m : t));
  }
  for (const [l, x, z, d] of LAUNCHES) for (let i = 1; i < 7; i++) keep(0, wx(x + DX[d] * i) - 11, wz(z + DZ[d] * i) - 11, wx(x + DX[d] * i) + 11, wz(z + DZ[d] * i) + 11);

  // ---------------------------------------------- columns under the decks
  const columns = [], note = (kind, X, Z, y0, y1, w, d = w) => columns.push({ kind, X, Z, y0, y1, w, d });   // every support, for checking in development
  const footing = (x, z) => onLand(x, z) ? topAt(Math.round(x), Math.round(z)) * RISE : WATER - 2.5;
  const reserve = (X, Z, w, base, y1) => { solid.box(X - w, Z - w, X + w, Z + w, base - 1, y1 - 1.5); for (let l = Math.max(0, Math.round(base / RISE)); l < LEVELS && l * RISE < y1; l++) keep(l, X - w - .3, Z - w - .3, X + w + .3, Z + w + .3); };
  const shaft = (X, Z, y0, y1) => { note('shaft', X, Z, y0, y1, 1.05); M.compose(V(X, (y0 + y1) / 2, Z), Q.identity(), V(1.05, y1 - y0, 1.05)); inst.addGeometry('drum', drum, flatMat, M, CONCRETE); block(X, y0, Z, 3, 1.1, 3, DARK); for (let y = y0 + 9; y < y1 - 5; y += RISE) block(X, y, Z, 2.35, .5, 2.35, CREAM); reserve(X, Z, 1.25, y0, y1); };
  const column = (x, z, y1) => {   // from whatever is below up to y1; short ones use the kit's pillar
    const y0 = footing(x, z), X = wx(x), Z = wz(z); if (y1 - y0 > 17) return shaft(X, Z, y0, y1 - .2);
    note('pillar', X, Z, y0, y1 - .1, 1.6); const n = Math.max(1, Math.round((y1 - y0) / RISE)), h = (y1 - .1 - y0) / n;
    for (let i = 0; i < n; i++) { M.compose(V(X, y0 + i * h, Z), Q.identity(), V(T, h / .5, T)); inst.add('roads/bridge-pillar-wide', M); } reserve(X, Z, 1.1, y0, y1);
  };
  const pylon = (x, z, y1, k) => {   // one slender pylon with outstretched arms carries a high deck
    const X = wx(x), Z = wz(z); shaft(X, Z, footing(x, z), y1 - 1.8); const w = (a, b) => k % 2 ? [a, b] : [b, a];
    note('arm', X, Z, y1 - 2.2, y1 - .4, k % 2 ? 6.2 : .95, k % 2 ? .95 : 6.2); { const [a, b] = w(12.4, 1.9); block(X, y1 - 1.25, Z, a, .85, b, CONCRETE); } { const [a, b] = w(7, 2.2); block(X, y1 - 2.2, Z, a, .95, b, CONCRETE); }
  };
  const between0 = (x, z, layer) => { for (let l = topAt(x, z); l < layer; l++) if (roadAt(l, x, z) && !(l === topAt(x, z) - 1)) return true; return inSpiral(x, z); };   // is there a road below this deck?
  const clearOfRoads = (x, z, layer) => [-.1, .1].every(a => [-.1, .1].every(b => { const i = Math.round(x + a), j = Math.round(z + b); for (let l = 0; l < layer; l++) if (roadAt(l, i, j) && l * RISE >= footing(x, z) - 1) return false; return !inSpiral(i, j); }));   // the foot must not stand in a road next door
  const onTrack = (x, z, y1) => { const X = wx(x), Z = wz(z), y0 = footing(x, z); return lines.some(l => l.P.some(q => q[1] - UNDER < y1 && q[1] + 5 > y0 && (q[0] - X) ** 2 + (q[2] - Z) ** 2 < 4.6 ** 2)); };   // trains pass here
  const pairOnTrack = (p, x, z) => [-.34, .34].some(e => onTrack(x + (p.k % 2 ? e : 0), z + (p.k % 2 ? 0 : e), p.y)), along = (p, n) => p.k % 2 ? [p.x, p.z + n] : [p.x + n, p.z];
  // A pylon every third tile; where a railway is in the way a neighbouring tile takes it
  const carry = (p, y1) => {
    const spots = [0, 1, -1].map(n => along(p, n)).filter(([x, z], i) => { const q = roadAt(p.layer, x, z); return !i || q && !q.ramp && !q.spiral && q.name !== 'road-curve' && !between0(x, z, p.layer); });
    const at = spots.find(([x, z]) => !onTrack(x, z, y1)); if (at) pylon(...at, y1, p.k);
  };
  for (const p of net.pieces) {
    if (!p.layer || p.spiral || !floating(p)) continue;
    if (p.ramp) { for (const o of [-.5, .5]) { const y = (sampleHeight(p.h, o - .07, .2) - .01) * T - .1;   // tops end inside the slab, measured at the lower edge of the cap
      const x = p.x + DX[p.k] * o, z = p.z + DZ[p.k] * o; if (!between0(x, z, p.layer)) for (const e of [-.34, .34]) column(x + DZ[p.k] * e, z + DX[p.k] * e, p.y + y); } continue; }
    const c = COS[p.k], s = SIN[p.k], q = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c], y1 = p.y;
    const high = (p.layer - topAt(Math.round(p.x), Math.round(p.z))) > 2;
    if (p.name === 'road-curve') { if (high) { for (const r of [1.5, 1.62]) { const [x, z] = q(-1 + r * Math.SQRT1_2, 1 - r * Math.SQRT1_2); if (between0(Math.round(x), Math.round(z), p.layer) || !clearOfRoads(x, z, p.layer)) continue; column(x, z, y1); break; } continue; } for (const r of [1.16, 1.84]) { const [x, z] = q(-1 + r * Math.SQRT1_2, 1 - r * Math.SQRT1_2); if (!between0(Math.round(x), Math.round(z), p.layer)) column(x, z, y1); } continue; }
    const under = between0(p.x, p.z, p.layer), side = [0, 1, 2, 3].some(d => between0(p.x + DX[d], p.z + DZ[d], p.layer));
    if (!under && high) { if (((p.k % 2 ? p.z : p.x) + 60) % 3 === 0) carry(p, y1); }
    else if (!under) { if (!pairOnTrack(p, p.x, p.z) && (side || (p.x + p.z) % 2 === 0 || [-1, 1].some(n => pairOnTrack(p, ...along(p, n))))) for (const l of [-.34, .34]) column(...q(0, l), y1); }
    else if (p.name === 'road-straight' && (p.x + p.z) % (high ? 4 : 2) === 0) {   // straddle the road below with a portal frame
      const legs = [-.68, .68].map(l => q(0, l)); if (legs.some(([x, z]) => { const a = Math.round(x), b = Math.round(z); return between0(a, b, p.layer) || roadAt(topAt(a, b), a, b) || roadAt(p.layer, a, b) || topAt(a, b) >= p.layer || !onLand(x, z); })) continue;
      for (const [x, z] of legs) column(x, z, y1 - .9); const [a, b] = q(0, 0); note('beam', wx(a), wz(b), y1 - 1.7, y1 - .35, p.k % 2 ? T * .78 : .95, p.k % 2 ? .95 : T * .78); block(wx(a), y1 - 1.7, wz(b), p.k % 2 ? T * 1.56 : 1.9, 1.35, p.k % 2 ? 1.9 : T * 1.56, CONCRETE);
    }
  }
  const piers = [], railCtx = { piers, scene, inst, block, shaft, solid, lamps, bulbs, keep, footing, glassMat, screenMat, flatMat, stripMat, V, Q, M, UP, colours: { CONCRETE, DARK, CREAM, RED }, land: (x, z) => onLand(x / T + CX, z / T + CZ), roadBelow: (x, z, y) => { const h = flowAt(x, z, 1.5); return h !== null && h < y; } , tileBelow: (x, z, y) => range(0, LEVELS - 1).some(l => l * RISE < y && roadAt(l, cellX(x), cellZ(z))) || inSpiral(cellX(x), cellZ(z)) }, overFlow = railCtx.roadBelow; railCtx.roadBelow = (x, z, y) => overFlow(x, z, y) || railCtx.tileBelow(x, z, y);
  for (const [i, line] of lines.entries()) layRails(railCtx, line, LINES[i].name);
  for (const k of net.decks[1]) { const [x, z] = unkey(k); if (roadAt(1, x, z) || (x + z * 2) % 4 || onTrack(x, z, RISE)) continue; column(x, z, RISE - 1); }
  const spare = (x, z, y) => !onTrack(x, z, y) && !railCtx.tileBelow(wx(x), wz(z), y - 1) && !flows.some(f => { const h = flowAt(wx(x), wz(z), 2); return h !== null && h < y - 3; });
  layFlows({ scene, inst, block, barrier, shaft, note, spare, footing, lamps, bulbs, solid, rnd, V, Q, M, UP, flatMat, stripMat, colours: { CONCRETE, DARK, CREAM, RED } }, flows);
  lighthouse(railCtx, wx(62), RISE, wz(65), 1); lighthouse(railCtx, wx(50.1), 0, wz(-44.1), 1.25);
  // Spiral ramps wind round a lit tower
  for (const s of net.spirals) {
    const X = wx(s.x), Z = wz(s.z), R = .95 * T, H = s.l1 * RISE + 15, y0 = s.l0 * RISE;
    const ring = (r, y, h, c, mat = flatMat) => { M.compose(V(X, y + h / 2, Z), Q.identity(), V(r, h, r)); inst.addGeometry('drum', drum, mat, M, c); };
    ring(R, y0, H - y0, CREAM); for (let y = y0 + RISE; y < H; y += RISE) { ring(R + .12, y + 5.1, 1.7, null, glassMat); ring(R + .3, y + 4.4, .45, RED); }
    ring(R + 1, H, 1, CONCRETE); ring(R * .62, H + 1, 7, CREAM); ring(R * .62 + .15, H + 3, 2.4, null, glassMat); ring(R * .7, H + 8, .8, RED);
    solid.circle(X, Z, R, y0 - 1, H + 9);
    for (const p of net.pieces) if (p.spiral && p.cells.some(c => { const [x, z] = unkey(c); return x >= s.X && x <= s.X + 3 && z >= s.Z && z <= s.Z + 3; })) for (const a of [.25, .75]) {
      const th = (p.k + a) * Math.PI / 2, x = X + Math.cos(th) * (R + .3), z = Z - Math.sin(th) * (R + .3), y = p.y + a * QUARTER + 5, l0 = Math.floor((y - 5 + .7) / RISE);
      bulbs.push({ x, y, z, s: 4 }); for (const l of new Set([l0, Math.min(LEVELS - 1, Math.floor((y - 5 + 3) / RISE))])) lamps.push({ x: X + Math.cos(th) * 1.45 * T, z: Z - Math.sin(th) * 1.45 * T, level: l, power: .75, radius: 17 });
    }
    for (let i = 0; i < 9; i++) { const a = i / 8 * 1.25, y1 = y0 + a / (Math.PI / 2) * QUARTER, r = 1.98 * T; if (y1 > y0 + .2) block(X + Math.cos(a) * r, y0 - .2, Z - Math.sin(a) * r, .5, y1 - y0 + .1, 5.2, CONCRETE, flatMat, MID, a); }   // skirt under the foot
  }

  // -------------------------------------------------------------- buildings
  const foot = new Map(), smoke = [], built = [];
  const box = new Map(), bb = id => { if (!box.has(id)) box.set(id, bounds(id)); return box.get(id); };
  const rect = (b, k, s) => { const c = COS[k], n = SIN[k], X = [b.min.x, b.max.x].flatMap(x => [b.min.z, b.max.z].map(z => [(x * c + z * n) * s, (-x * n + z * c) * s])); const xs = X.map(p => p[0]), zs = X.map(p => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]; };
  const collideModel = (id, x, z, k, s, y, h) => {
    if (!foot.has(id)) foot.set(id, footprint(id));
    for (const [a, b, c, d] of foot.get(id)) { const r = rect({ min: { x: a, z: b }, max: { x: c, z: d } }, k, s); solid.box(x + r[0], z + r[1], x + r[2], z + r[3], y - 1, y + h); }
  };
  const chimneyTop = id => { let y = bb(id).max.y, n = 0, sx = 0, sz = 0; for (const { geometry: { attributes: { position: p } } } of models.get(id)) for (let i = 0; i < p.count; i++) if (p.getY(i) > y - 0.015) { sx += p.getX(i); sz += p.getZ(i); n++; } return [sx / n, y, sz / n]; };
  const puff = (id, x, y, z, k, s, size) => { const [a, h, b] = chimneyTop(id), c = COS[k], n = SIN[k]; smoke.push([x + (a * c + b * n) * s, y + h * s, z + (-a * n + b * c) * s, size]); };
  const SMOKERS = { 'industrial/building-f': 1, 'industrial/building-l': 1.1, 'industrial/building-n': 0.7 };
  const TINT = { S: ['', 'variation-a', 'variation-b'], D: ['', '', 'variation-a', '', 'variation-b'], H: ['', 'variation-a', 'variation-b', 'variation-c'] };
  /** Each neighbourhood has a favourite colour scheme, with a few exceptions. */
  const scheme = (h, kit) => { if (kit === 'industrial') return h.tint % 2 ? pick(['variation-b', 'variation-b', '']) : pick(['variation-a', '', 'variation-c', 'variation-b']); const v = TINT[kit === 'suburban' ? 'H' : h.kind === 'D' ? 'D' : 'S']; return rnd() < .68 ? v[h.tint % v.length] : pick(v); };
  const open = (l, u, v, want = 'paved') => flatCell.get(cellKey(l, cellX(u), cellZ(v))) === want;
  // One skyscraper has a bare flank: it gets window strips like those on its front
  const bare = SKY[4], flank = (() => { const m = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), c = new THREE.Raycaster(new THREE.Vector3(3, 2, .2), new THREE.Vector3(-1, 0, 0)); let d = 9; for (const p of models.get(bare)) { m.geometry = p.geometry; const h = c.intersectObject(m)[0]; if (h) d = Math.min(d, h.distance); } return 3 - d; })();
  const dress = (x, y, z, k, s, sy) => {
    const put = (u, v, y0, w, h, d, c, mat) => block(x + COS[k] * u + SIN[k] * v, y + y0, z - SIN[k] * u + COS[k] * v, d, h, w, c, mat, undefined, k * Math.PI / 2), X = flank * s, FRAME = new THREE.Color(0x5d5c74);
    for (const v of [-.36, -.12, .12, .36]) put(X, v * s, .72 * sy, .15 * s, 3.05 * sy, .34, FRAME, flatMat);
    for (const v of [-.36, -.12, .12, .36]) for (let i = 0; i < 9; i++) put(X + .06, v * s, (.76 + i * .333) * sy, .1 * s, .3 * sy, .34, null, glassMat);
  };
  const putBuilding = (id, x, z, k, s, l, sy = s) => {
    const h0 = hood(l, cellX(x), cellZ(z)), kit = id.split('/')[0], y0 = l * RISE + CURB, h = bb(id).max.y * sy, sky = SKY.includes(id) || id.endsWith('commercial/building-m');
    place(x, y0, z, k, s, sy); inst.add(id, M, scheme(h0, kit)); if (id === bare) dress(x, y0, z, k, s, sy); place(x, y0, z, k, s, sy); collideModel(id, x, z, k, s, y0, h);
    const r = rect(bb(id), k, s); built.push({ x0: x + r[0], z0: z + r[1], x1: x + r[2], z1: z + r[3], y0, y1: y0 + h, l, tower: sky, links: 0, id, matrix: M.clone() });
    if (h > 45) bulbs.push({ x, y: y0 + h + .8, z, s: 4, red: true });
    if (SMOKERS[id]) puff(id, x, y0, z, k, s, SMOKERS[id]);
  };
  const front = [];
  for (let l = 0; l < LEVELS; l++) for (const k of net.conn[l].keys()) { const [x, z] = unkey(k); for (let d = 0; d < 4; d++) if (flatCell.has(cellKey(l, x + DX[d], z + DZ[d]))) for (const o of [-.375, -.125, .125, .375]) front.push([x, z, d, o, l]); }
  for (let i = front.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [front[i], front[j]] = [front[j], front[i]]; }
  const big = 'abcdefglmqrt'.split('').map(c => 'industrial/building-' + c), small = 'dhijknopst'.split('').map(c => 'industrial/building-' + c);
  const tryBuild = (id, x, z, d, o, set, l, s = B, sy = s) => {
    const k = (d + 5) % 4, r = rect(bb(id), k, s), edge = t + set;   // model fronts face -z
    const reach = d === 0 ? -r[0] : d === 2 ? r[2] : d === 3 ? -r[1] : r[3];
    const X = wx(x) + DX[d] * (edge + reach) + (d % 2 ? o * T - (r[0] + r[2]) / 2 : 0), Z = wz(z) + DZ[d] * (edge + reach) + (d % 2 ? 0 : o * T - (r[1] + r[3]) / 2);
    const a = [X + r[0], Z + r[1], X + r[2], Z + r[3]], m = 0.9;
    if (![[0, 1], [2, 1], [0, 3], [2, 3]].every(([i, j]) => open(l, a[i], a[j])) || !free(l, a[0] - m, a[1] - m, a[2] + m, a[3] + m, bb(id).max.y * sy + .5)) return false;
    keep(l, a[0] - m, a[1] - m, a[2] + m, a[3] + m); putBuilding(id, X, Z, k, s, l, sy); return true;
  };
  // Homes: a front path, a drive if there is a garage, a fenced back garden with trees
  const CAR = 1.5, garden = []; let homes = 0;
  const parkedCars = [], park = (id, x, z, k, y) => parkedCars.push({ id, x, y, z, yaw: k * Math.PI / 2 });   // real vehicles: they can be pushed about
  const fence = (ax, az, bx, bz, y) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3.1)), yaw = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i < n; i++) { const f = (i + .5) / n; M.compose(V(ax + (bx - ax) * f, y, az + (bz - az) * f), Q.setFromAxisAngle(UP, yaw), V(L / n / .445, 6.4, 6.4)); inst.add('suburban/fence', M, '', MID); }
    solid.box(Math.min(ax, bx) - .15, Math.min(az, bz) - .15, Math.max(ax, bx) + .15, Math.max(az, bz) + .15, y - 1, y + 1.7);
  };
  const tryHome = (x, z, d, o, l) => {
    const n = pick(Object.keys(HOUSES)), [door, garage] = HOUSES[n], id = 'suburban/building-type-' + n, b = bb(id), s = 10.4, k = (d + 5) % 4, set = garage === undefined ? between(4.6, 6) : between(6.6, 7.6);
    const w = (b.max.x - b.min.x) * s, dep = (b.max.z - b.min.z) * s, hw = w / 2 + 1.4, ex = wx(x) + DX[d] * t + (d % 2 ? o * T : 0), ez = wz(z) + DZ[d] * t + (d % 2 ? 0 : o * T);
    const at = (u, v) => [ex + COS[k] * u + SIN[k] * v, ez - SIN[k] * u + COS[k] * v], y = l * RISE + CURB;
    for (const yard of [9.5, 7, 4.5, 1]) {
      const V1 = set + dep + yard, c = [at(-hw, .1), at(hw, .1), at(-hw, V1), at(hw, V1)], a = [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))];
      if (![...c, at(0, V1 / 2), at(-hw, V1 / 2), at(hw, V1 / 2)].every(p => open(l, ...p, 'yard')) || !free(l, ...a, b.max.y * s + .5)) continue;
      keep(l, ...a); homes++; const [hx, hz] = at(0, set - b.min.z * s); putBuilding(id, hx, hz, k, s, l);
      const strip = (m, u, v0, v1, sx, len) => { const [px, pz] = at(u, (v0 + v1) / 2); M.compose(V(px, y - .035, pz), Q.setFromAxisAngle(UP, k * Math.PI / 2), V(sx, 9, (v1 - v0) / len)); inst.add(m, M, '', MID); };
      strip('suburban/path-long', door * s, WALK - .1, set + .5, 8.5, .4);
      if (garage !== undefined) { strip('suburban/driveway-long', garage * s, .1, set + .5, 10, .4); if (rnd() < .5) { const [px, pz] = at(garage * s, set - 2.9); park(pick(['cars/suv', 'cars/suv-luxury', 'cars/hatchback-sports', 'cars/van', 'cars/hatchback-sports']), px, pz, rnd() < .5 ? k : (k + 2) % 4, y + .05); } }
      if (yard > 2) {
        const f0 = set + dep * .6, f1 = V1 - .3, e = hw - .25; fence(...at(-e, f0), ...at(-e, f1), y); fence(...at(-e, f1), ...at(e, f1), y); fence(...at(e, f1), ...at(e, f0), y);
        for (let i = 0, q = Math.floor(between(1, yard / 2.6)); i < q; i++) garden.push([...at(between(-e + 1.6, e - 1.6), between(set + dep + 1.7, f1 - 1.5)), y, between(.65, 1.05)]);
      }
      if (rnd() < .55) { const side = door > 0 ? -1 : 1, u = side * (hw - 1.6); if (garage === undefined || Math.abs(u - garage * s) > 3.6) garden.push([...at(u, WALK + 1.4), y, between(.55, .8)]); }
      return true;
    }
    return false;
  };
  // Bus shelters on the shopping streets, set out before the shop fronts close in
  let stopsN = 0;
  for (const p of net.pieces) {
    if (p.layer || p.name !== 'road-straight' || isAvenue(p.x, p.z) || topAt(p.x, p.z) || ((p.x * 11 + p.z * 17) % 13 + 13) % 13) continue;
    const d = p.k ? 0 : 3, nx = p.x + DX[d], nz = p.z + DZ[d], h = hood(0, nx, nz); if (!h || !'DS'.includes(h.kind) || !flatCell.has(cellKey(0, nx, nz))) continue;
    const X = wx(p.x) + DX[d] * (t + 2.2), Z = wz(p.z) + DZ[d] * (t + 2.2), a = d % 2 ? [X - 4.2, Z - 1.6, X + 4.2, Z + 1.6] : [X - 1.6, Z - 4.2, X + 1.6, Z + 4.2]; if (!free(0, ...a, 4)) continue; keep(0, ...a);
    const L = d % 2 ? [7.4, .16] : [.16, 7.4], bx = X + DX[d] * 1.05, bz = Z + DZ[d] * 1.05; block(bx, CURB, bz, L[0], 2.7, L[1], null, screenMat, SMALL); block(X + DX[d] * .55, CURB + .45, Z + DZ[d] * .55, d % 2 ? 4 : .6, .16, d % 2 ? .6 : 4, RED, flatMat, SMALL); for (const o of [-1.6, 1.6]) block(X + DX[d] * .55 + (d % 2 ? o : 0), CURB, Z + DZ[d] * .55 + (d % 2 ? 0 : o), .3, .5, .3, DARK, flatMat, SMALL);
    block(X, CURB + 2.7, Z, d % 2 ? 8 : 2.6, .28, d % 2 ? 2.6 : 8, h.tint % 2 ? RED : CREAM, flatMat, MID); for (const o of [-3.6, 3.6]) block(X - DX[d] * .95 + (d % 2 ? o : 0), CURB, Z - DZ[d] * .95 + (d % 2 ? 0 : o), .18, 2.75, .18, DARK, flatMat, SMALL);
    solid.box(...a.map((v, i) => i < 2 ? v + .4 : v - .4), -1, 2.6); lamps.push({ x: X, z: Z, level: 0, power: .5, radius: 9 }); bulbs.push({ x: X, y: CURB + 2.55, z: Z, s: 2.4 }); stopsN++;
  }
  const deepD = (x, z) => Math.max(...seeds.map(q => q.kind === 'D' ? 1 - Math.hypot(q.x - x, q.z - z) / 8 : 0));
  for (const pass of [0, 1, 2]) for (const [x, z, d, o, l] of front) {
    const h = hood(l, x + DX[d], z + DZ[d]); if (!h) continue; const set = l ? 1.8 : isAvenue(x, z) ? 4 : 2.9;
    if (h.kind === 'H') { for (let q = 0; q < 3; q++) if (tryHome(x, z, d, o, l)) break; continue; }
    for (let q = 0; q < 4; q++) {
      let id, s = B, sy = B;
      if (h.kind === 'W') id = pick(pass ? small : big);
      else if (h.kind === 'S') id = pass ? pick(SHOPS) : pick(rnd() < .75 ? BLOCKS : SHOPS);
      else if (!pass) { const c = deepD(x, z); if (rnd() < .35 + c * .6) { id = pick(SKY); s = between(12, 14.2); sy = s * between(.85, 1.05 + Math.max(0, c) * .5); } else id = pick(BLOCKS); }
      else id = pick(rnd() < .5 ? BLOCKS : SHOPS);
      if (tryBuild(id, x, z, d, o, set, l, s, sy)) break;
    }
  }

  // ------------------------------------------------- yards: tanks, stacks...
  const spot = (l, id, s, x, z, k, tall = true, margin = 1) => {
    const r = rect(bb(id), k, s), a = [x + r[0], z + r[1], x + r[2], z + r[3]];
    if (!open(l, x, z) || !free(l, a[0] - margin, a[1] - margin, a[2] + margin, a[3] + margin, bb(id).max.y * s + .5)) return false;
    return keep(l, a[0] - margin, a[1] - margin, a[2] + margin, a[3] + margin);
  };
  const yards = plates.filter(([l, x, z]) => flatCell.get(cellKey(l, x, z)) === 'paved');
  const scatter = (n, fn) => { for (let i = 0; i < n * 2.6; i++) { const [l, x, z] = pick(yards); fn(wx(x) + between(-7, 7), wz(z) + between(-7, 7), Math.floor(rnd() * 4), hood(l, x, z)?.kind || 'W', l); } };
  const single = (l, id, s, x, z, k, { tall = true, margin = 1, v = '', smokeSize = 0, opts } = {}) => {
    if (!spot(l, id, s, x, z, k, tall, margin)) return false; const y = l * RISE + CURB;
    place(x, y, z, k, s); inst.add(id, M, v, opts); collideModel(id, x, z, k, s, y, bb(id).max.y * s); if (smokeSize) puff(id, x, y, z, k, s, smokeSize); return true;
  };
  scatter(700, (x, z, k, d, l) => d === 'W' && rnd() < 0.6 && single(l, 'industrial/chimney-large', 13, x, z, k, { v: pick(['', 'variation-a']), smokeSize: 2.2 }));
  scatter(1100, (x, z, k, d, l) => d === 'W' && single(l, 'industrial/detail-tank-large', 9.5, x, z, k, { v: pick(['', 'variation-a', 'variation-b', 'variation-c']) }));
  scatter(500, (x, z, k, d, l) => {   // railway sidings with waiting wagons
    if (d !== 'W') return; const n = 2 + Math.floor(rnd() * 4), RS = 2.3, w = 6.5, L = n * w, alongX = k % 2 === 1, a = alongX ? [x - L / 2 - 1.5, z - 2, x + L / 2 + 1.5, z + 2] : [x - 2, z - L / 2 - 1.5, x + 2, z + L / 2 + 1.5];
    if (![[0, 1], [2, 1], [0, 3], [2, 3]].every(([i, j]) => open(l, a[i], a[j])) || !free(l, ...a, 5)) return; keep(l, a[0] - 1, a[1] - 1, a[2] + 1, a[3] + 1); const y = l * RISE + CURB;
    for (let i = 0, m = Math.ceil((L + 3) / RS); i < m; i++) { const o = -(L + 3) / 2 + (i + .5) * (L + 3) / m; place(x + (alongX ? o : 0), y - .02, z + (alongX ? 0 : o), k, RS); inst.add('train/track-detailed', M, '', SMALL); }
    for (let i = 0; i < n; i++) if (rnd() < .86) { const o = (i + .5) * w - L / 2; place(x + (alongX ? o : 0), y + .3, z + (alongX ? 0 : o), k, RS); inst.add(pick(WAGONS), M, '', MID); }
    solid.box(a[0] + .6, a[1] + .6, a[2] - .6, a[3] - .6, y - 1, y + 4);
  });
  scatter(3400, (x, z, k, d, l) => { const s = B * .96, id = pick(d === 'W' ? (rnd() < .4 ? big : small) : d === 'S' ? SHOPS : rnd() < .5 ? BLOCKS : SHOPS); if (spot(l, id, s, x, z, k, true, 1.6)) putBuilding(id, x, z, k, s, l); });   // second row behind the frontages
  scatter(420, (x, z, k, d, l) => d === 'W' && single(l, 'industrial/water-tower', 9, x, z, k, { v: pick(['', 'variation-a', 'variation-b']) }));
  scatter(500, (x, z, k, d, l) => d === 'W' && single(l, 'industrial/chimney-medium', 11, x, z, k, { v: pick(['', 'variation-a', 'variation-b']), smokeSize: 1 }));
  const CONTAINERS = ['a', 'b', 'c'].map(c => 'industrial/shipping-container-' + c), CS = 1.95;
  scatter(1300, (x, z, k, d, l) => {   // neat rows of stacked containers
    if (d !== 'W') return; const n = 2 + Math.floor(rnd() * 4), w = 1.38 * CS + 0.35, L = 3.04 * CS, hw = n * w / 2, alongX = k % 2 === 0, y = l * RISE + CURB;
    const a = alongX ? [x - hw, z - L / 2, x + hw, z + L / 2] : [x - L / 2, z - hw, x + L / 2, z + hw];
    if (!open(l, a[0], a[1]) || !open(l, a[2], a[3]) || !free(l, a[0] - 1.5, a[1] - 1.5, a[2] + 1.5, a[3] + 1.5, 3)) return;
    const low = !free(l, a[0], a[1], a[2], a[3], 8); keep(l, a[0] - 1.5, a[1] - 1.5, a[2] + 1.5, a[3] + 1.5); let most = 1;
    for (let i = 0; i < n; i++) for (let h = 0, H = low ? 1 : 1 + Math.floor(rnd() * 2.6); h < H; h++) { const o = -hw + w * (i + .5); place(x + (alongX ? o : 0), y + h * 1.29 * CS, z + (alongX ? 0 : o), k, CS * 3.707); inst.add(pick(CONTAINERS), M, '', MID); most = Math.max(most, h + 1); }
    solid.box(a[0], a[1], a[2], a[3], y - 1, y + most * 1.29 * CS);
  });
  scatter(900, (x, z, k, d, l) => d === 'W' && single(l, pick(['industrial/solar-panel-landscape-group', 'industrial/solar-panel-portrait-group']), 5, x, z, k, { tall: false, opts: MID }));
  scatter(900, (x, z, k, d, l) => d === 'W' && single(l, 'industrial/detail-tank', 7, x, z, k, { tall: false, v: pick(['', 'variation-a', 'variation-b']), opts: MID }));
  scatter(620, (x, z, k, d, l) => {   // pavement cafes
    if (d !== 'S' && d !== 'D') return; const n = 2 + Math.floor(rnd() * 3), g = 3.4, alongX = k % 2, hx = alongX ? n * g / 2 : 1.7, hz = alongX ? 1.7 : n * g / 2, y = l * RISE + CURB;
    if (!open(l, x - hx, z - hz) || !open(l, x + hx, z + hz) || !free(l, x - hx, z - hz, x + hx, z + hz, 4) || free(l, x - hx - 7, z - hz - 7, x + hx + 7, z + hz + 7)) return; keep(l, x - hx, z - hz, x + hx, z + hz); const id = pick(['commercial/detail-parasol-a', 'commercial/detail-parasol-b']), v = pick(['', 'variation-a', 'variation-b']);
    for (let i = 0; i < n; i++) { const o = (i + .5 - n / 2) * g; place(x + (alongX ? o : 0), y, z + (alongX ? 0 : o), k, 6.6); inst.add(id, M, v, SMALL); solid.circle(x + (alongX ? o : 0), z + (alongX ? 0 : o), .7, y - 1, y + 2.4); }
  });
  scatter(700, (x, z, k, d, l) => (d === 'S' || d === 'D') && single(l, 'suburban/planter', 8, x, z, k, { tall: false, opts: SMALL }));
  scatter(400, (x, z, k, d, l) => single(l, 'roads/dumpster', 9, x, z, k, { tall: false, opts: SMALL }));

  // Glazed footbridges: `along` z or x, centred on (x, z), L long
  let bridges = 0;
  const footbridge = (x, y, z, along, L) => {
    const w = e => along ? [e, L] : [L, e]; bridges++;
    { const [q, r] = w(3.1); block(x, y, z, q, .5, r, CONCRETE); block(x, y + 2.9, z, q, .45, r, RED); } { const [q, r] = w(2.7); block(x, y + .5, z, q, 2.4, r, null, glassMat); }
    for (let i = 0, n = Math.round(L / 3); i <= n; i++) { const o = -L / 2 + L * i / n, [q, r] = along ? [3, .22] : [.22, 3]; block(x + (along ? 0 : o), y + .4, z + (along ? o : 0), q, 2.6, r, CREAM, flatMat, SMALL); }
  };
  // Towers are joined high above the streets, and to any skyway that passes close by
  const clearance = (x0, z0, x1, z1) => { let y = 0; for (let x = cellX(x0 - 2); x <= cellX(x1 + 2); x++) for (let z = cellZ(z0 - 2); z <= cellZ(z1 + 2); z++) { y = Math.max(y, topAt(x, z) * RISE + 11.5); for (let l = 0; l < LEVELS; l++) if (roadAt(l, x, z)) y = Math.max(y, l * RISE + 11.5 + (roadAt(l, x, z).ramp ? RISE : 0)); for (const o of overs.get(key(x, z)) || []) y = Math.max(y, Math.max(...o.flow.Y.slice(o.a, o.b + 1)) + 9); if (inSpiral(x, z)) y = 1e3; const e = rails.get(key(x, z)); if (e) y = Math.max(y, e[1] + TRAIN + 2); } return y; };
  const crossed = (x0, z0, x1, z1, y0, y1, a, b) => built.some(o => o !== a && o !== b && o.x1 > x0 && o.x0 < x1 && o.z1 > z0 && o.z0 < z1 && o.y1 > y0 && o.y0 < y1);
  // Distance from a point to the real wall of a building, not just its outline; all four corners of a bridge have to end inside it
  const ray = new THREE.Raycaster(), probe = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); probe.matrixAutoUpdate = false;
  const reach = (b, x, y, z, along, sign) => {
    let far = 0, near = 1e9;
    for (const u of [-1.55, 1.55]) for (const v of [.05, 3.3]) {
      ray.set(V(x + (along ? u : 0), y + v, z + (along ? 0 : u)), new THREE.Vector3(along ? 0 : sign, 0, along ? sign : 0)); let hit = 1e9;
      for (const part of models.get(b.id)) { probe.geometry = part.geometry; probe.matrixWorld.copy(b.matrix); const h = ray.intersectObject(probe)[0]; if (h) hit = Math.min(hit, h.distance); }
      far = Math.max(far, hit); near = Math.min(near, hit);
    }
    return far < 90 && far - near < 1.6 ? far + .12 : 0;
  };
  /** Join two buildings at height y; false if either has no flat wall there. */
  const join = (x, y, z, along, a, b) => { const p = reach(a, x, y, z, along, -1), q = reach(b, x, y, z, along, 1); if (!p || !q) return false; const o = (q - p) / 2; footbridge(x + (along ? 0 : o), y, z + (along ? o : 0), along, p + q); return true; };
  const towers = built.filter(b => b.tower), taken = [];
  for (const a of towers) for (const b of towers) for (const along of [true, false]) {
    const [p, q, u, w] = along ? ['x0', 'x1', 'z1', 'z0'] : ['z0', 'z1', 'x1', 'x0'], gap = b[w] - a[u]; if (a === b || gap < 2.5 || gap > 58 || a.links > 3 || b.links > 3) continue;
    const m0 = Math.max(a[p], b[p]), m1 = Math.min(a[q], b[q]); if (m1 - m0 < 3.6) continue; const c = (m0 + m1) / 2, e = (a[u] + b[w]) / 2, x = along ? c : e, z = along ? e : c, hx = along ? 1.7 : gap / 2 - .3, hz = along ? gap / 2 - .3 : 1.7;
    const low = Math.max(clearance(x - hx, z - hz, x + hx, z + hz), a.y0, b.y0), high = Math.min(a.y1, b.y1) - 4.5; if (high < low) continue;
    for (const y0 of high - low > 26 ? [high, low + (high - low) * .42] : [high]) for (let y = y0, q = 0; q < 6 && y >= low; q++, y -= 2.2) if (!crossed(x - hx, z - hz, x + hx, z + hz, y - 1, y + 4, a, b) && !taken.some(o => Math.abs(o[0] - x) < 20 && Math.abs(o[2] - z) < 20 && Math.abs(o[1] - y) < 11) && join(x, y, z, along, a, b)) { taken.push([x, y, z]); a.links++; b.links++; break; }
  }
  let landings = 0; const railNear = (x0, z0, x1, z1) => range(cellX(x0), cellX(x1)).some(x => range(cellZ(z0), cellZ(z1)).some(z => rails.has(key(x, z)) || overs.has(key(x, z))));
  for (const p of net.pieces) {   // glazed walkways from a skyway straight into the tower beside it
    if (p.layer < 2 || p.name !== 'road-straight' || topAt(p.x, p.z) >= p.layer || (p.x * 3 + p.z) % 2) continue;
    for (const sd of [-1, 1]) {
      const ex = p.k ? wx(p.x) + sd * t : wx(p.x), ez = p.k ? wz(p.z) : wz(p.z) + sd * t, y = p.y - .5;
      const b = towers.find(o => !o.deck && o.y1 > y + 5 && o.y0 < y && (p.k ? o.z0 < ez - 1.7 && o.z1 > ez + 1.7 && (sd > 0 ? o.x0 > ex && o.x0 - ex < 24 : o.x1 < ex && ex - o.x1 < 24) : o.x0 < ex - 1.7 && o.x1 > ex + 1.7 && (sd > 0 ? o.z0 > ez && o.z0 - ez < 24 : o.z1 < ez && ez - o.z1 < 24))); if (!b) continue;
      const to = p.k ? (sd > 0 ? b.x0 : b.x1) : sd > 0 ? b.z0 : b.z1, from = p.k ? ex : ez, L = Math.abs(to - from), mid = (to + from) / 2 + sd * .4, x = p.k ? mid : ex, z = p.k ? ez : mid, hx = p.k ? L / 2 - .4 : 1.7, hz = p.k ? 1.7 : L / 2 - .4; if (L < 1.5) continue;
      if (railNear(x - hx, z - hz, x + hx, z + hz) || crossed(x - hx, z - hz, x + hx, z + hz, y - 1, y + 4, b) || range(0, LEVELS - 1).some(l => Math.abs(l * RISE - y) < 11 && l !== p.layer && l * RISE > y - 11 && [cellX(x - hx), cellX(x + hx)].some(cx => [cellZ(z - hz), cellZ(z + hz)].some(cz => roadAt(l, cx, cz) && !(cx === p.x && cz === p.z))))) continue;
      const go = reach(b, p.k ? ex + sd * .2 : ex, y, p.k ? ez : ez + sd * .2, !p.k, sd); if (!go || go > 27) continue; const at = sd * (go / 2 - .1);
      footbridge(p.k ? ex + at : ex, y, p.k ? ez : ez + at, !p.k, go + .6); b.deck = true; landings++;
    }
  }
  // Lower down, buildings that face each other across a street
  for (const p of net.pieces) {
    if (p.layer || p.name !== 'road-straight' || isAvenue(p.x, p.z) || topAt(p.x, p.z) || range(1, LEVELS - 1).some(l => roadAt(l, p.x, p.z))) continue;
    const across = p.k === 0, X = wx(p.x), Z = wz(p.z), y = 10.2;
    const near = built.filter(b => b.y1 > y + 3.6 && b.y0 < y - 2 && (across ? b.x0 < X - 1.6 && b.x1 > X + 1.6 && Math.abs((b.z0 + b.z1) / 2 - Z) < 28 && !b.home : b.z0 < Z - 1.6 && b.z1 > Z + 1.6 && Math.abs((b.x0 + b.x1) / 2 - X) < 28));
    const a = near.filter(b => (across ? b.z1 : b.x1) < (across ? Z : X) - 7).sort((u, v) => across ? v.z1 - u.z1 : v.x1 - u.x1)[0], b = near.filter(b => (across ? b.z0 : b.x0) > (across ? Z : X) + 7).sort((u, v) => across ? u.z0 - v.z0 : u.x0 - v.x0)[0];
    if (!a || !b || a.link || b.link || (p.x + p.z) % 2) continue;
    const lo = across ? a.z1 : a.x1, hi = across ? b.z0 : b.x0, L = hi - lo, c = (lo + hi) / 2, x = across ? X : c, z = across ? c : Z; if (L > 34 || railNear(x - 6, z - 6, x + 6, z + 6)) continue;
    if (join(x, y, z, across, a, b)) a.link = b.link = true;
  }
  // Stairways climbing the hillsides
  const steps = mergeGeometries(range(0, 15).map(i => new THREE.BoxGeometry(.9, (i + 1) * RISE / 16, 2.4).translate(-6.75 + i * .9, (i + 1) * RISE / 32, 0)));
  let stairs = 0;
  for (const [l, x, z] of plates) for (let d = 0; d < 4; d++) {
    if (!solidAt(l, x + DX[d], z + DZ[d]) || (x * 7 + z * 11 + d) % 3 || stairs > 60 || roadAt(l + 1, x, z) || inSpiral(x, z)) continue;   // never under a road: the top steps would come up through it
    const X = wx(x) + DX[d] * (t - 1.55), Z = wz(z) + DZ[d] * (t - 1.55), w = d % 2 ? 7.3 : 1.3, h = d % 2 ? 1.3 : 7.3; const y = l * RISE + CURB;
    if (!cells(l, X - w - DX[d], Z - h - DZ[d], X + w - 1.5 * DX[d], Z + h - 1.5 * DZ[d], (o, q) => !(o[q] & 1) || true)) continue;
    const blocked = built.some(b => b.l === l && b.x0 < X + w && b.x1 > X - w && b.z0 < Z + h && b.z1 > Z - h); if (blocked) continue;
    M.compose(V(X, y, Z), Q.setFromAxisAngle(UP, (d % 2 ? 0 : 1) * Math.PI / 2 + ((x + z) % 2) * Math.PI), V(1, 1, 1)); inst.addGeometry('steps', steps, flatMat, M, CREAM, MID); solid.box(X - w, Z - h, X + w, Z + h, y - 1, y + RISE - 1.4); keep(l, X - w - 1, Z - h - 1, X + w + 1, Z + h + 1); stairs++;
  }

  // --------------------------------------------------------- parked vehicles
  scatter(900, (x, z, k, d, l) => { const id = pick(VEHICLES); if (spot(l, id, CAR, x, z, k, false, 0.8)) park(id, x, z, k, l * RISE + CURB); });
  const plain = p => p && !p.layer && p.name === 'road-straight', decked = (l, x, z) => topAt(x, z) > l || !!roadAt(l + 1, x, z) || inSpiral(x, z) || (overs.get(key(x, z)) || []).some(o => o.low + 1 > l * RISE - 2 && o.low < l * RISE + 12), overhead = (l, x, z) => decked(l, x, z) || railOver(l, x, z);
  for (const p of net.pieces) {
    if (!plain(p) || isAvenue(p.x, p.z) || rnd() > 0.16 || overhead(0, p.x, p.z)) continue;
    if (![0, 2].every(d => plain(roadAt(0, p.x + DX[(d + p.k) % 4], p.z + DZ[(d + p.k) % 4])))) continue;
    const side = rnd() < .5 ? 1 : -1, along = between(-4, 4), off = side * 0.352 * T;    // on the right-hand shoulder, clear of the lane
    if (p.k === 0) park(pick(VEHICLES), wx(p.x) + along, wz(p.z) + off, side > 0 ? 1 : 3, 0.01 * T);
    else park(pick(VEHICLES), wx(p.x) + off, wz(p.z) + along, side > 0 ? 2 : 0, 0.01 * T);
  }

  // ------------------------------------------------- lamps, signals and signs
  const pole = (id, x, y, z, k, s = T, r = 0.32) => { place(x, y, z, k, s); inst.add(id, M, '', MID); solid.circle(x, z, r, y - 1, y + 7); };
  const underDeck = (l, x, z) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => decked(l, x + a, z + b)) || railOver(l, x, z);
  const lampHead = (x, y, z, k, l, o, h, power = 1) => { const X = x + SIN[k] * o * T, Z = z + COS[k] * o * T; bulbs.push({ x: X, y: y + h * T, z: Z, s: 4.6, cone: true }); lamps.push({ x: X, z: Z, level: l, power, radius: 21 }); };
  for (const p of net.pieces) {
    const c = COS[p.k], s = SIN[p.k], q = (lx, lz) => [wx(p.x) + (lx * c + lz * s) * T, wz(p.z) + (-lx * s + lz * c) * T], l = p.layer;
    if (p.name === 'road-straight') {
      const i = p.k === 0 ? p.x : p.z, ave = !l && isAvenue(p.x, p.z), covered = topAt(p.x, p.z) > l;
      if (covered) continue;
      if (overhead(l, p.x, p.z)) {    // no room for a pole: a fitting under the deck above
        const above = roadAt(l + 1, p.x, p.z), rail = !above && railOver(l, p.x, p.z); if ((!above && !rail) || above?.ramp || inSpiral(p.x, p.z)) continue;
        const e = rails.get(key(p.x, p.z)), [x, z] = q(0, 0), y = rail ? e[0] - UNDER - .25 : (l + 1) * RISE - .75; if (rail) { lamps.push({ x, z, level: l, power: .9, radius: 18 }); continue; } block(x, y, z, 2.2, .22, .6, null, stripMat, SMALL); bulbs.push({ x, y: y - .2, z, s: 3.4 }); lamps.push({ x, z, level: l, power: .8, radius: 16 }); continue;
      }
      if (i % 2 || underDeck(l, p.x, p.z)) continue;
      if (ave) {     // twin lamps down the median
        const flat = p.k === 0; if (flat !== (p.z === 20) || (!flat && p.x !== 26)) continue;
        const x = flat ? wx(p.x) : wx(26.5), z = flat ? wz(20.5) : wz(p.z), k = flat ? 0 : 1; pole('roads/light-curved-double', x, CURB, z, k); for (const o of [-.15, .15]) lampHead(x, CURB, z, k, 0, o, .645, .55);
      } else {
        const sd = (i / 2) % 2 ? 1 : -1, [x, z] = q(0, sd * (l ? .47 : .455)), k = (p.k + (sd > 0 ? 0 : 2)) % 4, y = p.y + CURB;
        pole(l ? 'roads/light-square' : 'roads/light-curved', x, y, z, k); lampHead(x, y, z, k, l, -.16, l ? .57 : .645);
      }
    } else if (['road-curve', 'road-roundabout', 'road-slant-curve', 'road-end-round', 'road-bend'].includes(p.name) && !p.spiral) {
      if (p.cells.some(c => underDeck(l, ...unkey(c)) && !p.ramp) || topAt(Math.round(p.x), Math.round(p.z)) > l) continue;
      if (p.name === 'road-roundabout') { for (const o of [0, 2]) { const k = o; pole('roads/light-curved-double', wx(p.x), 0, wz(p.z), 0, T * 1.15); for (const a of [-.17, .17]) lampHead(wx(p.x), CURB, wz(p.z), 0, 0, a, .745, .7); for (const [a, b] of [[.75, .75], [-.75, .75], [.75, -.75], [-.75, -.75]]) lamps.push({ x: wx(p.x) + a * 12, z: wz(p.z) + b * 12, level: 0, power: .35, radius: 18 }); break; } continue; }
      const spotAt = { 'road-curve': [-1 + 2.04 * Math.SQRT1_2, 1 - 2.04 * Math.SQRT1_2, 1.5], 'road-slant-curve': [0, .47, 0], 'road-end-round': [-.42, 0, 3], 'road-bend': [.4, -.4, 2] }[p.name], [x, z] = q(spotAt[0], spotAt[1]);
      const yaw = p.name === 'road-curve' ? null : (p.k + spotAt[2]) % 4, y = (p.ramp ? p.y + RISE / 2 : p.y) + (p.name === 'road-curve' ? 0 : CURB);   // outside a curve the pavement lies level with the road
      if (yaw === null) { const a = (p.k + .5) * Math.PI / 2 - Math.PI / 2 + Math.PI; const th = (p.k + .5) * Math.PI / 2, dx = -Math.cos(th), dz = Math.sin(th); M.compose(V(x, y, z), Q.setFromAxisAngle(UP, Math.atan2(-dx, -dz)), V(T, T, T)); inst.add(l ? 'roads/light-square' : 'roads/light-curved', M, '', MID); if (l) block(x + dx * .75, y - .67, z + dz * .75, 1.15, .6, 2.6, CONCRETE, flatMat, MID, Math.atan2(dx, dz)); solid.circle(x, z, .32, y - 1, y + 7); const bx = x + dx * .16 * T, bz = z + dz * .16 * T; bulbs.push({ x: bx, y: y + (l ? .57 : .645) * T, z: bz, s: 4.6, cone: true }); lamps.push({ x: bx, z: bz, level: l, power: 1, radius: 23 }); }
      else if (yaw !== null) { pole('roads/light-square', x, y, z, yaw); lampHead(x, y, z, yaw, l, -.16, .57); if (p.ramp) lamps.push({ x: wx(p.x), z: wz(p.z), level: l + 1, power: .9, radius: 20 }); }
    }
  }
  // Every approach to a junction gets the control its drivers obey
  const used = new Set();
  for (const j of lanes.junctions) for (const { h, piece } of j.entries) {
    let last = piece; for (let n; (n = roadAt(piece.layer, last.x + DX[h], last.z + DZ[h])) && n !== last && j.pieces.has(n); last = n);
    const spotAt = (p, lx, lz) => [wx(p.x) + (lx * COS[h] + lz * SIN[h]) * T, wz(p.z) + (-lx * SIN[h] + lz * COS[h]) * T], y = piece.y + CURB, l = piece.layer;
    if (j.kind === 'signal') {
      const id = [last.x, last.z, h].join(); if (used.has(id)) continue; used.add(id);
      const [x, z] = spotAt(last, .455, .455), low = overhead(l, last.x, last.z), s = low ? T * .84 : T; pole('roads/traffic-light-hanging', x, y, z, h, s);
      const lens = [.4785, .4375, .3965].map(v => { const lx = -.056, lz = -.2195; return [x + (lx * COS[h] + lz * SIN[h]) * s, y + v * s, z + (-lx * SIN[h] + lz * COS[h]) * s]; });
      signals.push({ j, h, lens, r: .0165 * s });
    } else if (j.kind === 'stop' && piece.ports.length === 3 && !piece.ports.some(q => q.d === h)) { const [x, z] = spotAt(piece, -.56, .455); pole('roads/road-sign-stop', x, y, z, h, T * .8); }
    else if (j.kind === 'roundabout') { const [x, z] = spotAt(piece, -1.56, .455); pole('roads/road-sign-warning', x, y, z, h, T * .8); }
  }
  const gantry = (id, x, y, z, k) => { place(x, y, z, k, T); inst.add(id, M, '', MID); for (const o of [-.47, .47]) solid.circle(x + o * T * SIN[k], z + o * T * COS[k], 0.45, y - 1, y + 7.5); };
  for (const p of net.pieces) {
    if (p.name !== 'road-straight' || p.ramp || topAt(p.x, p.z) > p.layer || range(p.layer + 1, LEVELS - 1).some(l => roadAt(l, p.x, p.z)) || underDeck(p.layer, p.x, p.z)) continue;
    const ave = !p.layer && isAvenue(p.x, p.z), n = p.k === 0 ? p.x : p.z; if (!(ave || p.layer) || n % 2 === 0 || (p.x * 3 + p.z * 5) % (ave ? 7 : 11)) continue;
    if (![1, 3].every(d => plain({ ...roadAt(p.layer, p.x + DX[(p.k + d + 1) % 4], p.z + DZ[(p.k + d + 1) % 4]), layer: 0 }))) continue;
    const k = ave ? (p.k === 0 ? (p.z === 21 ? 0 : 2) : p.x === 27 ? 1 : 3) : (p.k + 2 * (n % 4 === 1)) % 4; gantry('roads/' + pick(['sign-highway', 'sign-highway-wide', 'sign-highway-detailed']), wx(p.x), p.y + CURB, wz(p.z), k);
  }
  const line = (x0, z0, x1, z1) => {   // power lines along the coast
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)), hz = z0 === z1, k = hz ? 0 : 1;
    for (let i = 0; i <= n; i++) {
      const gx = x0 + (hz ? i : 0), gz = z0 + (hz ? 0 : i), x = wx(gx), z = wz(gz), hit = q => [-1, 0, 1].some(a => { const c = key(gx + (hz ? q : a), gz + (hz ? a : q)); return rails.has(c) || overs.has(c); }) || !!roadAt(0, gx + (hz ? q : 0), gz + (hz ? 0 : q)); if (hit(0)) continue; pole('roads/electricity-pole-single', x, CURB, z, k, T * 1.25, 0.5); keep(0, x - 1.5, z - 1.5, x + 1.5, z + 1.5);
      if (i < n && !hit(1)) { M.compose(V(x + (hz ? t : 0), CURB, z + (hz ? 0 : t)), Q.setFromAxisAngle(UP, k * Math.PI / 2), V(T, T * 1.25, T * 1.25)); inst.add('roads/electricity-wires-wide', M, '', MID); }
    }
  };
  line(-12, -9, -12, 37); line(68, -9, 68, 37); line(-3, -16, 58, -16); line(-9, 41, 9, 41); line(40, 41, 65, 41);

  /** Checks used by the tests: is every deck free of things poking through it? */
  const decksClear = () => {
    const bad = [];
    for (const p of net.pieces) {
      if (p.ramp || p.spiral || p.name === 'road-curve' || p.name === 'road-roundabout') continue; const y = p.y + .2;
      for (let a = -4.4; a <= 4.4; a += 1.1) for (let b = -4.4; b <= 4.4; b += 1.1) { const h = solid.hit(wx(p.x) + a, wz(p.z) + b, 0.05, y, 1.6); if (h) bad.push([p.layer, p.x, p.z, a, b, p.name]); }
    }
    return bad;
  };

  // --------------------------------------------------------------- windmills
  const mills = [];
  const windmill = (id, x, y, z, s, k) => {
    const { tower, blades, hub } = splitWindmill(id), mat = material('industrial', 'colormap', '');
    place(x, y, z, k, s); inst.addGeometry(id + 'tower', tower, mat, M);
    const g = new THREE.Group(), m = new THREE.Mesh(blades, mat); M.decompose(g.position, g.quaternion, g.scale);
    m.position.copy(hub); m.castShadow = true; m.rotation.x = rnd() * 6; g.add(m); scene.add(g); mills.push([m, between(.7, 1.1)]);
    solid.circle(x, z, 0.14 * s, y - 3, y + 30); bulbs.push({ x, y: y + bb(id).max.y * s * .72, z, s: 4, red: true });
  };
  for (const [x, z] of MILLS) windmill('industrial/windmill', wx(x), WATER - 1, wz(z), 22, x > 27 ? 0 : 2);

  // ------------------------------------------------------------------- trees
  const treeMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  const kinds = treeKinds(), tint = new THREE.Color(); let nTrees = 0;
  const tree = (x, z, s, y) => {
    const g = rnd() < .1 ? 3 : Math.floor(rnd() * 3); M.compose(V(x, y, z), Q.setFromAxisAngle(UP, rnd() * 6.28), V(s, s * between(.9, 1.2), s));
    inst.addGeometry('tree' + g, kinds[g], treeMat, M, tint.setHSL(0, 0, between(.78, 1)).clone(), { range: 520 }); solid.circle(x, z, 0.35 * s, y - 1, y + 5); nTrees++;
  };
  for (const [x, z, y, s] of garden) tree(x, z, s, y);
  const lawns = plates.filter(([l, x, z]) => flatCell.get(cellKey(l, x, z)) !== 'paved');
  for (let i = 0; i < 12000; i++) {
    const [l, cx, cz] = pick(lawns), x = wx(cx) + between(-8, 8), z = wz(cz) + between(-8, 8), inner = l || inCity(cx, cz), s = between(1, 1.75);
    if ((flatCell.get(cellKey(l, cellX(x), cellZ(z))) ?? 'paved') === 'paved' || (!inner && rnd() < .5) || !free(l, x - 2.3, z - 2.3, x + 2.3, z + 2.3, s * 5.6)) continue;
    keep(l, x - 2.3, z - 2.3, x + 2.3, z + 2.3); tree(x, z, s, l * RISE + CURB);
  }
  const planter = new THREE.CylinderGeometry(1.35, 1.5, .55, 8);
  scatter(1500, (x, z, k, d, l) => { if (!open(l, x, z) || !free(l, x - 2, z - 2, x + 2, z + 2, 7)) return; const y = l * RISE + CURB; keep(l, x - 2, z - 2, x + 2, z + 2); place(x, y + .27, z, 0); inst.addGeometry('planter', planter, flatMat, M, CREAM, SMALL); solid.circle(x, z, 1.4, y - 1, y + 1.2); tree(x, z, between(.85, 1.2), y + .3); });

  // ------------------------------------------- knock-about props (cones etc.)
  const props = [], prop = (id, x, z, yaw, s, y = 2) => props.push({ id, x, z, y: ground(x, z, y).y, yaw, s });
  const zoneAt = (l, x, z) => hood(l, x, z)?.kind;
  // Hydrants along the shopping streets, wheelie bins outside the homes
  for (const [l, x, z] of plates) for (let d = 0; d < 4; d++) {
    if (!roadAt(l, x + DX[d], z + DZ[d])) continue; const kind = zoneAt(l, x, z), n = ((x * 31 + z * 17 + d * 7 + l * 5) % 11 + 11) % 11, y = l * RISE, u = (n % 3 - 1) * 3.4 + 1.3, X = wx(x) + DX[d] * 7.45 + DZ[d] * u, Z = wz(z) + DZ[d] * 7.45 + DX[d] * u; if (solid.hit(X, Z, .55, y + .1, 1.5) || laid(X, Z, y)) continue;
    if ((kind === 'D' || kind === 'S') && n < 2) prop('custom/hydrant', X, Z, d * Math.PI / 2, 1.15, y + 1); else if (kind === 'H' && n < 4) { prop('custom/bin', X, Z, d * Math.PI / 2 + Math.PI / 2, 1.05, y + 1); if (n < 2) prop('custom/bin', X + DZ[d] * .95, Z + DX[d] * .95, d * Math.PI / 2 + Math.PI / 2 + .15, 1.05, y + 1); }
  }
  for (let i = 0; i < 24; i++) props.push({ id: 'cars/cone', x: 0, y: -60, z: 0, yaw: 0, s: 1.5, pool: true });
  for (const p of net.pieces) if (p.name === 'road-end-round' && !LAUNCHES.some(([l, x, z]) => l === p.layer && x === p.x && z === p.z)) {   // roadworks only where no traffic goes
    const y = p.y + 2; for (let i = 0; i < 7; i++) { const a = (p.k + 1) * Math.PI / 2 + i / 6 * Math.PI; prop('cars/cone', wx(p.x) + Math.cos(a) * 4.4, wz(p.z) - Math.sin(a) * 4.4, rnd(), 1.5, y); }
    for (let i = 0; i < 6; i++) prop('cars/box', wx(p.x) + (i % 3 - 1) * 1.35, wz(p.z) + (i < 3 ? -.7 : .7), between(-.2, .2), 1.5, y);
    prop('roads/construction-light', wx(p.x) + 2.6, wz(p.z) + 2.6, 0, 9, y);
  }
  for (const [l, x, z, d] of LAUNCHES) for (let i = 0; i < 18; i++) prop('cars/box', wx(x + DX[d] * 4.6) + (i % 3) * 1.4, wz(z) - 3.6 + Math.floor(i / 3) * 1.4, between(-.2, .2), 1.5);   // something soft to land in

  const water = (x, z) => !onLand(x / T + CX, z / T + CZ);
  const boats = buildHarbours({ scene, inst, block, place, M, V, Q, UP, solid, lamps, bulbs, rnd, pick, between, bounds: bb, flatMat, glassMat, stripMat, colours: { CONCRETE, DARK, CREAM, RED }, WATER, water, rails, roadAt, piers, tree, B, flowAt });
  let loose = null; inst.build(scene); bakeLamps(lamps); bakeSky(net);
  return { flowAt, parkedCars, zoneAt, roadAt, built, spots: inst.spots, columns, piers, lines, boats, net, lanes, ground, ceiling, solid, decksClear, smoke, mills, props, bulbs, lamps, signals, cull: p => { inst.cull(p); loose?.near(p); }, buildProps: () => loose = createProps(scene, props, ground), stats: { buildings: built.length, trees: nTrees, colliders: solid.count, lamps: lamps.length, signals: signals.length, bridges, landings, stairs, towers: towers.length, homes, stops: stopsN, hoods: Object.fromEntries('DSHW'.split('').map(k => [k, seeds.filter(q => q.kind === k).length])) } };
}

// Separate the rotor from the tower by finding connected pieces of the mesh.
const millCache = new Map();
function splitWindmill(id) {
  if (millCache.has(id)) return millCache.get(id);
  const g = models.get(id)[0].geometry, pos = g.attributes.position, n = pos.count, par = range(0, n - 1), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const seen = new Map();
  for (let i = 0; i < n; i++) { const k = [pos.getX(i), pos.getY(i), pos.getZ(i)].map(v => v.toFixed(3)).join(); if (seen.has(k)) par[find(i)] = find(seen.get(k)); else seen.set(k, i); }
  const ix = g.index ? g.index.array : range(0, n - 1);
  for (let i = 0; i < ix.length; i += 3) { par[find(ix[i])] = find(ix[i + 1]); par[find(ix[i + 1])] = find(ix[i + 2]); }
  const ext = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!ext.has(r)) ext.set(r, new THREE.Box3()); ext.get(r).expandByPoint(V(pos.getX(i), pos.getY(i), pos.getZ(i))); }
  g.computeBoundingBox(); const H = g.boundingBox.max.y - g.boundingBox.max.z / 0.866;
  const isBlade = r => { const b = ext.get(r), s = b.getSize(V(0, 0, 0)); return Math.max(s.y, s.z) > 0.3 && b.max.x < 0.0 && b.min.y > 0.4; };
  const A = [], C = []; for (let i = 0; i < ix.length; i += 3) (isBlade(find(ix[i])) ? C : A).push(ix[i], ix[i + 1], ix[i + 2]);
  const tower = g.clone(); tower.setIndex(A); const blades = g.clone(); blades.setIndex(C);
  const hub = V(-0.2, H, 0); blades.translate(-hub.x, -hub.y, -hub.z);
  const out = { tower, blades, hub, split: C.length / 3 }; millCache.set(id, out); return out;
}

function treeKinds() {
  const paint = (g, c, c2) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count * 3); g.computeBoundingBox();
    const { min, max } = g.boundingBox, A = new THREE.Color(c), Z = new THREE.Color(c2 ?? c), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) { t.copy(A).lerp(Z, (p.getY(i) - min.y) / (max.y - min.y)); a.set([t.r, t.g, t.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  };
  const rough = (r, x, y, z, sy, k) => { let g = new THREE.IcosahedronGeometry(r, 1); g = mergeVertices(g.deleteAttribute('uv') && g.deleteAttribute('normal') && g); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 1 + .13 * Math.sin(i * 12.9 + k * 7.7); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * sy, p.getZ(i) * q); } g.translate(x, y, z); g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
  const trunk = h => paint(new THREE.CylinderGeometry(.13, .2, h, 6).translate(0, h / 2, 0), 0x7a5a4c);
  const leaf = (g, a, b) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return paint(g, a, b); };
  const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2, 0);
  return [
    mergeGeometries([trunk(1.7), leaf(rough(1.35, 0, 2.7, 0, 1, 1), 0x3f8f4f, 0x86c45a), leaf(rough(.9, .75, 2.2, .35, .9, 2), 0x3a8549, 0x74b653), leaf(rough(.8, -.65, 2.35, -.45, .9, 3), 0x3a8549, 0x7cbc55)]),
    mergeGeometries([trunk(1.5), leaf(rough(1.2, 0, 2.9, 0, 1.35, 4), 0x3d8c5b, 0x93cb63)]),
    mergeGeometries([trunk(1.1), leaf(cone(1.3, 1.9, .8), 0x2a6f55, 0x37886a), leaf(cone(1.02, 1.7, 1.85), 0x2f785a, 0x43966f), leaf(cone(.7, 1.5, 2.9), 0x37886a, 0x5aac7c)]),
    mergeGeometries([trunk(1.6), leaf(rough(1.3, 0, 2.6, 0, .95, 6), 0xc9743a, 0xf0b04e), leaf(rough(.8, .7, 2.2, -.3, .9, 7), 0xb9652f, 0xe79f47)]),
  ];
}

function buildGround(scene, polys, tops) {
  const shape = pts => { const s = new THREE.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(wx(x), -wz(z)) : s.moveTo(wx(x), -wz(z))); return s; };
  const mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { extra: s => inject(s, GLSL_NOISE, `   // soft mowing bands on grass, slab joints on paving
      { float green=smoothstep(.02,.12,diffuseColor.g-diffuseColor.b),n=vv(vW.xz*.045)*.65+vv(vW.xz*.21)*.35;
        vec2 q=vW.xz/4.,fw=fwidth(q),g=abs(fract(q-.5)-.5);
        vec2 l=1.-smoothstep(vec2(.012),vec2(.012)+fw*1.4,g);float j=max(l.x,l.y)*(1.-smoothstep(.12,.5,max(fw.x,fw.y)));
        vec3 pave=diffuseColor.rgb*(.93+.09*hh(floor(q))+.08*(n-.5))*(1.-.2*j), turf=diffuseColor.rgb*(.8+.42*n);
        diffuseColor.rgb=mix(pave,turf,green); }`) });
  const quay = lit(new THREE.MeshStandardMaterial({ color: 0x9aa0bd, roughness: .9 })); tops.mesh(scene, mat);
  for (const poly of polys) {
    // Everything not covered by a plate or a road: promenade along the quay, corners beside curves
    const base = new THREE.ShapeGeometry(shape(poly)).rotateX(-Math.PI / 2).translate(0, -0.05, 0), n = base.attributes.position.count, a = new Float32Array(n * 3), P = new THREE.Color(0xa7abc4);
    for (let i = 0; i < n; i++) a.set([P.r, P.g, P.b], i * 3); base.setAttribute('color', new THREE.BufferAttribute(a, 3));
    const floor = new THREE.Mesh(base, mat); floor.receiveShadow = true; scene.add(floor);
    // Quay face down into the sea
    const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(poly), { depth: 6, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -6.3, 0), quay);
    wall.receiveShadow = true; scene.add(wall);
  }
}

/** Light objects the car can send flying. */
function createProps(scene, list, ground) {
  const byId = new Map(); list.forEach(p => { if (!byId.has(p.id)) byId.set(p.id, []); byId.get(p.id).push(p); });
  const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), sets = [];
  for (const [id, items] of byId) {
    const part = models.get(id)[0], mesh = new THREE.InstancedMesh(part.geometry, part.material || material(id.split('/')[0], part.slot), items.length), b = bounds(id);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    items.forEach((p, i) => { Object.assign(p, { i, slot: -1, mesh, r: Math.max(b.max.x, b.max.z) * p.s, h: b.max.y * p.s, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, wx: 0, wy: 0, wz: 0, live: false, home: [p.x, p.y, p.z, p.yaw] }); }); mesh.count = 0;
    sets.push(...items);
  }
  const RANGE = 230, seen = V(0, 0, 0); let stale = true;   // they are small: only those close to the camera are drawn at all
  const close = p => Math.hypot(p.x - seen.x, p.y - seen.y, p.z - seen.z) < RANGE;
  function write(p) {
    if (p.slot < 0) { stale ||= close(p); return; }
    // Tip about the base but keep the lowest point on the ground
    const tilt = Math.min(1, Math.hypot(Math.sin(p.rx), Math.sin(p.rz)));
    M.compose(V(p.x, p.y + tilt * p.r * .8, p.z), Q.setFromEuler(E.set(p.rx, p.yaw, p.rz, 'YXZ')), V(p.s, p.s, p.s)); p.mesh.setMatrixAt(p.slot, M); p.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Draw what is near this spot. Worked out again after every few metres. */
  function near(at) { if (!stale && seen.distanceToSquared(at) < 200) return; seen.copy(at); stale = false; for (const items of byId.values()) { let n = 0; for (const p of items) { p.slot = close(p) ? n++ : -1; if (p.slot >= 0) write(p); } items[0].mesh.count = n; items[0].mesh.visible = n > 0; } }
  return {
    items: sets, hits: 0, onHit: null, write, near,
    /** me: the player's car; others: anybody else's that may knock things over, and with `hits` something that belongs to the player. */
    step(me, dt, others = []) {
      const all = [me, ...others].map(car => ({ car, s: Math.sin(car.yaw), c: Math.cos(car.yaw), sp: Math.hypot(car.vx, car.vz) }));
      for (const p of sets) {
        for (const { car, s, c, sp } of all) {
        const dx = p.x - car.x, dz = p.z - car.z;
        if (Math.abs(dx) < 4 && Math.abs(dz) < 4 && Math.abs(p.y - car.y) < 1.6) {
          const f = dx * s + dz * c, l = dx * c - dz * s, r = p.r * .7;
          if (Math.abs(f) < 1.9 + r && Math.abs(l) < .95 + r && (sp > .4 || !p.live)) {
            const side = l >= 0 ? 1 : -1, push = 2 + sp * .25;
            p.vx = car.vx * 1.05 + c * side * push; p.vz = car.vz * 1.05 - s * side * push; p.vy = Math.min(9, 1 + sp * .2);
            const mine = car === me || !!car.hits; if (mine) this.hits++; if (!p.moved) { p.moved = true; this.onHit?.(p, mine); }
            p.wx = (Math.random() - .5) * sp * .7; p.wz = (Math.random() - .5) * sp * .7; p.wy = (Math.random() - .5) * 6; p.live = true;
            if (sp <= .4) { p.x += c * side * .05; p.z -= s * side * .05; }
          }
        }
        }
        if (!p.live) continue;
        p.vy -= 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.rz += p.wz * dt; p.yaw += p.wy * dt;
        const g = ground(p.x, p.z, p.y + 1).y;
        if (p.y <= g) {
          p.y = g; p.vy = p.vy < -3 ? -p.vy * .32 : 0; const k = Math.exp(-5 * dt); p.vx *= k; p.vz *= k; p.wy *= k;
          // settle upright or on a side
          for (const [a, w] of [['rx', 'wx'], ['rz', 'wz']]) { const rest = Math.round(p[a] / (Math.PI / 2)) * Math.PI / 2; p[a] += (rest - p[a]) * (1 - Math.exp(-9 * dt)); p[w] *= Math.exp(-9 * dt); }
          if (Math.hypot(p.vx, p.vz) < .05 && !p.vy && Math.abs(p.wx) + Math.abs(p.wz) < .05) p.live = false;
        }
        write(p);
      }
    },
  };
}
