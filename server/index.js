// The city's server: one Durable Object holds the world everybody drops into.
// It keeps the shared counters and parcels, and passes cars along to whoever is close enough to see them.
import { DurableObject } from 'cloudflare:workers';
import { World, VERSION, ME, M } from '../src/shared.js';
import { PLACES } from '../src/places.js';

const FULL = 32, ROOMS = 4, NEAR = 460, FLUSH = 50, SAVE = 5000, QUIET = 12000, FRESH = 120000;
const HOME = /^https:\/\/anaydbcp\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
  async fetch(req, env) {
    const url = new URL(req.url); if (url.pathname !== '/world') return new Response('City Drive', { status: url.pathname === '/' ? 200 : 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 }); if (!HOME.test(req.headers.get('Origin') || '')) return new Response('not from here', { status: 403 });
    if (url.searchParams.get('v') !== String(VERSION)) return new Response('please reload', { status: 409 });
    // Everybody shares the first city. Another one opens only once it is full
    for (let i = 1; i <= ROOMS; i++) { const res = await env.CITY.get(env.CITY.idFromName(`city-${VERSION}-${i}`)).fetch(req); if (res.status !== 503) return res; }
    return new Response('full', { status: 503 });
  },
};

export class City extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.people = new Map(); this.fresh = new Set(); this.trains = null; this.timer = this.saver = null; this.sent = '';
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get('world'); this.world = new World(PLACES, { saved }); this.left = await ctx.storage.get('left') ?? 0;
      for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.people.set(ws, this.person(ws, a)); }
    });
  }
  person(ws, { id, job = null }) { return { ws, id, job, p: null, frame: null, seen: 0, away: true, ack: 0, budget: 60, at: Date.now(), dirty: true }; }
  here() { return [...this.people.values()].filter(q => !q.away && q.p); }

  async fetch() {
    if (this.people.size >= FULL) return new Response('full', { status: 503 });
    const now = Date.now(), w = this.world; if (!this.people.size && this.left && now - this.left > FRESH) w.bust();   // nobody has been here for a while: a new run
    const ids = new Set([...this.people.values()].map(q => q.id)); let id = 1; while (ids.has(id)) id++;
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ id }); const q = this.person(ws, { id }); this.people.set(ws, q); w.fill(this.crowd());
    this.tell(ws, { t: 'hi', id, now, s: this.state(q), o: w.list(), tr: this.trains }); this.keep(); return new Response(null, { status: 101, webSocket: client });
  }

  // ---- talking
  tell(ws, m) { try { ws.send(typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m)); } catch { /* already gone */ } }
  all(m, but = null) { m = JSON.stringify(m); for (const q of this.people.values()) if (q !== but) this.tell(q.ws, m); }
  state(q) { const w = this.world, now = Date.now(); return { m: w.money, d: w.total, p: w.parcels, c: Math.round(w.time * 100) / 100, g: w.rolling(now) ? 1 : 0, e: w.epoch, r: w.run, a: q.ack }; }
  crowd() { return this.here().map(q => ({ ...q.p, job: q.job })); }
  /** Restock, and tell everybody what has changed since the last time. */
  stock(gone = []) { const w = this.world, was = w.next; w.fill(this.crowd()); const add = w.list().filter(o => o[0] >= was); if (add.length || gone.length) { this.all({ t: 'o', add, del: gone }); this.keep(); } }
  carry(q, job) { q.job = job; q.ws.serializeAttachment({ id: q.id, job }); }
  soon() { this.timer ??= setTimeout(() => { this.timer = null; this.flush(); }, FLUSH); }
  keep() { this.saver ??= setTimeout(() => { this.saver = null; this.ctx.storage.put('world', this.world.save()); }, SAVE); }

  async webSocketMessage(ws, data) {
    const q = this.people.get(ws); if (!q) return; const now = Date.now(); q.budget = Math.min(80, q.budget + (now - q.at) * .04); q.at = now; if ((q.budget -= 1) < 0) { ws.close(1008, 'too much'); return this.gone(ws); }
    if (typeof data !== 'string') { const b = new Uint8Array(data); if (b[0] === 1 && b.length >= ME + 2 && b.length < 2600) this.moved(q, b, now); return; }
    if (data.length > 2000) return; let m; try { m = JSON.parse(data); } catch { return; } if (m && typeof m === 'object') this.said(q, m);
  }
  moved(q, b, now) {
    const v = new DataView(b.buffer, b.byteOffset); q.p = { x: v.getInt16(1) / 40, y: v.getInt16(3) / 100, z: v.getInt16(5) / 40 }; q.frame = b; q.seen = now; const back = q.away; q.away = false; if (back) this.stock();
    if (b[17] & M.moving) { const w = this.world, was = w.rolling(now); w.drive(now); if (!was) this.news(); this.keep(); }
    if (this.people.size > 1) { this.fresh.add(q); this.soon(); } if (now - (this.told || 0) > 2500) this.news();
  }
  near(q, i, reach = 70) { const a = PLACES[i]; return a && q.p && Math.hypot(a[0] - q.p.x, a[2] - q.p.z) < reach && Math.abs(a[1] - q.p.y) < 12; }
  said(q, m) {
    const w = this.world;
    if (m.t === 'd') { q.ack = m.q | 0; q.dirty = true; if (w.charge(m.a, m.e)) this.news(); else this.soon(); }
    else if (m.t === 'take') { const o = w.offers.get(m.id); if (!o || q.job !== null || !this.near(q, o[0])) return this.tell(q.ws, { t: 'no', id: m.id }); w.take(m.id); this.carry(q, o[1]); this.stock([m.id]); }
    else if (m.t === 'drop') { if (q.job === null || !this.near(q, q.job)) { this.news(q); return; } this.carry(q, null); w.settle(); this.stock(); this.news(); }
    else if (m.t === 'carry') { if (q.job === null && Number.isInteger(m.to) && PLACES[m.to]) this.carry(q, m.to); }   // came back with a parcel on the roof
    else if (m.t === 'lost') this.carry(q, null);
    else if (m.t === 'bust') { this.carry(q, null); const last = w.money < 0 && w.bust(m.r); if (last) this.all({ t: 'bust', by: q.id, last }); this.stock(); this.news(); }
    else if (m.t === 'away') { q.away = true; this.fresh.delete(q); this.all({ t: 'out', id: q.id }, q); }
    else if (m.t === 'tr') { if (Array.isArray(m.l) && m.l.length < 30) { this.trains = { l: m.l, now: Date.now() }; this.all({ t: 'tr', ...this.trains }, q); } }
    else if (m.t === 'x') {   // something for one player, or for everybody close by
      const { to, ...rest } = m, text = JSON.stringify({ ...rest, by: q.id }); for (const o of this.people.values()) if (o !== q && !o.away && (to ? o.id === to : o.p && q.p && Math.hypot(o.p.x - q.p.x, o.p.z - q.p.z) < 200)) this.tell(o.ws, text);
    }
  }
  /** The counters have changed: everybody hears with the next round. */
  news(q = null) { for (const o of q ? [q] : this.people.values()) o.dirty = true; if (!q) this.told = Date.now(); this.keep(); this.soon(); }

  flush() {
    const now = Date.now(); for (const q of this.here()) if (now - q.seen > QUIET) { q.away = true; this.all({ t: 'out', id: q.id }, q); }
    for (const q of this.people.values()) {
      if (q.dirty) { q.dirty = false; this.tell(q.ws, { t: 's', now, ...this.state(q) }); } if (q.away) continue; const parts = []; let n = 1;
      for (const o of this.fresh) { if (o === q || o.away) continue; const close = q.p && Math.hypot(o.p.x - q.p.x, o.p.z - q.p.z) < NEAR, body = o.frame.subarray(1, close ? o.frame.length : ME + 1); parts.push([o.id, body, close]); n += 3 + body.length + (close ? 0 : 1); }
      if (!parts.length) continue; const b = new Uint8Array(n); b[0] = 1; let i = 1; for (const [id, body, close] of parts) { const len = body.length + (close ? 0 : 1); b[i] = id; b[i + 1] = len >> 8; b[i + 2] = len & 255; b.set(body, i + 3); i += 3 + len; } this.tell(q.ws, b);
    }
    this.fresh.clear();
  }

  gone(ws) {
    const q = this.people.get(ws); if (!q) return; this.people.delete(ws); this.fresh.delete(q); this.all({ t: 'out', id: q.id });
    if (!this.people.size) { this.left = Date.now(); this.ctx.storage.put('left', this.left); this.ctx.storage.put('world', this.world.save()); }
  }
  async webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed already */ } }
  async webSocketError(ws) { this.gone(ws); }
}
