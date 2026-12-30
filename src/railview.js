import * as THREE from 'three';
import { RISE, DX, DZ, LEVELS } from './network.js';
import { lit } from './lighting.js';
import { UNDER } from './rail.js';

const RS = 2.5;   // scale of the train kit
export const LINE_COLOUR = { city: 0xe2574c, coast: 0x2fa7a0 };
let deckMat;

/** Build a viaduct, its track, its columns and its stations. */
export function layRails(ctx, line, name) {
  const { scene, inst, block, shaft, solid, lamps, bulbs, footing, glassMat, screenMat, flatMat, stripMat, V, Q, M, UP, colours: { CONCRETE, DARK, CREAM }, roadBelow } = ctx;
  deckMat ??= lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }));
  const col = c => new THREE.Color(c), tone = col(LINE_COLOUR[name]), BALLAST = col(0x827f97), RAIL = col(0xb9c2e0);
  const dir = i => { const a = line.P[(i - 1 + line.N) % line.N], b = line.P[(i + 1) % line.N], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
  // Cross-section, clockwise seen along the track: [across, up] relative to the rail tops, then the colour of the face that follows
  const deck = [[2.62, -.42, BALLAST], [-2.62, -.42, CONCRETE], [-2.62, .42, CREAM], [-2.98, .42, CONCRETE], [-2.98, .1, tone], [-2.98, -.22, CONCRETE], [-2.98, -.7, CONCRETE], [-1.5, -UNDER, CONCRETE], [1.5, -UNDER, CONCRETE], [2.98, -.7, CONCRETE], [2.98, -.22, tone], [2.98, .1, CONCRETE], [2.98, .42, CREAM], [2.62, .42, CONCRETE]];
  const rail = s => [[s * .75 + .11, 0, RAIL], [s * .75 - .11, 0, RAIL], [s * .75 - .11, -.24, RAIL], [s * .75 + .11, -.24, RAIL]];
  const STEP = 3, CHUNK = 96, n = Math.floor(line.N / STEP);
  for (let c = 0; c < n; c += CHUNK / STEP) {
    const P = [], N = [], C = [];
    for (let j = c; j < Math.min(n, c + CHUNK / STEP); j++) {
      const i0 = j * STEP, i1 = j === n - 1 ? 0 : (j + 1) * STEP, a = line.P[i0], b = line.P[i1], da = dir(i0), db = dir(i1);
      const at = (p, d, [u, v]) => [p[0] + d[1] * u, p[1] + v, p[2] - d[0] * u];
      for (const sec of [deck, rail(1), rail(-1)]) sec.forEach((q, k) => {
        const r = sec[(k + 1) % sec.length], du = r[0] - q[0], dv = r[1] - q[1], l = Math.hypot(du, dv), nu = dv / l, nv = -du / l;
        const A = at(a, da, q), B = at(a, da, r), D = at(b, db, q), E = at(b, db, r), na = [da[1] * nu, nv, -da[0] * nu], nb = [db[1] * nu, nv, -db[0] * nu];
        for (const [p, m] of [[A, na], [E, nb], [D, nb], [A, na], [B, na], [E, nb]]) { P.push(...p); N.push(...m); C.push(q[2].r, q[2].g, q[2].b); }
      });
    }
    const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
    const m = new THREE.Mesh(g, deckMat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
  }
  for (let i = 0, k = Math.round(line.len / 1.55); i < k; i++) {
    const s = i / k * line.len, p = line.at(s), q = line.at(s + .5); M.compose(V(p[0], p[1] - .43, p[2]), Q.setFromAxisAngle(UP, Math.atan2(q[0] - p[0], q[2] - p[2])), V(RS * .92, RS, RS)); inst.add('train/spline-segment', M, '', { range: 200, cast: false });
  }
  // Slender piers wherever there is no road beneath, about every 24 m
  let last = -99, piers = 0;
  for (let i = 0; i < line.N; i += 2) {
    if (i - last < 23) continue; const [x, y, z] = line.P[i], [dx, dz] = dir(i);
    if ([[0, 0], [1.9, 0], [-1.9, 0], [0, 1.9], [0, -1.9]].some(([a, b]) => roadBelow(x + a, z + b, y)) || Math.abs(dx * dz) > .02 && i - last < 28) continue;
    const base = footing(x / 16 + 27, z / 16 + 21); ctx.piers.push([x, z]); shaft(x, z, base, y - UNDER - .5); block(x, y - UNDER - .75, z, 5.2, .8, 2, CONCRETE, flatMat, undefined, Math.atan2(-dz, dx) + Math.PI / 2);
    last = i; piers++;
  }
  for (const st of line.stations) {
    const { d, y } = st, c = st.cells[1], fx = DX[d], fz = DZ[d], along = fx !== 0, L = 45, put = (u, v, y0, len, h, wide, colour, mat, opts) => block(c.x + 0 + fx * (u + 8) + fz * v, y0, c.z + fz * (u + 8) - fx * v, along ? len : wide, h, along ? wide : len, colour, mat, opts);
    const lv = Math.max(0, Math.min(LEVELS - 1, Math.floor((y + 1.2) / RISE)));
    for (const sd of [-1, 1]) {
      put(0, sd * 5.15, y - .55, L, 1.5, 4.1, CONCRETE); put(0, sd * 3.32, y + .95, L, .05, .4, col(0xf2c14e)); put(0, sd * 5.35, y + .95, L, .04, 3.6, col(0x9a9cb4));
      put(0, sd * 7.05, y + .95, L, .9, .16, tone); put(0, sd * 7.05, y + 1.85, L - 8, 2.1, .12, null, screenMat);
      put(0, sd * 5.2, y + 5.35, L - 4, .34, 4.7, tone); put(0, sd * 5.2, y + 5.7, L - 5, .22, 3.7, CREAM); put(0, sd * 4.6, y + 5.2, L - 8, .14, .4, null, stripMat);
      for (let u = -18; u <= 18; u += 9) { put(u, sd * 6.4, y + .95, .3, 4.4, .3, DARK); bulbs.push({ x: c.x + fx * (u + 8) + fz * sd * 4.6, y: y + 5, z: c.z + fz * (u + 8) - fx * sd * 4.6, s: 2.8 }); }
      for (const u of [-10, 3, 13]) { put(u, sd * 6.1, y + .95, 2.4, .5, .6, tone, flatMat, { range: 230 }); }
      for (const u of [-14, 0, 14]) lamps.push({ x: c.x + fx * (u + 8) + fz * sd * 5.2, z: c.z + fz * (u + 8) - fx * sd * 5.2, level: lv, power: .8, radius: 12 });
      // stair and lift tower down to the street
      const u = sd * 16, v = sd * 9.1, X = c.x + fx * (u + 8) + fz * v, Z = c.z + fz * (u + 8) - fx * v, g = footing(X / 16 + 27, Z / 16 + 21);
      if (!roadBelow(X, Z, y) && !roadBelow(X + 2.6, Z + 2.6, y) && !roadBelow(X - 2.6, Z - 2.6, y) && ctx.land(X, Z)) {
        const h = y + 5.7 - g; put(u, v, g, 6, h, 3.8, CREAM); put(u, v, g + 1, 4.6, h - 2, 4, null, glassMat); for (let q = g + 4; q < y + 4; q += 4) put(u, v, q, 6.2, .4, 4.15, CREAM); put(u, v, g + h, 6.8, .4, 4.6, tone);
        const w = along ? [3.1, 2] : [2, 3.1]; solid.box(X - w[0], Z - w[1], X + w[0], Z + w[1], g - 1, g + h); for (let l = 0; l < LEVELS; l++) if (l * RISE < y) ctx.keep(l, X - w[0] - .6, Z - w[1] - .6, X + w[0] + .6, Z + w[1] + .6);
        lamps.push({ x: X, z: Z, level: Math.round(g / RISE), power: .7, radius: 13 });
      }
    }
    for (const u of [-15, 0, 15]) {   // cross-heads carry the platforms
      const X = c.x + fx * (u + 8), Z = c.z + fz * (u + 8); put(u, 0, y - UNDER - .85, 1.9, 1.1, 14.2, CONCRETE);
      for (const v of [-5.6, 5.6]) { const a = X + fz * v, b = Z - fx * v; if (![[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [0, 0]].some(([p, q]) => roadBelow(a + p, b + q, y))) shaft(a, b, footing(a / 16 + 27, b / 16 + 21), y - UNDER - .8); }
    }
  }
  return piers;
}
