// Road network as pure data: a graph of grid cells on six stacked levels, resolved into Kenney road tiles. No three.js here, so it can be tested in node.
import { LEVELS, DX, DZ, key, unkey } from './grid.js';
import { FLOWS, buildFlow, flowPieces } from './flow.js';

export * from './grid.js';
const bit = d => 1 << d;
const count = b => (b & 1) + (b >> 1 & 1) + (b >> 2 & 1) + (b >> 3 & 1);
const isStraight = b => b === 5 || b === 10;

const ROADS = [
  // ---- level 0: the streets
  [
    [[4,4],[17,4],[17,1],[36,1],[36,4],[50,4],[50,11],[53,11],[53,31],[50,31],[50,39],[4,39],[4,31],[1,31],[1,11],[4,11],[4,4]],
    [[-11,39],[-11,-11],[-5,-11],[-5,-15],[60,-15],[60,-11],[67,-11],[67,39],[-11,39]],
    // Twin-carriageway avenues
    [[-11,20],[67,20]], [[-11,21],[67,21]],
    [[26,-15],[26,39]], [[27,-15],[27,39]],
    // North-south streets
    [[-5,-11],[-5,39]],
    [[9,-15],[9,34]],
    [[15,4],[15,14]], [[15,20],[15,39]],
    [[20,-15],[20,21]], [[20,28],[20,39]],
    [[33,-9],[33,14]], [[33,20],[33,34]],
    [[39,-15],[39,21]], [[39,28],[39,39]],
    [[45,-15],[45,34]],
    [[52,-15],[52,-4]],
    [[60,-11],[60,39]],
    // East-west streets
    [[9,-9],[45,-9]],
    [[-11,-4],[67,-4]],
    [[-11,8],[67,8]],
    [[-11,14],[33,14]], [[39,14],[67,14]],
    [[-11,28],[15,28]], [[20,28],[67,28]],
    [[-11,34],[67,34]],
    // Winding connectors
    [[20,17],[23,17],[23,14]],
    [[15,24],[23,24],[23,20]],
    [[33,24],[36,24],[36,20]],
    [[45,17],[49,17],[49,21]],
    [[4,36],[7,36],[7,34]],
    [[-11,2],[-7,2],[-7,-4]],
    [[52,-9],[56,-9],[56,-4]],
    // Cul-de-sacs
    [[9,24],[5,24]], [[45,11],[48,11]], [[27,4],[31,4]], [[60,36],[64,36]], [[9,-12],[12,-12]], [[60,31],[56,31]],
    // Sea-bridge and spiral approaches
    [[12,39],[12,40]], [[36,39],[36,40]],
    [[43,-4],[43,-6]], [[17,-9],[17,-11]], [[58,28],[58,25]], [[14,4],[14,0]], [[49,34],[49,32]],
    // Where the open roads (flow.js) come ashore, and the straights that follow them
    [[54,39],[54,41]], [[56,-16],[56,-9]], [[-4,17],[-11,17]], [[-11,2],[-12,2]], [[-7,39],[-7,41]],
    // South island: a street straight over the top of the hill, a ring round it and a tunnel under it
    [[10,64],[45,64],[45,80],[10,80],[10,64]], [[46,72],[43,72]], [[17,72],[9,72]], [[30,62],[30,80]],
    // North cape
    [[24,-42],[48,-42],[48,-34],[24,-34],[24,-42]], [[23,-38],[28,-38]], [[36,-38],[37,-38]],
  ],
  // ---- level 1: ring road, causeway, terrace streets
  [
    [[12,11],[42,11],[42,31],[12,31],[12,11]],
    [[12,43],[12,46],[36,46],[36,43]],
    [[34,11],[34,31]],                               // through the old town, over both avenues
    [[42,15],[30,15],[30,18],[34,18]],
    [[12,26],[-8,26],[-8,31],[-2,31],[-2,26]],       // west terrace
    [[2,-7],[2,-11],[6,-11],[6,-7],[2,-7]], [[2,-9],[-2,-9]],
    [[30,18],[28,18]],                               // launch street: ends in mid-air over the avenue
    [[-8,28],[-10,28]],
    [[20,68],[40,68],[40,76],[20,76],[20,68]],       // half way up the south island's hill
    [[31,-38],[33,-38]], [[40,-38],[41,-38]],        // humps along the north cape
    [[58,62],[66,62]], [[62,58],[62,62]],            // the park out at sea
  ],
  // ---- level 2: skyways
  [
    [[17,-12],[17,-14],[24,-14],[24,19],[38,19],[38,13],[37,13]],
    [[38,17],[56,17]], [[40,15],[40,17]],
    [[56,17],[64,17],[64,8],[56,8],[56,17]],         // east hill loop
    [[58,24],[58,17]],
    [[36,72],[37,72]], [[23,72],[24,72]], [[44,-38],[50,-38]],
  ],
  // ---- level 3: the summit road
  [
    [[40,-6],[40,12]], [[40,5],[52,5],[52,11],[60,11],[60,14]],
    [[27,72],[33,72]],                               // the south island's summit
  ],
  // ---- level 4: the crown loop round downtown, and its eastern circuit over the hill
  [
    [[30,-2],[48,-2],[48,22],[30,22],[30,-2]],
    [[48,2],[66,2],[66,19],[48,19]],
    [[44,2],[44,-2]], [[49,8],[48,8]],               // up from the summit road
    [[49,31],[49,25],[46,25],[46,22]],               // from the south-east spiral
  ],
  // ---- level 5: skyline drive, interlocked with the crown loop
  [
    [[18,4],[43,4],[43,26],[18,26],[18,4]],
    [[27,10],[18,10]], [[36,25],[36,26]],            // up from the crown loop
    [[11,0],[11,7],[18,7]],                          // from the north-west spiral
  ],
];

// Terraces: [level, x0, z0, x1, z1]. Streets that run underneath become tunnels.
const TERRACES = [
  [1, 28, 12, 41, 19], [2, 37, 12, 41, 19],                             // old town, beside the ring
  [1, 54, 6, 66, 19], [2, 55, 7, 65, 18], [3, 58, 9, 62, 14],           // east hill
  [1, -10, 22, -1, 33], [2, -6, 27, -4, 30],                            // west terrace
  [1, -4, -14, 8, -5],                                                  // north-west heights
  [1, 20, 67, 40, 77], [2, 23, 69, 37, 75], [3, 27, 71, 33, 73],        // south island
  [1, 31, -41, 33, -35], [1, 40, -41, 43, -35], [2, 44, -41, 46, -35],  // north cape
];

// Parks on stilts over the water: [level, x0, z0, x1, z1]
export const DECKS = [[1, 13, 43, 26, 45], [1, 58, 58, 66, 66]];

// Straight ramps: [level, low cell x, low cell z, uphill direction]
const RAMPS = [
  [0,10,17,0], [0,44,24,2], [0,30,9,3], [0,23,33,1], [0,18,13,1], [0,36,29,3],
  [0,12,41,3], [0,36,41,3],
  [0,-8,33,1], [0,2,-5,1], [0,-4,-9,0],
  [1,35,13,0], [2,40,14,1], [2,60,16,1],
  [3,44,4,1], [3,51,8,2], [4,29,10,2], [4,36,23,3],   // on stilts, high over the streets
  [0,42,72,2], [1,39,72,2], [2,35,72,2], [2,25,72,0], [1,21,72,0], [0,18,72,0],   // up, up, up; down, down, down
  [0,29,-38,0], [0,35,-38,2], [0,38,-38,0], [1,42,-38,0],                       // up, down, up, up
];

// Spiral ramps, climbing half a level per quarter turn: [x, z of the 4x4 corner, start level, quarters]
export const SPIRALS = [[40,-8,0,6], [14,-13,0,4], [55,23,0,4], [11,-2,0,10], [46,30,0,8]];

// Terrace edges with no railing: [level, x, z, direction]
export const LAUNCHES = [[1,28,18,2]];

const ROUNDABOUTS = [[9,14],[45,28],[33,8],[15,34],[45,14],[39,34],[9,-4],[-5,8],[60,-4],[60,34]];

export const LAND = [[-7,-17],[62,-17],[62,-13],[69,-13],[69,42.6],[-13,42.6],[-13,-13],[-7,-13]];

/** All the land there is: the city, the island to the south and the cape to the north. */
export const LANDS = [LAND, [[7.6,61],[48,61],[48,82.4],[7.6,82.4]], [[21.6,-45],[51,-45],[51,-31.6],[21.6,-31.6]]];

export const isAvenue = (x, z) => z > -16 && z < 40 && (z === 20 || z === 21 || x === 26 || x === 27);

export function buildNetwork() {
  const L = range(LEVELS), conn = L.map(() => new Map()), covered = L.map(() => new Map()), top = new Map();
  const add = (l, x, z, d) => conn[l].set(key(x, z), (conn[l].get(key(x, z)) || 0) | bit(d));
  for (const [l, x0, z0, x1, z1] of TERRACES) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) top.set(key(x, z), Math.max(l, top.get(key(x, z)) || 0));

  const path = (l, pts) => {
    for (let i = 1; i < pts.length; i++) {
      let [x, z] = pts[i - 1]; const [tx, tz] = pts[i];
      if (x !== tx && z !== tz) throw new Error('diagonal path ' + pts[i - 1] + ' -> ' + pts[i]);
      const d = tx > x ? 0 : tz < z ? 1 : tx < x ? 2 : 3;
      while (x !== tx || z !== tz) { add(l, x, z, d); x += DX[d]; z += DZ[d]; add(l, x, z, (d + 2) % 4); }
    }
  };
  ROADS.forEach((ps, l) => ps.forEach(p => path(l, p)));

  // A piece: {name, layer, x, z (tile-space centre), k, cells, ports}. A port is one side open to traffic:
  // l/x/z is the cell just inside the piece and d points outward.
  const pieces = [];
  const put = (name, layer, x, z, k, cells, extra) => {
    const p = { name, layer, x, z, k, cells, id: pieces.length, ...extra };
    if (!p.spiral) for (const c of cells) {
      if (covered[layer].has(c)) throw new Error(`overlap on level ${layer} at ${unkey(c)}: ${name}`);
      covered[layer].set(c, p);
    }
    pieces.push(p); return p;
  };

  const ramps = RAMPS.map(([l, x, z, d]) => {
    const hx = x + DX[d], hz = z + DZ[d], cells = [key(x, z), key(hx, hz)], where = `${l}:${x},${z}`;
    for (const c of cells) {
      if (conn[l].has(c) || conn[l + 1].has(c)) throw new Error('ramp blocked ' + where);
      if ((top.get(c) || 0) > l) { for (let q = 0; q < l + 1; q++) if (q < l && conn[q].has(c)) throw new Error('ramp over tunnel ' + where); top.set(c, l); }   // cut a notch in the terrace
    }
    if (!conn[l].has(key(x - DX[d], z - DZ[d]))) throw new Error('ramp has no lower road ' + where);
    if (!conn[l + 1].has(key(hx + DX[d], hz + DZ[d]))) throw new Error('ramp has no upper road ' + where);
    add(l, x - DX[d], z - DZ[d], d); add(l + 1, hx + DX[d], hz + DZ[d], (d + 2) % 4);
    const p = put('road-slant-curve', l, (x + hx) / 2, (z + hz) / 2, d, cells, { ramp: true, ports: [{ l, x, z, d: (d + 2) % 4 }, { l: l + 1, x: hx, z: hz, d }] });
    for (const c of cells) covered[l + 1].set(c, p);
    return p;
  });

  const spirals = SPIRALS.map(([X, Z, l0, n], si) => {
    // Quarter q spans 2x2 cells; q = 0 NE, 1 NW, 2 SW, 3 SE. Climbing runs counter-clockwise.
    const seam = q => [[X + 3, Z + 2, 1], [X + 2, Z, 2], [X, Z + 1, 3], [X + 1, Z + 3, 0]][q % 4];   // cell before quarter q, heading into it
    for (let i = 0; i < n; i++) {
      const q = i % 4, qx = q === 0 || q === 3 ? X + 2 : X, qz = q < 2 ? Z : Z + 2;
      const [ax, az, ad] = seam(q), [bx, bz, bd] = seam(q + 1);
      const lv = j => j === 0 ? l0 : j === n ? l0 + n / 2 : `s${si}.${j}`;
      put('spiral', l0, qx + .5, qz + .5, q, [key(qx, qz), key(qx + 1, qz), key(qx, qz + 1), key(qx + 1, qz + 1)], {
        spiral: true, y0: l0 + i / 2, ports: [{ l: lv(i), x: ax + DX[ad], z: az + DZ[ad], d: (ad + 2) % 4 }, { l: lv(i + 1), x: bx, z: bz, d: bd }],
      });
    }
    const [ax, az, ad] = seam(0), [bx, bz, bd] = seam(n), ex = bx + DX[bd], ez = bz + DZ[bd], l1 = l0 + n / 2;
    if (!conn[l0].has(key(ax, az))) throw new Error('spiral has no lower road');
    if (!conn[l1].has(key(ex, ez))) throw new Error('spiral has no upper road ' + [ex, ez]);
    add(l0, ax, az, ad); add(l1, ex, ez, (bd + 2) % 4);
    return { x: X + 1.5, z: Z + 1.5, l0, l1, X, Z };
  });
  for (const [l, x, z, d] of LAUNCHES) add(l, x, z, d);
  const flows = FLOWS.map(buildFlow); for (const { name, from, to } of flows) for (const [l, x, z, d] of [from, to]) { if (!conn[l].has(key(x, z))) throw new Error(name + ' has no road at ' + [l, x, z]); add(l, x, z, d); }
  const decks = L.map(() => new Set()); for (const [l, x0, z0, x1, z1] of DECKS) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) decks[l].add(key(x, z));

  const inSpiral = (x, z) => spirals.some(s => x >= s.X && x <= s.X + 3 && z >= s.Z && z <= s.Z + 3);
  for (const [x, z] of ROUNDABOUTS) {
    const cells = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const k = key(x + a, z + b), c = conn[0].get(k) || 0;
      if (a && b ? c : a || b ? !isStraight(c) : c !== 15) throw new Error('roundabout does not fit ' + [x, z] + ' at ' + [x + a, z + b]);
      cells.push(k); top.delete(k);   // a terrace stops short of the circle: its corner would stand in the road
    }
    put('road-roundabout', 0, x, z, 0, cells, { ports: [0, 1, 2, 3].map(d => ({ l: 0, x: x + DX[d], z: z + DZ[d], d })) });
  }

  for (const layer of L) {
    const C = conn[layer], cov = covered[layer];
    const adj = b => { for (let d = 0; d < 4; d++) if (b === (bit(d) | bit((d + 1) % 4))) return d; return -1; };
    // Sweeping 2x2 curves wherever a corner has room for one
    for (const [k, b] of C) {
      const d = adj(b); if (d < 0 || cov.has(k)) continue;
      const [x, z] = unkey(k), e = (d + 1) % 4;
      const A = key(x + DX[d], z + DZ[d]), B = key(x + DX[e], z + DZ[e]), I = key(x + DX[d] + DX[e], z + DZ[d] + DZ[e]);
      const tops = new Set([k, A, B, I].map(q => (top.get(q) || 0) === layer ? 1 : (top.get(q) || 0) > layer ? 2 : 0));
      if ([A, B].every(q => isStraight(C.get(q) || 0) && !cov.has(q)) && !C.has(I) && !cov.has(I) && tops.size === 1 && ![k, A, B, I].some(q => inSpiral(...unkey(q))))
        put('road-curve', layer, x + (DX[d] + DX[e]) / 2, z + (DZ[d] + DZ[e]) / 2, (d + 2) % 4, [k, A, B, I], { ports: [{ l: layer, x: x + DX[d], z: z + DZ[d], d }, { l: layer, x: x + DX[e], z: z + DZ[e], d: e }] });
    }
    for (const [k, b] of C) {
      if (cov.has(k)) continue;
      const [x, z] = unkey(k), n = count(b), ave = layer === 0 && isAvenue(x, z), street = (top.get(k) || 0) >= layer;
      const ports = { ports: [0, 1, 2, 3].filter(d => b & bit(d)).map(d => ({ l: layer, x, z, d })) };
      if (n === 1) put('road-end-round', layer, x, z, [1, 2, 4, 8].indexOf(b), [k], ports);
      else if (n === 2) {
        const d = adj(b);
        if (d >= 0) put('road-bend', layer, x, z, (d + 2) % 4, [k], ports);
        else {
          const near = [0, 1, 2, 3].filter(q => b & bit(q)).every(q => isStraight(C.get(key(x + DX[q], z + DZ[q])) || 0));
          const zebra = street && !ave && near && ((x * 7 + z * 13) % 11 + 11) % 11 === 0;
          put(zebra ? 'road-crossing' : 'road-straight', layer, x, z, b === 5 ? 0 : 1, [k], ports);
        }
      } else if (n === 3) {
        const miss = [0, 1, 2, 3].find(q => !(b & bit(q)));
        put(!street || ave ? 'road-intersection' : 'road-intersection-path', layer, x, z, (miss + 3) % 4, [k], ports);
      } else put(ave ? 'road-crossroad' : 'road-crossroad-path', layer, x, z, 0, [k], ports);
    }
  }

  const topAt = (x, z) => top.get(key(x, z)) || 0;
  const roadAt = (l, x, z) => covered[l]?.get(key(x, z));
  /** Is this terrace column solid between level l and l + 1? Roads underneath leave it hollow. */
  const solidAt = (l, x, z) => topAt(x, z) > l && !roadAt(l, x, z);
  /** Is there something flat to stand on at level l? */
  const floorAt = (l, x, z) => {
    const t = topAt(x, z), p = roadAt(l, x, z);
    if (p && p.ramp) return p.layer === l;
    const bend = p?.name === 'road-curve';   // only part of its tiles is road, with railings of its own
    return t === l || (decks[l].has(key(x, z)) && !bend) || (t > l && !!p) || (!!p && !bend);
  };
  return { flows, flowPieces: flows.flatMap((f, i) => flowPieces(f, 1e5 + i * 1e3)), decks, conn, pieces, covered, ramps, spirals, top, topAt, roadAt, solidAt, floorAt, inSpiral };
}
const range = n => Array.from({ length: n }, (_, i) => i);

/** Every coast as a rounded, dense, closed polyline in tile space: the city first. */
export const coastlines = () => LANDS.map(l => coastline(l));
export function coastline(LAND, radius = 1.45, steps = 8) {
  const out = [], n = LAND.length;
  for (let i = 0; i < n; i++) {
    const p = LAND[(i + n - 1) % n], c = LAND[i], q = LAND[(i + 1) % n];
    const u = [Math.sign(p[0] - c[0]), Math.sign(p[1] - c[1])], v = [Math.sign(q[0] - c[0]), Math.sign(q[1] - c[1])];
    for (let s = 0; s <= steps; s++) {
      const a = s / steps * Math.PI / 2;   // arc between the tangent points
      const m = radius * (1 - Math.sin(a)), o = radius * (1 - Math.cos(a));
      out.push([c[0] + u[0] * m + v[0] * o, c[1] + u[1] * m + v[1] * o]);
    }
  }
  return out;
}

export function insidePolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
