// What deliveries earn: after each one the player picks one upgrade out of three. This keeps what they have, which key works what, how
// much charge is left and what may be offered. No rendering, so it can be tested in node.

/** most: how often it can be picked. key: it is worked with a number key. needs: only offered to somebody who has that one. */
export const UPGRADES = {
  engine: { name: ['Engine'], say: ['More speed'], most: 3, kind: 'drive' },
  nitro: { name: ['Nitro'], say: ['A burst of', 'speed'], more: ['Burns', 'longer'], most: 3, key: true, kind: 'drive' },
  drift: { name: ['Drift', 'boost'], say: ['Slides kick', 'you on'], more: ['A bigger', 'kick'], most: 3, kind: 'drive' },
  springs: { name: ['Springs'], say: ['Hop over', 'traffic'], more: ['Hop higher'], most: 3, key: true, kind: 'drive' },
  glider: { name: ['Glider'], say: ['Steer in', 'the air'], more: ['Glide', 'further'], most: 3, key: true, needs: 'springs', kind: 'drive' },
  bull: { name: ['Bull bar'], say: ['Hits send', 'cars flying'], more: ['Hit harder'], most: 3, kind: 'smash' },
  shock: { name: ['Shock', 'wave'], say: ['Land and', 'clear a ring'], more: ['A wider', 'ring'], most: 3, needs: 'springs', kind: 'smash' },
  pinball: { name: ['Pinball'], say: ['Hits set off', 'more hits'], more: ['Longer', 'chains'], most: 3, kind: 'smash' },
  ball: { name: ['Wrecking', 'ball'], say: ['Swings', 'behind you'], more: ['A heavier', 'ball'], most: 3, kind: 'smash' },
  oil: { name: ['Oil slick'], say: ['Cars behind', 'spin out'], more: ['One more', 'puddle'], most: 3, key: true, kind: 'escape' },
  emp: { name: ['EMP horn'], say: ['Stalls police', 'close by'], more: ['Reaches', 'further'], most: 3, key: true, kind: 'escape' },
  express: { name: ['Express'], say: ['Beat the clock', 'for two picks'], most: 1, kind: 'work' },
};
export const IDS = Object.keys(UPGRADES), CARDS = 3, KEYS = 4;   // KEYS: how many can be worked with a number key, on 1, 2, 3 and 4
const GROW = true;   // with every key taken, may the upgrades on them still go up a level?
// By level, starting with none
export const N = {
  top: [0, 4, 8, 12], zeal: [1, 1.15, 1.3, 1.45],                               // engine: metres a second on top, share of pull
  tank: [0, 1.8, 2.6, 3.4], thrust: 17, over: [0, 12, 15, 18],                  // nitro: seconds in a full bottle, push, how far past the engine's top speed it goes
  kick: [0, 5.5, 8, 10.5],                                                      // drift boost: metres a second for a long slide
  hop: [0, 15, 18, 21], wind: [0, 3, 2.4, 1.8],                                 // springs: speed upwards, seconds until the next hop
  heft: [1.25, 1.9, 2.6, 3.6], shove: [0, .3, .5, .75],                         // bull bar: weight in a collision, extra speed for whoever is hit
  ring: [0, 11, 14, 17],                                                        // shockwave: metres
  links: [0, 2, 4, 7],                                                          // pinball: cars in a chain after the first
  oil: 10, slick: 16,                                                           // oil: seconds to refill one puddle, and how long one lies there
  emp: [0, 45, 65, 85], stall: [0, 4, 5.5, 7],                                  // EMP: metres, seconds
  slide: .35, air: .3, miss: .18,                                               // what refills the nitro: a second of sliding, a second in the air, a near miss
  spare: 10, pace: 20,                                                          // Express: seconds to get going, and metres of road for every second after that
};

export class Upgrades {
  constructor(random = Math.random) { this.random = random; this.clear(); }
  /** An arrest takes everything. */
  clear() { this.levels = Object.fromEntries(IDS.map(id => [id, 0])); this.keys = []; this.charge = { nitro: 0, springs: 0, glider: 1, oil: 0, emp: 0 }; this.pending = 0; this.offer = null; this.rerolled = false; this.burning = this.lit = 0; this.clock = null; this.epoch = (this.epoch || 0) + 1; }
  has(id) { return this.levels[id]; }
  get any() { return IDS.some(id => this.levels[id]); }
  /** All levels in one short word, for the other players. */
  get code() { return IDS.map(id => this.levels[id]).join(''); }
  /** A game that is a version older or newer may know fewer or more of them. */
  static read(code) { return typeof code === 'string' && /^[0-3]{1,64}$/.test(code) ? Object.fromEntries(IDS.map((id, i) => [id, +code[i] || 0])) : null; }

  // ---- picking
  /** What could be on a card right now. With all the keys taken: only what needs no new one, for the rest of the run. */
  open() { const full = this.keys.length >= KEYS; return IDS.filter(id => { const u = UPGRADES[id], n = this.levels[id]; return n < u.most && (!u.needs || this.levels[u.needs]) && !(full && u.key && !(n && GROW)); }); }
  /** Up to three different ones; those in `not` only when there is nothing else. */
  deal(not = []) {
    const shuffle = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }, open = this.open();
    return [...shuffle(open.filter(id => !not.includes(id))), ...shuffle(open.filter(id => not.includes(id)))].slice(0, CARDS);
  }
  next() { this.rerolled = false; const l = this.pending > 0 ? this.deal() : []; this.offer = l.length ? l : null; if (!this.offer) this.pending = 0; }
  /** A parcel has been set down: one pick, or two if Express was beaten. Returns true if it was. */
  deliver() { const won = this.clock ? this.clock.left > 0 : false; this.clock = null; this.pending += won ? 2 : 1; if (this.levels.emp) this.charge.emp = 1; if (!this.offer) this.next(); return won; }
  choose(i) {
    const id = this.offer?.[i]; if (!id) return null; const first = !this.levels[id]++; if (first && UPGRADES[id].key) this.keys.push(id);
    if (id === 'oil') this.charge.oil = this.levels.oil; else if (id in this.charge) this.charge[id] = 1; this.pending--; this.next(); return id;
  }
  /** Worth offering only if it would show something new. */
  get canReroll() { return !!this.offer && !this.rerolled && this.open().length > this.offer.length; }
  reroll() { if (!this.canReroll) return false; this.offer = this.deal(this.offer); this.rerolled = true; return true; }

  // ---- using
  /** Which upgrade the number key n (from 1) works. */
  on(n) { return this.keys[n - 1] || null; }
  /** How full it is, 0..1, and how many uses are ready. */
  full(id) { return id === 'oil' ? this.charge.oil % 1 || (this.charge.oil >= this.levels.oil ? 1 : 0) : this.charge[id]; }
  ready(id) { return id === 'nitro' ? this.charge.nitro > .04 : id === 'glider' ? true : this.charge[id] >= 1; }
  spend(id) { if (!this.levels[id] || !this.ready(id)) return false; if (id === 'springs' || id === 'emp') this.charge[id] = 0; else if (id === 'oil') this.charge.oil--; return true; }
  /** Nitro burns for as long as the key is down, and a tap is still worth something. */
  light() { if (!this.levels.nitro || !this.ready('nitro')) return false; this.burning = 1; this.lit = .5; return true; }
  douse() { this.burning = 0; }
  get fire() { return this.levels.nitro > 0 && this.charge.nitro > 0 && (this.burning > 0 || this.lit > 0); }
  fill(share) { if (this.levels.nitro) this.charge.nitro = Math.min(1, this.charge.nitro + share); }
  step(dt, sliding = false, flying = false) {
    const { levels: l, charge: c } = this; if (this.clock) this.clock.left -= dt;
    if (l.nitro) { if (this.fire) { this.lit -= dt; c.nitro -= dt / N.tank[l.nitro]; if (c.nitro <= 0) c.nitro = this.burning = this.lit = 0; } else { this.lit = 0; if (sliding) this.fill(N.slide * dt); else if (flying) this.fill(N.air * dt); } }
    if (l.springs) c.springs = Math.min(1, c.springs + dt / N.wind[l.springs]); if (l.oil) c.oil = Math.min(l.oil, c.oil + dt / N.oil);
  }

  // ---- Express
  /** The parcel is on the roof, with this many metres of road to go. */
  start(metres) { this.clock = this.levels.express && metres < 1e8 ? { left: N.spare + metres / N.pace, all: N.spare + metres / N.pace } : null; }
  stop() { this.clock = null; }
}
