// The line to everybody else in the city. No rendering, so it can be tested in node.
// Every player's game runs the traffic and police around its own car and shows the others where they are;
// cars that somebody else is running appear here as guests: they are followed, not simulated.
import { pack, unpack, F, M, VERSION, IDLE } from './shared.js';

const NEAR = 280, MOST = 100, turn = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI, HUGE = 2e6;
export class Net {
  /** hooks: hello, state, stock, refused, bust, sold, event, trains; kinds: the sizes of every type of vehicle */
  constructor(url, kinds, hooks = {}, { Socket = globalThis.WebSocket, now = () => Date.now() } = {}) {
    Object.assign(this, { url, kinds, hooks, Socket, now, id: 0, on: false, players: new Map(), guests: new Map(), ignored: new Map(), skew: null, seq: 0, flight: [], owed: 0, state: null, wait: 1, next: 0, owedAt: 0, epoch: 0, hold: 0, beat: 0, hidden: false });
    if (url && Socket) this.dial();
  }
  dial() {
    this.redial = null; let ws; try { ws = new this.Socket(`${this.url}?v=${VERSION}`); } catch { return this.again(); } this.ws = ws; ws.binaryType = 'arraybuffer';
    ws.onmessage = e => { if (ws !== this.ws) return; if (typeof e.data === 'string') this.hear(JSON.parse(e.data)); else this.frames(new Uint8Array(e.data)); };
    ws.onclose = () => this.lost(ws); ws.onerror = () => {};
  }
  lost(ws) { if (ws !== this.ws) return; const was = this.on; this.on = false; this.ws = null; this.players.clear(); this.guests.clear(); this.flight = []; this.owed = 0; if (was) this.hooks.gone?.(); this.again(); }
  /** Lost the line: the game carries on alone and tries again now and then. */
  again() { this.wait = Math.min(60, this.wait * 1.8); this.redial = setTimeout(() => this.dial(), this.wait * (700 + Math.random() * 600)); this.redial.unref?.(); }
  leave() { clearTimeout(this.redial); const ws = this.ws; this.ws = null; this.on = false; ws?.close(); }
  say(m) { if (this.on && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  /** Seconds on the city's own clock, the same for everybody; null while playing alone. */
  get clock() { return this.on ? (this.now() + this.skew) / 1000 - 1.7e9 : null; }

  // ---- the counters
  /** What the counters say, with the player's own damage that the server has not confirmed yet. */
  get counters() { const s = this.state, open = this.owed + this.flight.reduce((n, f) => n + (f.e === s.e ? f.a : 0), 0); return { money: s.m - open, total: s.d + open, parcels: s.p, time: s.c, rolling: !!s.g }; }
  charge(a) { if (!this.on) return; this.owed += a; }
  pay() { if (!this.owed) return; const f = { t: 'd', a: this.owed, e: this.epoch, q: ++this.seq }; this.flight.push(f); this.owed = 0; this.say(f); }
  /** A parcel delivered or an arrest: until the server has heard, what it says about the counters is out of date. */
  expect(change) { this.owed = 0; this.flight = []; this.hold = this.now() + 1500; this.after = ++this.epoch; this.state = { ...this.state, m: 0, e: this.epoch, ...change }; }
  take(id) { this.say({ t: 'take', id }); }
  drop() { this.pay(); this.say({ t: 'drop' }); this.expect({ p: this.state.p + 1 }); }
  bust() { this.pay(); this.say({ t: 'bust', r: this.state.r }); this.expect({ d: 0, p: 0, c: 0, g: 0, r: this.state.r + 1 }); }

  hear(m) {
    const h = this.hooks;
    if (m.t === 'hi') { this.on = true; this.wait = 1; this.id = m.id; this.skew = m.now - this.now(); this.seq = this.owed = this.hold = 0; this.flight = []; this.state = m.s; this.epoch = m.s.e; h.hello?.(m); h.state?.(m.s); h.stock?.(m.o, null); if (m.tr) h.trains?.(m.tr); }
    else if (m.t === 's') {
      this.skew = Math.max(this.skew - .5, m.now - this.now()); this.flight = this.flight.filter(f => f.q > m.a); if (this.hold > this.now() && m.e < this.after) return;   // from before the last delivery or arrest
      this.hold = 0; if (m.e !== this.epoch) { this.epoch = m.e; this.owed = 0; } this.state = m; h.state?.(m);
    }
    else if (m.t === 'o') h.stock?.(m.add, m.del); else if (m.t === 'no') h.refused?.(m.id); else if (m.t === 'bust') { if (m.by !== this.id) h.bust?.(m.last); } else if (m.t === 'tr') h.trains?.(m); else if (m.t === 'out') this.forget(m.id); else if (m.t === 'x') h.event?.(m);
  }
  forget(id) { this.players.delete(id); for (const [k, g] of this.guests) if (g.by === id) this.guests.delete(k); }

  // ---- hearing where everybody is
  frames(b) {
    if (b[0] !== 1) return; for (let i = 1; i + 3 < b.length;) { const id = b[i], len = b[i + 1] << 8 | b[i + 2]; i += 3; this.seen(id, unpack(b.subarray(i, i + len))); i += len; }
  }
  /** Take in a new report; what is shown catches up with it smoothly. */
  follow(g, q, fresh) { g.to = { x: q.x, y: q.y, z: q.z, yaw: q.yaw, vx: q.vx, vz: q.vz, w: q.w, pitch: q.pitch, roll: q.roll || 0 }; g.heard = this.t || 0; if (fresh || Math.hypot(q.x - g.x, q.z - g.z) > 14 || Math.abs(q.y - g.y) > 5) Object.assign(g, g.to); }
  seen(id, { p, cars }) {
    let o = this.players.get(id); const fresh = !o; if (fresh) this.players.set(id, o = { id, player: true, half: 2, wide: .95, mass: 1.25, drift: 0, role: 'player', state: 'player', type: 0, get speed() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); } });
    this.follow(o, p, fresh); Object.assign(o, { braking: !!(p.flags & M.brake), airborne: !!(p.flags & M.air), parcel: !!(p.flags & M.parcel), grass: !!(p.flags & M.grass), taken: !!(p.flags & M.taken), steer: p.steer, slip: p.slip, squeal: p.squeal, yawRate: p.w, drift: Math.min(1, Math.abs(p.slip) / 6) });
    for (const q of cars) {
      const key = id * 65536 + q.id + (q.flags & F.parked ? 32768 : 0), f = q.flags, kind = this.kinds[q.type]; if (!kind) continue; if (this.ignored.get(key) > (this.t || 0)) continue;
      if (f & F.parked) { this.hooks.parked?.(id, q); continue; }
      let g = this.guests.get(key); const first = !g; if (first) this.guests.set(key, g = { id: HUGE + key, key, by: id, theirs: q.id, guest: true, half: kind.half, wide: kind.wide, mass: kind.mass, sf: 0, sb: 0, sideT: 0, roll: 0, acc: 0 });
      this.follow(g, q, first); Object.assign(g, { type: q.type, role: kind.role || 'car', state: f & F.crash ? 'crash' : 'guest', brake: !!(f & F.brake), blink: f & F.left ? 1 : f & F.right ? -1 : 0, beacon: !!(f & F.beacon), siren: !!(f & F.siren), hazard: !!(f & F.hazard), beaten: !!(f & F.beaten), wreck: !!(f & F.wreck), hunting: !!(f & F.hunting), post: !!(f & F.post), burn: q.burn });
    }
  }
  /** Move everyone along between reports: straight on, bending the way they were turning, and easing over to where they were last said to be. */
  glide(g, dt) {
    const q = g.to, c = Math.cos(q.w * dt), s = Math.sin(q.w * dt), stale = (this.t - g.heard) > .5; if (stale) { const k = Math.exp(-4 * dt); q.vx *= k; q.vz *= k; q.w *= k; } else { const vx = q.vx * c + q.vz * s; q.vz = q.vz * c - q.vx * s; q.vx = vx; }
    q.x += q.vx * dt; q.z += q.vz * dt; q.yaw += q.w * dt; const k = 1 - Math.exp(-11 * dt), y0 = g.y; g.x += q.vx * dt; g.z += q.vz * dt; g.yaw += q.w * dt;
    g.x += (q.x - g.x) * k; g.z += (q.z - g.z) * k; g.y += (q.y - g.y) * k; g.yaw += turn(q.yaw - g.yaw) * k; g.pitch += (q.pitch - g.pitch) * k; g.roll += (q.roll - g.roll) * k; g.vx += (q.vx - g.vx) * k; g.vz += (q.vz - g.vz) * k; g.w = q.w; g.v = Math.hypot(g.vx, g.vz); g.vy = (g.y - y0) / dt;
  }
  step(dt) {
    this.t = (this.t || 0) + dt; for (const [id, o] of this.players) { if (this.t - o.heard > 12) this.forget(id); else this.glide(o, dt); } for (const [k, g] of this.guests) { if (this.t - g.heard > .7) this.guests.delete(k); else this.glide(g, dt); }
    if (this.ignored.size > 60) for (const [k, t] of this.ignored) if (t < this.t) this.ignored.delete(k); if (this.on && this.state?.g) this.state.c += dt;
  }
  /** Is another player close to this spot? */
  close(p, r) { for (const o of this.players.values()) if (Math.abs(o.x - p.x) < r && Math.abs(o.z - p.z) < r && Math.abs(o.y - p.y) < 40) return true; return false; }
  /** The player has run into somebody else's car: from now on it is run from here. */
  claim(g) { this.guests.delete(g.key); this.ignored.set(g.key, (this.t || 0) + 2.5); this.say({ t: 'x', to: g.by, k: 'mine', i: g.theirs }); }

  // ---- telling them where we are
  /** me: the player's car; cars and parked: everything this game is running. Often when somebody is near, seldom when nobody is. */
  report(me, cars, parked, now = this.now(), force = false) {
    if (this.on && this.ws.readyState > 1) this.lost(this.ws); if (!this.on || this.hidden) return false; if (this.owed && now - this.owedAt > 180) { this.owedAt = now; this.pay(); }
    const near = this.close(me, 520), moving = Math.abs(me.speed) > 1, gap = near ? moving || cars.length ? 100 : 400 : this.players.size ? moving ? 250 : 1000 : moving ? 800 : 5000; if (!force && now - this.next < gap) return false; this.next = now; this.beat++;
    const list = []; if (near) {
      const from = c => { let d = 1e9; for (const o of this.players.values()) d = Math.min(d, Math.hypot(o.x - c.x, o.z - c.z)); return d; };
      for (const c of cars) { const d = from(c); if (d < NEAR) list.push([d, { ...c, id: c.id & 32767, w: c.w || 0, flags: (c.brake && F.brake) | (c.blink > 0 && F.left) | (c.blink < 0 && F.right) | (c.beacon && F.beacon) | (c.siren && F.siren) | ((c.hazard || c.warn) && F.hazard) | (c.state === 'crash' && F.crash) | (c.beaten && F.beaten) | (c.wreck && F.wreck) | (c.hunting && F.hunting) | (c.post && F.post) }]); }
      parked.forEach((c, i) => { if (!c.moved || c.by || c.gone || c.state !== 'parked' || c.asleep && this.beat % 10) return; const d = from(c); if (d < NEAR) list.push([d, { ...c, id: i, w: c.w || 0, flags: F.parked | (c.asleep && F.asleep) | (c.wreck && F.wreck) }]); });
      list.sort((a, b) => a[0] - b[0]); list.length = Math.min(list.length, MOST);
    }
    this.ws.send(pack({ x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, roll: me.roll, vx: me.vx, vz: me.vz, w: me.yawRate, steer: me.steer, slip: me.slip, squeal: me.squeal, flags: (me.braking && M.brake) | (me.airborne && M.air) | (me.parcel && M.parcel) | (moving && M.moving) | (me.kind === 'grass' && M.grass) | (me.taken && M.taken) }, list.map(l => l[1]))); return true;
  }
}
export { IDLE };
