// Courier work: pick a parcel up at one place, set it down at another. No rendering, so it can be tested in node.
import { pointOn, LANE } from './traffic.js';
import { RISE } from './network.js';
import { World } from './shared.js';

export const PAD = 6.3, REACH = 8.6;                       // the painted circle, and how close to its middle the car has to be
const STEP = 4;                                            // metres between the points of the trail
export const levelOf = y => Math.round(y / RISE);

export class Courier {
  /** clear(x, z, y): height of open air above a spot. list: the places the server knows (places.js), to be used in exactly that order, since it speaks of them by number. */
  constructor(traffic, { random = Math.random, clear = () => 99, list = null } = {}) {
    Object.assign(this, { tr: traffic, random, offers: [], job: null, target: null, trail: null, inside: null, off: 0, think: 0, restock: 0, done: 0, rivals: [], known: [], course: null, onPick: null, onDrop: null });
    // Long enough straights, away from junctions, with open sky above
    const seen = new Set(); this.places = traffic.links.filter(l => l.len > 14 && traffic.kerb(l) && ![...l.next, ...l.prev].some(n => n.junction) && !seen.has(l.piece) && seen.add(l.piece)).map(l => this.site(l)).filter(s => clear(s.x, s.z, s.y + 1.5) > 14);
    if (list) { const here = new Map(this.table().map((p, i) => [p.join(), this.places[i]])); this.places = list.map(p => here.get(p.join())); if (this.places.includes(undefined)) throw new Error('places.js does not match the city: make it again'); }
    this.world = this.alone = new World(this.table(), { random });   // whoever hands out the parcels; null while the server does
  }
  /** Every place as the server knows it: position and level. */
  table() { return this.places.map(p => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), p.level]); }
  /** The middle of the road, so that it makes no difference which way the car comes or stands. */
  site(link) {
    const s = link.len / 2, p = pointOn(link, s, {}), n = Math.hypot(p.dx, p.dz), ux = p.dx / n, uz = p.dz / n;
    return { lanes: this.tr.links.filter(l => l.piece === link.piece), s, x: p.x + uz * LANE, y: p.y, z: p.z - ux * LANE, ux, uz, yaw: Math.atan2(ux, uz), level: levelOf(p.y) };
  }
  /** Metres by road to the start of every lane, or with `back` from there to the spot. from: [lane, how far along it] each. */
  spread(from, back = false) {
    const far = new Map(), heap = [], put = (d, l) => { if (d < (far.get(l) ?? 1e9)) { far.set(l, d); let i = heap.push([d, l]) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } } };
    for (const [l, s] of from) if (back) put(s, l); else for (const n of l.next) put(l.len - s, n);
    while (heap.length) {
      const [d, l] = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } }
      if (d > far.get(l)) continue; for (const n of back ? l.prev : l.next) put(d + (back ? n.len : l.len), n);
    }
    return far;
  }
  /** How far it is by road from a lane to a site. */
  toGo(at, site) { if (!site.field) { site.field = this.spread(site.lanes.map(l => [l, site.s]), true); this.known.push(site); for (let i = 0; this.known.length > 16 && i < this.known.length;) { const old = this.known[i]; if (old === this.target || old === this.job?.to) { i++; continue; } old.field = null; this.known.splice(i, 1); } } return site.lanes.includes(at.link) && at.s <= site.s + 2 ? site.s - at.s : at.link.len - at.s + Math.min(1e9, ...at.link.next.map(n => site.field.get(n) ?? 1e9)); }

  // ---- what is on offer: the same parcels for everybody, all over the city
  /** list: [id, from, to] of the parcels waiting; gone: ids taken by somebody. Without `gone` the list replaces everything. */
  stock(list, gone = null) {
    const { places } = this, had = new Map(gone ? this.offers.map(o => [o.id, o]) : []); for (const id of gone || []) had.delete(id); for (const [id, a, b] of list) if (places[a] && places[b] && !had.has(id)) had.set(id, { id, from: places[a], to: places[b] });
    for (const o of this.offers) this.reserve(o.from, false); this.offers = [...had.values()]; for (const o of this.offers) this.reserve(o.from, true); if (this.job) this.reserve(this.job.to, true); if (!this.course && !this.job && !this.offers.some(o => o.from === this.target)) this.target = this.trail = null;
  }
  refill(me) { this.restock = 1; if (this.world.fill([{ x: me.x, y: me.y, z: me.z, job: this.job ? this.places.indexOf(this.job.to) : null }])) this.stock(this.world.list(), []); }
  /** Nobody else pulls in where a parcel is waiting. */
  reserve(site, on) { for (const l of site.lanes) l.taken = on; }
  /** After an arrest, or when somebody else was quicker: the parcel is gone. */
  reset() { if (this.job) this.reserve(this.job.to, false); this.job = null; if (!this.course) this.target = this.trail = this.inside = null; this.think = 0; }
  /** The nearest few parcels as the crow flies. Those that another player is much closer to are left for them. */
  handy(me) {
    const d = (s, q) => Math.hypot(s.x - q.x, (s.y - q.y) * 3, s.z - q.z); return this.offers.map(o => { const mine = d(o.from, me); return { o, d: mine, k: this.rivals.some(r => d(o.from, r) < mine * .7) ? 1.8 : 1 }; }).sort((a, b) => a.d * a.k - b.d * b.k).slice(0, 5);
  }

  sites() { return this.job ? [this.job.to] : this.offers.map(o => o.from); }
  lane(me, max) { const v = Math.hypot(me.vx, me.vz); return this.tr.laneAt(me.x, me.y, me.z, max, v > 3 ? Math.atan2(me.vx, me.vz) : me.yaw); }
  static inside(site, me) { return Math.abs(me.y - site.y) < 2.5 && Math.hypot(me.x - site.x, me.z - site.z) < REACH; }
  /** Driving into the circle is enough, at any speed. */
  step(dt, me) {
    if (this.world && (this.restock -= dt) <= 0) this.refill(me);
    if (this.course) this.inside = this.course.length === 1 && Courier.inside(this.course[0], me) ? this.course[0] : null;   // a race: the parcels can wait
    else { const at = this.inside = this.sites().find(s => Courier.inside(s, me)) || null; if (at) { if (this.job) this.drop(); else this.take(this.offers.find(o => o.from === at)); } }
    if ((this.think -= dt) <= 0) { this.think = .1; this.guide(me, .1); }
  }
  take(o) { this.world?.take(o.id); this.restock = 0; this.stock([], [o.id]); this.job = o; this.reserve(o.to, true); this.target = this.trail = null; this.think = 0; this.onPick?.(o); }
  drop() { const o = this.job; this.reset(); this.restock = 0; this.done++; this.onDrop?.(o); }

  // ---- showing the way
  /** Keep a trail of points along the lanes to the target, and know how far along it the player is. */
  guide(me, dt) {
    const T = this.trail; let lost = !T; if (T) {
      let k = T.at, kd = 1e9; for (let i = Math.max(0, T.at - 3); i < Math.min(T.pts.length, T.at + 14); i++) { const p = T.pts[i], d = (p.x - me.x) ** 2 + (p.z - me.z) ** 2 + (Math.abs(p.y - me.y) > 4 ? 1e4 : 0); if (d < kd) { kd = d; k = i; } }
      T.at = k; if (T.jump && me.airborne && k >= T.jump.at - 3) { this.off = 0; return; }   // on the way over: nothing to look up const p = T.pts[k], v = Math.hypot(me.vx, me.vz); this.off = kd > 81 || v > 3 && (me.vx * p.ux + me.vz * p.uz) / v < -.3 ? this.off + dt : 0; lost = this.off > .4;
    }
    if (this.course) { if (this.target !== this.course[0]) { lost ||= !T || T.via !== this.target; this.target = this.course[0]; } }   // course: the places still to pass, the finish last
    else if (!this.job && this.offers.length) {   // the nearest parcel, without changing its mind at every corner
      if (lost || (this.compare = (this.compare || 0) - dt) <= 0) { this.compare = 2; const a = this.lane(me, 14); if (a) { const near = this.handy(me), known = near.filter(n => n.o.from.field), next = near.find(n => !n.o.from.field); if (next && (!this.target || known.length)) { known.push(next); if (known.length < near.length) this.compare = .15; }   // working out the way to a place takes a moment: one at a time
        if (this.target && !known.some(n => n.o.from === this.target)) known.push({ o: { from: this.target }, k: 1 }); const d = new Map(known.map(n => [n.o.from, this.toGo(a, n.o.from) * n.k])), best = [...d].sort((p, q) => p[1] - q[1])[0]; if (best && (!d.has(this.target) || best[1] < d.get(this.target) * .65)) { if (this.target !== best[0]) lost = true; this.target = best[0]; } } }
    } else if (this.job && this.target !== this.job.to) { this.target = this.job.to; lost = true; }
    if (!lost || !this.target) return; const a = this.lane(me, 14); if (!a) { if (this.off > 1.5) this.trail = null; return; } this.off = 0; this.trail = this.course ? this.route(a, this.course) : this.lay(a, this.target);
  }
  /** One trail through several places in turn. */
  route(a, sites) {
    const legs = []; for (const site of sites) { const T = this.lay(a, site); if (!T) return null; legs.push(T.pts); a = { link: T.end, s: site.s }; }
    let more = 0; for (let i = legs.length - 1; i >= 0; i--) { if (i < legs.length - 1) { legs[i].pop(); for (const p of legs[i]) p.left += more; } more = legs[i][0].left; }
    return { pts: legs.flat(), at: 0, site: sites.at(-1), via: sites[0] };
  }
  lay(a, site) {
    const total = this.toGo(a, site); if (total > 1e8) return null; const way = [a.link]; let l = a.link; if (!(site.lanes.includes(a.link) && a.s <= site.s + 2)) do { l = l.next.reduce((b, n) => (site.field.get(n) ?? 1e9) < (site.field.get(b) ?? 1e9) ? n : b); way.push(l); } while (!site.lanes.includes(l) && way.length < 900);
    // Every point sits a whole number of steps from the end, so the marks stay put on the road when the trail is laid again
    const pts = [], q = {}; let left = total + a.s; way.forEach((l, i) => {
      const end = i === way.length - 1 ? -.5 : (left - l.len) / STEP; for (let k = Math.floor((i ? left : total + STEP) / STEP); k > end; k--) { const s = Math.max(0, left - k * STEP); pointOn(l, s, q); const n = Math.hypot(q.dx, q.dz) || 1; pts.push({ x: q.x, y: q.y, z: q.z, ux: q.dx / n, uz: q.dz / n, left: k * STEP }); } left -= l.len;
    });
    return pts.length ? { pts, at: 0, site, end: way.at(-1) } : null;
  }
}
