// What everybody in the city shares: one purse, one clock, one count of parcels, and the parcels themselves.
// The server runs this for all players at once; without a connection the game runs a copy of its own.
export const VERSION = 3;          // raised whenever the city's places or the messages change
export const IDLE = 5;             // seconds without anybody driving before the run's clock stops
const TRIPS = [[260, 480], [480, 780], [780, 1250]];
const apart = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 3, a[2] - b[2]);

export class World {
  /** places: [x, y, z, level] of every spot where a parcel can wait or be wanted. */
  constructor(places, { random = Math.random, saved = null } = {}) {
    Object.assign(this, { places, random, money: 0, total: 0, parcels: 0, time: 0, epoch: 1, run: 1, next: 1, used: [], offers: new Map(), moved: null });
    if (saved) { const { offers, ...rest } = saved; Object.assign(this, rest); for (const [id, a, b] of offers) if (places[a] && places[b]) this.offers.set(id, [a, b]); }
  }
  save() { const { money, total, parcels, time, epoch, run, next, used } = this; return { money, total, parcels, time, epoch, run, next, used, offers: this.list() }; }
  list() { return [...this.offers].map(([id, [a, b]]) => [id, a, b]); }

  // ---- the counters
  /** Somebody is driving. The clock covers the time since anybody last did, unless that was too long ago. */
  drive(now) { const gap = this.moved === null ? 0 : (now - this.moved) / 1000; if (gap > 0 && gap < IDLE) this.time += gap; if (!(gap < 0)) this.moved = now; }
  rolling(now) { return this.moved !== null && now - this.moved < IDLE * 1000; }
  /** Damage done during an earlier epoch has been wiped out already. */
  charge(amount, epoch = this.epoch) { if (epoch !== this.epoch || !Number.isFinite(amount) || !(amount > 0)) return false; amount = Math.min(50000, Math.round(amount)); this.money -= amount; this.total += amount; return true; }
  settle() { this.parcels++; this.money = 0; this.epoch++; }
  /** Somebody has been caught: the run is over for everyone. Returns how it went. */
  bust(run = this.run) { if (run !== this.run) return null; const { money, total, parcels, time } = this; this.money = this.total = this.parcels = this.time = 0; this.moved = null; this.run++; this.epoch++; return { money, total, parcels, time }; }

  // ---- the parcels
  take(id) { const o = this.offers.get(id); if (o) this.offers.delete(id); return o || null; }
  /** Keep parcels waiting all over the city, and at least one near everybody who has none. people: [{ x, y, z, job }], job being where theirs goes. */
  fill(people) {
    const { places } = this, at = people.map(p => [p.x, p.y, p.z]), taken = [...this.offers.values()].map(o => places[o[0]]), goals = [...people.filter(p => p.job != null).map(p => places[p.job]).filter(Boolean), ...[...this.offers.values()].map(o => places[o[1]])], was = this.next;
    const put = (lo, hi, who) => {
      const ok = []; places.forEach((p, i) => { if (who) { const d = apart(p, who); if (d < lo || d > hi) return; } if (at.some(q => apart(p, q) < 60) || taken.some(q => apart(p, q) < 100) || goals.some(q => apart(p, q) < 60)) return; ok.push(i); }); if (!ok.length) return false;
      const a = this.level(ok), from = places[a]; let to = null; for (const [near, far] of [TRIPS[this.next % 3], [260, 1250], [150, 1e9]]) { const list = []; places.forEach((p, i) => { const d = apart(p, from); if (p[3] !== from[3] && d >= near && d <= far && !taken.some(q => apart(p, q) < 60)) list.push(i); }); if (list.length) { to = this.level(list); break; } } if (to === null) return false;
      this.offers.set(this.next++, [a, to]); taken.push(from); goals.push(places[to]); return true;   // where one is going, no other is waiting
    };
    for (const p of people) if (p.job == null) { const q = [p.x, p.y, p.z]; if (!taken.some(t => apart(t, q) < 340)) put(80, 340, q); }
    for (const want = Math.min(44, 22 + people.length * 3); this.offers.size < want;) if (!put()) break;
    return this.next !== was;
  }
  /** One of these places, on whichever level has been used least so far. */
  level(list) {
    const { places, used } = this, levels = [...new Set(list.map(i => places[i][3]))], least = Math.min(...levels.map(l => used[l] || 0)), low = levels.filter(l => (used[l] || 0) === least), l = low[Math.floor(this.random() * low.length)], here = list.filter(i => places[i][3] === l);
    used[l] = least + 1; return here[Math.floor(this.random() * here.length)];
  }
}

// ---- the compact form in which cars travel: positions to a few centimetres, a score of bytes each
const DV = b => new DataView(b.buffer, b.byteOffset, b.byteLength), lim = (v, m) => Math.max(-m, Math.min(m, Math.round(v) || 0)), wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
export const ME = 20, CAR = 18;
const FINE = 30;   // steps to a metre: as fine as two bytes allow on a map this wide
/** Where the player who sent this report is: all that the server needs to know of it. */
export function whereabouts(b) { const v = DV(b); return { x: v.getInt16(1) / FINE, y: v.getInt16(3) / 100, z: v.getInt16(5) / FINE }; }
export const F = { brake: 1, left: 2, right: 4, beacon: 8, siren: 16, hazard: 32, crash: 64, beaten: 128, wreck: 256, hunting: 512, post: 1024, parked: 2048, asleep: 4096 };
export const M = { brake: 1, air: 2, parcel: 4, moving: 8, grass: 16, taken: 32 };   // taken: cannot be asked for a race
/** One player and the cars their game is running, as [1, player, count, cars]. */
export function pack(p, cars) {
  const b = new Uint8Array(2 + ME + cars.length * CAR), v = DV(b); b[0] = 1; let o = 1; const yaw = a => lim(wrap(a) * 10000, 32767);
  v.setInt16(o, lim(p.x * FINE, 32767)); v.setInt16(o + 2, lim(p.y * 100, 32767)); v.setInt16(o + 4, lim(p.z * FINE, 32767)); v.setInt16(o + 6, yaw(p.yaw)); v.setInt8(o + 8, lim(p.pitch * 80, 127)); v.setInt8(o + 9, lim(p.roll * 80, 127)); v.setInt16(o + 10, lim(p.vx * 100, 32767)); v.setInt16(o + 12, lim(p.vz * 100, 32767)); v.setInt8(o + 14, lim(p.w * 25, 127)); v.setInt8(o + 15, lim(p.steer * 100, 127)); v.setUint8(o + 16, p.flags); v.setUint8(o + 17, Math.min(255, Math.round((p.squeal || 0) * 255))); v.setInt16(o + 18, lim((p.slip || 0) * 100, 32767));
  o += ME; b[o++] = cars.length;
  for (const c of cars) { v.setUint16(o, c.id); b[o + 2] = c.type; v.setUint16(o + 3, c.flags); v.setInt16(o + 5, lim(c.x * FINE, 32767)); v.setInt16(o + 7, lim(c.y * 100, 32767)); v.setInt16(o + 9, lim(c.z * FINE, 32767)); v.setInt16(o + 11, yaw(c.yaw)); v.setInt8(o + 13, lim(c.pitch * 80, 127)); v.setInt8(o + 14, lim(c.vx * 2, 127)); v.setInt8(o + 15, lim(c.vz * 2, 127)); v.setInt8(o + 16, lim(c.w * 25, 127)); b[o + 17] = lim(Math.min(1, c.burn || 0) * 255, 255); o += CAR; }
  return b;
}
export function unpack(b, o = 0) {
  const v = DV(b), p = { x: v.getInt16(o) / FINE, y: v.getInt16(o + 2) / 100, z: v.getInt16(o + 4) / FINE, yaw: v.getInt16(o + 6) / 10000, pitch: v.getInt8(o + 8) / 80, roll: v.getInt8(o + 9) / 80, vx: v.getInt16(o + 10) / 100, vz: v.getInt16(o + 12) / 100, w: v.getInt8(o + 14) / 25, steer: v.getInt8(o + 15) / 100, flags: v.getUint8(o + 16), squeal: v.getUint8(o + 17) / 255, slip: v.getInt16(o + 18) / 100 }, cars = []; o += ME;
  for (let n = b[o++]; n-- > 0 && o + CAR <= b.length; o += CAR) cars.push({ id: v.getUint16(o), type: b[o + 2], flags: v.getUint16(o + 3), x: v.getInt16(o + 5) / FINE, y: v.getInt16(o + 7) / 100, z: v.getInt16(o + 9) / FINE, yaw: v.getInt16(o + 11) / 10000, pitch: v.getInt8(o + 13) / 80, vx: v.getInt8(o + 14) / 2, vz: v.getInt8(o + 15) / 2, w: v.getInt8(o + 16) / 25, burn: b[o + 17] / 255 });
  return { p, cars };
}
