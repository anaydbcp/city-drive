// Traffic: a lane graph built from the road tiles, and drivers who follow it.
// No rendering here, so the rules can be tested in node.
import { T, RISE, wx, wz, DX, DZ, isAvenue } from './network.js';

export const LANE = 0.15 * T;           // right-hand lane centre, from the middle of the road
const GREEN = 9, YELLOW = 2.4, ALLRED = 1.6, CYCLE = 2 * (GREEN + YELLOW + ALLRED);
const BRAKE = 6.5, ACCEL = 6;
export const KERB = 3.2;         // how far to the right of the lane a car stands at the kerb
/** The avenues are dual carriageways: each side runs one way, keeping right. */
const oneWay = p => p.k === 0 ? (p.z === 21 ? 0 : p.z === 20 ? 2 : -1) : p.x === 27 ? 1 : p.x === 26 ? 3 : -1;
const portId = (l, x, z, d) => `${l}:${x},${z}:${d}`;

export function buildLanes(net) {
  const links = [], byEntry = new Map();
  const speedOf = p => ({ 'road-roundabout': 8.5, 'road-bend': 7, 'road-curve': 13, spiral: 13, 'road-slant-curve': 16 }[p.name] ?? (p.layer ? 24 : isAvenue(p.x, p.z) ? 20 : 15));
  const smooth = t => t * t * (3 - 2 * t);
  for (const p of [...net.pieces, ...net.flowPieces]) {
    if (p.flow) {   // an open road: one lane each way along its own curve
      const f = p.flow; for (const way of [1, -1]) {
        const [a, b] = way > 0 ? p.ports : [p.ports[1], p.ports[0]], pts = [], ys = [], s = [0]; for (let i = 0; i <= p.b - p.a; i++) { const q = way > 0 ? p.a + i : p.b - i, o = LANE * way; pts.push([f.X[q] - f.uz[q] * o, f.Z[q] + f.ux[q] * o]); ys.push(f.Y[q] + o * f.bank[q]); if (i) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
        const link = { id: links.length, piece: p, pts, ys, s, len: s.at(-1), y0: ys[0], y1: ys.at(-1), h: (a.d + 2) % 4, e: b.d, turn: 'S', dead: false, junction: false, next: [], cars: [], speed: p.speed, ease: t => t, out: portId(b.l, b.x + DX[b.d], b.z + DZ[b.d], (b.d + 2) % 4) };
        links.push(link); const inId = portId(a.l, a.x, a.z, a.d); if (!byEntry.has(inId)) byEntry.set(inId, []); byEntry.get(inId).push(link);
      }
      continue;
    }
    const X = wx(p.x), Z = wz(p.z), dead = p.ports.length < 2;
    for (const a of p.ports) for (const b of p.ports) {
      if (a === b) continue;
      const h = (a.d + 2) % 4, e = b.d;                        // heading in, heading out
      if (!p.layer && p.name === 'road-straight' && isAvenue(p.x, p.z) && h !== oneWay(p)) continue;
      const at = (q, dir) => [wx(q.x) + DX[q.d] * T / 2 - DZ[dir] * LANE, wz(q.z) + DZ[q.d] * T / 2 + DX[dir] * LANE];   // right of travel
      const [ax, az] = at(a, h), [bx, bz] = at(b, e), turn = h === e ? 'S' : e === (h + 1) % 4 ? 'L' : 'R';
      const pts = [];
      const bez = (p0, p1, p2, p3, n) => { for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([0, 1].map(c => u * u * u * p0[c] + 3 * u * u * t * p1[c] + 3 * u * t * t * p2[c] + t * t * t * p3[c])); } };
      if (p.name === 'road-roundabout') {
        const R = 0.86 * T, off = 0.44, t0 = a.d * Math.PI / 2 + off; let t1 = b.d * Math.PI / 2 - off; while (t1 <= t0 + .01) t1 += Math.PI * 2;
        const on = t => [X + R * Math.cos(t), Z - R * Math.sin(t)], tan = t => [-Math.sin(t), -Math.cos(t)];
        const m0 = on(t0), g0 = tan(t0), m1 = on(t1), g1 = tan(t1);
        bez([ax, az], [ax + DX[h] * 5, az + DZ[h] * 5], [m0[0] - g0[0] * 4, m0[1] - g0[1] * 4], m0, 6);
        const n = Math.max(1, Math.round((t1 - t0) / .16)); for (let i = 1; i < n; i++) pts.push(on(t0 + (t1 - t0) * i / n));
        bez(m1, [m1[0] + g1[0] * 4, m1[1] + g1[1] * 4], [bx - DX[e] * 5, bz - DZ[e] * 5], [bx, bz], 6);
      } else if (h === e) { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2)); for (let i = 0; i <= n; i++) pts.push([ax + (bx - ax) * i / n, az + (bz - az) * i / n]); }
      else {   // quarter circles, exact for concentric curves
        const r = Math.abs((bx - ax) * DX[h] + (bz - az) * DZ[h]), k = 0.5523 * r;
        bez([ax, az], [ax + DX[h] * k, az + DZ[h] * k], [bx - DX[e] * k, bz - DZ[e] * k], [bx, bz], Math.max(6, Math.round(r / 1.6)));
      }
      const s = [0], level = q => typeof q.l === 'number' ? q.l * RISE : null;
      for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const y0 = p.spiral ? (p.y0 + (a === p.ports[0] ? 0 : .5)) * RISE : level(a), y1 = p.spiral ? (p.y0 + (b === p.ports[0] ? 0 : .5)) * RISE : level(b);
      const junction = p.ports.length > 2;
      const link = { id: links.length, piece: p, pts, s, len: s.at(-1), y0, y1, h, e, turn, dead, junction, next: [], cars: [],
        speed: junction && p.name !== 'road-roundabout' ? (turn === 'S' ? speedOf(p) : turn === 'L' ? 8.5 : 6.5) : speedOf(p),
        ease: p.ramp ? smooth : t => t, out: portId(b.l, b.x + DX[b.d], b.z + DZ[b.d], (b.d + 2) % 4) };
      links.push(link);
      const inId = portId(a.l, a.x, a.z, a.d); if (!byEntry.has(inId)) byEntry.set(inId, []); byEntry.get(inId).push(link);
    }
  }
  for (const l of links) l.next = byEntry.get(l.out) || [];
  // Drop anything that can only end in a cul-de-sac or off a launch ramp
  for (let changed = true; changed;) { changed = false; for (const l of links) if (!l.dead) { l.next = l.next.filter(n => !n.dead); if (!l.next.length) { l.dead = true; changed = true; } } }
  const live = links.filter(l => !l.dead);
  for (const l of live) l.prev = [];
  for (const l of live) for (const n of l.next) n.prev.push(l);

  // Touching junction tiles act as one junction with one set of rules
  const parent = new Map(), find = p => { while (parent.get(p) !== p) p = parent.get(p); return p; };
  for (const l of live) if (l.junction) parent.set(l.piece, l.piece);
  for (const l of live) if (l.junction) for (const n of l.next) if (n.junction) parent.set(find(l.piece), find(n.piece));
  const junctions = new Map();
  for (const l of live) {
    if (!l.junction) continue;
    const r = find(l.piece); if (!junctions.has(r)) junctions.set(r, { id: junctions.size, pieces: new Set(), links: [], held: new Map(), kind: 'yield' });
    const j = junctions.get(r); j.pieces.add(l.piece); j.links.push(l); l.j = j;
  }
  for (const j of junctions.values()) {
    const ps = [...j.pieces], four = ps.some(p => p.ports.length === 4 && p.name !== 'road-roundabout');
    j.kind = ps[0].name === 'road-roundabout' ? 'roundabout' : four ? 'signal' : 'stop';
    j.offset = (j.id * 7.3) % CYCLE;
    j.x = ps.reduce((s, p) => s + wx(p.x), 0) / ps.length; j.z = ps.reduce((s, p) => s + wz(p.z), 0) / ps.length;
    // At a T the stem gives way: it is the approach with nothing opposite
    for (const l of j.links) l.minor = j.kind === 'stop' && l.piece.ports.length === 3 && !l.piece.ports.some(q => q.d === l.h);
    // Approaches from outside the junction
    j.entries = [...new Map(j.links.filter(l => l.prev.some(q => q.j !== j)).map(l => [`${l.piece.id}:${l.h}`, { link: l, h: l.h, piece: l.piece }])).values()];
  }
  return { links: live, junctions: [...junctions.values()] };
}

/** 'G', 'Y' or 'R' for traffic heading `h` through a signalled junction. */
export function signal(j, h, time) {
  const half = CYCLE / 2, t = (time + j.offset) % CYCLE, mine = h % 2 === 0 ? t : (t + half) % CYCLE;
  return mine < GREEN ? 'G' : mine < GREEN + YELLOW ? 'Y' : 'R';
}

/** A smooth curve between two poses. */
function bend([x0, z0, a0, b0, x1, z1, a1, b1], t, o) { const u = t * t, v = u * t, h = [2 * v - 3 * u + 1, v - 2 * u + t, 3 * u - 2 * v, v - u], d = [6 * u - 6 * t, 3 * u - 4 * t + 1, 6 * t - 6 * u, 3 * u - 2 * t]; o.x = h[0] * x0 + h[1] * a0 + h[2] * x1 + h[3] * a1; o.z = h[0] * z0 + h[1] * b0 + h[2] * z1 + h[3] * b1; o.dx = d[0] * x0 + d[1] * a0 + d[2] * x1 + d[3] * a1; o.dz = d[0] * z0 + d[1] * b0 + d[2] * z1 + d[3] * b1; return o; }
export function pointOn(link, s, out = {}) {
  const S = link.s, n = S.length; let i = 1; while (i < n - 1 && S[i] < s) i++;
  const a = link.pts[i - 1], b = link.pts[i], t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
  out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.dx = b[0] - a[0]; out.dz = b[1] - a[1];
  out.y = link.ys ? link.ys[i - 1] + (link.ys[i] - link.ys[i - 1]) * Math.max(0, Math.min(1, t)) : link.y0 + (link.y1 - link.y0) * link.ease(Math.max(0, Math.min(1, s / link.len)));
  return out;
}

const conflictCache = new Map();
export function conflicts(a, b) {   // do two movements come close enough to touch?
  const k = a.id < b.id ? a.id * 1e5 + b.id : b.id * 1e5 + a.id;
  if (!conflictCache.has(k)) {
    let hit = a.piece === b.piece && a === b;
    if (!hit && Math.abs(a.y0 - b.y0) < 4) hit = a.pts.some((p, i) => (i % 2 === 0 || i === a.pts.length - 1) && b.pts.some(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < 3.0 ** 2));
    conflictCache.set(k, hit);
  }
  return conflictCache.get(k);
}

const angle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** What a police car can do, to suit the way the player's car drives. */
export const PURSUIT = { new: { pull: 10, power: 240, turn: 17, most: 2.6, stop: 19 }, old: { pull: 22, power: 1e9, turn: 27, most: 3, stop: 30 } };
const FALL = 23;   // gravity for cars thrown into the air
export class Traffic {
  /** models: [{ half: length / 2, wide: width / 2, mass }]; ground(x, z, yMax) -> {y}; solid: collision world */
  constructor(net, models, { count = 60, ground = null, solid = null, random = Math.random, near = 90, far = 330, parked = [] } = {}) {
    Object.assign(this, buildLanes(net), { models, count, ground, solid, random, near, far, time: 0, cars: [], events: [] });
    this.chase = PURSUIT.new;
    this.spawnable = this.links.filter(l => !l.junction && l.len > 10);
    this.uid = 0; this.guests = []; this.others = []; this.about = this.cars; this.obstacles = []; this.parked = parked; this.rush = [];
    this.weights = models.map(m => m.weight ?? 1); this.total = this.weights.reduce((a, b) => a + b, 0);
  }

  pickType() { let r = this.random() * this.total, i = 0; while (i < this.weights.length - 1 && (r -= this.weights[i]) > 0) i++; return i; }
  spawn(at, minDist, maxDist, visible, want = {}) {
    for (let t = 0; t < (want.tries || 24); t++) {
      const link = want.link || this.spawnable[Math.floor(this.random() * this.spawnable.length)], s = want.s ?? 3 + this.random() * (link.len - 6), p = pointOn(link, s); if (want.test && !want.test(link, p)) continue;
      const d = at ? Math.hypot(p.x - at.x, p.z - at.z) : minDist; if (d < minDist || d > maxDist || (visible && visible(p))) continue;
      if (this.cars.some(c => Math.abs(c.y - p.y) < 5 && Math.hypot(c.x - p.x, c.z - p.z) < 14) || this.guests.some(c => Math.abs(c.y - p.y) < 5 && Math.hypot(c.x - p.x, c.z - p.z) < 14)) continue;
      const type = want.type ?? this.pickType(), m = this.models[type];
      const car = { id: this.uid++, type, role: m.role || 'car', sf: 0, sb: 0, sideT: 0, yieldT: 0, stuck: 0, cool: 6 + this.random() * 20, dest: null, path: null, parked: false, siren: false, flee: false, wreck: false, hazard: false, burn: 0, half: m.half, wide: m.wide, mass: m.mass, link, s, v: Math.min(link.speed * .7, Math.sqrt(6 * Math.max(0, link.len - s - m.half - 1))), x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.dx, p.dz), pitch: 0, roll: 0,
        route: [], state: 'drive', brake: false, blink: 0, wait: 0, stopped: false, holds: new Set(), leaving: [], idle: 0, nerve: .88 + this.random() * .24, vx: 0, vz: 0, w: 0, acc: 0 };
      link.cars.push(car); this.cars.push(car); return car;
    }
    return null;
  }
  remove(car) { this.release(car); this.unlink(car); this.cars.splice(this.cars.indexOf(car), 1); }
  unlink(car) { if (car.link) { const i = car.link.cars.indexOf(car); if (i >= 0) car.link.cars.splice(i, 1); } }
  release(car, j) { for (const h of j ? [j] : [...car.holds]) { h.held.delete(car); car.holds.delete(h); } if (!j) car.leaving.length = 0; }

  // ---- finding the way
  /** Is there room to pull in at the right-hand kerb all along this lane? */
  kerb(l) {
    if (l.kerb !== undefined) return l.kerb; const p = l.piece;
    if (l.junction || p.ramp || p.spiral || p.name !== 'road-straight') return l.kerb = false;
    const [ax, az] = l.pts[0], [bx, bz] = l.pts.at(-1), dx = (bx - ax) / l.len, dz = (bz - az) / l.len;
    for (let s = 0; s <= l.len; s += 2) { const x = ax + dx * s - dz * KERB, z = az + dz * s + dx * KERB; if (this.solid && this.solid.hit(x, z, 1.15, l.y0, 1.6) || this.parked.some(c => Math.abs(c.y - l.y0) < 3 && (c.x - x) ** 2 + (c.z - z) ** 2 < 3.6 ** 2)) return l.kerb = false; }
    return l.kerb = true;
  }
  /** Room to pull in, stop, and pull out again. */
  bay(l) { return !l.taken && this.kerb(l) && l.next.every(n => this.kerb(n)) && l.prev.every(n => this.kerb(n)); }
  /** Nearest lane to a point; `dir` prefers lanes pointing that way. */
  laneAt(x, y, z, max = 30, dir = null, ok = null) {
    let best = null, bd = max * max; const p = {};
    for (const l of this.links) {
      if (l.junction || Math.min(Math.abs(l.y0 - y), Math.abs(l.y1 - y)) > 4 || ok && !ok(l)) continue; const q = l.pts[0]; if ((q[0] - x) ** 2 + (q[1] - z) ** 2 > (max + 40) ** 2) continue;
      for (let s = 1; s < l.len; s += 2) { pointOn(l, s, p); const d = (p.x - x) ** 2 + (p.z - z) ** 2 + (dir === null ? 0 : 60 * (1 - Math.cos(Math.atan2(p.dx, p.dz) - dir))); if (d < bd) { bd = d; best = { link: l, s, d: Math.hypot(p.x - x, p.z - z) }; } }
    }
    return best;
  }
  /** Walk back (or on, if negative) along the lanes from a spot. */
  along(link, s, back) {
    s -= back; while (s < 1 && link.prev.length) { const q = link.prev.find(l => l.turn === 'S' && !l.junction) || link.prev.find(l => l.turn === 'S') || link.prev[0]; link = q; s += q.len; }
    while (s > link.len - 1) { const q = link.next.find(l => l.turn === 'S') || link.next[0]; s -= link.len; link = q; } return { link, s: Math.max(.5, Math.min(link.len - .5, s)) };
  }
  /** Quickest way from the end of one lane to another. */
  findPath(from, to, max = 1e4, avoid = null) {
    if (from === to) return []; const cost = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]];
    const push = e => { let i = heap.push(e) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    while (heap.length) {
      const [d, l] = pop(); if (l === to && d > 0) break; if (d > (cost.get(l) ?? 1e9) && l !== from) continue; if (d > max) return null;
      for (const n of l.next) { if (avoid && avoid.has(n)) continue; const c = d + n.len / n.speed + (n.turn === 'S' ? 0 : 1) + (n.piece.name === 'road-roundabout' ? 2 : 0); if (c < (cost.get(n) ?? 1e9)) { cost.set(n, c); prev.set(n, l); push([c, n]); } }
    }
    if (!prev.has(to)) return null; const path = [to]; let l = prev.get(to); while (l && l !== from) { path.push(l); l = prev.get(l); } return path.reverse();
  }
  /** Send a car somewhere. Anything already promised at the next junction is kept. */
  send(car, dest) {
    if (car.state !== 'drive') return false; let keep = 0; car.route.forEach((l, i) => { if (l.j && car.holds.has(l.j)) keep = i + 1; }); if (car.link.j || keep) while (car.route[keep]?.j || (keep === 0 && car.route[0]?.j === car.link.j && car.link.j)) keep++;
    if (car.link.j && !keep) keep = 1;
    if (keep > car.route.length) this.plan(car); const head = car.route.slice(0, keep), at = head.at(-1) || car.link;
    const cut = head.includes(dest.link) || (at === dest.link && (at !== car.link || dest.s > car.s + car.v * car.v / 8 + 2)) ? [] : this.findPath(at, dest.link); if (!cut) return false;
    car.route = head; car.path = cut; car.dest = dest; car.parked = false; return true;
  }
  toDest(car) { if (!car.dest) return 1e9; if (car.link === car.dest.link && car.dest.s >= car.s - 1.5) return car.dest.s - car.s; let d = car.link.len - car.s; for (const l of car.route) { if (l === car.dest.link) return d + car.dest.s; d += l.len; } return 1e9; }

  swerve(car) { if (car.meet?.side) return Math.min(.9, .14 + 2.3 / Math.max(2, car.v)); return Math.min(.62, .1 + 1.7 / Math.max(2, car.v)); }   // metres sideways per metre driven
  /** Is it safe to swing back into the lane, or (side = -1) over to the kerb? */
  mergeFree(car, side = 1) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    for (const o of this.about) { if (o === car || Math.abs(o.y - car.y) > 3) continue; const dx = o.x - car.x, dz = o.z - car.z; if (dx * dx + dz * dz > 40 * 40) continue; const f = dx * s + dz * c, left = (dx * c - dz * s) * side; if (left < .5 || left > (side > 0 ? 5 : KERB - car.sf + 2.2)) continue; const ov = o.vx * s + o.vz * c; if (f > -(car.half + o.half + 2 + Math.max(0, ov) * 1.5) && f < car.half + o.half + (side > 0 ? 1.5 : 3 + car.v * car.v / 7)) return false; }
    return true;
  }
  /** Room to move over to the right: beside a kerb, round a wide corner, and on the open roads, which are wider than their lanes. */
  wide(l) { return !!l.piece.flow || l.piece.name === 'road-curve' || this.kerb(l); }
  /** How far over this car may go: only where the kerb is clear for the next few metres. */
  shoulder(car, look = 13) { let l = car.link, d = car.link.len - car.s, i = 0; if (!this.kerb(l) && car.s > car.half) return 0; while (d < look) { l = car.route[i++]; if (!l || !this.wide(l)) return 0; d += l.len; } return KERB; }

  /** Look for a way through: which side of the lane has the longest clear run? Sets car.sideT and returns [gap, speed of what is there]. */
  weave(car, wide) {
    const L = Math.min(62, 24 + car.v * 1.7), pts = [], q = {}; let l = car.link, s = car.s, i = 0, tight = 0;
    for (let d = 0; d <= L; d += 2.5) { while (s > l.len) { s -= l.len; l = car.route[i++]; if (!l) break; } if (!l) break; if (d < 14 && ['road-roundabout', 'road-bend', 'road-end-round'].includes(l.piece.name)) tight = 1; pointOn(l, s, q); const n = Math.hypot(q.dx, q.dz) || 1; pts.push([q.x, q.z, q.dx / n, q.dz / n, d, q.y]); s += 2.5; }
    const near = []; near.home = car.dest && this.toDest(car) < 14;
    const see = o => {
      if (Math.abs(o.y - car.y) > 22 || (o.x - car.x) ** 2 + (o.z - car.z) ** 2 > (L + 8) ** 2) return; let b = null, bd = 13 * 13; for (const p of pts) { if (Math.abs(p[5] - o.y) > 3) continue; const d = (p[0] - o.x) ** 2 + (p[1] - o.z) ** 2; if (d < bd) { bd = d; b = p; } } if (!b) return;
      const dx = o.x - b[0], dz = o.z - b[1], f = b[4] + dx * b[2] + dz * b[3], lat = -dx * b[3] + dz * b[2], cs = Math.abs(Math.sin(o.yaw) * b[2] + Math.cos(o.yaw) * b[3]), sn = Math.sqrt(Math.max(0, 1 - cs * cs)), v = o.vx * b[2] + o.vz * b[3];
      const reach = car.half + o.half * cs + o.wide * sn; if (f < -reach - .8) return; near.push({ d: f - reach, beside: f < reach + .4, behind: f < 1.2, lat: lat < -.4 && o.sf < -.4 ? lat : lat - (o.link === car.link && o.sideT < o.sf ? Math.min(.8, o.sf - o.sideT) : 0), w: o.wide * cs + o.half * sn + car.wide + (car.idle > 8 ? .08 : .28), v });
    };
    for (const o of this.about) if (o !== car && o.state !== 'tow' ) see(o); for (const o of this.awake()) see(o); if (this.player && !car.hunting) see(this.player);
    const k = .85 * this.swerve(car), run = to => { let g = 1e9, v = 0; for (const o of near) { if (o.behind) continue; const y = car.sf + Math.max(-k * Math.max(0, o.d - .5), Math.min(k * Math.max(0, o.d - .5), to - car.sf)); if (Math.abs(o.lat - y) < o.w) { const d = o.v < -.5 ? Math.max(.2, o.d + o.v * 1.1) : o.d; if (d < g) { g = d; v = Math.max(0, o.v); } } } return [g, v]; };
    let best = null; for (const c of [...(tight ? [0] : wide), car.sf]) { if (c !== car.sf && near.some(o => o.beside && Math.abs(o.lat - c) < Math.abs(o.lat - car.sf) && (Math.abs(o.lat - c) < o.w || (o.lat - c) * (o.lat - car.sf) < 0))) continue; const [g, v] = run(c), score = Math.min(g + v * 2.2, 58) - Math.abs(c) * (near.home ? 5 : 2.2) - Math.abs(c - car.sideT) * 1.6; if (!best || score > best[0]) best = [score, c, g, v]; }
    car.sideT = best[1]; return [best[2], best[3]];
  }

  // ---- somebody is coming the wrong way, or standing in the lane
  /** The next `L` metres of the planned route as points [x, z, dx, dz, metres ahead, y, lane]. */
  line(car, L) { const pts = [], q = {}; let l = car.link, s = car.s, i = 0; for (let d = 0; d <= L; d += 2.5, s += 2.5) { while (s > l.len) { s -= l.len; l = car.route[i++]; if (!l) return pts; } pointOn(l, s, q); const n = Math.hypot(q.dx, q.dz) || 1; pts.push([q.x, q.z, q.dx / n, q.dz / n, d, q.y, l]); } return pts; }
  /** Where a body is as seen from that line: metres ahead, metres to the right, speed along it, half length and width. */
  place(pts, o) {
    let b = null, bd = 13 * 13; for (const p of pts) { if (Math.abs(p[5] - o.y) > 3) continue; const d = (p[0] - o.x) ** 2 + (p[1] - o.z) ** 2; if (d < bd) { bd = d; b = p; } } if (!b) return null;
    const dx = o.x - b[0], dz = o.z - b[1], cos = Math.sin(o.yaw) * b[2] + Math.cos(o.yaw) * b[3], cs = Math.abs(cos), sn = Math.sqrt(Math.max(0, 1 - cs * cs));
    return { f: b[4] + dx * b[2] + dz * b[3], lat: -dx * b[3] + dz * b[2], v: o.vx * b[2] + o.vz * b[3], cos, long: o.half * cs + o.wide * sn, wide: o.wide * cs + o.half * sn };
  }
  /** Is there really room to get by on this side? off: metres to the right of the lane centre. */
  roomAt(car, off, P, pts, m) {
    const v = Math.max(5.5, Math.min(9, car.v)), slack = Math.max(0, 1 - Math.max(0, m.wait - 5) / 10), T = (P.gap + car.half * 2 + P.long * 2 + 2.5 + 4.5 * slack) / Math.max(2.5, v - P.v) * 1.1 + (car.v < 3 ? 1.6 : 0), run = Math.min(v * T, pts.at(-1)[4]), patient = m.wait > 5;
    for (const p of pts) {
      if (p[4] > run) break; const l = p[6]; if (!patient && (l.j || l.piece.name === 'road-roundabout')) return false; if (off > .7 && !this.wide(l) && !(p[4] < 3)) return false;
      if (p[4] > 3 && this.solid && this.solid.hit(p[0] - p[3] * off, p[1] + p[2] * off, 1.15, p[5], 1.6)) return false;
    }
    for (const list of [this.about, this.awake()]) for (const o of list) {
      if (o === car || o.state === 'tow' || Math.abs(o.x - car.x) > 130 || Math.abs(o.z - car.z) > 130) continue; const q = this.place(pts, o); if (!q) continue;
      const w = q.wide + car.wide + .35, lo = Math.min(off, car.sf), hi = Math.max(off, car.sf), X = q.f - q.long - car.half; if (q.lat < off - w || q.lat > off + w) { if (!(q.lat > lo - w && q.lat < hi + w && Math.abs(q.f) < q.long + car.half + 1 && Math.abs(q.lat - car.sf) > 1.2)) continue; }
      if (q.f > 0 ? X + q.v * T < run + 1.5 + 3.5 * slack : q.f > -(q.long + car.half + 1.5) || q.v > car.v + 1 && -q.f < (q.v - car.v) * 3.5 + 8) return false;
    }
    return true;
  }
  /** Every driver makes up their mind once: brake and wait, or steer round. Returns what that means for the speed, or null. */
  meeting(car, dt, front, ahead) {
    const p = this.player, over = () => { if (car.meet) { car.meet = null; car.meetT = this.time + 1.5; if (Math.abs(car.sf) > .4) car.back2 = true; } return null; };
    if (!p || car.hunting || (p.x - car.x) ** 2 + (p.z - car.z) ** 2 > 130 * 130 || Math.abs(p.y - car.y) > 12) return over();
    const speed = Math.hypot(p.vx, p.vz), pts = this.line(car, Math.min(125, 26 + car.v * 2.6 + speed * 2.8 + (car.link.piece.flow ? 45 : 0))), P = this.place(pts, p); if (!P) return over();
    P.need = P.wide + car.wide + .4; P.gap = P.f - P.long - car.half; let m = car.meet;
    if (P.f < -(P.long + car.half + .6)) return over();
    const inLane = Math.abs(P.lat) < P.need - .15;
    if (!m) {
      if (!inLane || P.gap < -1 || car.yieldT > 0 || car.meetT > this.time || front && ahead < P.gap) return null; const still = speed < 1; if (!still && !(P.cos < -.35 && P.v < 0)) return null;
      if (still && P.cos > -.35) { let d = car.link.len - car.s; for (const l of car.route) { if (d > P.f + 22) break; if (l.j) { if (l.j !== car.link.j && l.j.kind === 'signal' && signal(l.j, l.h, this.time) !== 'G') return null; break; } d += l.len; } }   // only waiting at the lights
      const waited = car.queue > 2.5; m = car.meet = { go: waited || this.random() < .64 + (car.nerve - 1) * 1.1, wait: 0, patience: 2.2 + this.random() * 2.8, side: 0, off: 0, out: 0, wrong: P.cos < -.35 }; m.first = m.go ? 'round' : 'stop';
      if (P.v < -2 && this.random() < .7) this.events.push({ type: 'horn', car });
    }
    if (inLane) m.out = 0; else if ((m.out += dt) > .5) return over();
    if (car.v < .5) m.wait += dt; if (!m.go && m.wait > m.patience && (speed < 1.5 || m.wait > 7)) m.go = true;
    const shift = (to, v) => { const d = Math.max(0, Math.abs(to - car.sf) - .12); return d ? d / (Math.min(.9, .14 + 2.3 / Math.max(2, v)) * .92) + car.half * 1.5 : 0; }, own = P.gap * car.v / Math.max(.5, car.v - P.v), can = to => P.v > -1 || own > shift(to, car.v) + 1;   // no swerving at the last moment
    const right = Math.max(0, P.lat + P.need), left = Math.min(0, P.lat - P.need);
    if (m.go && !m.side) { if (right <= KERB && can(right) && this.roomAt(car, right, P, pts, m)) { m.side = 1; m.off = right; } else if (left >= -5 && can(left) && this.roomAt(car, left, P, pts, m)) { m.side = -1; m.off = left; } }
    if (m.side) {
      m.off = m.side > 0 ? Math.min(KERB, Math.max(m.off, right)) : Math.max(-5, Math.min(m.off, left)); 
      if (Math.abs(P.lat - car.sf) >= P.need - .35 || (P.v > -1 ? P.gap > shift(m.off, car.v) : own > shift(m.off, car.v) * .7)) return { cap: m.wait > 5 ? 5.5 : 9, gap: 1e9 };
      return { cap: 9, gap: Math.max(.3, P.gap - 1), P };
    }
    return { cap: 1e9, gap: Math.max(.3, P.gap - 6.5), P };
  }
  /** The player is about to hit this car: swerve, brake or put the foot down, whichever leaves the most room. Returns { off, acc } or null. */
  dodge(car, dt, stop, gap) {
    const p = this.player, D = car.dodge, over = () => { if (D) { car.dodge = null; car.back2 = true; car.dodged = this.time + .6; } return null; }; if (!p || car.hunting) return over();
    const rx = p.x - car.x, rz = p.z - car.z; if (rx * rx + rz * rz > 70 * 70 || Math.abs(p.y - car.y) > 3) return over();
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), wx = p.vx - car.vx, wz = p.vz - car.vz, ww = wx * wx + wz * wz, fast = Math.hypot(p.vx, p.vz), t = ww > 1 ? -(rx * wx + rz * wz) / ww : -1;
    const mx = rx + wx * t, mz = rz + wz * t, threat = fast > 5 && t > 0 && t < 1.7 && Math.abs(mx * c - mz * s) < car.wide + 2.6 && Math.abs(mx * s + mz * c) < car.half + 3.2;
    if (!threat) { if (!D) return null; if ((D.calm += dt) > .45) return over(); return D.on ? D : null; }
    if (!D) { car.dodge = { on: false, wake: (car.dodged > this.time ? .1 : .2 + this.random() * .5 / car.nerve), panic: this.random() < .18, calm: 0,   // some are slow to notice, some just stamp on the brakes
      next: 0, off: car.sf, acc: 0 }; return null; }
    D.calm = 0; if ((D.wake -= dt) > 0) return null; if (D.on && (D.next -= dt) > 0) return D;
    if (!D.on) { D.on = true; if (this.random() < .75) this.events.push({ type: 'horn', car }); this.events.push({ type: 'screech', car }); } D.next = .1;
    // Try every way out against where the player and everybody else will be
    const pts = this.line(car, Math.min(60, 14 + car.v * 2.2)), rate = Math.min(6, 2.2 + car.v * .4), near = []; for (const list of [this.about, this.awake()]) for (const o of list) if (o !== car && o.state !== 'tow' && Math.abs(o.x - car.x) < 40 && Math.abs(o.z - car.z) < 40 && Math.abs(o.y - car.y) < 3) near.push(o); if (pts.length < 2) return D;
    let best = -1e9; for (const off of D.panic ? [car.sf] : [car.sf, 0, 1.6, KERB, -2.4, -4.7]) for (const acc of D.panic ? [-11] : [-11, 0, 6]) {
      if (acc > 0 && (stop < 14 || gap < 7)) continue; let f = 0, v = car.v, lat = car.sf, room = 9, bad = 0;
      for (let k = .12; k < 1.75; k += .12) {
        v = Math.max(0, Math.min(24, v + acc * .12)); f += v * .12; const r = (v > .5 ? rate * Math.min(1, v / 3) : 0) * .12; lat += Math.max(-r, Math.min(r, off - lat)); const q = pts[Math.min(pts.length - 1, Math.round(f / 2.5))], e = f - q[4], x = q[0] + q[2] * e - q[3] * lat, z = q[1] + q[3] * e + q[2] * lat;
        const apart = (ox, oz, oy, half, wide) => { let m = 1e9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const A = a * (car.half - car.wide), B = b * (half - wide), dx = x + q[2] * A - ox - Math.sin(oy) * B, dz = z + q[3] * A - oz - Math.cos(oy) * B; m = Math.min(m, dx * dx + dz * dz); } return Math.sqrt(m) - car.wide - wide; };
        room = Math.min(room, apart(p.x + p.vx * k, p.z + p.vz * k, p.yaw, p.half, p.wide)); if (Math.abs(lat) > .7 && Math.abs(lat - car.sf) > .3 && (lat > 0 && !this.wide(q[6]) || this.solid && this.solid.hit(x, z, 1.1, q[5], 1.6))) bad = Math.max(bad, 6);
        for (const o of near) if (Math.abs(o.x + o.vx * k - x) < 7 && Math.abs(o.z + o.vz * k - z) < 7 && apart(o.x + o.vx * k, o.z + o.vz * k, o.yaw, o.half, o.wide) < .15) bad = Math.max(bad, 5);
      }
      const score = Math.min(room, 1.6) * 4 - bad - Math.abs(off) * .12 - (acc ? .25 : 0) - Math.abs(off - D.off) * .1; if (score > best) { best = score; D.pick = [off, acc]; }
    }
    [D.off, D.acc] = D.pick; return D;
  }
  /** Back over to the lane only when nobody is there. */
  laneFree(car) { const pts = this.line(car, 30); return !this.about.some(o => { if (o === car || o.state === 'tow' || Math.abs(o.x - car.x) > 30 || Math.abs(o.z - car.z) > 30) return false; const q = this.place(pts, o); return q && Math.abs(q.lat) < q.wide + car.wide + .2 && q.f > -(q.long + car.half + 1.5 + Math.max(0, q.v - car.v) * 1.2) && q.f < q.long + car.half + 2; }) && !(this.player && (q => q && Math.abs(q.lat) < q.wide + car.wide + .2 && Math.abs(q.f) < q.long + car.half + 1)(this.place(pts, this.player))); }
  awake() { return this.parked.filter(c => c.moved && !c.gone && c.state === 'parked'); }

  /** Keep the route planned to the far side of the next junction. */
  plan(car) {
    let last = car.route.at(-1) || car.link, ahead = car.route.reduce((s, l) => s + l.len, 0);
    while (ahead < 60 || last.j) {
      if (car.path && car.path.length) { const n = car.path.shift(); if (last.next.includes(n)) { last = n; car.route.push(last); ahead += last.len; continue; } car.path = null; }
      const options = last.next, w = options.map(l => (l.turn === 'S' ? 3 : 1.2) * (l.dead ? 0 : 1)); let r = this.random() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < w.length - 1 && (r -= w[i]) > 0) i++;
      last = options[i]; car.route.push(last); ahead += last.len; if (car.route.length > 40) break;
    }
  }

  through(car, j) { const out = []; for (const l of car.route) { if (l.j === j) out.push(l); else if (out.length) return [out, l]; } return [out, null]; }

  mayEnter(car, j, dist) {
    const [mine, exit] = this.through(car, j), first = mine[0]; if (!first) return true;
    if (car.siren || car.flee) {   // lights and signs do not apply, but anyone already crossing does
      for (const [c, ls] of j.held) if (c !== car && c.state === 'drive' && !c.parked && !(car.idle > 7 && c.v < .5 && c.link.j !== j)) for (const a of mine) for (const b of ls) if (conflicts(a, b) && !(a === b && (c.link.j !== j && c.v < 1 || ls[0] === first))) return false;
      for (const c of this.cars) {   // nor in front of somebody who can no longer stop
        if (c === car || c.state !== 'drive' || c.parked || c.link.j === j || c.v < 6 || Math.abs(c.y - car.y) > 6 || Math.abs(c.x - car.x) + Math.abs(c.z - car.z) > 90) continue; const [theirs] = this.through(c, j); if (!theirs.length || theirs[0] === first) continue;
        let d = c.link.len - c.s - c.half; for (const l of c.route) { if (l.j === j) break; d += l.len; } if (d < c.v * c.v / (2 * BRAKE) + 1 && theirs.some(b => mine.some(a => conflicts(a, b)))) return false;
      }
      return true;
    }
    if (j.rush > this.time && !car.inFront) return false;
    if (j.kind === 'signal') { const g = signal(j, first.h, this.time); if (g === 'R') return false; if (g === 'Y' && (car.v < 4 || car.v * car.v / (2 * BRAKE) < dist + .2)) return false; }
    if (j.kind === 'stop' && first.minor && car.stopped !== j) return false;
    if (exit) { const rear = exit.cars.reduce((m, c) => Math.min(m, c.s - c.half), exit.next[0].cars.reduce((m, c) => Math.min(m, exit.len + c.s - c.half), 1e9)); if (rear < car.half * 2 + 3) return false; }   // never block the box
    for (const [c, ls] of j.held) if (c !== car) for (const a of mine) for (const b of ls) if (!(!c.siren && !c.flee && c.v > 3 && a === b && ls[0] === first && ls.length === mine.length && ls.every((q, i) => q === mine[i])) && conflicts(a, b)) return false;
    if (car.idle > 20) return true;   // waited long enough: take the next safe gap
    // Give way to anyone with priority who is about to arrive
    for (const c of this.cars) {
      if (c === car || c.state !== 'drive' || c.link.j === j || c.holds.has(j)) continue;
      const n = c.route[0]; if (!n || n.j !== j) { if (!(c.route[1] && c.route[1].j === j)) continue; }
      const [theirs] = this.through(c, j), f = theirs[0]; if (!f || f.h === first.h && f.piece === first.piece) continue;
      let d = c.link.len - c.s; for (const l of c.route) { if (l.j === j) break; d += l.len; }
      const soon = d < 7 + c.v * 1.5, priority = (first.minor && !f.minor) || (j.kind !== 'roundabout' && first.turn === 'L' && f.turn !== 'L' && f.h === (first.h + 2) % 4 && (j.kind !== 'signal' || signal(j, f.h, this.time) === 'G'));
      if (soon && priority && c.v > 1.5 && theirs.some(b => mine.some(a => conflicts(a, b)))) return false;
    }
    return true;
  }

  drive(car, dt) {
    if (car.parked) { car.v = car.vx = car.vz = car.w = car.acc = 0; car.brake = false; car.blink = 0; car.idle = 0; if (car.holds.size && !car.reversing) for (const j of [...car.holds]) if (car.link.j !== j) this.release(car, j); return; }
    // Waiting outside a junction does not reserve it for ever
    if (car.idle > 5 && car.holds.size) for (const j of [...car.holds]) if (car.link.j !== j && !car.leaving.some(q => q[0] === j)) { this.release(car, j); car.idle = 1.5; }
    this.plan(car); const rush = car.siren || car.flee, brisk = rush ? car.pace || 1.55 : 1;
    let gap = 1e9, lead = 0, front = null, target = car.link.speed * car.nerve * (rush ? (car.link.turn === 'S' ? brisk : car.hunting ? 1.45 : 1.12) : 1);
    if (!rush && car.passing) target = Math.min(target, 6.5);
    const beside = c => { const a = Math.min(car.sf, car.sideT), b = Math.max(car.sf, car.sideT), u = Math.min(c.sf, c.sb, c.sideT), w = Math.max(c.sf, c.sb, c.sideT); return u - b > 2.35 || a - w > 2.35; }, free = rush || car.passing;
    // the vehicle in front, along the planned route
    let ahead = car.link.len - car.s;
    if (!free) for (const c of car.link.cars) if (c !== car && (c.s > car.s || c.s === car.s && c.id < car.id) && !beside(c)) { const g = c.s - car.s - c.half - (c.tail || 0) - car.half; if (g < gap) { gap = g; lead = c.v; front = c; } }
    let stop = 1e9; const range = 14 + car.v * car.v / BRAKE;
    for (let i = 0; i < car.route.length && ahead < range; i++) {
      const l = car.route[i];
      target = Math.min(target, Math.sqrt((l.speed * car.nerve * (rush ? (l.turn === 'S' ? brisk : car.hunting ? 1.45 : 1.12) : 1)) ** 2 + 2 * 4.5 * Math.max(0, ahead - 1)));
      if (l.j && l.j !== (i ? car.route[i - 1] : car.link).j) {   // the way in, not a later leg of the same junction
        const line = ahead - car.half - .7, need = car.v * car.v / (2 * BRAKE);
        // A light that changes while there is still room to stop cancels the go-ahead
        if (!rush && car.holds.has(l.j) && l.j.kind === 'signal' && signal(l.j, l.h, this.time) !== 'G' && (line > need + .3 || (car.v < 2.5 && line > -1))) this.release(car, l.j);
        if (l.minor && car.v < .35 && line < 2.2) car.stopped = l.j;
        if (!car.holds.has(l.j)) {
          const queued = front && !front.holds.has(l.j) && front.link.j !== l.j;   // only the first in line may go
          if (!queued && line < car.v * car.v / 8 + 7 && this.mayEnter(car, l.j, line)) { const [ls] = this.through(car, l.j); l.j.held.set(car, ls); car.holds.add(l.j); }
          else { stop = line; break; }
        }
      }
      if (!free && gap > 1e8) for (const c of l.cars) if (c !== car && !beside(c)) { const g = ahead + c.s - c.half - (c.tail || 0) - car.half; if (g < gap) { gap = g; lead = c.v; front = c; } }
      ahead += l.len;
    }
    // the player, wrecks and anything else in the lane
    let blocked = null;
    if (free) { const [g, v] = this.weave(car, rush ? [0, -2.9, -4.7] : [0, -2.9, -4.6]); gap = g - (v < 1 && g < 60 && this.toDest(car) > 12 && !car.hunting ? Math.min(3, Math.max(0, g - 1)) : 0); lead = v;   // leave room to steer out again
      if (rush && car.dest?.side && !car.link.j) { const to = this.toDest(car); if (to < 15 && (car.sf > 2 || this.mergeFree(car, -1))) car.sideT = Math.min(car.dest.side, this.shoulder(car, 5)); }
    }
    const meet = free ? car.meet = null : this.meeting(car, dt, front, gap); if (meet) { target = Math.min(target, meet.cap); if (meet.gap < gap) { gap = meet.gap; lead = 0; } if (meet.P && meet.P.gap < 16) blocked = { player: true, vx: this.player.vx, vz: this.player.vz }; }
    car.queue = car.v < .5 ? (car.queue || 0) + dt : car.v > 5 ? 0 : car.queue || 0;
    if (!free) for (const o of this.obstacles) {
      if (meet && o.player || o.car === car || Math.abs(o.y - car.y) > 4 || (o.x - car.x) ** 2 + (o.z - car.z) ** 2 > (range + 6) ** 2) continue;
      let l = car.link, s = car.s, i = 0, q = {};
      for (let d = 0; d < range; d += 1.5) {
        while (s > l.len) { s -= l.len; l = car.route[i++]; if (!l) break; } if (!l) break;
        pointOn(l, s, q); if (car.sf) { const n = Math.hypot(q.dx, q.dz) || 1; q.x -= q.dz / n * car.sf; q.z += q.dx / n * car.sf; }
        if ((q.x - o.x) ** 2 + (q.z - o.z) ** 2 < (o.r + car.wide) ** 2 && (d > .5 || (o.x - car.x) * Math.sin(car.yaw) + (o.z - car.z) * Math.cos(car.yaw) > 0)) { const g = d - car.half - .3; if (g < gap) { gap = g; lead = Math.max(0, o.vx * Math.sin(car.yaw) + o.vz * Math.cos(car.yaw)); blocked = o; } break; }
        s += 1.5;
      }
    }
    // Someone is racing up behind: pull in and let them by
    if (!rush) {
      if (car.meet?.side) { car.sideT = car.meet.off; car.yieldT = 0; car.stuck = 0; }
      else if (car.back2 && Math.abs(car.sf) > .3) { car.sideT = this.laneFree(car) ? 0 : car.sf; target = Math.min(target, 8); }
      else if (car.yieldT > 0 && !car.link.j) { car.yieldT -= dt; if (!car.passing) { const room = this.shoulder(car); car.sideT = room && (car.sf > room - .3 || this.mergeFree(car, -1)) ? room : Math.min(room, car.sf); target = Math.min(target, room ? (car.sf > room - .5 ? 0 : 5) : car.inFront ? 12 : 4); } }
      else {
        car.inFront = false; car.yieldT = 0; car.back2 = false;
        if (!car.passing) { const to = this.toDest(car), want = car.dest?.side && to < 17 ? this.mergeFree(car, -1) || car.sf > 2 ? Math.min(car.dest.side, this.shoulder(car, 5)) : car.sf : 0; if (want || car.sf < 1.2 || this.mergeFree(car)) car.sideT = want; else { car.sideT = Math.min(car.sf, KERB); target = Math.min(target, this.shoulder(car, 9) ? 3 : 0); } }
        // Something is stuck in the lane: after a moment, go round it if the other side is clear
        const still = blocked && Math.hypot(blocked.vx, blocked.vz) < .3 || front && (front.parked || front.state !== 'drive');
        if (car.meet) car.stuck = 0; else if (!car.passing) { car.stuck = still && car.v < .5 && gap < 12 ? car.stuck + dt : Math.max(0, car.stuck - dt); if (car.stuck > (blocked?.player ? 7 : 2.5) && car.link.speed > 9 && !car.link.j) { const [g] = this.weave(car, [-2.9, -4.6]); if (g > 34) { car.passing = 1e-3; car.stuck = 0; } else { car.sideT = 0; car.stuck = 1.5; } } }
        else { car.passing += dt; if (car.passing > 2 && car.sideT === 0 && Math.abs(car.sf) < .4 || car.passing > 22 && car.v < .2) { car.passing = 0; car.sideT = 0; } }
      }
    }
    const dodge = rush ? car.dodge = null : this.dodge(car, dt, stop, gap); if (dodge) { car.sideT = dodge.off; car.meet = null; car.passing = 0; }
    if (car.vcap !== undefined) target = Math.min(target, Math.max(0, car.vcap));
    if (car.dest) {
      const to = this.toDest(car); if (to < 1e8) { target = Math.min(target, Math.sqrt(2 * 2.6 * Math.max(0, to - .2)) + .15); if (to < .7 && car.v < .6) { car.v = 0; car.parked = true; car.passing = 0; return; } }
      else if (car.dest && !car.path?.length && !car.route.includes(car.dest.link)) { car.dest = null; car.missed = true; }
    }
    // Intelligent-driver model for following, plus a hard stop at lines
    let acc = ACCEL * (car.v < target ? 1 - (car.v / Math.max(target, .1)) ** 4 : -Math.min(1.4, (car.v - target) * .6));
    if (gap < 1e8) { const want = 2.2 + car.v * .95 + Math.max(0, car.v * (car.v - lead) / (2 * Math.sqrt(ACCEL * BRAKE))); acc = Math.min(acc, ACCEL * (1 - (want / Math.max(gap, .3)) ** 2)); if (gap < .8) acc = Math.min(acc, -9); }
    if (stop < 1e8) { const need = car.v * car.v / (2 * Math.max(stop, .15)); if (need > 3.4 || stop < 1) acc = Math.min(acc, -Math.min(11, need)); else if (stop < 9) acc = Math.min(acc, (Math.sqrt(2 * 3 * Math.max(0, stop - .1)) - car.v) * 3); }
    if (stop < .7 && car.v < 1.1) acc = Math.min(acc, -6);   // settle at the line, no creeping
    if (dodge) acc = dodge.acc < 0 ? -11 : dodge.acc > 0 ? 6 : Math.max(-11, Math.min(acc, 0)); if (dodge && gap < car.v * .35 + 1) acc = -11;
    car.acc = Math.max(-11, Math.min(dodge ? 6 : ACCEL, acc));
    car.v = Math.max(0, car.v + car.acc * dt); if (car.v < .04 && car.acc <= 0) car.v = 0;
    car.brake = car.acc < -1.2 || car.v < .1; car.idle = car.v < .3 ? car.idle + dt : 0;
    if (blocked && blocked.player && car.v < 2) { car.wait += dt; if (car.wait > 1.4) { car.wait = -2.5 - this.random() * 4; this.events.push({ type: 'horn', car }); } } else if (car.v > 3) car.wait = 0;

    // Too close behind something to steer round it: back up a little first
    if ((free || car.meet?.side) && car.v < .05 && !car.link.j) {
      if (!(car.back > 0) && car.idle > 1.6 && gap < 6.5 && lead < .5 && this.toDest(car) > 9) { car.back = 1.6; car.idle = 0; }
      if (car.back > 0) { car.back -= dt; const s = Math.sin(car.yaw), c = Math.cos(car.yaw), clear = !this.cars.some(o => { if (o === car || Math.abs(o.y - car.y) > 3) return false; const dx = o.x - car.x, dz = o.z - car.z, f = dx * s + dz * c; return f < 0 && f > -(car.half + o.half + 1.2) && Math.abs(dx * c - dz * s) < 2.3; }); if (clear && car.s > car.half + .3) car.s -= 2.1 * dt; else car.back = 0; }
    } else car.back = 0;
    car.s += car.v * dt;
    while (car.s > car.link.len) {
      car.s -= car.link.len; this.unlink(car);
      const was = car.link.j; car.link = car.route.shift(); car.link.cars.push(car);
      if (was) car.stopped = false;
      if (was && was !== car.link.j) car.leaving.push([was, car.half + (car.tail || 0) + .6 - car.s]);
    }
    for (const q of car.leaving) if ((q[1] -= car.v * dt) <= 0) this.release(car, q[0]);   // only once the tail is clear
    car.leaving = car.leaving.filter(q => q[1] > 0);
    // indicators: on before and during a turn
    const turning = car.link.junction ? car.link : car.link.len - car.s < 26 ? car.route.find(l => l.junction) : null;
    car.blink = turning && turning.piece.name !== 'road-roundabout' && turning.turn !== 'S' && (turning === car.link || car.route.indexOf(turning) < 2) ? (turning.turn === 'L' ? 1 : -1) : 0;
    // Steering across the lane: the nose leads, the tail follows
    const edge = Math.max(car.v, car.yieldT > 0 && !rush && car.sideT > car.sf + .1 ? 1.5 : 0);   // cars in a queue edge over to the kerb to open a lane
    const lim = dodge && car.v > .5 ? Math.max(this.swerve(car) * edge, Math.min(6, 2.2 + car.v * .4) * Math.min(1, car.v / 3)) * dt : this.swerve(car) * edge * dt; car.sf += Math.max(-lim, Math.min(lim, car.sideT - car.sf)); car.sb += (car.sf - car.sb) * Math.min(1, edge * dt / (car.half * 1.24));
    if (rush && Math.abs(car.sideT - car.sf) > .3 || car.passing || car.meet?.side && Math.abs(car.sideT - car.sf) > .2 || car.dest && car.sideT > car.sf + .3) car.blink = car.sideT > car.sf ? -1 : 1; else if (car.sideT < car.sf - .4) car.blink = 1;
    this.pose(car, dt);
  }

  /** Both axles track the lane, so long vehicles swing through corners properly. */
  pose(car, dt) {
    const f = {}, b = {}, w = car.half * .62; let l = car.link, s = car.s + w, i = 0;
    while (s > l.len && car.route[i]) { s -= l.len; l = car.route[i++]; } pointOn(l, Math.min(s, l.len), f);
    if (car.s >= w) pointOn(car.link, car.s - w, b); else { pointOn(car.link, 0, b); const r = Math.hypot(b.dx, b.dz) || 1, q = w - car.s; b.x -= b.dx / r * q; b.z -= b.dz / r * q; }
    if (car.sf || car.sb) { const nf = Math.hypot(f.dx, f.dz) || 1, nb = Math.hypot(b.dx, b.dz) || 1; f.x -= f.dz / nf * car.sf; f.z += f.dx / nf * car.sf; b.x -= b.dz / nb * car.sb; b.z += b.dx / nb * car.sb; }
    car.x = (f.x + b.x) / 2; car.z = (f.z + b.z) / 2; const yaw = Math.atan2(f.x - b.x, f.z - b.z);
    car.w = angle(yaw - car.yaw) / Math.max(dt, 1e-3); car.yaw = yaw;
    const yf = this.ground ? this.ground(f.x, f.z, f.y + 1.6).y : f.y, yb = this.ground ? this.ground(b.x, b.z, b.y + 1.6).y : b.y;
    car.y = (yf + yb) / 2; car.pitch = Math.atan2(yb - yf, 2 * w); car.roll = 0;
    car.vx = Math.sin(yaw) * car.v; car.vz = Math.cos(yaw) * car.v;
  }

  /** Knocked out of its lane: slide as a free body until it comes to rest. */
  crash(car, power = 0) {
    if (car.state === 'parked') { car.moved = true; car.still = 0; car.vy = 0; return; } if (car.state === 'tow') return;
    if (car.hunting || car.homing) { this.unleash(car); if (power > 13) car.stun = 1.3; else if (!(car.shaken > this.time)) { car.stun = Math.max(car.stun, .25); car.shaken = this.time + 1.4; } return; }   // officers shake it off and keep coming
    if (car.state !== 'crash') { this.release(car); this.unlink(car); car.state = 'crash'; car.vy = 0; if (!car.siren && !car.wreck) { car.dest = null; car.path = null; } car.parked = false; car.passing = 0; car.meet = null; car.back2 = false; } else if (car.v < .4) return;   // merely leaning on each other: that must not keep both of them there for ever
    car.still = 0; car.age = 0;
  }
  // ---- pursuit: out of the lanes and after the player
  /** Turn a lane-following car into one that steers for itself towards car.aim. */
  unleash(car) { if (car.state === 'hound') return; this.release(car); this.unlink(car); Object.assign(car, { state: 'hound', route: [], path: null, dest: null, parked: false, passing: 0, back: 0, sf: 0, sb: 0, sideT: 0, yieldT: 0, idle: 0, stun: 0, bend: 0, look: 0, reverse: 0, jam: 0, aim: car.aim || null }); }
  /** How far a car can drive in a straight line before a wall, a ledge or water. */
  open(x0, z0, y, x1, z1, r = 1.1) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 1.6); if (!this.ground) return L; for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, g = this.ground(x, z, y + 1.6); if (g.kind === 'water' || Math.abs(g.y - y) > 1.3 || this.solid && this.solid.hit(x, z, r, g.y + .25, 1.3)) return L * (i - 1) / n; y = g.y; } return L;
  }
  hound(car, dt) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), aim = car.aim; let f = car.vx * s + car.vz * c, l = car.vx * c - car.vz * s; car.stun = Math.max(0, car.stun - dt); let turn = 0, want = 0;
    if (aim && !car.stun) {
      const D = Math.hypot(aim.x - car.x, aim.z - car.z), dir = Math.atan2(aim.x - car.x, aim.z - car.z);
      if ((car.look -= dt) <= 0) {   // pick the clearest way that still leads there
        car.look = .07; const reach = Math.min(D, 5 + Math.abs(f) * .6); let best = -1e9; const about = [...this.about, ...this.parked].filter(q => q !== car && !q.gone && Math.abs(q.y - car.y) < 2.5 && Math.abs(q.x - car.x) < reach + 4 && Math.abs(q.z - car.z) < reach + 4); for (const o of [0, .22, -.22, .5, -.5, .85, -.85, 1.3, -1.3]) {
          const a = dir + o, x = Math.sin(a), z = Math.cos(a); let run = this.open(car.x, car.z, car.y, car.x + x * reach, car.z + z * reach); for (const q of about) { const dx = q.x - car.x, dz = q.z - car.z, k = dx * x + dz * z; if (k > 0 && k < run && Math.abs(dx * z - dz * x) < 2.1) run = Math.max(0, k - 3); }
          const score = run - reach * .35 * Math.abs(o) - Math.abs(o - car.bend) * (.6 + reach * .1); if (score > best) { best = score; car.bend = o; car.run = run; }
        }
      }
      const err = angle(dir + car.bend - car.yaw), sharp = Math.abs(err); want = aim.v * Math.max(.22, Math.cos(Math.min(1.45, sharp))); if (car.run < Math.min(D - 1, 4 + f * .3)) want = Math.min(want, 7);   // something in the way, not just a short way to go
      car.jam = Math.abs(f) < 1.2 && aim.v > 3 ? car.jam + dt : 0; if (car.jam > .6) { car.reverse = .9; car.jam = 0; car.swing = -Math.sign(err) || 1; }
      if (car.reverse > 0) { car.reverse -= dt; want = -8; turn = car.swing * 1.6; } else turn = Math.max(-1, Math.min(1, err * 3.2)) * Math.min(this.chase.most, this.chase.turn / Math.max(5, Math.abs(f))) * Math.min(1, Math.abs(f) / 3);
    }
    f += Math.max(-this.chase.stop * dt, Math.min(Math.min(this.chase.pull, this.chase.power / Math.max(1, Math.abs(f))) * dt, want - f));
    l *= Math.exp(-6.5 * dt); car.w *= Math.exp(-5 * dt); car.yaw += (turn + car.w) * dt; car.slip = Math.abs(l) + Math.abs(turn) * Math.max(0, f - 14) * .16; car.brake = want < f - 2; car.blink = 0; car.acc = 0;
    const S = Math.sin(car.yaw), C = Math.cos(car.yaw), x0 = car.x, z0 = car.z; car.vx = S * f + C * l; car.vz = C * f - S * l; car.x += car.vx * dt; car.z += car.vz * dt;
    if (this.solid) for (const o of [car.half - car.wide, 0, car.wide - car.half]) { const h = this.solid.hit(car.x + S * o, car.z + C * o, car.wide, car.y, 1.8); if (!h) continue; car.x += h.nx * h.depth; car.z += h.nz * h.depth; const vn = car.vx * h.nx + car.vz * h.nz; if (vn < 0) { car.vx -= 1.15 * vn * h.nx; car.vz -= 1.15 * vn * h.nz; if (vn < -5) this.events.push({ type: 'wall', car, x: car.x + S * o - h.nx * car.wide, y: car.y + .8, z: car.z + C * o - h.nz * car.wide, power: -vn }); } }
    if (this.ground) { const g = this.ground(car.x, car.z, car.y + 1.6); if (g.kind === 'water' || g.y < car.y - 1.6 || !Number.isFinite(car.x + car.z)) { car.x = x0; car.z = z0; car.vx *= -.3; car.vz *= -.3; } else car.y += (g.y - car.y) * Math.min(1, 16 * dt); const a = this.ground(car.x + S * 1.2, car.z + C * 1.2, car.y + 1.4).y, b = this.ground(car.x - S * 1.2, car.z - C * 1.2, car.y + 1.4).y; if (Math.abs(a - b) < 2.4) car.pitch += (Math.atan2(b - a, 2.4) - car.pitch) * Math.min(1, 12 * dt); }
    car.v = Math.hypot(car.vx, car.vz); car.idle = 0; for (const o of this.cars) if (o.state === 'drive' && !o.siren && !o.flee && Math.abs(o.y - car.y) < 3) { const dx = o.x - car.x, dz = o.z - car.z; if (dx * dx + dz * dz < 1600 && dx * S + dz * C > 0) { o.yieldT = 1.1; o.inFront = false; } }
  }
  /** Throw a car that has been hit into the air: `spin` (-1, 0, 1) turns it right over on the way, back onto its wheels. */
  launch(car, vy, spin = 0) {
    if (car.air || car.state !== 'crash' && car.state !== 'parked') return false; vy *= Math.min(1, 1.5 / car.mass); if (vy < 1.5) return false; if (vy < 5.5 || car.half > 2.6) spin = 0;
    car.air = { vy, t: 0, T: 2 * vy / FALL, spin, tilt: spin ? 0 : (car.w < 0 ? -1 : 1) * Math.min(.3, vy * .05) }; return true;
  }
  /** Off the ground after a hard hit. Nothing slows it down up there. */
  fly(car, dt) {
    const a = car.air; a.t += dt; a.vy -= FALL * dt; const k = Math.min(1, a.t / a.T); car.roll = a.spin * 2 * Math.PI * k * k * (3 - 2 * k) + a.tilt * Math.sin(Math.PI * k); car.y += a.vy * dt; car.still = 0;
    const g = this.ground ? this.ground(car.x, car.z, car.y + 1.6) : { y: 0 }; if (a.vy > 0 || car.y > g.y) return; car.y = g.y; car.roll = 0; car.air = null; car.vy = 0; this.events.push({ type: 'land', car, x: car.x, y: car.y, z: car.z, power: -a.vy }); if (a.vy < -6) car.air = { vy: -a.vy * .3, t: 0, T: -.6 * a.vy / FALL, spin: 0, tilt: a.spin ? -a.spin * .16 : a.tilt * .4 };
  }
  slide(car, dt) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw); let f = car.vx * s + car.vz * c, l = car.vx * c - car.vz * s;
    const fall = (v, a) => Math.sign(v) * Math.max(0, Math.abs(v) - a * dt);
    const loose = car.state === 'parked'; if (!car.air) { f = fall(f, loose ? 3.4 : 9); l = fall(l, loose ? 10 : 19); } car.vx = s * f + c * l; car.vz = c * f - s * l; if (!car.air) car.w = fall(car.w, loose ? 2.2 : 4.2) * Math.exp(-1.1 * dt); car.slip = Math.abs(l);
    const x0 = car.x, z0 = car.z; car.x += car.vx * dt; car.z += car.vz * dt; car.yaw += car.w * dt; car.v = Math.hypot(car.vx, car.vz); car.brake = true; car.blink = 0; car.age += dt;
    if (this.solid) for (let it = 0; it < 3; it++) for (const o of [car.half - car.wide, 0, car.wide - car.half]) {
      const ox = Math.sin(car.yaw) * o, oz = Math.cos(car.yaw) * o, h = this.solid.hit(car.x + ox, car.z + oz, car.wide, car.y, 1.8); if (!h) continue;
      car.x += h.nx * h.depth; car.z += h.nz * h.depth; const vn = car.vx * h.nx + car.vz * h.nz;
      if (vn < 0) { car.vx -= 1.3 * vn * h.nx; car.vz -= 1.3 * vn * h.nz; car.w += Math.max(-1.5, Math.min(1.5, (oz * h.nx - ox * h.nz) * -vn * .05)); if (vn < -3) this.events.push({ type: 'wall', car, x: car.x + ox - h.nx * car.wide, y: car.y + .8, z: car.z + oz - h.nz * car.wide, power: -vn }); }
    }
    if (car.air) { this.fly(car, dt); if (this.ground && this.ground(car.x, car.z, car.y + 1.6).kind === 'water') { car.x = x0; car.z = z0; car.vx *= -.4; car.vz *= -.4; } return; }
    if (this.ground) {
      const g = this.ground(car.x, car.z, car.y + 1.6);
      if (car.y - g.y > .9) { car.vy -= 34 * dt; car.y = Math.max(g.y, car.y + car.vy * dt); } else { car.y += (g.y - car.y) * Math.min(1, 14 * dt); car.vy = 0; }
      if (g.kind === 'water' || !Number.isFinite(car.x + car.z)) { car.x = x0; car.z = z0; car.vx *= -.4; car.vz *= -.4; }
      const a = this.ground(car.x + s * 1.2, car.z + c * 1.2, car.y + 1.4).y, b = this.ground(car.x - s * 1.2, car.z - c * 1.2, car.y + 1.4).y;
      if (Math.abs(a - b) < 2) car.pitch += (Math.atan2(b - a, 2.4) - car.pitch) * Math.min(1, 10 * dt);
    }
    if (car.state === 'parked') { if (car.v < .05 && Math.abs(car.w) < .03) { car.v = car.vx = car.vz = car.w = 0; car.asleep = true; } return; }
    if (car.v < .4 && Math.abs(car.w) < .2) { car.still += dt; if (!car.wreck && car.still > 2.2 && !this.rejoin(car) && car.still > 9) car.lost = true; } else car.still = 0;
  }
  /** Once shaken off, pull back into the nearest lane going roughly the right way. */
  rejoin(car) {
    let best = null, bd = 10 * 10; const p = {};
    for (const l of this.links) {
      if (l.junction || Math.min(Math.abs(l.y0 - car.y), Math.abs(l.y1 - car.y)) > 3.5) continue; const q = l.pts[0]; if ((q[0] - car.x) ** 2 + (q[1] - car.z) ** 2 > 45 * 45) continue;
      for (let s = 2; s < l.len; s += 2) { pointOn(l, s, p); const d = (p.x - car.x) ** 2 + (p.z - car.z) ** 2 + 30 * (1 - Math.cos(Math.atan2(p.dx, p.dz) - car.yaw)); if (d < bd) { bd = d; best = [l, s]; } }
    }
    if (!best) return false;
    const [link, s] = best; pointOn(link, s, p);
    if (this.cars.some(c => c !== car && Math.abs(c.y - p.y) < 4 && Math.hypot(c.x - p.x, c.z - p.z) < 9) || this.obstacles.some(o => o.car !== car && Math.abs(o.y - p.y) < 4 && Math.hypot(o.x - p.x, o.z - p.z) < 7)) return false;
    car.from = [car.x, car.z, car.yaw]; car.blend = 0; car.state = 'rejoin'; car.roll = 0; car.air = null; car.link = link; car.s = s; car.v = 0; car.route = []; car.path = null; car.sf = car.sb = car.sideT = 0; car.stopped = false; link.cars.push(car); return true;
  }
  /** The lane going the other way, right beside this one. */
  opposite(car) { const s = Math.sin(car.yaw), c = Math.cos(car.yaw), at = this.laneAt(car.x + s * 3, car.y, car.z + c * 3, 9, car.yaw + Math.PI); if (!at) return null; const p = pointOn(at.link, at.s, {}), n = Math.hypot(p.dx, p.dz) || 1; return (p.dx * s + p.dz * c) / n < -.8 ? at : null; }
  /** Swing round into the opposite lane, if there is room to do it. */
  uturn(car, at = this.opposite(car)) {
    if (!at || car.link.j || car.state !== 'drive' || Math.abs(car.pitch) > .06) return false; const p = pointOn(at.link, at.s, {}), n = Math.hypot(p.dx, p.dz) || 1, s = Math.sin(car.yaw), c = Math.cos(car.yaw), w = Math.hypot(p.x - car.x, p.z - car.z), pull = Math.max(9, w * 1.7), arc = [car.x, car.z, s * pull, c * pull, p.x, p.z, p.dx / n * pull, p.dz / n * pull], q = {};
    for (let k = .15; k <= 1; k += .17) { bend(arc, k, q); if (this.solid && this.solid.hit(q.x, q.z, car.wide + .1, car.y, 1.6)) return false; for (const o of [...this.cars, ...this.parked]) if (o !== car && !o.gone && Math.abs(o.y - car.y) < 3 && Math.hypot(o.x - q.x, o.z - q.z) < 4.2 + (o.v > 3 ? 4 : 0)) return false; if (this.player && Math.abs(this.player.y - car.y) < 3 && Math.hypot(this.player.x - q.x, this.player.z - q.z) < 4) return false; }
    this.release(car); this.unlink(car); Object.assign(car, { state: 'uturn', arc, blend: 0, link: at.link, s: at.s, route: [], path: null, dest: null, sf: 0, sb: 0, sideT: 0, passing: 0, back: 0, stopped: false, idle: 0 }); at.link.cars.push(car); return true;
  }
  turning(car, dt) {
    const q = bend(car.arc, car.blend, {}), run = Math.hypot(q.dx, q.dz) || 1; car.v += (6.5 - car.v) * Math.min(1, 3 * dt); car.blend = Math.min(1, car.blend + car.v * dt / run); bend(car.arc, car.blend, q); const was = car.yaw; car.x = q.x; car.z = q.z; car.yaw = Math.atan2(q.dx, q.dz); car.w = angle(car.yaw - was) / dt; car.vx = Math.sin(car.yaw) * car.v; car.vz = Math.cos(car.yaw) * car.v; car.blink = 1; car.brake = false; if (this.ground) car.y = this.ground(car.x, car.z, car.y + 1.6).y;
    if (car.blend >= 1) { car.state = 'drive'; car.arc = null; }
  }
  merge(car, dt) {
    car.blend = Math.min(1, car.blend + dt / 2.6); this.plan(car); const k = car.blend * car.blend * (3 - 2 * car.blend), [fx, fz, fy] = car.from;
    this.pose(car, dt); const x = car.x, z = car.z, yaw = car.yaw;
    car.x = fx + (x - fx) * k; car.z = fz + (z - fz) * k; car.yaw = fy + angle(yaw - fy) * k; car.vx = car.vz = car.w = 0; car.brake = false; car.blink = 1; if (this.ground) car.y = this.ground(car.x, car.z, car.y + 1.6).y;
    if (car.blend >= 1) car.state = 'drive';
  }

  /** Tell everyone on the way that a siren is coming, and hold the junctions for it. */
  herald(car) {
    const calm = car.idle > 4 && car.idle % 12 < 9;   // not getting anywhere: let the junctions ahead clear first
    let d = car.link.len - car.s, i = 0; const near = new Map([[car.link.piece, 0]]); for (const l of car.route) { if (d > 78) break; near.set(l.piece, d); if (l.j && !calm) { l.j.rush = this.time + .5; l.j.rusher = car; } d += l.len; }
    const mine = new Set([car.link, ...car.route.slice(0, 8)]);
    for (const c of this.cars) { if (c.siren || c.flee || c.state !== 'drive' || Math.abs(c.y - car.y) > 9) continue; const at = near.get(c.link.piece); if (at === undefined) continue; if (c.link === car.link && c.s < car.s - 2) continue; const f = (c.x - car.x) * Math.sin(car.yaw) + (c.z - car.z) * Math.cos(car.yaw); if (f < -5 && !(at > 20)) continue; c.yieldT = 1.1; c.inFront = mine.has(c.link); }
  }

  step(dt, player, visible) {
    this.time += dt; this.about = this.guests.length || this.others.length ? [...this.cars, ...this.guests, ...this.others] : this.cars; this.obstacles.length = 0; this.player = player ? { x: player.x, y: player.y, z: player.z, yaw: player.yaw, vx: player.vx, vz: player.vz, half: 2, wide: .95 } : null;
    for (const c of this.cars) if ((c.siren || c.flee) && c.state === 'drive' && !c.parked) this.herald(c);
    for (const c of this.parked) if (c.moved) {
      if (!c.asleep && c.state === 'parked') this.slide(c, dt); if (!c.gone && c.state === 'parked') for (const o of [-1, 0, 1]) this.obstacles.push({ car: c, x: c.x + Math.sin(c.yaw) * o * (c.half - 1), z: c.z + Math.cos(c.yaw) * o * (c.half - 1), y: c.y, r: c.wide, vx: c.vx, vz: c.vz });
      if (c.asleep && !c.by && player && Math.hypot(c.x - player.x, c.z - player.z) > 210 && Math.hypot(c.home[0] - player.x, c.home[2] - player.z) > 210) { [c.x, c.y, c.z, c.yaw] = c.home; c.pitch = c.roll = 0; c.air = null; c.moved = c.asleep = c.gone = c.wreck = false; c.burn = 0; }   // straightened out while nobody was looking
    }
    if (player) for (const o of [-1, 0, 1]) this.obstacles.push({ player: true, x: player.x + Math.sin(player.yaw) * o, z: player.z + Math.cos(player.yaw) * o, y: player.y, r: 1.15, vx: player.vx, vz: player.vz });
    for (const c of this.cars) if (c.state !== 'tow' && (c.state !== 'drive' || c.passing || c.sf < -1)) for (const o of [-1, 0, 1]) this.obstacles.push({ car: c, x: c.x + Math.sin(c.yaw) * o * (c.half - 1), z: c.z + Math.cos(c.yaw) * o * (c.half - 1), y: c.y, r: c.wide, vx: c.vx, vz: c.vz });
    for (const c of [...this.guests, ...this.others]) if (c.state !== 'tow') for (const o of [-1, 0, 1]) this.obstacles.push({ car: c, x: c.x + Math.sin(c.yaw) * o * (c.half - 1), z: c.z + Math.cos(c.yaw) * o * (c.half - 1), y: c.y, r: c.player ? 1.15 : c.wide, vx: c.vx, vz: c.vz });   // cars that other players' games are running, and those players
    const shared = p => this.others.some(o => Math.abs(o.x - p.x) < 240 && Math.abs(o.z - p.z) < 240);
    for (const c of [...this.cars]) {
      if (c.state === 'drive') this.drive(c, dt); else if (c.state === 'rejoin') this.merge(c, dt); else if (c.state === 'uturn') this.turning(c, dt); else if (c.state === 'crash') this.slide(c, dt); else if (c.state === 'hound') this.hound(c, dt);
      if (player) { const d = Math.hypot(c.x - player.x, c.z - player.z); if (d > this.far + (c.keep ? 260 : 60) && !(d < 900 && shared(c)) || c.idle > 70 && d > 90 && !c.keep && !(visible && visible(c)) || (c.lost && d > 60 && !(visible && visible(c)))) this.remove(c); }
    }
    // Where several players meet, their traffic adds up to what one of them alone would see
    let guests = 0; if (player) for (const g of this.guests) if (Math.hypot(g.x - player.x, g.z - player.z) < this.far) guests++; const room = this.count - guests * .75;
    if (this.cars.length < room) this.spawn(player, player ? this.near : 0, player ? this.far : 1e9, visible);
    else if (guests && this.cars.length > room * 1.15 && (this.thin = (this.thin || 0) - dt) <= 0) { this.thin = .2; const c = this.cars.find(c => c.state === 'drive' && !c.keep && !c.job && !c.dest && Math.hypot(c.x - player.x, c.z - player.z) > this.near && !(visible && visible(c))); if (c) this.remove(c); }
  }

  /** Resolve contact between two bodies {x,z,yaw,vx,vz,w,mass,half,wide}. Returns the contact or null. */
  static collide(a, b) {
    if (a.gone || b.gone || a.state === 'tow' || b.state === 'tow' || Math.abs(a.y - b.y) > 2 || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > (a.half + b.half + .5) ** 2) return null;
    let best = null; const oa = a.half - a.wide, ob = b.half - b.wide;
    for (let i = -1; i <= 1; i += .5) for (let j = -1; j <= 1; j += .5) {
      const ax = a.x + Math.sin(a.yaw) * oa * i, az = a.z + Math.cos(a.yaw) * oa * i, bx = b.x + Math.sin(b.yaw) * ob * j, bz = b.z + Math.cos(b.yaw) * ob * j;
      const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz) || 1e-4, depth = a.wide + b.wide - d;
      if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx: dx / d, nz: dz / d, x: ax + dx / d * a.wide, z: az + dz / d * a.wide };
    }
    if (!best) return null;
    const { nx, nz } = best, ra = [best.x - a.x, best.z - a.z], rb = [best.x - b.x, best.z - b.z], k2 = 2.4;
    const va = [a.vx + a.w * ra[1], a.vz - a.w * ra[0]], vb = [b.vx + b.w * rb[1], b.vz - b.w * rb[0]];
    const rx = vb[0] - va[0], rz = vb[1] - va[1], vn = rx * nx + rz * nz, ca = ra[1] * nx - ra[0] * nz, cb = rb[1] * nx - rb[0] * nz;
    best.power = Math.max(0, -vn); best.y = (a.y + b.y) / 2 + .8;
    const total = 1 / a.mass + 1 / b.mass; a.x -= nx * best.depth * (1 / a.mass) / total; a.z -= nz * best.depth * (1 / a.mass) / total; b.x += nx * best.depth * (1 / b.mass) / total; b.z += nz * best.depth * (1 / b.mass) / total;
    if (vn < 0) {
      const j = -(1.28) * vn / (total + ca * ca / (a.mass * k2) + cb * cb / (b.mass * k2));
      const tx = -nz, tz = nx, vt = rx * tx + rz * tz, jt = Math.max(-.35 * j, Math.min(.35 * j, -vt / total)), px = nx * j + tx * jt, pz = nz * j + tz * jt;
      a.vx -= px / a.mass; a.vz -= pz / a.mass; b.vx += px / b.mass; b.vz += pz / b.mass;
      a.w -= (ra[1] * px - ra[0] * pz) / (a.mass * k2); b.w += (rb[1] * px - rb[0] * pz) / (b.mass * k2);
      a.w = Math.max(-5, Math.min(5, a.w)); b.w = Math.max(-5, Math.min(5, b.w));
    }
    return best;
  }
}
