// The player's money. Everything they break takes some away, below zero it is debt, and a delivery clears it.
// No rendering, so it can be tested in node.

import { IDLE } from './shared.js';

const MODEL = { taxi: ['Taxi', 1], van: ['Van', 1], sedan: ['Car', 1], suv: ['Car', 1.1], 'suv-luxury': ['Luxury car', 1.8], 'hatchback-sports': ['Sports car', 1.6], truck: ['Truck', 1.1], delivery: ['Delivery van', 1.2], 'delivery-flat': ['Truck', 1.1], police: ['Police car', 2.2], 'garbage-truck': ['Garbage truck', 1.6], ambulance: ['Ambulance', 2.6], firetruck: ['Fire engine', 2.8], 'truck-flat': ['Tow truck', 1.4] };
const PROP = { 'custom/hydrant': ['Hydrant', 900], 'custom/bin': ['Bin', 90], 'cars/cone': ['Cone', 30], 'cars/box': ['Crate', 60], 'roads/construction-barrier': ['Barrier', 180], 'roads/construction-light': ['Warning light', 240] };
const round = n => Math.max(10, Math.round(n / 10) * 10);

export class Wanted {
  /** report(amount, victim) is told about every charge, so the police can react if one of them saw it. */
  constructor(report = () => {}) { this.report = report; this.clear(); }
  get debt() { return Math.max(0, -this.money); }
  // `own` is what this player alone has broken since their last delivery. It is what the police go by, and it is never shown
  clear() { this.money = this.time = this.parcels = this.total = this.own = 0; this.still = 1e9; this.t = 0; this.last = new Map(); this.log = {}; this.rubs = new Map(); }
  /** The run is timed from the moment the player sets off until they are caught. Standing about does not count. */
  tick(dt, moving) { this.t += dt; if (this.frozen || this.shared) return; this.still = moving ? 0 : this.still + dt; if (this.still < IDLE) this.time += dt; }
  /** Playing together: the counters belong to everybody. */
  follow(c) { if (this.frozen) return; this.shared = true; this.money = c.money; this.total = c.total; this.parcels = c.parcels; this.time = c.time; }
  charge(label, amount, victim = null, told = amount) {
    if (this.frozen || this.shield || !(amount > 0)) return 0; this.money -= amount; this.total += amount; this.own += amount; this.log[label] = (this.log[label] || 0) + 1; this.onCharge?.(amount);
    this.report(told, victim); return amount;
  }
  /** A delivery wipes out whatever is owed. */
  settle() { if (this.frozen) return; this.parcels++; this.money = this.own = 0; this.rubs.clear(); this.report(0); }
  /** One knock is one charge, even if the bodies stay in contact for a few frames. */
  fresh(key, gap) { if (this.t - (this.last.get(key) ?? -9) < gap) return false; this.last.set(key, this.t); if (this.last.size > 300) this.last.clear(); return true; }

  /** How much of a collision is the player's doing: their share of the closing speed. */
  static share(me, c) { const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz) || 1, mine = (me.vx * dx + me.vz * dz) / d, theirs = -(c.vx * dx + c.vz * dz) / d; return mine < 1 ? 0 : Math.min(1, mine / Math.max(.1, mine + theirs)); }
  vehicle(id, key, power, share = 1, victim = null) { if (power < 2.2 || share < .15 || !this.fresh(key, .45)) return 0; const [name, value] = MODEL[id.split('/').pop()] || ['Car', 1]; return this.charge(name, round(power ** 1.6 * 12 * value * share), victim); }
  building(power) { if (power < 3 || !this.fresh('wall', .4)) return 0; return this.charge('Property', round(power ** 1.5 * 8)); }
  /** Damage that goes on and on: charged by the metre for as long as it lasts. */
  grind(label, dollars, victim = null) {
    if (this.frozen || this.shield || !(dollars > 0)) return 0; let r = this.rubs.get(label); if (!r || this.t - r.t > 1) this.rubs.set(label, r = { owed: 0, sum: 0, told: 0 }); r.t = this.t; r.owed += dollars; const n = Math.floor(r.owed / 10) * 10; if (!n) return 0;
    r.owed -= n; r.sum += n; const tell = r.sum - r.told >= 300; if (tell) r.told = r.sum; return this.charge(label, n, victim, tell ? 300 : 0);
  }
  scrape(metres) { return this.grind('Scraping', metres * 22); }
  /** Shoving another vehicle along in front of the car. */
  drag(id, metres, victim = null) { return this.grind('Dragging', metres * 45 * (MODEL[id.split('/').pop()] || ['Car', 1])[1], victim); }
  prop(id) { return this.charge(...(PROP[id] || ['Street furniture', 120])); }
}
