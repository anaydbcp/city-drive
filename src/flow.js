// Open roads: long curves, crests and drops laid freely over the water and between the levels, joined to the tile streets at both ends.
// Pure data and geometry, no three.js, so it can be tested in node.
//
// Each one borrows from a road people travel to drive: the Atlantic Ocean Road's humped bridges, the Tail of the Dragon's linked bends,
// Laguna Seca's Corkscrew, the long flat run over the Florida Keys, and San Francisco's streets that drop one block at a time.
import { T, RISE, LEVELS, wx, wz, cellX, cellZ, DX, DZ, CX, CZ, key } from './grid.js';

export const HALF = T / 2, STEP = 2, DECK = 1.5, HEADROOM = 6;   // half the width, metres between samples, depth of the deck, clear height a road needs above it

// from/to: [level, x, z, side of that tile the road leaves by]. via: corners [x, z, radius], all in tiles.
// y: [tiles along (negative: from the end), height in metres]. The road is level at every one of them, so equal neighbours make a flat step.
export const FLOWS = [
  { name: 'keys', tone: 0x2fa7a0, from: [1, 24, 46, 3], to: [0, 30, 62, 1], via: [[24, 50, 5], [30, 56, 5]], y: [[3, 16], [6.4, 7], [9.8, 15], [-1, 0]] },
  { name: 'bay bridge', tone: 0xe2574c, from: [0, 54, 41, 3], to: [1, 62, 58, 1], via: [[54, 48, 5], [62, 53, 4]], y: [[4.8, 1.5], [8.4, 15], [12, 15], [-1.4, 8]], towers: [8.2, 12.6] },
  { name: 'corkscrew', tone: 0xf2a33a, from: [4, 66, 10, 0], to: [1, 66, 62, 0], via: [[77, 10, 8], [84, 24, 9], [76, 36, 9], [80, 46, 10], [80, 62, 10]], y: [[2, 32], [5, 37], [9, 37], [13, 27], [15.5, 27], [20, 16.5], [23, 16.5], [27, 7], [32, 7], [36, 16], [40, 5], [44, 15], [48, 5], [-8, 5], [-2, 8]] },
  { name: 'dragon', tone: 0x5fae57, from: [2, 21, -14, 1], to: [0, 23, -38, 2], via: [[21, -18, 5], [15, -22, 4.4], [19, -29, 5.6], [14, -38, 3.9]], y: [[5, 16.5], [8.5, 9], [11.5, 14], [15.5, 6], [19, 11], [-5, 1.2], [-1, 0]] },
  { name: 'west sweep', tone: 0x4f8fe0, from: [1, -10, 28, 2], to: [0, -12, 2, 2], via: [[-20, 28, 7], [-25, 15, 9], [-20, 2, 7]], y: [[3.4, 18], [6.5, 18], [11, 6], [15.5, 15], [20, 5], [24.5, 12], [-3.4, 1.5], [-1, 0]] },
  { name: 'park run', tone: 0xf2a33a, from: [1, 58, 62, 2], to: [0, 46, 72, 0], via: [[54, 62, 4.6], [51, 72, 5.4]], y: [[2, 8], [5.6, 2.5], [9.4, 10], [-1.8, 0]] },
  { name: 'cape bridge', tone: 0xe2574c, from: [2, 50, -38, 0], to: [0, 56, -16, 1], via: [[61, -38, 6], [61, -29.5, 6], [56, -23.5, 5]], y: [[2.6, 16], [6, 25], [10.5, 25], [13.6, 17], [15.4, 17], [18.4, 9], [20.2, 9], [-6, 1], [-1, 0]], towers: [5.4, 10.8] },
  { name: 'cascade', tone: 0xb46be0, from: [5, 18, 17, 2], to: [0, -4, 17, 0], via: [], y: [[1, 40], [3.6, 33], [4.7, 33], [7.2, 26], [11, 26], [13.4, 17.5], [14.4, 17.5], [16.6, 8.7], [17.5, 8.7], [20, 0]] },
  { name: 'long causeway', tone: 0x2fa7a0, from: [0, 9, 72, 2], to: [0, -7, 41, 3], via: [[-6, 72, 9], [-12, 56, 10], [-7, 46, 8]], y: [[2.5, 2], [6, 2], [10, 9], [14, 3], [19, 3], [23, 14], [27, 3], [-4, 3], [-1, 0]] },
];

const smooth = t => t * t * (3 - 2 * t), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The centre line as samples STEP apart: position, direction of travel and cross-fall (positive raises the right-hand edge). */
export function buildFlow(def, n = 0) {
  const end = ([, x, z, d]) => [wx(x) + DX[d] * T / 2, wz(z) + DZ[d] * T / 2], P = [end(def.from), ...def.via.map(([x, z, r]) => [wx(x), wz(z), r * T]), end(def.to)], raw = [P[0]];
  const line = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L)); for (let i = 1; i <= k; i++) raw.push([a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k]); };
  let at = P[0], used = 0;
  for (let i = 1; i < P.length - 1; i++) {   // straight up to each corner, then an arc round it
    const [a, b, c] = [P[i - 1], P[i], P[i + 1]], A = Math.hypot(b[0] - a[0], b[1] - a[1]), C = Math.hypot(c[0] - b[0], c[1] - b[1]), u = [(b[0] - a[0]) / A, (b[1] - a[1]) / A], v = [(c[0] - b[0]) / C, (c[1] - b[1]) / C];
    const side = Math.sign(u[0] * v[1] - u[1] * v[0]), turn = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)), r = b[2], t = r * Math.tan(turn / 2);
    if (t + used > A + .5 || i === P.length - 2 && t > C + .5) throw new Error(`${def.name}: no room for corner ${i}: ${((t + used - A) / T).toFixed(2)} tiles over`); used = t;
    const s = [b[0] - u[0] * t, b[1] - u[1] * t], o = [s[0] - u[1] * side * r, s[1] + u[0] * side * r]; line(at, s); const k = Math.max(2, Math.round(r * turn));
    for (let j = 1; j <= k; j++) { const q = turn * j / k * side, x = s[0] - o[0], z = s[1] - o[1]; raw.push([o[0] + x * Math.cos(q) - z * Math.sin(q), o[1] + x * Math.sin(q) + z * Math.cos(q)]); } at = raw.at(-1);
  }
  line(at, P.at(-1));
  // Ease into and out of the arcs, as a real road does, with both ends left exactly where they are
  let pts = raw; for (let pass = 0; pass < 2; pass++) { const sum = [[0, 0]]; for (const p of pts) { const q = sum.at(-1); sum.push([q[0] + p[0], q[1] + p[1]]); } pts = pts.map((p, i) => { const w = Math.min(10, i, pts.length - 1 - i), a = sum[i - w], b = sum[i + w + 1]; return [(b[0] - a[0]) / (2 * w + 1), (b[1] - a[1]) / (2 * w + 1)]; }); }
  const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = acc.at(-1), N = Math.round(len / STEP), step = len / N, X = [], Z = []; let j = 0;
  for (let i = 0; i <= N; i++) { const s = Math.min(len, i * step); while (j < acc.length - 2 && acc[j + 1] < s) j++; const t = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1), 0, 1); X.push(pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t); Z.push(pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t); }
  const keys = [[0, def.from[0] * RISE], ...def.y.map(([s, y]) => [s < 0 ? len + s * T : s * T, y]), [len, def.to[0] * RISE]]; for (let i = 1; i < keys.length; i++) if (keys[i][0] <= keys[i - 1][0]) throw new Error(`${def.name}: heights out of order at ${i}`);
  const Y = X.map((_, i) => { const s = i * step; let k = 0; while (k < keys.length - 2 && keys[k + 1][0] < s) k++; return keys[k][1] + (keys[k + 1][1] - keys[k][1]) * smooth(clamp((s - keys[k][0]) / (keys[k + 1][0] - keys[k][0]), 0, 1)); });
  const dir = (d, i) => { if (!i) return [DX[def.from[3]], DZ[def.from[3]]][d]; if (i === N) return -[DX[def.to[3]], DZ[def.to[3]]][d]; const x = X[i + 1] - X[i - 1], z = Z[i + 1] - Z[i - 1]; return (d ? z : x) / Math.hypot(x, z); }, ux = X.map((_, i) => dir(0, i)), uz = X.map((_, i) => dir(1, i));
  const curve = X.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(N, i + 1); return ((ux[b] - ux[a]) * uz[i] - (uz[b] - uz[a]) * ux[i]) / ((b - a) * step); });   // positive to the left
  const lean = curve.map(k => clamp(k * 7, -.1, .1)), bank = lean.map((_, i) => { const w = Math.min(8, i, N - i); let s = 0; for (let q = -w; q <= w; q++) s += lean[i + q]; return s / (2 * w + 1) * Math.min(1, i / 6, (N - i) / 6, Math.max(0, Y[i]) / 4); });   // no banking where it lies on the ground
  return { ...def, n, N, step, len, X, Y, Z, ux, uz, curve, bank };
}

/** Where a spot lies on a road, looking only at samples a..b: [height, metres right of the middle, sample], or null beside it. */
export function onFlow(f, a, b, x, z) {
  let i = a, d = 1e9; for (let k = a; k <= b; k++) { const p = x - f.X[k], q = z - f.Z[k], e = p * p + q * q; if (e < d) { d = e; i = k; } }
  if (d > 90) return null; const p = x - f.X[i], q = z - f.Z[i], s = (p * f.ux[i] + q * f.uz[i]) / f.step, lat = q * f.ux[i] - p * f.uz[i]; if (Math.abs(lat) > HALF || i + s < -.02 || i + s > f.N + .02) return null;
  const j = clamp(s < 0 ? i - 1 : i, 0, f.N - 1), t = clamp(i + s - j, 0, 1); return [f.Y[j] + (f.Y[j + 1] - f.Y[j]) * t + lat * (f.bank[j] + (f.bank[j + 1] - f.bank[j]) * t), lat, i];
}

/** Every tile a road passes over: key -> [first sample, last sample] runs. */
export function flowCells(f, reach = HALF + 1) {
  const m = new Map(); for (let i = 0; i <= f.N; i++) for (const o of [-reach, -reach / 2, 0, reach / 2, reach]) { const k = key(cellX(f.X[i] - f.uz[i] * o), cellZ(f.Z[i] + f.ux[i] * o)); if (!m.has(k)) m.set(k, []); const runs = m.get(k), l = runs.at(-1); if (l && i - l[1] < 6) l[1] = Math.max(l[1], i); else runs.push([i, i]); }
  for (const runs of m.values()) for (const r of runs) { r[0] = Math.max(0, r[0] - 3); r[1] = Math.min(f.N, r[1] + 3); } return m;
}

/** The same roads cut into short lengths that the lane graph can use like any other piece. */
export function flowPieces(f, id) {
  const n = Math.max(1, Math.round(f.len / 34)), out = [], [l0, x0, z0, d0] = f.from, [l1, x1, z1, d1] = f.to;
  for (let i = 0; i < n; i++) {
    const a = Math.round(i / n * f.N), b = Math.round((i + 1) / n * f.N), m = a + b >> 1, tag = q => `${f.name}.${q}`; let tight = 0; for (let k = a; k <= b; k++) tight = Math.max(tight, Math.abs(f.curve[k]));
    out.push({ name: 'flow', flow: f, a, b, spiral: true, layer: Math.max(1, Math.min(LEVELS - 1, Math.round(f.Y[m] / RISE))), x: f.X[m] / T + CX, z: f.Z[m] / T + CZ, k: 0, cells: [], id: id + i, speed: Math.min(i && i < n - 1 ? 20 : 14, Math.sqrt(5.5 / Math.max(tight, 1e-4))),
      ports: [i ? { l: tag(i), x: 0, z: 0, d: 2 } : { l: l0, x: x0 + DX[d0], z: z0 + DZ[d0], d: (d0 + 2) % 4 }, i < n - 1 ? { l: tag(i + 1), x: -1, z: 0, d: 0 } : { l: l1, x: x1 + DX[d1], z: z1 + DZ[d1], d: (d1 + 2) % 4 }] });
  }
  return out;
}

/** Everything a road runs into: other roads, hills, railways and windmills. Empty when it is clear. */
export function flowClashes(net, flows, lines = [], mills = []) {
  const bad = [];
  for (const f of flows) for (let i = 0; i <= f.N; i++) {
    const say = (what, by) => { if (bad.at(-1)?.[0] !== f.name || bad.at(-1)?.[1] !== what) bad.push([f.name, what, +(i * f.step / T).toFixed(1), (f.X[i] / T + CX).toFixed(1), (f.Z[i] / T + CZ).toFixed(1), +f.Y[i].toFixed(1), by]); };
    for (const o of [-HALF, 0, HALF]) {
      const x = f.X[i] - f.uz[i] * o, z = f.Z[i] + f.ux[i] * o, y = f.Y[i] + o * f.bank[i], cx = cellX(x), cz = cellZ(z), home = [f.from, f.to].some(([, a, b]) => Math.abs(cx - a) <= 1 && Math.abs(cz - b) <= 1);
      if (home) continue; if (net.inSpiral(cx, cz)) say('spiral'); { const top = net.topAt(cx, cz) * RISE; if (top && top > y - DECK) say('hill'); }
      for (let l = 0; l < LEVELS; l++) { const p = net.roadAt(l, cx, cz); if (p && y - DECK < (p.ramp ? p.layer + 1 : l) * RISE + HEADROOM && y + HEADROOM > p.layer * RISE - 1.3) say(p.name, l); }
    }
    for (const l of lines) for (let k = 0; k < l.N; k += 2) { const [x, y, z] = l.P[k]; if (Math.abs(x - f.X[i]) < 12 && Math.abs(z - f.Z[i]) < 12 && Math.hypot(x - f.X[i], z - f.Z[i]) < 11.4 && y - 1.2 < f.Y[i] + HEADROOM && y + 5.1 > f.Y[i] - DECK) say('railway', +y.toFixed(1)); }
    for (const [a, b] of mills) if (Math.hypot(wx(a) - f.X[i], wz(b) - f.Z[i]) < 26) say('windmill', [a, b]);
    for (const g of flows) for (let k = 0; k <= g.N; k += 3) { if (g === f && Math.abs(k - i) < 30) continue; const d = Math.hypot(g.X[k] - f.X[i], g.Z[k] - f.Z[i]); if (d < 2 * HALF + 1 && Math.abs(g.Y[k] - f.Y[i]) < HEADROOM + DECK) say('open road', g.name); }
  }
  return bad;
}
