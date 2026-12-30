// Courier work: pick a parcel up at one place, set it down at another. No rendering, so it can be tested in node.
import { pointOn, LANE } from './traffic.js';
import { RISE } from './network.js';

export const PAD = 6.3, REACH = 8.6;                       // the painted circle, and how close to its middle the car has to be
const TRIPS = [[420, 800], [800, 1300], [1300, 2100]];     // one short, one middling and one long job are always on offer
const STEP = 4;                                            // metres between the points of the trail
export const levelOf = y => Math.round(y / RISE);

export class Courier {
  /** clear(x, z, y): height of open air above a spot. */
  constructor(traffic, { random = Math.random, clear = () => 99 } = {}) {
    Object.assign(this, { tr: traffic, random, offers: [], job: null, target: null, trail: null, inside: null, off: 0, think: 0, done: 0, used: [], onPick: null, onDrop: null });
    // Long enough straights, away from junctions, with open sky above
    const seen = new Set(); this.places = traffic.links.filter(l => l.len > 14 && traffic.kerb(l) && ![...l.next, ...l.prev].some(n => n.junction) && !seen.has(l.piece) && seen.add(l.piece)).map(l => this.site(l)).filter(s => clear(s.x, s.z, s.y + 1.5) > 14);
  }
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
  toGo(at, site) { site.field ??= this.spread(site.lanes.map(l => [l, site.s]), true); return site.lanes.includes(at.link) && at.s <= site.s + 2 ? site.s - at.s : at.link.len - at.s + Math.min(1e9, ...at.link.next.map(n => site.field.get(n) ?? 1e9)); }
  static metres(far, site) { return Math.min(...site.lanes.map(l => (far.get(l) ?? 1e9) + site.s)); }

  // ---- what is on offer
  /** A place within reach, on whichever level has been used least so far. */
  pick(far, lo, hi, taken, not = []) {
    const ok = this.places.filter(p => { const d = Courier.metres(far, p); return d >= lo && d <= hi && !taken.some(t => Math.hypot(t.x - p.x, t.z - p.z) < 100 && Math.abs(t.y - p.y) < 20); }); if (!ok.length) return null;
    let levels = [...new Set(ok.map(p => p.level))]; if (levels.some(l => !not.includes(l))) levels = levels.filter(l => !not.includes(l)); const least = Math.min(...levels.map(l => this.used[l] || 0)); levels = levels.filter(l => (this.used[l] || 0) === least);
    const level = levels[Math.floor(this.random() * levels.length)], here = ok.filter(p => p.level === level); this.used[level] = least + 1; return { ...here[Math.floor(this.random() * here.length)] };
  }
  /** Three parcels waiting on three different levels, the first of them close by. Each goes to another level than it came from. */
  refill(me) {
    const at = this.tr.laneAt(me.x, me.y, me.z, 60, me.yaw), far = this.spread(at ? [[at.link, at.s]] : this.places[0].lanes.map(l => [l, 1])), spots = [{ x: me.x, y: me.y, z: me.z }]; this.clearOffers();
    for (const [i, [lo, hi]] of [[90, 450], [250, 1000], [400, 1600]].entries()) {
      const levels = this.offers.map(o => o.from.level), from = this.pick(far, lo, hi, spots, levels) || this.pick(far, 60, 3000, [], levels); if (!from) continue; spots.push(from);
      const [a, b] = TRIPS[(i + this.done) % 3], road = this.spread(from.lanes.map(l => [l, from.s])), to = this.pick(road, a, b, [], [from.level]) || this.pick(road, 300, 4000, [], [from.level]); if (!to) continue;
      const metres = Courier.metres(road, to); this.offers.push({ from, to, metres }); this.reserve(from, true);
    }
  }
  /** Nobody else pulls in where a parcel is waiting. */
  reserve(site, on) { for (const l of site.lanes) l.taken = on; }
  clearOffers() { for (const o of this.offers) this.reserve(o.from, false); this.offers = []; }
  /** After an arrest: the parcel is gone and new ones turn up. */
  reset(me) { if (this.job) this.reserve(this.job.to, false); this.job = this.target = this.trail = this.inside = null; this.refill(me); }

  sites() { return this.job ? [this.job.to] : this.offers.map(o => o.from); }
  lane(me, max) { const v = Math.hypot(me.vx, me.vz); return this.tr.laneAt(me.x, me.y, me.z, max, v > 3 ? Math.atan2(me.vx, me.vz) : me.yaw); }
  static inside(site, me) { return Math.abs(me.y - site.y) < 2.5 && Math.hypot(me.x - site.x, me.z - site.z) < REACH; }
  /** Driving into the circle is enough, at any speed. */
  step(dt, me) {
    if (!this.offers.length && !this.job) this.refill(me);
    const at = this.inside = this.sites().find(s => Courier.inside(s, me)) || null; if (at) { if (this.job) this.drop(me); else this.take(this.offers.find(o => o.from === at)); }
    if ((this.think -= dt) <= 0) { this.think = .1; this.guide(me, .1); }
  }
  take(o) { this.clearOffers(); this.job = o; this.reserve(o.to, true); this.target = this.trail = null; this.think = 0; this.onPick?.(o); }
  drop(me) { const o = this.job; this.reserve(o.to, false); this.job = this.target = this.trail = null; this.think = 0; this.done++; this.onDrop?.(o); this.refill(me); }

  // ---- showing the way
  /** Keep a trail of points along the lanes to the target, and know how far along it the player is. */
  guide(me, dt) {
    const T = this.trail; let lost = !T; if (T) {
      let k = T.at, kd = 1e9; for (let i = Math.max(0, T.at - 3); i < Math.min(T.pts.length, T.at + 14); i++) { const p = T.pts[i], d = (p.x - me.x) ** 2 + (p.z - me.z) ** 2 + (Math.abs(p.y - me.y) > 4 ? 1e4 : 0); if (d < kd) { kd = d; k = i; } }
      T.at = k; const p = T.pts[k], v = Math.hypot(me.vx, me.vz); this.off = kd > 81 || v > 3 && (me.vx * p.ux + me.vz * p.uz) / v < -.3 ? this.off + dt : 0; lost = this.off > .4;
    }
    if (!this.job && this.offers.length) {   // the nearest parcel, without changing its mind at every corner
      if (lost || (this.compare = (this.compare || 0) - dt) <= 0) { this.compare = 2; const a = this.lane(me, 14); if (a) { const d = new Map(this.offers.map(o => [o.from, this.toGo(a, o.from)])), best = [...d].sort((p, q) => p[1] - q[1])[0]; if (!d.has(this.target) || best[1] < d.get(this.target) * .65) { if (this.target !== best[0]) lost = true; this.target = best[0]; } } }
    } else if (this.job && this.target !== this.job.to) { this.target = this.job.to; lost = true; }
    if (!lost || !this.target) return; const a = this.lane(me, 14); if (!a) { if (this.off > 1.5) this.trail = null; return; } this.off = 0; this.trail = this.lay(a, this.target);
  }
  lay(a, site) {
    const total = this.toGo(a, site); if (total > 1e8) return null; const way = [a.link]; let l = a.link; if (!(site.lanes.includes(a.link) && a.s <= site.s + 2)) do { l = l.next.reduce((b, n) => (site.field.get(n) ?? 1e9) < (site.field.get(b) ?? 1e9) ? n : b); way.push(l); } while (!site.lanes.includes(l) && way.length < 900);
    // Every point sits a whole number of steps from the end, so the marks stay put on the road when the trail is laid again
    const pts = [], q = {}; let left = total + a.s; way.forEach((l, i) => {
      const end = i === way.length - 1 ? -.5 : (left - l.len) / STEP; for (let k = Math.floor((i ? left : total + STEP) / STEP); k > end; k--) { const s = Math.max(0, left - k * STEP); pointOn(l, s, q); const n = Math.hypot(q.dx, q.dz) || 1; pts.push({ x: q.x, y: q.y, z: q.z, ux: q.dx / n, uz: q.dz / n, left: k * STEP }); } left -= l.len;
    });
    return pts.length ? { pts, at: 0, site } : null;
  }
}
