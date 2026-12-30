// The two elevated railways as pure data: grid moves that thread between the road levels. No three.js here, so it can be tested in node.
import { T, RISE, LEVELS, wx, wz, cellX, cellZ, CX, CZ, DX, DZ, key } from './network.js';

export const UNDER = 1.2, TRAIN = 5.1;          // depth of the viaduct below the rails, height of a train above them
export const MILLS = [[90, -10], [92, -2], [90, 6], [92, 30], [90, 38], [92, 54], [-31, -8], [-32, 2], [-31, 34], [-32, 44], [2, -30], [-4, -36], [4, -43], [64, -44], [70, -34], [73, -24], [54, 76], [60, 82], [68, 74]];

// S level, U up a metre, D down a metre, P platform, L/R quarter turn. Found by a route search, checked by test/rail.test.mjs.
export const LINES = [
  { name: 'city', x: 19, z: 27, d: 0, y: 17, moves: 'PPPSSSSSSSSSSSSSPPPSSSSSSSSSSSSPPPSSSUUULRLUUSSSSSSSUUULPPPDRDDDDDDLSSSSSSSPPPSSSDSSSSSSSRSPPPULUUULUUUUSRDDDDDDDPPPSSSLPPPSSSSSSSSSSSSSSPPPSLSRPPPDSLLR' },
  { name: 'coast', x: 63, z: 37, d: 0, y: 9, moves: 'PPPSSSLSSSSSSSSSSSSSSSSSSSSSSSSSSSSSLSSSSPPPSSRSSSSSSSSSSSSPPPSSSLSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSLSSSPPPRSUUUUUUUUSSSSSSSSSSSSSPPPSSSSLSSSSSSSSSSSSSSSSSLSSSPPPRRLSSSSSSSSSSSSSSSSPPPLRLSSSSSSSSSSSSSSSSSLRPPPRSLSSSSSSSSSSSSSSSSSSSSSSDDDDDDDDLRLR' },
];

/** Can a railway pass over cell (x, z) with its rails at height y? */
export function railFits(net, x, z, y) {
  if (net.inSpiral(x, z)) return false;
  for (const [a, b] of MILLS) if (Math.hypot(a - x, b - z) < 1.7) return false;
  if (y < net.topAt(x, z) * RISE + 5.5) return false;
  for (let l = 0; l < LEVELS; l++) {
    const p = net.roadAt(l, x, z); if (!p) continue;
    const lo = p.layer * RISE - 1.3, hi = (p.ramp ? p.layer + 1 : l) * RISE + 7;
    if (y - UNDER < hi && y + TRAIN > lo) return false;
  }
  return true;
}

/** Follow a move string from a start cell. S level, U up a metre, D down a metre, P platform, L/R quarter turn of 32 m radius. */
export function trace({ x, z, d, y, moves }) {
  const pts = [], stops = []; let X = wx(x), Z = wz(z);
  for (const m of moves) {
    const fx = DX[d], fz = DZ[d];
    if (m === 'L' || m === 'R') {
      const s = m === 'L' ? (d + 1) % 4 : (d + 3) % 4, R = 2 * T;
      for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI / 2; pts.push([X + fx * R * Math.sin(a) + DX[s] * R * (1 - Math.cos(a)), y, Z + fz * R * Math.sin(a) + DZ[s] * R * (1 - Math.cos(a))]); }
      X += (fx + DX[s]) * R; Z += (fz + DZ[s]) * R; d = s; continue;
    }
    const dy = m === 'U' ? 1 : m === 'D' ? -1 : 0; if (m === 'P') stops.push({ x: X, z: Z, y, d, i: pts.length + 4 });
    for (let i = 0; i < 8; i++) pts.push([X + fx * T * i / 8, y + dy * i / 8, Z + fz * T * i / 8]);
    X += fx * T; Z += fz * T; y += dy;
  }
  return { pts, stops, end: [X, y, Z, d] };
}

/** A closed line, resampled every metre with softened gradients. */
export function buildLine(def) {
  const { pts, stops } = trace(def), n = pts.length, acc = [0];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; acc.push(acc[i] + Math.hypot(b[0] - a[0], b[2] - a[2])); }
  const len = acc[n], N = Math.round(len), step = len / N, P = []; let j = 0;
  for (let i = 0; i < N; i++) { const s = i * step; while (acc[j + 1] < s) j++; const t = (s - acc[j]) / (acc[j + 1] - acc[j] || 1), a = pts[j], b = pts[(j + 1) % n]; P.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t)); }
  for (let pass = 0; pass < 3; pass++) { const y = P.map(p => p[1]), w = 5; let sum = 0; for (let i = -w; i <= w; i++) sum += y[(i + N) % N]; for (let i = 0; i < N; i++) { P[i][1] = sum / (2 * w + 1); sum += y[(i + w + 1) % N] - y[(i - w + N) % N]; } }
  const at = s => { s = ((s / step) % N + N) % N; const i = Math.floor(s), t = s - i, a = P[i], b = P[(i + 1) % N]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  // platforms come in runs of consecutive P moves: one station each
  const st = []; for (const q of stops) { const s = acc[q.i], l = st.at(-1); if (l && Math.abs(s - l.s1) < T + 1) { l.s1 = s; l.cells.push(q); } else st.push({ s0: s, s1: s, cells: [q] }); }
  return { P, N, step, len, at, stations: st.map(q => ({ s: (q.s0 + q.s1) / 2, cells: q.cells, d: q.cells[0].d, y: q.cells[0].y })) };
}
/** Every grid cell a line passes over, with the height of its rails there. */
export function lineCells(line) {
  const m = new Map();
  line.P.forEach(([x, y, z], i) => {
    const q = line.P[(i + 1) % line.N], dx = q[0] - x, dz = q[2] - z, l = Math.hypot(dx, dz) || 1;
    for (const o of [-2.9, 0, 2.9]) { const k = key(cellX(x - dz / l * o), cellZ(z + dx / l * o)), e = m.get(k); if (!e) m.set(k, [y, y]); else { e[0] = Math.min(e[0], y); e[1] = Math.max(e[1], y); } }
  });
  return m;
}
