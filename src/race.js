// Two players, one finish line. No rendering, so it can be tested in node.
// The two games settle a race between themselves: one proposes a start, a finish and a moment on the city's clock, the other says yes or no,
// and whoever crosses the line reports when. The earlier time wins, so a slow connection never hands anybody the race.
import { Courier } from './courier.js';
import { pointOn, LANE } from './traffic.js';

const REACH = 12, KEEP = 15, SHORT = 650, LONG = 1250, LEAD = 4.4, REST = 4, WHOLE = Number.isInteger;
export class Race {
  /** hooks: say(message), clock() -> seconds shared by everybody or null, id() -> this player, busy() -> no time for a race, begin(pose), end(result) */
  constructor(courier, hooks, random = Math.random) { Object.assign(this, { courier, hooks, random, on: null, asked: null, offer: null, cool: 0 }); }
  /** Not to be challenged right now. */
  get taken() { return !!(this.on || this.asked || this.cool > 0 || this.hooks.busy()); }
  /** Held on the line until the countdown is over. */
  get held() { return !!this.on && this.hooks.clock() < this.on.at; }
  /** 3, 2, 1, or 0 when there is nothing to count. */
  get count() { const left = this.on ? this.on.at - this.hooks.clock() : 0; return left > 0 && left <= 3 ? Math.ceil(left) : 0; }

  // ---- the course: from a straight close by to somewhere a good drive away, the same way round for both
  course(me) {
    const { places } = this.courier, near = places.map((p, i) => [Math.hypot(p.x - me.x, (p.y - me.y) * 4, p.z - me.z), i]).sort((a, b) => a[0] - b[0]).slice(0, 10);
    for (const [, a] of near) for (const lane of [...places[a].lanes.keys()].sort(() => this.random() - .5)) {
      const l = places[a].lanes[lane], far = this.courier.spread([[l, l.len / 2]]), ends = []; places.forEach((p, i) => { const d = Math.min(...p.lanes.map(q => (far.get(q) ?? 1e9) + p.s)); if (d > SHORT && d < LONG && Math.hypot(p.x - places[a].x, p.z - places[a].z) > 220) ends.push(i); });
      if (ends.length) return { a, lane, b: ends[Math.floor(this.random() * ends.length)] };
    }
    return null;
  }
  /** Side by side across the road, noses on the same line. */
  pose(a, lane, side) { const p = this.courier.places[a], l = p.lanes[lane], q = pointOn(l, l.len / 2, {}), n = Math.hypot(q.dx, q.dz) || 1, ux = q.dx / n, uz = q.dz / n; return { x: p.x + uz * LANE * side, y: p.y, z: p.z - ux * LANE * side, yaw: Math.atan2(ux, uz) }; }

  // ---- agreeing on it
  ask(me) {
    if (this.offer === null || this.taken || this.hooks.clock() === null) return false; const c = this.course(me); if (!c) return false;
    this.asked = { ...c, to: this.offer, at: this.hooks.clock() + LEAD, t: 0 }; this.hooks.say({ to: this.offer, s: 'go', a: c.a, l: c.lane, b: c.b, at: this.asked.at }); this.offer = null; return true;
  }
  begin(rival, { a, lane, b, at }) {
    this.asked = this.offer = null; const site = this.courier.places[b]; this.on = { rival, site, at, mine: null, wait: 0, missing: 0, pose: this.pose(a, lane, this.hooks.id() < rival ? 1 : -1) }; this.courier.course = site; this.courier.target = this.courier.trail = null; this.courier.think = 0; this.hooks.begin(this.on.pose);
  }
  end(result) { if (!this.on) return; this.on = null; this.cool = REST; this.courier.course = this.courier.target = this.courier.trail = this.courier.inside = null; this.courier.think = 0; this.hooks.end(result); }
  /** This player is leaving or has lost the line. */
  quit() { if (this.on) this.hooks.say({ to: this.on.rival, s: 'quit' }); this.asked = this.offer = null; this.end(null); }

  hear(m, me, players) {
    const now = this.hooks.clock(), R = this.on, { places } = this.courier; if (now === null) return;
    if (m.s === 'go') {
      const o = players.get(m.by), fair = WHOLE(m.a) && WHOLE(m.b) && WHOLE(m.l) && m.a !== m.b && places[m.a]?.lanes[m.l] && places[m.b] && m.at > now + 1 && m.at < now + 8 && o && Math.hypot(o.x - me.x, o.z - me.z) < 45;
      if (this.asked?.to === m.by) { if (m.by > this.hooks.id()) return; this.asked = null; }   // both pressed at once: the lower number's course counts
      if (!fair || this.taken) return this.hooks.say({ to: m.by, s: 'no' }); this.hooks.say({ to: m.by, s: 'ok' }); this.begin(m.by, { a: m.a, lane: m.l, b: m.b, at: m.at });
    } else if (m.s === 'ok') { if (this.asked?.to === m.by) this.begin(m.by, this.asked); else if (R?.rival !== m.by) this.hooks.say({ to: m.by, s: 'quit' }); }
    else if (m.s === 'no') { if (this.asked?.to === m.by) { this.asked = null; this.cool = 2; } }
    else if (!R || R.rival !== m.by) return;
    else if (m.s === 'done' && Number.isFinite(m.at)) { if (R.mine === null) { this.hooks.say({ to: m.by, s: 'lost' }); this.end('lose'); } else this.end(R.mine < m.at || R.mine === m.at && this.hooks.id() < m.by ? 'win' : 'lose'); }
    else if (m.s === 'lost') { if (R.mine !== null) this.end('win'); }
    else if (m.s === 'quit') this.end(now < R.at ? null : 'win');
  }

  step(dt, me, players) {
    const now = this.hooks.clock(); this.cool = Math.max(0, this.cool - dt); if (now === null) { this.asked = this.offer = null; if (this.on) this.end(null); return; }
    if (this.asked && (this.asked.t += dt) > 2) this.asked = null;
    const R = this.on; if (!R) {
      const d = o => o.taken || Math.abs(o.y - me.y) > 3 ? 1e9 : Math.hypot(o.x - me.x, o.z - me.z); let best = null, bd = REACH; if (!this.taken) for (const o of players.values()) { const k = d(o) - (o.id === this.offer ? KEEP - REACH : 0); if (k < bd) { bd = k; best = o.id; } } this.offer = best; return;
    }
    if (R.mine === null && now >= R.at && Courier.inside(R.site, me)) { R.mine = now; this.hooks.say({ to: R.rival, s: 'done', at: now }); }
    else if (R.mine !== null && (R.wait += dt) > 1.5) return this.end('win');   // no word from the other side
    R.missing = players.has(R.rival) ? 0 : R.missing + dt; if (R.missing > 2) return this.end(now < R.at ? null : 'win'); if (now > R.at + 300) this.end(null);
  }
}
