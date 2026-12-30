import * as THREE from 'three';
import { wx, wz, cellX, cellZ, key, T } from './network.js';
import { MILLS, UNDER } from './rail.js';

const W = n => 'watercraft/' + n, SPEED = 'abcdefghij'.split('').map(c => W('boat-speed-' + c)), HOUSE = 'abcd'.split('').map(c => W('boat-house-' + c)), SAIL = [W('boat-sail-a'), W('boat-sail-b')];
const WORK = [W('boat-tug-a'), W('boat-tug-b'), W('boat-tug-c'), W('boat-tow-a'), W('boat-tow-b'), W('boat-fishing-small')], CARGO = ['a', 'b', 'c'].map(c => W('ship-cargo-' + c)), BOXES = ['a', 'b', 'c'].map(c => W('cargo-container-' + c));
const FAR = 'abcdefghijklmn'.split('').map(c => 'commercial/low-detail-building-' + c);
export const HARBOUR_MODELS = [...SPEED, ...HOUSE, ...SAIL, ...WORK, ...CARGO, ...BOXES, ...FAR, 'boat-row-small', 'boat-row-large', 'boat-fan', 'buoy', 'buoy-flag', 'ship-ocean-liner', 'ship-ocean-liner-small', 'cargo-pile-a', 'cargo-pile-b'].map(n => n.includes('/') ? n : W(n));

// Where along each shore, and what kind of harbour: S south, N north, E east, W west
const PLACES = [['S', 4, 'sail'], ['S', 29.5, 'house'], ['S', 44, 'speed'], ['S', 62.5, 'fish'], ['N', 2.5, 'liner'], ['N', 11.5, 'cargo'], ['N', 23, 'house'], ['N', 35, 'speed'], ['N', 48, 'fish'], ['E', -5, 'speed'], ['E', 13, 'house'], ['E', 23, 'cargo'], ['E', 33, 'sail'], ['W', -3, 'fish'], ['W', 14, 'speed'], ['W', 23, 'house'], ['W', 32, 'cargo']];

export function buildHarbours(ctx) {
  const { scene, inst, block, place, M, V, Q, UP, solid, lamps, bulbs, rnd, pick, between, bounds, flatMat, glassMat, stripMat, colours: { CONCRETE, DARK, CREAM, RED }, WATER, water, rails, roadAt, piers, flowAt } = ctx;
  const BOARD = new THREE.Color(0xc58a63), BOARD2 = new THREE.Color(0xa8704f), YELLOW = new THREE.Color(0xf2b84b), taken = [], MID = { range: 520 };
  const pierNear = (x, z, r) => piers.some(q => Math.hypot(q[0] - x, q[1] - z) < r + 1.6);
  const isFree = (x, z, r, h) => !pierNear(x, z, r) && water(x, z) && water(x + r, z) && water(x - r, z) && water(x, z + r) && water(x, z - r) && !taken.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + r) && ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => { const cx = cellX(x + a), cz = cellZ(z + b), e = rails.get(key(cx, cz)); return roadAt(1, cx, cz) || flowAt(x + a, z + b, 3) !== null || (e && e[0] - UNDER < WATER + h + 1); });
  const float = (id, x, z, yaw, s, draught = .16) => { M.compose(V(x, WATER - draught * s, z), Q.setFromAxisAngle(UP, yaw), V(s, s, s)); inst.add(id, M, '', MID); };
  let moored = 0; const hulls = [];
  /** Claims a rectangle of water unless a column or another hull is in it. */
  const berth = (x, z, hx, hz) => { const m = .45; if (piers.some(q => Math.abs(q[0] - x) < hx + 1.7 && Math.abs(q[1] - z) < hz + 1.7) || hulls.some(q => Math.abs(q[0] - x) < hx + q[2] + m && Math.abs(q[1] - z) < hz + q[3] + m)) return false; hulls.push([x, z, hx, hz]); return true; };
  for (const [shore, at, kind] of PLACES) {
    const S = { S: [wx(at), wz(42.6), 1, 0, 0, 1], N: [wx(at), wz(-17), 1, 0, 0, -1], E: [wx(69), wz(at), 0, 1, 1, 0], W: [wx(-13), wz(at), 0, 1, -1, 0] }[shore], [ox, oz, tx, tz, nx, nz] = S;
    const P = (a, o) => [ox + tx * a + nx * o, oz + tz * a + nz * o], slab = (a, o, wa, wo, y, h, c, mat, opts = MID) => { const [x, z] = P(a, o); block(x, y, z, tx ? wa : wo, h, tx ? wo : wa, c, mat, opts); };
    const yawT = Math.atan2(tx, tz), yawN = Math.atan2(nx, nz), lamp = (a, o, y) => { const [x, z] = P(a, o); slab(a, o, .16, .16, y, 3.1, DARK); slab(a, o, .5, .5, y + 3, .22, CREAM); bulbs.push({ x, y: y + 2.95, z, s: 3 }); lamps.push({ x, z, level: 0, power: .7, radius: 13 }); };
    if (kind === 'cargo') {
      slab(0, 5, 84, 10.4, -3.4, 3.35, CONCRETE); slab(0, 10.1, 84, .5, -.6, .9, YELLOW); for (let a = -38; a <= 38; a += 9.5) slab(a, 10.5, 1.1, .5, -2.4, 1.9, DARK);
      const s = 4.4, [x, z] = P(rnd() < .5 ? -6 : 6, 10.9 + 1.96 * s); float(pick(CARGO), x, z, yawT + (rnd() < .5 ? Math.PI : 0), s, .3); moored++; taken.push([...P(-14, 19), 11], [...P(0, 19), 11], [...P(14, 19), 11]);
      const crane = a => {   // ship-to-shore crane: portal, boom, cab
        for (const q of [-5, 5]) for (const o of [1.6, 8.6]) slab(a + q, o, .9, .9, 0, 17, RED); for (const o of [1.6, 8.6]) { slab(a, o, 10.9, .8, 8.5, 1, RED); slab(a, o, 10.9, .9, 16.4, 1.1, RED); } for (const q of [-5, 5]) slab(a + q, 5.1, .8, 7.9, 10.8, .8, RED);
        for (const q of [-1.6, 1.6]) slab(a + q, 12, .7, 36, 17.5, 1, YELLOW); for (let o = -4; o < 30; o += 4.8) slab(a, o, 3.4, .4, 17.7, .5, YELLOW); slab(a, 3, 3.6, 5, 18.5, 2.8, CREAM); slab(a, 3, 3.7, 3.4, 19.3, 1.1, null, glassMat); slab(a, 5.1, .7, .7, 18.4, 7.5, RED);
        const bar = (o0, y0, o1, y1) => { const L = Math.hypot(o1 - o0, y1 - y0), [bx, bz] = P(a, (o0 + o1) / 2), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(nx * (o1 - o0) / L, (y1 - y0) / L, nz * (o1 - o0) / L)); M.compose(V(bx, (y0 + y1) / 2, bz), q, V(.28, L, .28)); inst.addGeometry('cube', cube, flatMat, M, RED, MID); }; bar(5.1, 25.6, 27, 18.5); bar(5.1, 25.6, -5, 18.5);
        const o = between(17, 21); slab(a, o, 2, 2.6, 16.4, 1.1, DARK); for (const q of [-.7, .7]) slab(a + q, o, .09, .09, 8.4, 8, DARK); const [cx, cz] = P(a, o); M.compose(V(cx, 5.9, cz), Q.setFromAxisAngle(UP, yawT), V(2, 2, 2)); inst.add(pick(BOXES), M, '', MID); const [bx, bz] = P(a, 28); bulbs.push({ x: bx, y: 19.4, z: bz, s: 3.4, red: true });
      };
      crane(-17); crane(15);
      for (const a0 of [-35, -4, 32]) for (let i = 0; i < 3; i++) for (let h = 0, H = 1 + Math.floor(rnd() * 3); h < H; h++) { const [cx, cz] = P(a0 + (i - 1) * 3, 4.6); M.compose(V(cx, -.05 + h * 2.2, cz), Q.setFromAxisAngle(UP, yawN), V(2, 2, 2)); inst.add(pick(BOXES), M, '', MID); }
      for (const a of [-40, -8, 24, 40]) lamp(a, 8.8, -.05); continue;
    }
    if (kind === 'liner') {
      slab(0, 3.6, 116, 7.6, -3.4, 3.35, CONCRETE); slab(0, 7.2, 116, .4, -.5, .7, CREAM); const s = 5, [x, z] = P(0, 7.8 + 2.4 * s); float(W('ship-ocean-liner'), x, z, yawT, s, .5); moored++; for (const a of [-40, -20, 0, 20, 40]) taken.push([...P(a, 20), 14]);
      slab(-6, 2.9, 46, 4.6, -.05, 4.4, CREAM); slab(-6, 3, 44, 4.7, 1.1, 2, null, glassMat); slab(-6, 3.2, 48, 6, 4.35, .4, RED); for (const a of [-54, -38, 24, 38, 54]) lamp(a, 5.4, -.05); for (const a of [-20, 6]) slab(a, 7.6, 2, 6, 3.2, .3, DARK);
      for (let a = -48; a <= 48; a += 12) { const [bx, bz] = P(a, 20); bulbs.push({ x: bx, y: 12 + (a % 24 ? 0 : 4), z: bz, s: 3 }); } continue;
    }
    // Jetties with boats moored nose-in on both sides
    const arms = kind === 'house' ? 3 : 3, spread = kind === 'house' ? 23 : kind === 'sail' ? 21 : 19, long = 27, set = { sail: [[...SAIL, ...SAIL, pick(SPEED)], 2.2, 6], speed: [SPEED, 2.1, 5.2], house: [HOUSE, 2.5, 9], fish: [WORK, 2.3, 7.4] }[kind];
    slab(0, 1.4, spread * (arms - 1) + 9, 2.9, -.95, .3, BOARD);
    for (let i = 0; i < arms; i++) {
      const a0 = (i - (arms - 1) / 2) * spread, a = [0, 2.5, -2.5, 5, -5].map(q => a0 + q).find(q => isFree(...P(q, long), 2, 2) && ![0, 4, 8, 12, 16, 20, 24].some(o => pierNear(...P(q, o), 1.6))); if (a === undefined) continue; for (let o = 1; o < long; o += 2.6) slab(a, o + 1.3, 2.5, 2.5, -1.02, .28, Math.round(o / 2.6) % 2 ? BOARD : BOARD2);
      for (let o = 3; o <= long + 1; o += 6) for (const q of [-1.35, 1.35]) slab(a + q, o, .34, .34, -5, 4.75, BOARD2); lamp(a, long - .2, -.75); lamp(a, 9, -.75);
      for (const sd of [-1, 1]) for (let o = 6.4; o < long - 1; o += set[2]) {
        if (rnd() < .16) continue; const id = pick(set[0]), b = bounds(id), s = set[1] * between(.95, 1.06), half = (b.max.z - b.min.z) / 2 * s, [x, z] = P(a + sd * (1.7 + half), o + set[2] * .1); if (!isFree(x, z, Math.min(half, (b.max.x - b.min.x) / 2 * s), b.max.y * s)) continue; const wide = (b.max.x - b.min.x) / 2 * s; if (!berth(x, z, tx ? half : wide, tx ? wide : half)) continue;
        float(id, x, z, yawT + (rnd() < .75 ? (sd > 0 ? Math.PI : 0) : sd > 0 ? 0 : Math.PI), s); moored++;
      }
    }
    for (const a of [-spread * 1.5 - 6, spread * 1.5 + 6]) { const [x, z] = P(a, long + 7); if (isFree(x, z, 2, 5)) { float(W(pick(['buoy', 'buoy-flag'])), x, z, rnd() * 6, 1.7, .1); bulbs.push({ x, y: WATER + 3, z, s: 2.4, red: true }); } }
    for (const a of [-spread * 1.5, spread * 1.5]) for (const o of [5, 10]) if (rnd() < .7) { const [x, z] = P(a + between(-2, 2), o); if (isFree(x, z, 2, 2) && berth(x, z, 2.6, 2.6)) float(W(pick(['boat-row-small', 'boat-row-large'])), x, z, rnd() * 6.28, 1.45, .12); }
  }
  // A distant skyline on islands across the water
  const isle = new THREE.CylinderGeometry(1, 1.12, 1, 40), SAND = new THREE.Color(0xd9c7a0), GRASS = new THREE.Color(0x86b962);
  for (const [cx, cz, r, n] of [[112, -24, 92, 17], [110, 50, 84, 14], [-56, -22, 80, 13], [-54, 52, 94, 18], [24, 104, 80, 12], [30, -70, 92, 15]]) {
    const X = wx(cx), Z = wz(cz); M.compose(V(X, WATER - .4, Z), Q.identity(), V(r, 4.4, r * .72)); inst.addGeometry('isle', isle, flatMat, M, SAND); M.compose(V(X, WATER + 1.1, Z), Q.identity(), V(r * .93, 3, r * .66)); inst.addGeometry('isle', isle, flatMat, M, GRASS);
    const spots = []; for (let q = 0; q < 400 && spots.length < n; q++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * .62, x = X + Math.cos(a) * d * r, z = Z + Math.sin(a) * d * r * .72; if (spots.some(p => Math.hypot(p[0] - x, p[1] - z) < 17)) continue; spots.push([x, z]); const s = between(19, 25) * (1 - d * .55), h = s * (1.05 - d) * between(1, 1.45); M.compose(V(x, WATER + 2.5, z), Q.setFromAxisAngle(UP, Math.floor(rnd() * 4) * Math.PI / 2), V(s, h, s)); inst.add(pick(FAR), M, rnd() < .2 ? 'variation-a' : ''); for (let w = 0; w < 3; w++) bulbs.push({ x: x + between(-4, 4), y: WATER + 5 + rnd() * h * 1.5, z: z + between(-4, 4), s: 3 }); }
    for (let i = 0; i < r * .9; i++) { const a = rnd() * 6.283, d = .74 + rnd() * .14; ctx.tree(X + Math.cos(a) * d * r, Z + Math.sin(a) * d * r * .72, between(1.4, 2.4), WATER + 2.5); }
  }
  // Courses for everything under way, in tile space
  const oval = (cx, cz, rx, rz, n = 14, turn = 1) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832 * turn; return [wx(cx + Math.cos(a) * rx), wz(cz + Math.sin(a) * rz)]; });
  const ring = [[30, 90], [62, 90], [88, 78], [98, 56], [99, 30], [99, 2], [96, -26], [82, -46], [58, -55], [24, -55], [-6, -50], [-28, -34], [-39, -10], [-40, 16], [-39, 44], [-26, 72], [0, 88]].map(([x, z]) => [wx(x), wz(z)]), fleet = [];
  const go = (id, course, size, speed, start, draught = .16) => fleet.push({ id: W(id), course, size, speed, start, draught: draught * size });
  go('ship-cargo-a', ring, 4.4, 6.5, .02, .3); go('ship-cargo-b', ring, 4.4, 6.5, .36, .3); go('ship-cargo-c', ring, 4.4, 6.5, .7, .3); go('ship-ocean-liner-small', ring, 4.2, 6.5, .53, .5); go('boat-tug-a', ring, 2.6, 6.5, .06);
  const south = oval(9, 52, 11, 4.5), north = oval(38, -25.4, 13, 3, 14, -1), west = oval(-32.5, 14, 2, 14), east = oval(91, 16, 2.4, 24, 14, -1);   // each on its own stretch of water between the bridges
  [['boat-sail-a', 0], ['boat-sail-b', .3], ['boat-sail-a', .62]].forEach(([b, s]) => go(b, south, 2.5, 3.6, s)); [['boat-sail-b', .1], ['boat-fishing-small', .45], ['boat-sail-a', .75]].forEach(([b, s]) => go(b, north, 2.5, 3.4, s)); [['boat-sail-a', .2], ['boat-tow-a', .7]].forEach(([b, s]) => go(b, west, 2.5, 3.6, s)); [['boat-sail-b', .4], ['boat-house-c', .9]].forEach(([b, s]) => go(b, east, 2.5, 3.2, s));
  go('boat-speed-c', oval(42, 53, 7, 4.5, 14, -1), 2.2, 14, .1); go('boat-speed-g', oval(38, -25.4, 9, 1.4), 2.2, 13, .5); go('boat-speed-j', oval(71, 50, 5, 4.4, 14, -1), 2.2, 12, .3);
  return { fleet, moored, level: WATER };
}
const cube = new THREE.BoxGeometry(1, 1, 1);
