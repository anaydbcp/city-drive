// The city's dispatcher: accidents, fires, chases, breakdowns and the daily rounds.
// Works on top of the traffic simulation and does no rendering, so it can be tested in node.
import { KERB, conflicts, pointOn, vehicle } from './traffic.js';

const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const STAY = { bins: 7.5, taxi: 6, parcel: 9, ice: 26 };

// How hard the police try, for each of the five tiers of debt (see tier())
const TIRED = [27, 27, 29, 34, 36];        // metres a second a police car is down to at the end of a long chase
const FAST = [46, 47, 48, 50, 51];         // and what it can do at the start
const HOLD = [10, 14, 24, 45, 60], FADE = [18, 20, 28, 40, 45];   // seconds before they start to tire, and how long that takes
const TEAM = [1, 2, 4, 5, 6], FIRST = [5, 5, 3.5, 2.5, 2], EVERY = [7, 7, 6, 4.5, 4.5];   // how many of them, and how soon the next one comes
const TOUGH = 14;   // how much ramming one takes: a single hard hit, or a few lesser ones
export class Services {
  /** zone(link) -> 'D' | 'S' | 'H' | 'W' beside a lane; sites: buildings that may catch fire [{x0,z0,x1,z1,y0,y1}] */
  constructor(traffic, { random = Math.random, zone = () => 'H', sites = [], visible = () => false, sight = () => true, wild = true } = {}) {
    Object.assign(this, { tr: traffic, random, zone, sites, visible, sight, wild, debt: 0, incidents: [], events: [], t: 0, next: 9, tick: 0, hunt: null, tows: [], homing: [], beaten: [], log: {} });
    this.kind = {}; traffic.models.forEach((m, i) => { if (m.role) this.kind[m.role] ??= i; });
  }
  count(k) { this.log[k] = (this.log[k] || 0) + 1; }
  pick(a) { return a[Math.floor(this.random() * a.length)]; }

  // ---- units
  free(c) { return c.state === 'drive' && !c.job && !c.dest && !c.siren && !c.flee && !c.parked && !(c.stall > 0); }
  /** Put a vehicle on the road out of sight, upstream of where it is needed. */
  upstream(type, to, from = 100, until = 280) {
    const p = this.player; for (let b = from; b <= until; b += 14) { const q = this.tr.along(to.link, to.s, b); if (q.link.junction || !this.tr.spawnable.includes(q.link)) continue; const c = this.tr.spawn(p, p ? 45 : 0, 1e9, this.visible, { type, link: q.link, s: Math.max(3, Math.min(q.link.len - 3, q.s)), tries: 1 }); if (c) return c; }
    return this.tr.spawn(p, 80, 240, this.visible, { type, tries: 40 });
  }
  call(role, inc, back, side = 0) {
    const tr = this.tr, dest = { ...tr.along(inc.lane.link, inc.lane.s, back) }; if (side && tr.kerb(dest.link)) dest.side = side; if (dest.link.j && back >= 0) { dest.link = inc.lane.link; dest.s = Math.max(2, Math.min(dest.link.len - 2, inc.lane.s - back)); }
    let car = null, bd = 230; if (role !== 'truck-flat') for (const c of tr.cars) if (c.role === role && this.free(c) && near(c, inc) < 170 && near(c, inc) > 25) { const way = tr.findPath(c.route.at(-1) || c.link, dest.link); if (!way) continue; const d = way.reduce((a, l) => a + l.len, 0); if (d < bd) { bd = d; car = c; } }   // the nearest by road
    car ||= this.upstream(this.kind[role], dest); if (!car) return null;
    const u = { car, role, dest, there: false, wait: 0, inc }; Object.assign(car, { job: inc, siren: true, beacon: true, keep: true, pace: role === 'truck-flat' ? 1.25 : 1.6, ice: false }); inc.units.push(u); if (!tr.send(car, { ...dest })) u.wait = 1.5; this.count(role); return u;
  }
  /** A tow truck comes in from the next junction beyond the wreck, so it never has to squeeze past the queue, and backs up to it. */
  tow(inc, w) {
    const tr = this.tr, chain = [inc.lane.link]; let len = 0, crossed = false; for (let i = 0; i < 14 && len < 170; i++) { const l = chain.at(-1), n = l.next.find(q => q.turn === 'S') || l.next[0]; if (l.j) crossed = true; if (!n || n.dead) break; chain.push(n); len += n.len; if (crossed && !n.j) break; }
    const last = chain.at(-1), avoid = new Set(chain.slice(0, -1)); let best = null; if (crossed && !last.j && last !== chain[0]) {
      const dest = { link: last, s: Math.min(5, last.len / 2) }, p = this.player; for (let i = 0; i < 420 && !(best && i > 80); i++) { const l = this.pick(tr.spawnable), a = l.pts[0], d = Math.hypot(a[0] - w.x, a[1] - w.z); if (d < 50 || d > 190 || avoid.has(l) || p && Math.hypot(a[0] - p.x, a[1] - p.z) < 45) continue; const way = tr.findPath(l, last, 32, avoid); if (!way) continue; const c = way.reduce((s, q) => s + q.len, 0); if (!best || c < best[0]) best = [c, l, way]; }
      if (best) { const c = tr.spawn(p, p ? 45 : 0, 1e9, this.visible, { type: this.kind['truck-flat'], link: best[1], s: best[1].len / 2, tries: 1 }); if (c) { Object.assign(c, { job: inc, siren: true, beacon: true, keep: true, pace: 1.25, route: [], path: best[2], dest: { ...dest } }); const u = { car: c, role: 'truck-flat', dest, there: false, wait: 0, inc, load: w, chain: chain.slice() }; inc.units.push(u); this.count('truck-flat'); return u; } }
    }
    return null;   // no way round: the driver gets it going again
  }
  /** Reversing down to the wreck; true once it is close enough to hitch up. */
  backUp(u, dt) {
    const c = u.car, tr = this.tr, w = u.load, at = u.chain.indexOf(c.link); if (at < 0) return true; let d = c.s - u.inc.lane.s; for (let i = 0; i < at; i++) d += u.chain[i].len; d -= c.half + w.half + .7; if (d < .1) { c.reversing = false; if (u.j) { tr.release(c, u.j); u.j = null; } return true; }
    const j = u.chain.slice(0, at + 1).map(l => l.j).find(Boolean); c.reversing = true;
    if (j && !u.j) { const mine = u.chain.filter(l => l.j === j); for (const [o, ls] of j.held) if (o !== c && !(o.v < .3 && o.link?.j !== j) && ls.some(b => mine.some(a => conflicts(a, b)))) { u.v = 0; return false; } j.held.set(c, mine); c.holds.add(j); u.j = j; } if (u.j && !j && c.s < c.link.len - c.half - 1) { tr.release(c, u.j); u.j = null; }
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw), shut = tr.cars.some(o => { if (o === c || o === w || Math.abs(o.y - c.y) > 3) return false; const dx = o.x - c.x, dz = o.z - c.z, f = dx * s + dz * k; return f < 0 && f > -(c.half + o.half + 2.5) && Math.abs(dx * k - dz * s) < 2.2; });
    u.v = shut ? 0 : Math.min(5.5, (u.v || 0) + 2 * dt, Math.sqrt(2 * 1.6 * d) + .2); c.s -= u.v * dt; if (c.s < 0 && at > 0) { tr.unlink(c); c.route.unshift(c.link); c.link = u.chain[at - 1]; c.s += c.link.len; c.link.cars.push(c); } else if (c.s < 0) c.s = 0; c.sideT = 0; c.sf *= Math.exp(-dt); c.sb = c.sf; tr.pose(c, dt); c.vx = -Math.sin(c.yaw) * u.v; c.vz = -Math.cos(c.yaw) * u.v; return false;
  }
  stand(car) { Object.assign(car, { reversing: false, siren: false, beacon: false, hazard: false, parked: false, dest: null, path: null, job: null, keep: false, vcap: undefined, hunting: false, post: null, tactic: null, way: null, chasing: null, spray: null, pace: undefined, cool: 20 + this.random() * 20 }); }

  // ---- incidents
  /** Somebody has been hit hard enough to need help. */
  accident(car, power, other = null) {
    const inc = this.incidents.find(i => i.kind === 'crash' && !i.closing && near(i, car) < 26 && Math.abs(i.y - car.y) < 5);
    if (inc) { if (!inc.wrecks.includes(car) && inc.wrecks.length < 4) { inc.wrecks.push(car); car.wreck = true; car.job = inc; } inc.power = Math.max(inc.power, power); inc.moved = true; if (power > 19 && !inc.wrecks.some(w => w.burn)) car.burn = 1; return inc; }
    if (this.incidents.filter(i => i.kind === 'crash').length >= 3 || car.job && car.job.kind) return null;
    const n = { kind: 'crash', t: 0, x: car.x, y: car.y, z: car.z, wrecks: [car], units: [], power, called: false }; car.wreck = true; car.job = n; if (power > 19 || power > 13 && this.random() < .35) car.burn = 1; if (other) { other.wreck = true; other.job = n; n.wrecks.push(other); }
    this.incidents.push(n); this.count('crash'); return n;
  }
  blaze(site) {
    const cx = (site.x0 + site.x1) / 2, cz = (site.z0 + site.z1) / 2, lane = this.tr.laneAt(cx, site.y0, cz, 30, null, l => this.tr.kerb(l)); if (!lane) return null; const q = {}; const pts = lane.link.pts; q.x = pts[0][0]; q.z = pts[0][1];
    const n = { kind: 'fire', t: 0, x: cx, y: site.y0, z: cz, top: site.y1, site, lane, burn: .35, wrecks: [], units: [], called: false }; this.incidents.push(n); this.count('fire'); return n;
  }
  breakdown() {
    const p = this.player, tr = this.tr; if (!p) return null;
    for (const c of tr.cars) {
      if (!this.free(c) || !['car', 'taxi'].includes(c.role) || near(c, p) > 170 || near(c, p) < 30) continue; const l = c.route.find((l, i) => i > 0 && tr.bay(l) && l.len > 12); if (!l) continue;
      const n = { kind: 'breakdown', t: 0, x: c.x, y: c.y, z: c.z, wrecks: [c], units: [], called: false }; c.job = n; c.dest = { link: l, s: l.len / 2, side: KERB }; c.steam = true; this.incidents.push(n); this.count('breakdown'); return n;
    }
    return null;
  }
  bump() {   // two drivers not paying attention
    const p = this.player, tr = this.tr; if (!p) return null;
    for (const a of tr.cars) for (const b of a.link?.cars || []) if (a !== b && b.s > a.s && b.s - a.s < 16 && this.free(a) && this.free(b) && !a.link.j && near(a, p) < 160 && near(a, p) > 28 && a.role !== 'police') {
      const s = Math.sin(a.yaw), c = Math.cos(a.yaw); tr.crash(b, 9); b.vx = s * 7; b.vz = c * 7; b.w = 1.5 - 3 * this.random(); tr.crash(a, 9); a.vx = s * 11; a.vz = c * 11; a.w = .8; this.events.push({ type: 'bump', x: (a.x + b.x) / 2, y: a.y + .7, z: (a.z + b.z) / 2, vx: a.vx, vz: a.vz }); this.count('bump'); return this.accident(b, 9.5, a);
    }
    return null;
  }

  /** A siren passing through on its way to somewhere else in the city. */
  dash(role) {
    const p = this.player, tr = this.tr; if (!p) return null; const v = Math.hypot(p.vx, p.vz) || 1, dir = v > 3 ? Math.atan2(p.vx, p.vz) : p.yaw, mid = tr.laneAt(p.x + Math.sin(dir) * 45, p.y, p.z + Math.cos(dir) * 45, 45); if (!mid) return null;
    const c = this.upstream(this.kind[role], mid, 90, 220); if (!c) return null; const end = this.far(mid.link); if (!end || !this.tour(c, mid.link, end)) { tr.remove(c); return null; }
    Object.assign(c, { siren: true, beacon: true, keep: true, pace: 1.6 }); c.job = { kind: 'dash', t: 0, car: c }; this.dashes = [...(this.dashes || []).filter(d => tr.cars.includes(d)), c]; this.count('dash ' + role); return c;
  }
  far(link) { const a = link.pts[0]; for (let i = 0; i < 40; i++) { const l = this.pick(this.tr.spawnable), d = Math.hypot(l.pts[0][0] - a[0], l.pts[0][1] - a[1]); if (d > 200 && d < 430 && this.tr.bay(l) && l.piece.layer < 3) return l; } return null; }
  tour(c, via, end) { const tr = this.tr, dest = { link: end, s: end.len / 2, side: KERB }; if (!tr.send(c, { link: via, s: via.len / 2 })) return false; const b = tr.findPath(via, end); if (!b) return false; c.path = [...(c.path || []), ...b]; c.dest = dest; return true; }

  chase() {
    const p = this.player, tr = this.tr; if (!p || this.incidents.some(i => i.kind === 'chase')) return null; const mid = tr.laneAt(p.x + Math.sin(p.yaw) * 40, p.y, p.z + Math.cos(p.yaw) * 40, 45); if (!mid) return null;
    const c = this.upstream(this.kind.runner ?? this.kind.car, mid, 110, 240); if (!c) return null; const end = this.far(mid.link); if (!end || !this.tour(c, mid.link, end)) { tr.remove(c); return null; }
    const n = { kind: 'chase', t: 0, x: c.x, y: c.y, z: c.z, runner: c, wrecks: [], units: [], called: true }; Object.assign(c, { flee: true, keep: true, pace: 1.75, job: n, v: Math.max(c.v, 10) });
    for (const b of [17, 32]) { const q = tr.along(c.link, c.s, b); if (q.link.junction) continue; const u = tr.spawn(null, 0, 1e9, null, { type: this.kind.police, link: q.link, s: q.s, tries: 1 }); if (!u) continue; Object.assign(u, { siren: true, beacon: true, keep: true, pace: 1.9, job: n, chasing: c, v: c.v }); n.units.push({ car: u, role: 'police', there: false, wait: 0, inc: n }); }
    if (!n.units.length) { tr.remove(c); return null; } this.incidents.push(n); this.count('chase'); return n;
  }
  pursue(car, target, dist) {   // keep on somebody's tail
    const tr = this.tr; if (car.state !== 'drive') return; car.parked = false; const goals = target.route ? [target.route.at(-1) || target.link] : [target.lane?.link, target.beside?.link].filter(Boolean); if (!goals.length) return;
    const on = l => l === car.link || car.route.includes(l) || !!car.path && car.path.at(-1) === l, len = a => { let b = 1e4; for (const g of goals) { const w = a === g ? [] : tr.findPath(a, g, 60); if (w) b = Math.min(b, w.reduce((n, l) => n + l.len, 0)); } return b; };
    if (!goals.some(on)) { let best = goals[0], bd = 1e9; if (goals.length > 1) for (const g of goals) { const w = tr.findPath(car.route.at(-1) || car.link, g), n = w ? w.reduce((q, l) => q + l.len, 0) : 1e8; if (n < bd) { bd = n; best = g; } } const ok = tr.send(car, { link: best, s: best.len / 2 }); if (!ok) car.path = null; }
    const v = Math.hypot(target.vx, target.vz), d = near(car, target); car.vcap = d < 60 ? v + (d - dist) * .55 : 60; car.dest = null;
    // The quick way is behind: slow down and turn round
    if ((car.think ?? 0) <= this.t || car.turn) {
      if ((car.think ?? 0) <= this.t) {
        car.think = this.t + .7 + this.random() * .5; car.turn = false; const f = (target.x - car.x) * Math.sin(car.yaw) + (target.z - car.z) * Math.cos(car.yaw);
        if (!car.link.j && d > 9 && (f < 0 || (car.path?.length || 0) * 9 > d * 2 + 40)) { const at = tr.opposite(car); if (at) car.turn = len(at.link) + 50 < (goals.includes(car.link) && f < 0 ? 400 : len(car.route[0] || car.link)); }
      }
      if (car.turn) { car.vcap = Math.min(car.vcap, 6.5); if (car.v < 8 && tr.uturn(car)) { car.turn = false; car.think = this.t + 3; } }
    }
  }

  // ---- the player and the police. `debt` is how far below zero their money is
  /** Can this officer see the player: ahead of them, close enough and with nothing in between? */
  sees(c, p) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d > 62 || Math.abs(p.y - c.y) > 4) return false;
    return d < 4 || (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / d > .5 && this.sight(c, p);
  }
  officer(c) { return c.role === 'police' && this.free(c); }
  /** Something was broken. Serious things are always acted on when an officer sees them; small ones only with a record. */
  offence(amount, victim = null) {
    const p = this.player; if (!p || this.hunt || this.calm > 0 || !this.debt) return; const cop = victim?.role === 'police'; if (!cop && amount < 150 && this.debt < 3000) return;
    let best = null, bd = 1e9; for (const c of this.tr.cars) if (this.officer(c) && c !== victim) { const d = near(c, p); if (d < bd && (cop ? d < 160 : this.sees(c, p))) { bd = d; best = c; } }
    if (cop && !best) { const lane = this.tr.laneAt(p.x, p.y, p.z, 40, p.yaw); best = lane && this.upstream(this.kind.police, lane, 70, 200); }   // hitting a police car brings its colleagues
    if (best) this.give(best);
  }
  give(c) { this.hunt = { cars: [c], t: 0, lost: 0, caught: 0, grip: 0, trail: [], lane: this.tr.laneAt(this.player.x, this.player.y, this.player.z, 40, this.player.yaw) || { link: c.link, s: c.s } }; this.enlist(c); this.count('hunt'); }
  /** With enough debt, just being in front of a police car is enough. Each officer decides once per encounter. */
  patrol(dt) {
    this.calm = Math.max(0, (this.calm || 0) - dt); const i = this.kind.police; if (i !== undefined) { const w = this.beat ??= this.tr.weights[i], n = w * (1 + Math.min(2.5, this.debt / 20000)); this.tr.total += n - this.tr.weights[i]; this.tr.weights[i] = n; }
    if (this.tier() > 2 && !this.calm) { if ((this.quiet = (this.quiet || 0) + dt) > 5) { this.quiet = 0; const p = this.player, at = this.tr.laneAt(p.x, p.y, p.z, 40, p.yaw), c = at && this.upstream(this.kind.police, at, 80, 220); if (c) { this.give(c); return; } } } else this.quiet = 0;   // with this much owed the whole city is looking
    if ((this.look = (this.look || 0) - dt) > 0) return; this.look = .25; const p = this.player, chance = Math.max(0, Math.min(1, (this.debt - 6000) / 34000));
    for (const c of this.tr.cars) if (this.officer(c)) { if (this.sees(c, p)) { if (!(c.seen > this.t) && !this.calm && this.random() < chance) { this.give(c); return; } c.seen = this.t + 7; } }
  }
  /** The pursuit is over: everybody back to work. */
  release() { this.hunt?.cars.forEach(c => { this.stand(c); if (c.state === 'hound') { c.aim = null; c.off = 0; c.homing = true; this.homing.push(c); } }); this.hunt = null; this.calm = 9; }
  /** One car leaves the pursuit and goes back to work. */
  dismiss(c) { const h = this.hunt; h.cars = h.cars.filter(q => q !== c); this.stand(c); if (c.state === 'hound') { c.aim = null; c.off = 0; c.homing = true; this.homing.push(c); } }
  /** Off duty but still on the grass somewhere: drive back to the nearest lane and join the traffic. */
  goHome(dt) {
    const tr = this.tr; this.homing = this.homing.filter(c => {
      c.homing = false; if (c.wreck || c.job) { if (c.state === 'hound') Object.assign(c, { state: 'crash', still: 0, age: 0, vy: 0, aim: null }); return false; }
      if (!tr.cars.includes(c) || c.hunting) return false; c.off += dt; if (c.state !== 'hound' && c.state !== 'crash') return c.off < 45;   // keep an eye on it for a while
      if (c.state === 'crash') { if (c.off > 45) return false; if (c.still > .5) Object.assign(c, { state: 'hound', stun: 0, jam: 0, reverse: 0 }); return true; } if (c.off > 45) { Object.assign(c, { state: 'crash', still: 2, age: 0, vy: 0, aim: null }); return false; }
      if ((c.scan = (c.scan || 0) - dt) > 0) return c.homing = true; c.scan = .2; const at = tr.laneAt(c.x, c.y, c.z, 45, c.yaw); if (!at) { c.aim = null; return true; } if (at.d < 2.6 && (this.slipIn(c, at) || c.v < 4.5 && tr.rejoin(c))) return true; c.homing = true;
      let aim = null; for (const d of [5, 14, 23, 32, 41, 50, 59]) {   // the first stretch of lane with room for one more
        const to = tr.along(at.link, at.s, -d), q = pointOn(to.link, to.s), e = Math.hypot(q.x - c.x, q.z - c.z); if (Math.abs(q.y - c.y) > 6 || tr.open(c.x, c.z, c.y, q.x, q.z) < e - 1.5) break;
        aim = { x: q.x, z: q.z, v: e < 7 ? 4 : 11 }; if (!tr.cars.some(o => o !== c && Math.abs(o.y - q.y) < 4 && Math.hypot(o.x - q.x, o.z - q.z) < 11)) break;
      }
      c.aim = aim || { ...pointOn(at.link, at.s), v: 5 }; return true;
    });
  }
  /** Already rolling along a lane: carry on as ordinary traffic, easing over to the middle of it. */
  slipIn(c, at) {
    const l = at.link, q = pointOn(l, at.s), n = Math.hypot(q.dx, q.dz) || 1, u = q.dx / n, w = q.dz / n, x = c.x - q.x, z = c.z - q.z, s = at.s + x * u + z * w, off = z * u - x * w; if (c.v < 2 || Math.sin(c.yaw) * u + Math.cos(c.yaw) * w < .95 || s < 1 || s > l.len - 1 || l.cars.some(o => Math.abs(o.s - s) < 9)) return false;
    Object.assign(c, { state: 'drive', link: l, s, sf: off, sb: off, sideT: 0, route: [], path: null, dest: null, stopped: false, idle: 0, aim: null }); l.cars.push(c); return true;
  }
  chasePlayer(dt) {
    const p = this.player, h = this.hunt; for (const c of this.beaten) c.burn = Math.max(0, c.burn - dt / 11); if (this.homing.length) this.goHome(dt); if (!p) return; if (!h) { this.patrol(dt); return; }
    if (!this.debt && !h.caught) { this.release(); this.count('paid off'); return; }   // back in the safe zone: they let it go
    h.t += dt; h.tick = (h.tick || 0) - dt; h.cars = h.cars.filter(c => this.tr.cars.includes(c)); if (!h.cars.length) { this.release(); return; }
    if (h.caught) { for (const c of h.cars) if (c.aim) c.aim.v = Math.max(0, Math.min(c.aim.v, (near(c, p) - 8) * 2)); h.caught += dt; if (h.caught > 8) this.release(); return; }
    const d = Math.min(...h.cars.map(c => near(c, p))), close = Math.min(1e9, ...h.cars.filter(c => Math.abs(c.y - p.y) < 4).map(c => near(c, p))), v = Math.hypot(p.vx, p.vz);
    if (h.tick <= 0) { h.tick = .4; h.lane = this.tr.laneAt(p.x, p.y, p.z, 40, v > 2 ? Math.atan2(p.vx, p.vz) : p.yaw) || h.lane; h.beside = this.tr.laneAt(p.x, p.y, p.z, 14, (v > 2 ? Math.atan2(p.vx, p.vz) : p.yaw) + Math.PI); }
    const tier = h.tier = this.tier(), team = h.cars.filter(c => !c.post), want = Math.max(1, TEAM[tier] - Math.round(this.tr.guests.filter(g => g.hunting && !g.post && near(g, p) < 140).length * .6));   // officers after somebody else close by count as well
    if ((h.eyes = (h.eyes || 0) - dt) <= 0) { h.eyes = .4; const seen = !(this.smoke > 0) && (v < 5 || h.cars.some(c => Math.abs(c.y - p.y) < 9 && near(c, p) < (c.post ? 40 : 85) && (near(c, p) < 35 || this.sight(c, p)))); h.unseen = seen ? 0 : (h.unseen || 0) + (this.smoke > 0 ? 1.8 : h.near ? .4 : 0); }   // break away and stay out of everybody's sight and they lose track
    if (d < 110 || h.near) h.ran = (h.ran || 0) + dt; const fit = h.fit = v < 8 ? Math.max(.5, this.fresh()) : this.fresh();   // a car that has stopped is caught however long it took
    if (team.length < want && fit > .15 && !(h.unseen > 5) && h.t > (h.more ?? FIRST[tier])) {   // the bigger the bill, the more of them
      h.more = h.t + EVERY[tier]; let c = tier > 2 && v > 14 && team.length % 2 ? this.muster('lead') : null, bd = 150; if (!c) for (const q of this.tr.cars) if (this.officer(q)) { const n = near(q, p) + Math.abs(q.y - p.y) * 7; if (n < bd) { bd = n; c = q; } }
      c ||= this.muster(tier > 1 ? ['ahead', 'left', 'right', 'behind'][team.length % 4] : team.length % 2 ? 'ahead' : 'behind'); if (c) { h.cars.push(c); this.enlist(c); }
    }
    h.stale = v < 5 && close > 36 ? (h.stale || 0) + dt : v < 35 && close > 85 ? (h.stale || 0) + dt * 2 : 0; if (h.stale > 7 && fit > .15) {   // held up somewhere or left behind: somebody nearer takes over
      h.stale = 0; const c = this.muster(v > 5 ? 'ahead' : 'any'); if (c) { const far = h.cars.filter(q => near(q, p) > 50 && !this.visible(q)); if (far.length) this.dismiss(far[0]); h.cars.push(c); this.enlist(c); }
    }
    if (tier > 1 && v > 14 && fit > .15 && !(h.unseen > 6) && h.t > (h.swap || 0)) {   // a relay: whoever has been left behind drops out, and a fresh car waits further up the road
      const slow = team.find(c => near(c, p) > 80 && !this.visible(c) && h.t - (c.since || 0) > 6); if (slow) { h.swap = h.t + (tier > 3 ? 1.5 : 3); const c = this.muster('lead') || this.muster('ahead'); if (c) { this.dismiss(slow); h.cars.push(c); this.enlist(c); this.count('relay'); } }
    }
    if ((h.brief = (h.brief || 0) - dt) <= 0) { h.brief = .5; h.route = v > 6 ? this.predict(h.lane, 280) : []; this.assign(p, v); } if (fit > .3 || h.block) this.barricade(dt, p, v);
    const last = h.trail.at(-1); if (!p.airborne && (!last || Math.hypot(last.x - p.x, last.z - p.z) > 3)) { h.trail.push({ x: p.x, y: p.y, z: p.z }); if (h.trail.length > 110) h.trail.shift(); }
    if (v > 6) h.field = null; else if (!h.field || Math.hypot(h.field.x - p.x, h.field.z - p.z) > 3) h.field = this.flood(p);
    const target = { x: p.x, z: p.z, vx: p.vx, vz: p.vz, lane: h.lane, beside: h.beside }; h.cars.forEach((c, i) => { c.pace = 1.5 + fit; if (c.post) return; if (!this.stalk(c, i, dt)) this.pursue(c, target, 4); });
    h.grip = Math.max(0, h.grip - dt * (tier > 2 ? .05 : .07));
    if (d < 110) h.near = true; h.lost = d > 85 + 50 * fit && v > 5 && (h.near || h.t > 25) ? h.lost + dt : 0; if (h.lost > 3 + 5 * fit || h.unseen > [16, 13, 12, 13, 16][tier] * (.4 + .6 * fit) || h.t > [150, 150, 180, 260, 400][tier] && d > 45) { this.release(); this.calm = [9, 9, 7, 5, 3][tier]; this.count('escaped'); this.events.push({ type: 'escaped' }); }
  }
  /** Close in: straight at the player when there is a way, otherwise along the trail they left. False while there is no way yet and the lanes have to do. */
  stalk(c, i, dt) {
    const p = this.player, h = this.hunt, tr = this.tr, free = c.state === 'hound'; if (!free && c.state !== 'drive') return true;
    if ((c.scan = (c.scan || 0) - dt) > 0) return free; c.scan = .12; const d = near(c, p), v = Math.hypot(p.vx, p.vz), fit = h.fit ?? 1, top = TIRED[h.tier || 0] + (FAST[h.tier || 0] - TIRED[h.tier || 0]) * fit, way = (x, z) => tr.open(c.x, c.z, c.y, x, z) > Math.hypot(x - c.x, z - c.z) - 1.5; let aim = null;
    if (c.lead > h.t && !free) {   // waiting ahead: rolls along in the player's lane until they come up behind it, then gets in the way
      const f = ((c.x - p.x) * p.vx + (c.z - p.z) * p.vz) / (d * v || 1); if (d > 42 && d < 260 && f > .2) { c.vcap = Math.max(9, v * .55); c.dest = null; return true; } c.lead = 0;
    }
    if (d < 85 && Math.abs(p.y - c.y) < 9) {
      if (Math.abs(p.y - c.y) < 5 && way(p.x, p.z)) {   // the first goes for the bumper, the others for where the player is about to be
        aim = v > 8 && d < 60 && c.tactic && c.tactic !== 'ram' && c.tactic !== 'cut' ? this.position(c, p, v, top) : null; if (!aim) { const lead = Math.min(1.3, d / Math.max(18, c.v)) * (i % 3 === 1 ? 1.5 : .8), x = p.x + p.vx * lead, z = p.z + p.vz * lead; aim = d > 7 && way(x, z) ? { x, z } : { x: p.x, z: p.z }; const meet = Math.max(0, (p.vx * (c.x - p.x) + p.vz * (c.z - p.z)) / d); aim.v = Math.max(14, Math.min(top, v + 2 + 7 * fit + d * (.15 + .65 * fit), 32 - meet)); } }
      else for (let k = h.trail.length - 1, n = 0; k >= 0 && n < 14; k -= 1 + (n >> 1), n++) { const q = h.trail[k]; if (Math.hypot(q.x - c.x, q.z - c.z) < 60 && Math.abs(q.y - c.y) < 8 && way(q.x, q.z)) { if (Math.hypot(q.x - c.x, q.z - c.z) > 4 || k === h.trail.length - 1) aim = { x: q.x, z: q.z, v: Math.min(top, Math.max(17, v + 3 + 9 * fit)) }; break; } }
    }
    if (aim) { c.aim = aim; c.blind = 0; if (!free) tr.unleash(c); return true; }
    aim = this.creep(c) || this.guide(c, top); if (aim) { c.aim = aim; c.blind = 0; if (!free) tr.unleash(c); return true; }
    if (!free) return false; c.blind = (c.blind || 0) + .12; if (c.blind > 2.2) { c.blind = 0; c.aim = null; Object.assign(c, { state: 'crash', still: 2, age: 0, vy: 0 }); } return true;   // lost the scent: back to the road
  }
  /** How fresh the pursuit is: 1 at first, 0 once it has gone on for too long. The deeper the debt, the longer they last. */
  fresh() { const h = this.hunt, t = h.tier || 0; return Math.max(0, Math.min(1, 1 - ((h.ran || 0) - HOLD[t]) / FADE[t])); }
  // ---- tactics: more of them, and better ones, as the bill rises
  /** 0: one car that rams. 1: they overtake and nudge. 2: they take roles and box the player in. 3: roadblocks, relays and cars waiting ahead. 4: the whole force, and they know where the parcel is going. */
  tier() { return (this.debt > 12000) + (this.debt > 40000) + (this.debt > 100000) + (this.debt > 200000); }
  /** Out of the player's sight: not in the picture, or behind buildings. */
  hidden(q) {
    if (!this.visible(q)) return true; const p = this.player, s = Math.sin(p.yaw), c = Math.cos(p.yaw), d = near(p, q) || 1, u = (q.z - p.z) / d, w = -(q.x - p.x) / d;
    return [0, 9].every(b => [-3, 0, 3].every(o => !this.sight({ x: p.x - s * b, y: p.y + 4, z: p.z - c * b }, { x: q.x + u * o, y: q.y + 4, z: q.z + w * o })));
  }
  /** Where the player is heading: spots along the road, every 10 m. Straight on, or, once the police care enough to find out, the way to where their parcel is going. */
  predict(from, reach) {
    const out = [], to = this.tier() > 2 && this.goal?.field, next = l => { if (to) { let best = null, bd = 1e8; for (const n of l.next) { const q = to.get(n) ?? 1e9; if (q < bd) { bd = q; best = n; } } if (best) return best; } return l.next.find(n => n.turn === 'S') || l.next[0]; }; let l = from.link, s = from.s, d = 0; while (d <= reach) { out.push({ link: l, s, d }); s += 10; d += 10; while (s > l.len) { s -= l.len; l = next(l); } } return out;
  }
  /** A new police car on roads that lead to the player quickly, on the side asked for, where nobody sees it arrive. */
  muster(side) {
    if (side === 'lead') {
      const h = this.hunt, r = h.route || [], q = {}; for (const e of r) { if (e.d < 80 || e.d > 230 || e.link.junction || e.link.len < 8 || h.cars.some(c => c.lead > h.t && near(c, pointOn(e.link, e.s, q)) < 30)) continue; pointOn(e.link, e.s, q); if (!this.hidden(q)) continue;
        const c = this.tr.spawn(null, 0, 1e9, null, { type: this.kind.police, link: e.link, s: Math.max(3, Math.min(e.link.len - 3, e.s)), tries: 1 }); if (c) { const way = []; for (const o of r) if (o.d > e.d && o.link !== e.link && way.at(-1) !== o.link) way.push(o.link); c.path = way; c.lead = h.t + 14; c.v = 12; this.count('waiting ahead'); return c; } }
      return null;
    }
    const p = this.player, h = this.hunt, tr = this.tr, v = Math.hypot(p.vx, p.vz), a = v > 3 ? Math.atan2(p.vx, p.vz) : p.yaw, s = Math.sin(a), k = Math.cos(a), far = new Map(), q = {}, goals = [...(h.field?.doors || []), h.lane, h.beside, ...(side !== 'behind' && h.route || []).filter((r, i) => i === 7 || i === 13)].filter(Boolean), line = goals.map(g => [g.link, g.s - g.link.len]); line.forEach(([l, d]) => far.set(l, d));
    for (let i = 0; i < line.length && i < 400; i++) { const [l, d] = line[i], n = d + l.len; if (n > 330 || far.get(l) < d) continue; for (const b of l.prev) if (!(far.get(b) <= n)) { far.set(b, n); line.push([b, n]); } }
    const list = []; for (const [l, d] of far) { if (d < 25 || l.len < 8 || l.junction || !tr.spawnable.includes(l)) continue; pointOn(l, l.len / 2, q); const x = q.x - p.x, z = q.z - p.z, e = Math.hypot(x, z); if (e < 55 || e > 260) continue;
      const f = (x * s + z * k) / e, m = (x * k - z * s) / e; list.push([({ ahead: f, behind: -f, left: m, right: -m }[side] ?? 0) * 200 - d - e * .3 + this.random() * 40, l]); }
    list.sort((a, b) => b[0] - a[0]); for (const [, l] of list.slice(0, 14)) { pointOn(l, l.len / 2, q); if (!this.hidden({ x: q.x, y: q.y, z: q.z })) continue; const c = tr.spawn(null, 0, 1e9, null, { type: this.kind.police, link: l, s: l.len / 2, tries: 1 }); if (c) return c; }
    return this.upstream(this.kind.police, h.lane, 60, 200);
  }
  /** Who does what. Orders stand for a moment, so that nobody dithers. */
  assign(p, v) {
    const h = this.hunt, team = h.cars.filter(c => !c.post); if (!h.tier || v < 8) { for (const c of team) c.tactic = 'ram'; return; } if (h.orders > h.t && team.every(c => c.tactic)) return; h.orders = h.t + 1.2;
    const s = p.vx / v, k = p.vz / v, at = team.map(c => { const x = c.x - p.x, z = c.z - p.z; return { c, d: Math.hypot(x, z), f: x * s + z * k, l: x * k - z * s, same: Math.sin(c.yaw) * s + Math.cos(c.yaw) * k > .3 }; }).sort((a, b) => a.d - b.d), close = at.filter(o => o.d < 70 && Math.abs(o.c.y - p.y) < 4), free = new Set(close), give = (o, t) => { if (o) { o.c.tactic = t; free.delete(o); } }, next = test => [...free].find(test);
    for (const o of at) if (!free.has(o)) o.c.tactic = o === at[0] || h.tier < 2 ? 'ram' : 'cut';
    if (h.tier === 1) { give(next(o => o.f < 6), 'ram'); give(next(() => true), 'pit'); }
    else { if (close.length > 1 || h.tier > 2) give(next(o => o.f > 2 && o.same) || (close.length > 2 ? next(o => o.same) : null), 'front'); give(next(o => o.f < 0), 'ram'); give(next(o => o.l > 0), 'left'); give(next(() => true), [...close].some(o => o.c.tactic === 'left') ? 'right' : 'left'); }
    for (const o of free) o.c.tactic = 'ram';
  }
  /** Steering for a car with a role, once it is near: get into position beside, behind or in front, then close the door. */
  position(c, p, v, top) {
    const s = p.vx / v, k = p.vz / v, x = c.x - p.x, z = c.z - p.z, f = x * s + z * k, l = x * k - z * s, tr = this.tr, side = l > 0 ? 1 : -1, spot = (a, b) => ({ x: p.x + s * a + k * b, z: p.z + k * a - s * b }), room = b => { const q = spot(3, b); return tr.open(p.x, p.z, p.y, q.x, q.z, 1) > Math.abs(b) - .6; }, same = Math.sin(c.yaw) * s + Math.cos(c.yaw) * k > .3;
    if (!same) return null; const pace = to => Math.max(8, Math.min(top, v + Math.max(-7, Math.min(13, (to - f) * 1.3)))), lane = [side * 3.7, -side * 3.7].find(room);
    if (c.tactic === 'front') {
      if (f > 5.5) { const q = spot(f + 12, l * .25); return { ...q, v: f > 16 ? v * .8 : v * .5 }; }   // in front: brake
      if (!lane) return null; return { ...spot(Math.max(f + 9, 9), lane), v: top };
    }
    const ram = c.tactic === 'pit' ? -1.9 : .4, want = c.tactic === 'left' ? 3.7 : c.tactic === 'right' ? -3.7 : lane; if (!want || !room(want)) return null;
    if (Math.abs(f - ram) < 2.6 && Math.sign(l) === Math.sign(want) && Math.abs(l) < 6 && !(c.struck + .6 > this.t)) { const lead = .35; return { x: p.x + (p.vx * lead) + s * (ram + 3), z: p.z + (p.vz * lead) + k * (ram + 3), v: v + 3 }; }   // alongside: turn in
    if (f < -14) return null; return { ...spot(Math.max(ram, f) + 8, want), v: pace(ram) };
  }
  /** Roadblocks on the way the player seems to be taking: cars across the road with one gap, side roads held, set up where the player cannot see it yet. */
  barricade(dt, p, v) {
    const h = this.hunt, tr = this.tr, b = h.block;
    if (b) {
      b.t += dt; b.cars = b.cars.filter(c => tr.cars.includes(c) && c.post); const d = Math.hypot(b.x - p.x, b.z - p.z); b.min = Math.min(b.min, d); const end = !b.cars.length ? 'smashed' : d > b.min + 14 ? b.min < 14 ? 'passed' : 'avoided' : d < 45 && v < 7 ? 'stopped' : b.t > 20 ? 'expired' : null;
      if (end) { this.count('block ' + end); for (const c of b.cars) c.post = null; h.block = null; h.again = h.t + (h.tier > 3 ? 7 : 11); const spare = h.cars.length - TEAM[h.tier] - 1; h.cars.map(c => [near(c, p), c]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, spare)).forEach(([d, c]) => { if (d > 40) this.dismiss(c); }); } return;
    }
    if (h.tier < 3 || v < 9 || h.cars.length > TEAM[h.tier] + 1 || h.t < (h.again ?? 4) || (h.search = (h.search || 0) - dt) > 0) return; h.search = .4;
    for (const r of h.route || []) {
      if (r.d < 90 || r.d > 230 || r.link.junction || r.link.j || r.link.piece.ramp || r.link.piece.spiral) continue; const posts = this.across(r); if (!posts) continue; const cars = this.post(posts); if (!cars) continue;
      const q = pointOn(r.link, r.s); h.block = { cars, x: q.x, z: q.z, t: 0, min: 1e9 }; this.count('roadblock');
      if (h.tier > 3) { const r2 = h.route.find(o => o.d >= r.d + 26 && !o.link.junction && !o.link.j), s2 = r2 && this.across(r2, 2), c2 = s2 && this.post(s2); if (c2) { cars.push(...c2); this.count('second row'); } }   // and another line behind it
      const j = [...h.route].reverse().find(o => o.d < r.d && o.d > 50 && o.link.next.length > 1); if (j) for (const l of j.link.next) { if (h.cars.length > TEAM[h.tier] + 3) break; if (l.turn === 'S') continue; let e = l, s = 4; while (e.junction && e.next[0]) { e = e.next[0]; s = Math.min(8, e.len / 2); } const o = this.across({ link: e, s }, 1), m = o && this.post(o); if (m) { h.block.cars.push(...m); this.count('exit held'); } }
      return;
    }
  }
  /** Places for cars across the road at this spot: as many as it takes to leave a single gap. Null if anything is in the way. */
  across({ link, s }, most = 3) {
    const tr = this.tr, q = pointOn(link, s), n = Math.hypot(q.dx, q.dz) || 1, u = q.dx / n, w = q.dz / n, y = q.y, side = b => ({ x: q.x + w * b, y, z: q.z - u * b }), road = b => { const o = side(b); if (!tr.ground) return b > -2.5 && b < 6; const g = tr.ground(o.x, o.z, y + 1.6); return g.kind === 'road' && Math.abs(g.y - y) < .8 && !tr.solid?.hit(o.x, o.z, .3, g.y + .2, 1.3); };
    let a = 0, b = 0; while (a > -13 && road(a - .5)) a -= .5; while (b < 13 && road(b + .5)) b += .5; const wide = b - a, cars = Math.min(most, Math.max(1, Math.floor((wide - 2.9) / 4.8))); if (wide < 6 || wide > 22) return null;
    const flip = this.random() < .5, out = []; for (let i = 0; i < cars; i++) { const o = 2.4 + i * 4.8, at = side(flip ? a + o : b - o); at.y = tr.ground ? tr.ground(at.x, at.z, y + 1.6).y : y; at.yaw = Math.atan2(w, -u) + (i % 2 ? .22 : -.22) + (flip ? Math.PI : 0); out.push(at); }
    const p = this.player; for (const o of out) { if (Math.hypot(o.x - p.x, o.z - p.z) < 55 || !this.hidden(o)) return null; for (const e of [-1.3, 0, 1.3]) if (tr.solid?.hit(o.x + Math.sin(o.yaw) * e, o.z + Math.cos(o.yaw) * e, 1.05, o.y + .2, 1.3)) return null; for (const c of [...tr.cars, ...tr.parked]) if (!c.gone && Math.abs(c.y - o.y) < 3 && Math.hypot(c.x - o.x, c.z - o.z) < 6 + (c.v || 0) * .8) return null; }
    return out;
  }
  post(places) {
    const tr = this.tr, h = this.hunt, cars = []; for (const o of places) { const at = tr.laneAt(o.x, o.y, o.z, 12), c = at && Object.assign(this.blank(at.link, at.s), { id: tr.uid++ }); if (!c) return null; tr.cars.push(c); at.link.cars.push(c); this.enlist(c); tr.unleash(c); Object.assign(c, { x: o.x, y: o.y, z: o.z, yaw: o.yaw, v: 0, vx: 0, vz: 0, w: 0, aim: null, post: { x: o.x, z: o.z } }); cars.push(c); h.cars.push(c); }
    return cars;
  }
  blank(link, s) { const type = this.kind.police, m = this.tr.models[type]; return vehicle({ type, role: 'police', half: m.half, wide: m.wide, mass: m.mass, link, s }); }
  /** Every spot from which a car could drive to a player who has stopped, spreading out from them, and the lanes this reaches: the way in to car parks, lawns and corners. */
  flood(p) {
    const tr = this.tr, G = 2.5, cells = new Map(), key = (x, z, y) => Math.round(x / G) * 40000 + Math.round(z / G) * 10 + Math.max(0, Math.round(y / 6)), f = { x: p.x, z: p.z, cells, key, doors: [] }; if (!tr.ground) return f;
    const first = { x: p.x, z: p.z, y: p.y, next: null, n: 0 }, line = [first]; cells.set(key(p.x, p.z, p.y), first);
    for (let i = 0; i < line.length && i < 900; i++) { const a = line[i]; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (Math.round(a.x / G) + u) * G, z = (Math.round(a.z / G) + v) * G, k = key(x, z, a.y); if (cells.has(k)) continue; const g = tr.ground(x, z, a.y + 1.6); if (g.kind === 'water' || Math.abs(g.y - a.y) > 1.2 || tr.solid?.hit(x, z, 1.25, g.y + .25, 1.3)) continue;
      const b = { x, z, y: g.y, next: a, n: a.n + 1 }; cells.set(k, b); line.push(b); } }
    const q = {}; for (const l of tr.links) { if (l.junction || Math.hypot(l.pts[0][0] - p.x, l.pts[0][1] - p.z) > 60) continue; let best = null; for (let s = 1; s < l.len; s += 3) { pointOn(l, s, q); const c = cells.get(key(q.x, q.z, q.y)); if (c && Math.abs(c.y - q.y) < 1.5 && !(best?.n <= c.n)) best = { link: l, s, n: c.n }; } if (best) f.doors.push(best); }
    f.doors.sort((a, b) => a.n - b.n); f.doors.length = Math.min(f.doors.length, 3); return f;
  }
  /** Follow that spread back to the player. */
  creep(c) {
    const f = this.hunt.field, tr = this.tr; if (!f || Math.hypot(c.x - f.x, c.z - f.z) > 60) return null; let at = null; for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const q = f.cells.get(f.key(c.x + u * 2.5, c.z + v * 2.5, c.y)); if (q && Math.abs(q.y - c.y) < 1.5 && !(at?.n <= q.n)) at = q; }
    if (!at) return null; let aim = at; for (let q = at, i = 0; q && i < 14; q = q.next, i++) if (tr.open(c.x, c.z, c.y, q.x, q.z) > Math.hypot(q.x - c.x, q.z - c.z) - .5) aim = q; return { x: aim.x, z: aim.z, v: Math.max(9, Math.min(22, Math.hypot(aim.x - c.x, aim.z - c.z) * 1.3)) };
  }
  /** The quickest way by road to the player, turning round included: a point on it to steer for, with a speed that suits the bends ahead. */
  guide(c, top) {
    const tr = this.tr, h = this.hunt; if (!c.way || (c.plan -= .12) <= 0) {
      c.plan = .6; const v = Math.hypot(this.player.vx, this.player.vz), ahead = c.tactic === 'cut' ? [90, 160, 240].map(m => h.route?.find(r => r.d >= m)).filter(Boolean) : []; let best = null, bn = 1e9; [c.yaw, c.yaw + Math.PI].forEach((dir, i) => {
        const a = tr.laneAt(c.x, c.y, c.z, 22, dir); if (!a) return;
        for (const g of h.field?.doors.length ? h.field.doors : ahead.length ? ahead : [h.lane, h.beside]) { if (!g) continue; const on = a.link !== g.link || g.s >= a.s - 3, w = on ? tr.findPath(a.link, g.link) : null; if (!w) continue; const n = w.reduce((q, l) => q + l.len, 0) - a.s + g.s + i * 16 + (g.d ? Math.max(0, w.reduce((q, l) => q + l.len, 0) / 42 - g.d / Math.max(9, v)) * 200 : 0); if (n < bn) { bn = n; best = { a, g, w }; } }
      }); if (!best) { c.way = null; return null; }
      const { a, g, w } = best, all = [a.link, ...w], q = {}; c.way = []; let s = a.s; all.forEach((l, i) => { const end = i === all.length - 1 ? g.s : l.len; for (; s < end; s += 3) { pointOn(l, s, q); c.way.push([q.x, q.z, l]); } s = Math.max(0, s - l.len); }); if (!c.way.length) { pointOn(g.link, g.s, q); c.way.push([q.x, q.z, g.link]); }
    }
    const w = c.way; let k = 0, kd = 1e9; for (let i = 0; i < Math.min(w.length, 30); i++) { const d = (w[i][0] - c.x) ** 2 + (w[i][1] - c.z) ** 2; if (d < kd) { kd = d; k = i; } } if (k) w.splice(0, k);
    let v = top, n = Math.min(w.length - 1, Math.ceil((7 + c.v * .45) / 3)); for (let i = 2; i < Math.min(w.length - 2, 26); i++) { const b = Math.atan2(w[i][0] - w[i - 2][0], w[i][1] - w[i - 2][1]), e = Math.atan2(w[i + 2][0] - w[i][0], w[i + 2][1] - w[i][1]), t = Math.abs(Math.atan2(Math.sin(e - b), Math.cos(e - b))); if (t > .06) v = Math.min(v, Math.sqrt(26 * 6 / t + 2 * 17 * Math.max(0, i * 3 - 6))); }
    for (let i = 0; i < Math.min(w.length, 24); i++) { const j = w[i][2].j; if (j) { j.rush = tr.time + .5; j.rusher = c; } }   // the junctions ahead are kept clear
    while (n > 1 && tr.open(c.x, c.z, c.y, w[n][0], w[n][1], .9) < Math.hypot(w[n][0] - c.x, w[n][1] - c.z) - 1.5) n--; return { x: w[n][0], z: w[n][1], v: Math.max(9, v) };
  }
  /** A police car has made contact. Being hit while slow is the end of it; at speed it takes a few good knocks. */
  rammed(c, power, share, dt) {
    const h = this.hunt, p = this.player; if (!h || h.caught || !h.cars.includes(c)) return; if (c.post) { if (power > 2.5) this.knockout(c, power); return; } const v = Math.hypot(p.vx, p.vz);
    if (share > .4 && power > 4 && !(c.bashed > this.t)) { c.bashed = this.t + .4; c.hurt = (c.hurt || 0) + power * Math.min(1, share * 1.3); if (c.hurt > TOUGH) { this.knockout(c, power); return; } }
    if (h.dazed > this.t || this.shield || c.stun > 0 && c.out > 0) return;   // a moment to get away after taking one out; and a car that has been put out of action catches nobody
    if (power > 2.5 && share < (v < 12 ? .6 : .45) && !(c.struck > this.t)) { c.struck = this.t + .5; h.grip += v < 12 ? 1 : [.4, .4, .36, .28, .24][h.tier || 0]; } else if (v < 5) h.grip += dt * 1.2;
    if (h.grip >= 1) { h.caught = .01; for (const q of h.cars) if (!q.aim) q.vcap = 0; else if (q === c) q.aim.v = 0; this.count('caught'); this.events.push({ type: 'caught', car: c }); this.onCaught?.(); }
  }
  /** Rammed once too often: this one is out of the chase for good, and it takes the others a while to send a replacement. */
  knockout(c, power) {
    const h = this.hunt; this.dismiss(c); this.homing = this.homing.filter(q => q !== c); this.tr.unleash(c); Object.assign(c, { state: 'crash', still: 0, age: 0, vy: 0, aim: null, wreck: true, beaten: true, homing: false, hazard: true, lost: true, burn: power > 12 ? 1 : .6, hurt: 0 }); this.beaten = this.beaten.filter(q => this.tr.cars.includes(q)); this.beaten.push(c);
    h.grip = 0; h.dazed = this.t + 3.5; h.more = Math.max(h.more || 0, h.t) + [16, 14, 11, 8, 6][h.tier || 0]; this.count('knocked out'); this.events.push({ type: 'knockout', car: c, power }); if (!h.cars.length) { this.release(); this.calm = 14; }
  }
  enlist(c) { c.hurt = 0; c.since = this.hunt?.t || 0; Object.assign(c, { siren: true, beacon: true, keep: true, pace: 2.1, hunting: true, job: { kind: 'hunt' }, dest: null }); this.events.push({ type: 'whoop', car: c }); }

  // ---- everyday work
  rounds(car) {
    const kind = car.role === 'garbage-truck' ? 'bins' : car.role === 'taxi' ? 'taxi' : car.role === 'delivery' ? 'parcel' : car.role === 'van' && (car.ice ??= this.tr.cars.filter(c => c.ice).length < 2) ? 'ice' : null; if (!kind) return;
    const ok = { bins: 'H', taxi: 'DSH', parcel: 'DSWH', ice: 'H' }[kind], tr = this.tr; let d = car.link.len - car.s;
    for (const l of car.route) { if (d > 14 + car.v * car.v / 5 && l.len > 12 && !l.piece.layer && tr.bay(l) && ok.includes(this.zone(l)) && !l.cars.some(c => c.parked)) { car.dest = { link: l, s: l.len / 2, side: KERB }; car.chore = { kind, t: 0, stay: STAY[kind] * (.85 + this.random() * .4) }; return; } d += l.len; }
  }
  chores(dt) {
    this.tick -= dt; const go = this.tick <= 0; if (go) this.tick = .4;
    for (const c of this.tr.cars) {
      if (c.chore) {
        if (c.state !== 'drive' || !c.dest) { c.chore = null; c.hazard = false; c.cool = 8; continue; }
        if (c.parked) { if (!c.chore.t) { c.hazard = true; this.count(c.chore.kind); this.events.push({ type: 'chore', car: c, kind: c.chore.kind, stay: c.chore.stay }); } c.chore.t += dt; if (c.chore.t > c.chore.stay) { const k = c.chore.kind; c.chore = null; c.parked = c.hazard = false; c.dest = null; c.cool = k === 'bins' ? 2.5 : k === 'ice' ? 25 : 22 + this.random() * 30; } }
      } else if (go && this.free(c)) { c.cool -= .4; if (c.cool <= 0 && c.link && !c.yieldT && !c.passing) this.rounds(c); }
    }
  }

  // ---- towing
  hook(w, truck) { const tr = this.tr; if (w.state === 'drive') { tr.release(w); tr.unlink(w); } Object.assign(w, { state: 'tow', parked: false, hazard: true, steam: false, dest: null, chore: null, keep: true, v: 0, vx: 0, vz: 0, w: 0, tow: { truck, k: 0, from: [w.x, w.y, w.z, w.yaw] } }); this.tows.push(w); }
  haul(dt) {
    for (const w of [...this.tows]) {
      const { truck: c, from } = w.tow, end = () => { this.tows.splice(this.tows.indexOf(w), 1); w.tow = null; w.keep = w.wreck = w.hazard = false; w.job = null; c.tail = 0; if (w.home) Object.assign(w, { state: 'parked', gone: true, moved: true, asleep: true, x: w.home[0], y: w.home[1], z: w.home[2], yaw: w.home[3], pitch: 0 }); else if (this.tr.cars.includes(w)) this.tr.remove(w); };
      if (!this.tr.cars.includes(c)) { end(); continue; } if (c.state === 'crash') { if (!w.home) { w.state = 'crash'; w.still = 0; w.age = 0; w.vy = 0; w.wreck = false; w.tow = null; w.job = null; w.keep = false; w.hazard = false; c.tail = 0; this.tows.splice(this.tows.indexOf(w), 1); } else end(); continue; }
      const k = w.tow.k = Math.min(1, w.tow.k + dt / 4.2), hx = c.x - Math.sin(c.yaw) * (c.half - .2), hz = c.z - Math.cos(c.yaw) * (c.half - .2), reach = w.half + .35;
      if (k < 1) { const e = k * k * (3 - 2 * k), X = hx - Math.sin(c.yaw) * reach, Z = hz - Math.cos(c.yaw) * reach; let a = c.yaw - from[3]; a -= Math.round(a / 6.28318) * 6.28318; w.x = from[0] + (X - from[0]) * e; w.z = from[2] + (Z - from[2]) * e; w.y = from[1] + (c.y - from[1]) * e; w.yaw = from[3] + a * e; w.pitch = -.14 * e; w.roll = 0; }
      else { const dx = hx - w.x, dz = hz - w.z, l = Math.hypot(dx, dz) || 1; w.yaw = Math.atan2(dx, dz); w.x = hx - dx / l * reach; w.z = hz - dz / l * reach; w.y += (c.y - w.y) * Math.min(1, 6 * dt); w.pitch = -.14 + c.pitch; w.vx = c.vx; w.vz = c.vz; w.v = c.v; c.tail = w.half * 2 + .4; }
    }
  }

  tend(inc, dt) {
    const tr = this.tr; inc.t += dt;
    for (const u of [...inc.units]) {
      const c = u.car; if (!tr.cars.includes(c)) { inc.units.splice(inc.units.indexOf(u), 1); continue; }
      if (u.done || inc.kind === 'chase') continue;
      if (c.state === 'drive' && !c.parked && !c.dest && (u.wait -= dt) <= 0) { u.wait = 2; tr.send(c, { ...u.dest }); }
      if (c.parked && !u.there) { u.there = true; u.at = inc.t; c.siren = false; c.beacon = c.hazard = true; this.count('arrived'); this.count(u.role + ' there'); this.wait = (this.wait || 0) + inc.t; this.events.push({ type: 'arrived', unit: u, inc }); }
      if (c.state !== 'drive') u.there = false; else if (!u.there) {
        c.siren = true; if (c.idle > 12 && !this.visible(c) && (!this.player || near(c, this.player) > 40)) { tr.remove(c); const n = this.upstream(this.kind[u.role], u.dest, 60, 200); if (n) { Object.assign(n, { job: inc, siren: true, beacon: true, keep: true, pace: 1.6 }); u.car = n; tr.send(n, { ...u.dest }); } }   // hopelessly stuck out of sight: another one comes
      }
    }
    const at = r => inc.units.find(u => u.role === r && u.there), has = r => inc.units.find(u => u.role === r);
    if (inc.kind === 'crash') {
      inc.wrecks = inc.wrecks.filter(w => w.wreck && (w.home || tr.cars.includes(w)));
      if (!inc.called) {
        if (inc.t < 1.6 || inc.wrecks.some(w => w.v > .6 && w.state !== 'tow')) { if (inc.t > 14) inc.closing = true; return; }
        const w = inc.wrecks[0]; if (!w) { inc.closing = true; return; } Object.assign(inc, { x: w.x, y: w.y, z: w.z }); inc.lane = tr.laneAt(w.x, w.y, w.z, 26, null, l => !l.piece.ramp && !l.piece.spiral) || tr.laneAt(w.x, w.y, w.z, 34);
        if (!inc.lane) { inc.closing = true; return; } inc.called = true; this.call('police', inc, 11); if (w.burn || inc.wrecks.some(q => q.burn)) this.call('firetruck', inc, 20); if (inc.power > 13) this.call('ambulance', inc, inc.wrecks.some(q => q.burn) ? 29 : 20);
      }
      const hot = inc.wrecks.find(w => w.burn > 0), f = at('firetruck'); if (hot) { if (f) { f.car.spray = { x: hot.x, y: hot.y + .7, z: hot.z }; hot.burn = Math.max(0, hot.burn - dt / 7); } else if (inc.t > 60) hot.burn = Math.max(0, hot.burn - dt / 6); } else if (f) f.car.spray = null;
      if (!inc.tow && (at('police') && inc.t - at('police').at > 3 || inc.t > 45) && !hot) { inc.tow = true; const w = inc.wrecks[0]; if (w) this.tow(inc, w); }
      const t = at('truck-flat'); if (t && !hot && (!t.chain || t.ready || (t.ready = !t.load.wreck || this.backUp(t, dt)))) { const w = t.load; if (w && w.state !== 'tow' && w.wreck && w.v < .3) this.hook(w, t.car); if (!w || !w.wreck || w.tow && w.tow.k >= 1) { t.done = true; Object.assign(t.car, { parked: false, dest: null, hazard: false, siren: false, job: { kind: 'haul' } }); } }
      const pol = at('police'), busy = has('truck-flat') && !has('truck-flat').done; if (inc.t > 90 || !hot && inc.tow && (!busy || !inc.wrecks.length) && (pol ? inc.t - pol.at > 14 : !has('police') || inc.t > 70)) inc.closing = true;
    } else if (inc.kind === 'fire') {
      if (!inc.called) { inc.called = true; this.call('firetruck', inc, 0, KERB); this.call('police', inc, 11, KERB); if (this.random() < .5) this.call('ambulance', inc, 20, KERB); }
      const f = at('firetruck'); if (f && inc.t - f.at > 1.8) { f.car.spray = { x: inc.x, y: inc.top + .4, z: inc.z }; inc.burn = Math.max(0, inc.burn - dt / 15); } else inc.burn = Math.min(1, inc.burn + dt / 9);
      if (inc.burn <= 0) { inc.out = (inc.out || 0) + dt; if (f) f.car.spray = null; if (inc.out > 5) inc.closing = true; } if (inc.t > 100) { inc.burn = 0; inc.closing = true; }
    } else if (inc.kind === 'breakdown') {
      const w = inc.wrecks[0]; if (!w || !tr.cars.includes(w) || w.state === 'crash') { inc.closing = true; if (w) w.steam = false; }
      else if (!inc.called) { if (w.parked) { inc.called = true; w.hazard = true; w.keep = true; Object.assign(inc, { x: w.x, y: w.y, z: w.z, lane: { link: w.link, s: w.s }, since: inc.t }); this.events.push({ type: 'stranded', car: w }); } else if (inc.t > 25 || !w.dest) { inc.closing = true; w.steam = false; } }
      else { if (!inc.tow && inc.t - inc.since > 5) { inc.tow = true; const u = this.call('truck-flat', inc, -(w.half * 2 + 3.4), KERB); if (u) u.load = w; } const t = at('truck-flat'); if (t) { if (w.state !== 'tow') { if (inc.t - t.at > 1.5) this.hook(w, t.car); } else if (w.tow.k >= 1) { t.done = true; Object.assign(t.car, { parked: false, dest: null, hazard: false, siren: false, job: { kind: 'haul' } }); inc.closing = true; } } if (inc.t > 100) inc.closing = true; }
    } else if (inc.kind === 'chase') {
      const r = inc.runner; if (!tr.cars.includes(r)) { inc.closing = true; }
      else if (!inc.over) {
        Object.assign(inc, { x: r.x, y: r.y, z: r.z }); inc.units.forEach((u, i) => { u.car.tickT = (u.car.tickT || 0) - dt; if (u.car.tickT <= 0) { u.car.tickT = .4; this.pursue(u.car, r, 13 + i * 11); } });
        if (r.state === 'drive' && !r.parked && !r.dest) { inc.lost = true; r.flee = false; } if (r.parked || r.state === 'crash' || inc.t > 75 || inc.lost) {
          inc.over = inc.t; r.flee = false; r.hazard = true; if (r.state === 'crash') r.wreck = true; else if (!r.parked) { r.hazard = false; inc.closing = true; }
          inc.lane = tr.laneAt(r.x, r.y, r.z, 26, r.yaw); if (!inc.lane) inc.closing = true; else inc.units.forEach((u, i) => { u.car.vcap = undefined; u.dest = tr.along(inc.lane.link, inc.lane.s, 9.5 + i * 8); if (r.sf > 1.5 && tr.kerb(u.dest.link)) u.dest.side = KERB; tr.send(u.car, { ...u.dest }); }); this.count('arrest');
        }
      } else {
        for (const u of inc.units) { const c = u.car; if (c.parked && !u.there) { u.there = true; u.at = inc.t; c.siren = false; c.hazard = true; this.events.push({ type: 'arrived', unit: u, inc }); } else if (c.state === 'drive' && !c.dest && !c.parked && (u.wait -= dt) <= 0) { u.wait = 2; tr.send(c, { ...u.dest }); } }
        const p = at('police'); if (p && inc.t - p.at > 11 || inc.t - inc.over > 45) inc.closing = true;
      }
    }
    if (inc.closing) {
      for (const u of inc.units) if (!u.done) { const load = this.tows.some(w => w.tow.truck === u.car); this.stand(u.car); if (load) u.car.keep = true; }
      for (const w of [...inc.wrecks, ...(inc.runner ? [inc.runner] : [])]) if (w.state !== 'tow') { w.wreck = w.hazard = w.keep = w.steam = w.flee = false; w.burn = 0; w.job = null; if (w.parked) { w.parked = false; w.dest = null; } }
      this.incidents.splice(this.incidents.indexOf(inc), 1); this.events.push({ type: 'cleared', inc });
    }
  }

  /** Something new every so often, close enough to be seen. */
  surprise() {
    const busy = this.incidents.length; if (busy > 2) return false; const r = this.random();
    if (r < .30) return !!this.dash(this.pick(['firetruck', 'police', 'ambulance', 'firetruck'])); if (r < .46) return !!this.chase(); if (r < .62) return !!this.breakdown(); if (r < .78) return !!this.bump();
    const p = this.player, s = this.sites.filter(s => { const d = Math.hypot((s.x0 + s.x1) / 2 - p.x, (s.z0 + s.z1) / 2 - p.z); return d > 45 && d < 150 && s.y1 - s.y0 < 32; }); return s.length && !this.incidents.some(i => i.kind === 'fire') ? !!this.blaze(this.pick(s)) : false;
  }
  step(dt, player) {
    this.t += dt; if (this.smoke > 0 && player) { this.smoke -= dt; const { x, y, z, vx, vz, yaw } = player; player = this.ghost ??= { x, y, z, vx, vz, yaw }; } else this.ghost = null;   // in a cloud of smoke they only know where the player was last seen
    this.player = player; this.chores(dt); for (const i of [...this.incidents]) this.tend(i, dt); this.haul(dt); this.chasePlayer(dt);
    for (const c of this.dashes || []) if (c.job?.kind === 'dash' && ((c.job.t += dt) > 45 || c.parked || !c.dest && c.state === 'drive')) this.stand(c); this.dashes = (this.dashes || []).filter(c => c.job?.kind === 'dash');
    if (this.wild && player && (this.next -= dt) <= 0) this.next = this.surprise() ? 13 + this.random() * 13 : 2.5;
  }
}
