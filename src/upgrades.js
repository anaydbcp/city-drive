// What deliveries earn: after each one the player picks one upgrade out of three. This keeps what they have, which key works what, how
// much charge is left and what may be offered. No rendering, so it can be tested in node.

/** most: how often it can be picked. key: it is worked with a number key. needs: only offered to somebody who has that one. */
export const UPGRADES = {
  engine: { name: ['Engine'], say: ['More speed'], most: 3, kind: 'drive' },
  nitro: { name: ['Nitro'], say: ['A burst of', 'speed'], more: ['Burns', 'longer'], most: 3, key: true, kind: 'drive' },
  drift: { name: ['Drift', 'boost'], say: ['Slides kick', 'you on'], more: ['A bigger', 'kick'], most: 3, kind: 'drive' },
  springs: { name: ['Springs'], say: ['Hop over', 'traffic'], more: ['Hop higher'], most: 3, key: true, kind: 'drive' },
  glider: { name: ['Glider'], say: ['Down climbs', 'up dives'], more: ['Fly faster', 'and tighter'], most: 3, key: true, needs: 'springs', kind: 'drive' },
  bull: { name: ['Bull bar'], say: ['Hits send', 'cars flying'], more: ['Hit harder'], most: 3, kind: 'smash' },
  shock: { name: ['Shock', 'wave'], say: ['Land and', 'clear a ring'], more: ['A wider', 'ring'], most: 3, needs: 'springs', kind: 'smash' },
  pinball: { name: ['Pinball'], say: ['Hits set off', 'more hits'], more: ['Longer', 'chains'], most: 3, kind: 'smash' },
  ball: { name: ['Wrecking', 'ball'], say: ['Swings', 'behind you'], more: ['A heavier', 'ball'], most: 3, kind: 'smash' },
  oil: { name: ['Oil slick'], say: ['Cars behind', 'spin out'], more: ['One more', 'puddle'], most: 3, key: true, kind: 'escape' },
  emp: { name: ['EMP horn'], say: ['Stalls police', 'close by'], more: ['Reaches', 'further'], most: 3, key: true, kind: 'escape' },
  express: { name: ['Express'], say: ['Beat the clock', 'for two picks'], most: 1, kind: 'work' },
  burn: { name: ['After', 'burner'], say: ['Nitro lasts', 'at speed'], more: ['Lasts even', 'longer'], most: 3, needs: 'nitro', kind: 'drive' },
  tip: { name: ['Perfect', 'launch'], say: ['Hit gas as', 'you land'], more: ['A bigger', 'boost'], most: 3, kind: 'drive' },
  hill: { name: ['Downhill', 'demon'], say: ['Slopes give', 'more speed'], more: ['Faster', 'still'], most: 3, kind: 'drive' },
  twin: { name: ['Double', 'jump'], say: ['Hop again', 'in the air'], most: 1, needs: 'springs', kind: 'drive' },
  saw: { name: ['Saw', 'wheels'], say: ['Shove cars', 'beside you'], more: ['Longer', 'spikes'], most: 3, kind: 'smash' },
  volt: { name: ['Lightning'], say: ['Hits jump to', 'cars close by'], more: ['Jumps to', 'one more'], most: 3, kind: 'smash' },
  pair: { name: ['Second', 'ball'], say: ['One more on', 'its own chain'], most: 1, needs: 'ball', kind: 'smash' },
  whirl: { name: ['Hammer', 'spin'], say: ['Slide and it', 'circles you'], more: ['Circles', 'faster'], most: 3, needs: 'ball', kind: 'smash' },
  boom: { name: ['Volatile'], say: ['Wrecks', 'blow up'], more: ['Bigger', 'blasts'], most: 3, kind: 'smash' },
  snow: { name: ['Snowball'], say: ['Hits in a row', 'get stronger'], more: ['Grows', 'faster'], most: 3, kind: 'smash' },
  turret: { name: ['Turret'], say: ['Fires tennis', 'balls'], more: ['Fires', 'faster'], most: 3, kind: 'smash' },
  cut: { name: ['Shortcut'], say: ['Arrows lead', 'over jumps'], most: 1, needs: 'springs', kind: 'work' },
  dash: { name: ['Sideways', 'jets'], say: ['Dash to the', 'clear side'], more: ['Ready', 'sooner'], most: 3, key: true, kind: 'drive' },
  flip: { name: ['Handbrake', 'flip'], say: ['Turn round at', 'full speed'], more: ['Ready', 'sooner'], most: 3, key: true, kind: 'drive' },
  back: { name: ['Rewind'], say: ['Go back', '3 seconds'], more: ['Ready', 'sooner'], most: 3, key: true, kind: 'escape' },
  gate: { name: ['Portals'], say: ['Set two and', 'drive through'], more: ['Ready', 'sooner'], most: 3, key: true, kind: 'escape' },
  mine: { name: ['Mines'], say: ['Launch who', 'follows you'], more: ['One more', 'mine'], most: 3, key: true, kind: 'escape' },
  smoke: { name: ['Smoke', 'screen'], say: ['Police lose', 'sight of you'], more: ['Lasts', 'longer'], most: 3, key: true, kind: 'escape' },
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
  save: [0, .6, 1.1, 1.7],                                                      // Afterburner: how much longer the bottle lasts at full speed
  tip: [0, 6, 9, 12], timing: .24,                                              // Perfect launch: the kick, and how close to the landing the gas has to be pressed
  slope: [0, 14, 21, 28], fall: [0, 8, 12, 16],                                 // Downhill demon: push on a steep slope, metres a second past the top speed
  twin: .9,                                                                     // Double jump: share of the first hop
  spikes: [0, .9, 1.4, 1.9], shear: [0, 6, 8.5, 11],                            // Saw wheels: how far they reach, how hard they shove
  arcs: [0, 2, 3, 4], spark: [0, 11, 14, 17],                                   // Lightning: how many cars it jumps to, metres
  whirl: [0, 6.5, 8, 9.5],                                                      // Hammer spin: radians a second
  blast: [0, 7, 9, 11], fuse: .8,                                               // Volatile: metres, seconds until it goes off
  snow: [0, .1, .15, .2], row: 10, streak: 4,                                   // Snowball: extra for every hit in the row, the longest row, seconds it is remembered
  range: [0, 28, 34, 40], every: [0, 1.2, .85, .55], shot: [0, 6, 8, 10],       // Turret: metres, seconds between two balls, how hard they hit
  dash: [0, 4, 3, 2], flip: [0, 5, 3.5, 2], back: [0, 20, 14, 9], gate: [0, 10, 6, 3], smoke: [0, 20, 16, 12],   // seconds until they can be used again
  mine: 9, lies: 45, toss: [0, 8, 10, 12],                                      // Mines: seconds to refill one, how long it lies there, how high they fly
  cloud: [0, 4, 5.5, 7],                                                        // Smoke screen: seconds
  spare: 10, pace: 20,                                                          // Express: seconds to get going, and metres of road for every second after that
};

const STOCK = { oil: N.oil, mine: N.mine }, WAIT = { springs: N.wind, dash: N.dash, flip: N.flip, back: N.back, gate: N.gate, smoke: N.smoke };   // how the keys charge: one after another, or all at once

export class Upgrades {
  constructor(random = Math.random) { this.random = random; this.clear(); }
  /** An arrest takes everything. */
  clear() { this.levels = Object.fromEntries(IDS.map(id => [id, 0])); this.keys = []; this.charge = { nitro: 0, springs: 0, glider: 1, oil: 0, emp: 0, dash: 0, flip: 0, back: 0, gate: 0, mine: 0, smoke: 0 }; this.pending = 0; this.offer = null; this.burning = this.lit = 0; this.clock = null; this.epoch = (this.epoch || 0) + 1; }
  has(id) { return this.levels[id]; }
  get any() { return IDS.some(id => this.levels[id]); }
  /** All levels in one short word, for the other players. */
  get code() { return IDS.map(id => this.levels[id]).join(''); }
  /** A game that is a version older or newer may know fewer or more of them. */
  static read(code) { return typeof code === 'string' && /^[0-3]{1,64}$/.test(code) ? Object.fromEntries(IDS.map((id, i) => [id, +code[i] || 0])) : null; }

  // ---- picking
  /** What could be on a card right now. With all the keys taken: only what needs no new one, for the rest of the run. */
  open() { const full = this.keys.length >= KEYS; return IDS.filter(id => { const u = UPGRADES[id], n = this.levels[id]; return n < u.most && (!u.needs || this.levels[u.needs]) && !(full && u.key && !(n && GROW)); }); }
  /** Up to three different ones. */
  deal() {
    const shuffle = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    return shuffle(this.open()).slice(0, CARDS);
  }
  next() { const l = this.pending > 0 ? this.deal() : []; this.offer = l.length ? l : null; if (!this.offer) this.pending = 0; }
  /** A parcel has been set down: one pick, or two if Express was beaten. Returns true if it was. */
  deliver() { const won = this.clock ? this.clock.left > 0 : false; this.clock = null; this.pending += won ? 2 : 1; if (this.levels.emp) this.charge.emp = 1; if (!this.offer) this.next(); return won; }
  choose(i) {
    const id = this.offer?.[i]; if (!id) return null; const first = !this.levels[id]++; if (first && UPGRADES[id].key) this.keys.push(id);
    if (id in STOCK) this.charge[id] = this.levels[id]; else if (id in this.charge) this.charge[id] = 1; this.pending--; this.next(); return id;
  }

  // ---- using
  /** Which upgrade the number key n (from 1) works. */
  on(n) { return this.keys[n - 1] || null; }
  /** How many of them can be saved up. */
  stock(id) { return id in STOCK ? this.levels[id] : 1; }
  ready(id) { return id === 'nitro' ? this.charge.nitro > .04 : id === 'glider' ? true : this.charge[id] >= 1; }
  spend(id) { if (!this.levels[id] || !this.ready(id)) return false; if (id in STOCK) this.charge[id]--; else if (id in WAIT || id === 'emp') this.charge[id] = 0; return true; }
  /** Nitro burns for as long as the key is down, and a tap is still worth something. */
  light() { if (!this.levels.nitro || !this.ready('nitro')) return false; this.burning = 1; this.lit = .5; return true; }
  douse() { this.burning = 0; }
  get fire() { return this.levels.nitro > 0 && this.charge.nitro > 0 && (this.burning > 0 || this.lit > 0); }
  fill(share) { if (this.levels.nitro) this.charge.nitro = Math.min(1, this.charge.nitro + share); }
  /** speed: 0 when slow, 1 when flat out. */
  step(dt, sliding = false, flying = false, speed = 0) {
    const { levels: l, charge: c } = this; if (this.clock) this.clock.left -= dt;
    if (l.nitro) { if (this.fire) { this.lit -= dt; c.nitro -= dt / N.tank[l.nitro] / (1 + N.save[l.burn] * speed); if (c.nitro <= 0) c.nitro = this.burning = this.lit = 0; } else { this.lit = 0; if (sliding) this.fill(N.slide * dt); else if (flying) this.fill(N.air * dt); } }
    for (const id of this.keys) { if (id in WAIT) c[id] = Math.min(1, c[id] + dt / WAIT[id][l[id]]); else if (id in STOCK) c[id] = Math.min(l[id], c[id] + dt / STOCK[id]); }
  }

  // ---- Express
  /** The parcel is on the roof, with this many metres of road to go. */
  start(metres) { this.clock = this.levels.express && metres < 1e8 ? { left: N.spare + metres / N.pace, all: N.spare + metres / N.pace } : null; }
  stop() { this.clock = null; }
}
