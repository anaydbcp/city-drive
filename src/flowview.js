import * as THREE from 'three';
import { models, material } from './assets.js';
import { lit } from './lighting.js';
import { T, RISE, LEVELS, CX, CZ } from './grid.js';
import { HALF, DECK } from './flow.js';

const WATER = -2.6, SPAN = 24, LAMP = 18;   // samples between pillars, and between lamps

/** Build the open roads: the kit's own road surface bent along each curve, on a slim deck with a coloured edge, with railings, lamps, pillars and bend markers. */
export function layFlows(ctx, flows) {
  const { scene, inst, block, barrier, shaft, spare, footing, lamps, bulbs, solid, V, Q, M, UP, flatMat, colours: { CONCRETE, DARK, CREAM } } = ctx, col = c => new THREE.Color(c), YELLOW = col(0xf2c14e), cube = new THREE.BoxGeometry(1, 1, 1);
  const part = models.get('roads/road-straight')[0], src = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry, { position: sp, normal: sn, uv: su } = src.attributes, strips = [];   // only the faces that look up or sideways: ends and underside are not needed
  for (let i = 0; i < sp.count; i += 3) if (Math.abs(sn.getX(i)) < .5 && sn.getY(i) > -.5) for (let j = i; j < i + 3; j++) strips.push([sp.getX(j) > 0 ? 1 : 0, sp.getZ(j) * T, sp.getY(j) * T, sn.getZ(j), sn.getY(j), su.getX(j), su.getY(j)]);
  const roadMat = material('roads', part.slot, 'road'), deckMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }));
  const mesh = (attrs, mat) => { const g = new THREE.BufferGeometry(); for (const [k, v, n] of attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); };
  const bar = (a, b, w, c) => { const d = b.clone().sub(a), L = d.length(); M.compose(a.clone().add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(UP, d.multiplyScalar(1 / L)), V(w, L, w)); inst.addGeometry('cube', cube, flatMat, M, c, { range: 520 }); };
  const inward = (a, b, c, n) => { const [ux, uy, uz, vx, vy, vz] = [0, 1, 2].map(i => b[i] - a[i]).concat([0, 1, 2].map(i => c[i] - a[i])); return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0; };   // faces are only seen from the side they turn to
  for (const f of flows) {
    const tone = col(f.tone), at = (i, lat, up) => [f.X[i] - f.uz[i] * lat, f.Y[i] + lat * f.bank[i] + up, f.Z[i] + f.ux[i] * lat], P = (i, lat, up = 0) => V(...at(i, lat, up)), yaw = i => Math.atan2(f.ux[i], f.uz[i]);
    const base = f.X.map((x, i) => footing(x / T + CX, f.Z[i] / T + CZ)), depth = f.Y.map((y, i) => base[i] >= 0 && y - base[i] < 3.4 ? y - base[i] + .3 : DECK);   // near the ground the deck becomes an embankment
    const section = i => { const d = -depth[i]; return [[HALF + .02, .3, CONCRETE], [HALF + .02, Math.max(d, -.2), tone], [HALF + .02, Math.max(d, -.8), CONCRETE], [HALF + .02, Math.max(d, -1.05), CONCRETE], [depth[i] === DECK ? 5.4 : HALF + .02, d, CONCRETE]]; };
    const E = 48; for (let c = 0; c < f.N; c += E) {
      const A = [[], [], []], B = [[], [], []]; for (let i = c; i < Math.min(f.N, c + E);) {
        const stepTo = Math.abs(f.curve[i]) > .002 || Math.abs(f.Y[Math.min(f.N, i + 2)] - 2 * f.Y[Math.min(f.N, i + 1)] + f.Y[i]) > .004 ? i + 1 : i + 2, k = [i, Math.min(f.N, c + E, stepTo)];
        const slope = k.map(q => { const a = Math.max(0, q - 1), b = Math.min(f.N, q + 1); return (f.Y[b] - f.Y[a]) / ((b - a) * f.step); }), nrm = (e, l, u) => { const q = k[e], n = [-f.uz[q] * l - f.ux[q] * u * slope[e], u - l * f.bank[q], f.ux[q] * l - f.uz[q] * u * slope[e]], m = Math.hypot(...n); return n.map(v => v / m); };
        for (const [e, lat, up, nl, nu, u, v] of strips) { A[0].push(...at(k[e], lat, up)); A[1].push(...nrm(e, nl, nu)); A[2].push(u, v); }
        const S = k.map(section); for (const sd of [1, -1]) for (let j = 0; j < 5; j++) {
          const q = (e, n) => n < 5 ? at(k[e], S[e][n][0] * sd, S[e][n][1]) : at(k[e], 0, -depth[k[e]]), flat = j === 4, nl = flat ? 0 : j === 3 ? .6 : 1, nu = flat ? -1 : j === 3 ? -.8 : 0, c = S[0][j][2], quad = [q(0, j), q(1, j), q(1, j + 1), q(0, j), q(1, j + 1), q(0, j + 1)], ns = [0, 1, 1, 0, 1, 0]; if (inward(quad[0], quad[1], quad[2], nrm(0, nl * sd, nu))) { quad.reverse(); ns.reverse(); }
          quad.forEach((p, n) => { B[0].push(...p); B[1].push(...nrm(ns[n], nl * sd, nu)); B[2].push(c.r, c.g, c.b); });
        }
        i = k[1];
      }
      mesh([['position', A[0], 3], ['normal', A[1], 3], ['uv', A[2], 2]], roadMat); mesh([['position', B[0], 3], ['normal', B[1], 3], ['color', B[2], 3]], deckMat);
    }
    // Railings, in pieces short enough to follow the bends and crests, solid a little way up so that a car hopping over a crest comes down on the road
    for (let i = 0; i < f.N;) { const n = Math.min(f.N, i + (Math.abs(f.curve[Math.min(f.N, i + 2)]) > .009 ? 2 : 4)), y0 = q => depth[q] === DECK ? Math.min(f.Y[q], f.Y[n]) - 1.6 : base[q] - 1; barrier(P(i, -HALF), P(n, -HALF), 'variation-a', y0(i), .1, 3); barrier(P(n, HALF), P(i, HALF), 'variation-a', y0(i), .1, 3); i = n; }
    // Pillars, shifted a little where something is in the way
    const towers = (f.towers || []).map(s => Math.round(s * T / f.step));
    for (let i = 10; i < f.N - 6; i += SPAN) {
      const j = [0, 2, -2, 4, -4, 7, -7, 10, -10].map(o => i + o).find(q => q > 3 && q < f.N - 3 && f.Y[q] - base[q] > 3 && !towers.some(t => Math.abs(t - q) < 9) && [[0, 0], [2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]].every(([a, b]) => spare((f.X[q] + a) / T + CX, (f.Z[q] + b) / T + CZ, f.Y[q]))); if (j === undefined) continue;
      const y = f.Y[j] - DECK; shaft(f.X[j], f.Z[j], base[j], y - .8); block(f.X[j], y - 1.1, f.Z[j], 11.5, 1.2, 1.9, CONCRETE, flatMat, undefined, yaw(j) ); block(f.X[j], y - 1.9, f.Z[j], 6, .9, 2.1, CONCRETE, flatMat, undefined, yaw(j));
    }
    for (const t of towers) {   // cable-stayed towers astride the road
      const top = f.Y[t] + 27; for (const sd of [-1, 1]) {
        const [x, , z] = at(t, sd * 9.4, 0); block(x, base[t], z, 1.7, top - base[t], 2.3, CREAM, flatMat, undefined, yaw(t)); block(x, WATER - .4, z, 4.6, 1.6, 5.2, CONCRETE, flatMat, undefined, yaw(t)); block(x, top, z, 2.1, 1.1, 2.7, tone, flatMat, undefined, yaw(t)); solid.circle(x, z, 1.3, base[t] - 1, top); bulbs.push({ x, y: top + 1.6, z, s: 4, red: true });
        for (const way of [-1, 1]) for (let q = 1; q <= 6; q++) { const i = t + way * (3 + q * 4); if (i < 2 || i > f.N - 2) continue; bar(V(x, top - 1.5 - (6 - q) * 1.6, z), P(i, sd * 8.15, .4), .2, q % 2 ? CREAM : tone); }
      }
      for (const u of [f.Y[t] + 13, top - 2.4]) block(f.X[t], u, f.Z[t], 18.8, 1.4, 1.5, u < top - 4 ? tone : CREAM, flatMat, undefined, yaw(t)); block(f.X[t], f.Y[t] - 3, f.Z[t], 18.8, 1.5, 2, CONCRETE, flatMat, undefined, yaw(t));
    }
    for (let i = 9, n = 0; i < f.N - 5; i += LAMP, n++) {
      if (towers.some(t => Math.abs(t - i) < 5)) continue; const sd = n % 2 ? 1 : -1, p = P(i, sd * 7.6, .3), a = Math.atan2(-f.uz[i], f.ux[i]) + (sd > 0 ? 0 : Math.PI); M.compose(p, Q.setFromAxisAngle(UP, a), V(T, T, T)); inst.add('roads/light-square', M, '', { range: 420 }); solid.circle(p.x, p.z, .32, p.y - 1, p.y + 7);
      const x = p.x - Math.sin(a) * .16 * T, z = p.z - Math.cos(a) * .16 * T, y = p.y + .57 * T; bulbs.push({ x, y, z, s: 4.6, cone: true }); for (const l of new Set([-1.6, 0, 1.6].map(d => Math.max(0, Math.min(LEVELS - 1, Math.floor((f.Y[i] + d + .7) / RISE)))))) lamps.push({ x, z, level: l, power: 1, radius: 25 });
    }
    // Arrows on the outside of the tighter bends, pointing the way the road goes
    for (let i = 6; i < f.N - 5; i += 5) {
      const k = f.curve[i]; if (Math.abs(k) < .0088) continue; const sd = k > 0 ? 1 : -1, p = P(i, sd * 8.25, 2.35), a = yaw(i), q = new THREE.Quaternion().setFromAxisAngle(UP, a), put = (x, y, z, w, h, d, c, r = 0) => { M.compose(V(x, y, z).applyQuaternion(q).add(p), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), r)), V(w, h, d)); inst.addGeometry('cube', cube, flatMat, M, c, { range: 230, cast: false }); };
      put(0, 0, 0, 1.9, 1.6, .16, DARK); put(0, -1.5, .02, .16, 1.6, .16, DARK); for (const [y, r] of [[.27, -.72], [-.27, .72]]) put(sd * .05, y, -.1, .95, .28, .1, YELLOW, r * sd);
    }
  }
}

/** A striped lighthouse. */
export function lighthouse({ inst, solid, bulbs, lamps, keep, V, Q, M, flatMat, glassMat, stripMat, colours: { DARK, CREAM, RED } }, x, y, z, s) {
  const drum = new THREE.CylinderGeometry(.92, 1, 1, 24), id = 'lighthouse', ring = (r, a, h, c, mat = flatMat) => { M.compose(V(x, y + (a + h / 2) * s, z), Q.identity(), V(r * s, h * s, r * s)); inst.addGeometry(id, drum, mat, M, c); };
  ring(4.4, 0, 1.2, DARK); for (let i = 0; i < 6; i++) ring(3.1 * .92 ** i, 1.2 + i * 3.1, 3.1, i % 2 ? RED : CREAM); ring(2.7, 19.8, .5, DARK); ring(1.35, 20.3, 2.2, null, glassMat); ring(.6, 20.5, 1.8, null, stripMat); ring(1.9, 22.5, .5, RED); ring(1.1, 23, 1, RED);
  solid.circle(x, z, 3.9 * s, y - 1, y + 20 * s); keep(Math.round(y / RISE), x - 6 * s, z - 6 * s, x + 6 * s, z + 6 * s); bulbs.push({ x, y: y + 21.4 * s, z, s: 13, always: true }); lamps.push({ x, z, level: Math.round(y / RISE), power: .8, radius: 24 });
}
