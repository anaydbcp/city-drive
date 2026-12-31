// Every sound is synthesised, so there is nothing to download. Browsers only allow sound after a key press.
export class Sound {
  constructor() { this.loud = 1; this.ctx = null; this.gear = 0; this.rpm = 0; }
  /** 0..1, from the menu. */
  volume(v) { this.loud = v; if (this.ctx) this.out.gain.setTargetAtTime(v * v, this.ctx.currentTime, .02); }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)(), t = C.currentTime;
    const gain = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filter = (type, f, q, to) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const limit = C.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 9; limit.attack.value = .003; limit.release.value = .18; this.out = gain(this.loud ** 2, C.destination); limit.connect(this.out);   // the player's own volume, squared because that is how ears hear it
    this.master = gain(0, limit); this.master.gain.linearRampToValueAtTime(.75, t + 1.2); this.bus = gain(1, this.master);
    const ir = C.createBuffer(2, C.sampleRate * 1.7, C.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6); }
    const conv = C.createConvolver(); conv.buffer = ir; conv.connect(this.master); this.echo = gain(0, conv); this.bus.connect(this.echo);
    const nb = this.noiseBuf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const noise = to => { const s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(to); s.start(t, Math.random()); return s; }, osc = (type, to, detune = 0) => { const o = C.createOscillator(); o.type = type; o.detune.value = detune; o.connect(to); o.start(); return o; };
    // Engine: firing pulses through a drive stage and an exhaust filter
    const shape = C.createWaveShaper(), curve = new Float32Array(513); for (let i = 0; i <= 512; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(x * 2.4); } shape.curve = curve;
    this.engine = gain(0, this.bus); this.exhaust = filter('lowpass', 500, 1.1, this.engine); const body = filter('peaking', 180, .9, this.exhaust); body.gain.value = 7; shape.connect(body);
    this.osc = [[1, 'sawtooth', .34, 0], [.5, 'square', .22, 5], [1.5, 'sawtooth', .13, -7], [2, 'triangle', .16, 9], [.25, 'sine', .34, 0]].map(([r, w, g, d]) => { const o = osc(w, gain(g, shape), d); return [o, r]; });
    const flutter = gain(5, null); osc('sine', flutter).frequency.value = 23; for (const [o] of this.osc) flutter.connect(o.detune);
    this.intake = gain(0, this.bus); noise(filter('bandpass', 1500, .8, this.intake));
    this.wind = gain(0, this.bus); this.windF = filter('bandpass', 500, .5, this.wind); noise(this.windF);
    this.road = gain(0, this.bus); noise(filter('lowpass', 170, .6, this.road));
    this.skid = gain(0, this.bus); this.skidF = filter('bandpass', 1050, 5, this.skid); noise(this.skidF); this.squeal = osc('sawtooth', filter('bandpass', 1250, 7, gain(.13, this.skid))); const wob = gain(38, this.squeal.frequency); osc('sine', wob).frequency.value = 31;
    this.city = gain(.028, this.bus); noise(filter('lowpass', 260, .3, this.city));
    this.near = Array.from({ length: 4 }, () => { const p = C.createStereoPanner(); p.connect(this.bus); const g = gain(0, p), f = filter('lowpass', 420, .8, g), o = osc('sawtooth', gain(.5, f)), n = gain(.9, f); noise(n); return { p, g, o, f }; });
    this.last = {};
    // Two sirens at once, plus steady water, fire and rotor sounds, each placed in the stereo field
    const place = () => { const p = C.createStereoPanner(), g = gain(0, p); p.connect(this.bus); return { p, g }; };
    this.wail = [0, 1].map(() => { const s = place(), f = filter('lowpass', 2600, .7, s.g), o = osc('square', gain(.35, f)), o2 = osc('sawtooth', gain(.3, f)); return { ...s, o, o2, f }; });
    this.water = place(); noise(filter('highpass', 1900, .4, this.water.g)); this.fireN = place(); noise(filter('bandpass', 420, .6, this.fireN.g)); this.chop = place(); const ch = gain(.5, this.chop.g); noise(filter('lowpass', 330, 1, ch)); const lfo = gain(.5, ch.gain); osc('sawtooth', lfo).frequency.value = 11.5;
  }
  at(n, x, z, eye, vol, reach) { const d = Math.hypot(x - eye.x, z - eye.z), k = Math.max(0, 1 - d / reach); this.set(n.g.gain, vol * k * k, .09); this.set(n.p.pan, Math.max(-.85, Math.min(.85, -((x - eye.x) * Math.cos(eye.yaw) - (z - eye.z) * Math.sin(eye.yaw)) / (d + 6))), .09); }
  nearest(list, eye) { let b = null, m = 1e9; for (const o of list) { const d = Math.hypot(o.x - eye.x, o.z - eye.z); if (d < m) { m = d; b = o; } } return b; }
  /** Everything that sounds for as long as it lasts. */
  ambience(a, eye, t) {
    if (!this.ctx || this.ctx.state !== 'running') return; const s = [...a.sirens].sort((p, q) => Math.hypot(p.x - eye.x, p.z - eye.z) - Math.hypot(q.x - eye.x, q.z - eye.z));
    this.wail.forEach((w, i) => { const c = s[i]; if (!c) return this.set(w.g.gain, 0, .2); this.at(w, c.x, c.z, eye, .17, 210); const dx = c.x - eye.x, dz = c.z - eye.z, d = Math.hypot(dx, dz) || 1, dop = 1 - Math.max(-.12, Math.min(.12, (dx * c.vx + dz * c.vz) / d / 340 * 1.6)), u = t + c.id * .7; const f = c.role === 'firetruck' ? (u % 1.3 < .65 ? 392 : 523) : c.role === 'ambulance' ? (u % .9 < .45 ? 660 : 880) : 620 + 520 * (.5 - .5 * Math.cos((u % 3.6) / 3.6 * 6.283)); this.set(w.o.frequency, f * dop, .03); this.set(w.o2.frequency, f * dop * 1.005, .03); this.set(w.f.frequency, 900 + 2200 * Math.max(0, 1 - d / 150), .1); });
    for (const [n, l, v, r] of [[this.water, a.water, .10, 60], [this.fireN, a.fire, .30, 80], [this.chop, a.heli ? [a.heli] : [], .75, 190]]) { const o = this.nearest(l, eye); if (o) this.at(n, o.x, o.z, eye, v, r); else this.set(n.g.gain, 0, .25); }
  }
  can(x, z, eye, id, gap, reach = 110) { return eye && Math.hypot(x - eye.x, z - eye.z) < reach && this.ready(id, gap); }
  brakes(x, z, eye) { if (!this.can(x, z, eye, 'brakes', .5, 70)) return; const to = this.place(x, z, eye, .25); this.burst(to, 'highpass', 2600, .7, .5, .5, .6); }
  crusher(x, z, eye) { if (!this.can(x, z, eye, 'crusher', .4, 70)) return; const to = this.place(x, z, eye, .4); this.tone(to, 'sawtooth', 62, 48, .35, 1.1); this.burst(to, 'lowpass', 500, 1, .6, .35, .5); this.tone(to, 'triangle', 240, 90, .5, .16); }
  burstPipe(x, z, eye) { if (!this.can(x, z, eye, 'pipe', .2)) return; const to = this.place(x, z, eye, .8); this.tone(to, 'triangle', 760, 240, .5, .25); this.burst(to, 'highpass', 1200, .5, .8, 1.1, 1.5); }
  whoop(x, z, eye) { if (!this.can(x, z, eye, 'whoop', 1, 200)) return; const to = this.place(x, z, eye, .4); for (const a of [0, .3]) this.tone(to, 'square', 420, 1500, .3, .26, a); }
  beep(x, z, eye) { if (!this.can(x, z, eye, 'beep', .95, 80)) return; this.tone(this.place(x, z, eye, .16), 'square', 1180, 1180, .4, .42); }
  train(x, z, eye, freight) { if (!this.can(x, z, eye, 'train', 40, 120)) return; const to = this.place(x, z, eye, .3); for (const a of freight ? [0, .9] : [0]) for (const f of freight ? [277, 349, 415] : [440, 554]) this.tone(to, 'sawtooth', f, f * .99, .22, freight ? .8 : .5, a); }
  /** The ice-cream van's own little tune. */
  jingle(car, eye) { if (!this.ctx || this.ctx.state !== 'running') return; const t = this.ctx.currentTime; if (car.nextNote > t) return; const N = [0, 4, 7, 12, 11, 7, 9, 7, 5, 4, 2, 7, 4, 2, 0, null, 7, 9, 11, 12, 7, 4, 5, 9, 7, 5, 4, 2, 0, null, null, null], n = N[car.jingle++ % N.length]; car.nextNote = t + .23; if (n === null || Math.hypot(car.x - eye.x, car.z - eye.z) > 90) return; const to = this.place(car.x, car.z, eye, .22), f = 784 * 2 ** (n / 12); this.tone(to, 'sine', f, f, .6, .5); this.tone(to, 'sine', f * 3, f * 3, .14, .22); }
  pause(hidden) { if (this.ctx) hidden ? this.ctx.suspend() : this.ctx.resume(); }
  set(p, v, k = .05) { p.setTargetAtTime(v, this.ctx.currentTime, k); }

  /** Called once a frame. s: {speed, throttle, slip, air, grass, tunnel}; cars: nearby traffic; eye: listener */
  update(s, cars, eye) {
    if (!this.ctx || this.ctx.state !== 'running') return; const v = Math.abs(s.speed), on = s.throttle > 0;
    const G = [0, 9, 17, 26, 36, 52 + (s.more || 0)]; if (v > G[this.gear + 1] - .5 && this.gear < 4) { this.gear++; this.dip = .13; } else if (this.gear && v < G[this.gear] - 3.5) this.gear--;
    this.dip = Math.max(0, (this.dip || 0) - 1 / 60); const lo = this.gear ? G[this.gear] * .55 : 0, r = Math.min(1.08, (v - lo) / (G[this.gear + 1] - lo)), target = s.air && on ? 1.15 : Math.max(.13 + (on && v < 4 ? .2 : 0), .16 + r * .8) - this.dip * 1.6;
    this.rpm += (target - this.rpm) * .16; const f = 38 + this.rpm * 150; for (const [o, k] of this.osc) this.set(o.frequency, f * k, .02);
    this.set(this.exhaust.frequency, 240 + this.rpm * (on ? 2300 : 900), .04); this.set(this.engine.gain, (on ? .20 : .10) + this.rpm * (on ? .08 : .02)); this.set(this.intake.gain, on ? this.rpm * .028 : .003);
    this.set(this.wind.gain, Math.min(.16, (v / 46) ** 2 * .15)); this.set(this.windF.frequency, 350 + v * 22); this.set(this.road.gain, s.air ? 0 : Math.min(.30, v * (s.grass ? .017 : .0055)));
    const q = s.air ? 0 : Math.min(1, s.slip); this.set(this.skid.gain, q * .30, .03); this.set(this.skidF.frequency, 820 + v * 11 + q * 160); this.set(this.squeal.frequency, 760 + v * 9 + q * 120);
    this.set(this.echo.gain, s.tunnel * .55, .2);
    const list = cars.map(c => [c, Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z)]).filter(c => c[1] < 60).sort((a, b) => a[1] - b[1]);
    this.near.forEach((n, i) => { const c = list[i]; if (!c) return this.set(n.g.gain, 0, .15); const [k, d] = c, dx = k.x - eye.x, dz = k.z - eye.z; this.set(n.g.gain, .11 * Math.min(1, 7 / (d + 2)) * (.3 + k.v / 20), .08); this.set(n.p.pan, Math.max(-.85, Math.min(.85, -(dx * Math.cos(eye.yaw) - dz * Math.sin(eye.yaw)) / (d + 1))), .08); this.set(n.o.frequency, 42 + k.v * 3.2 + k.type * 2, .08); this.set(n.f.frequency, 220 + k.v * 34, .1); });
  }
  place(x, z, eye, vol = 1) { const C = this.ctx, d = Math.hypot(x - eye.x, z - eye.z), g = C.createGain(), p = C.createStereoPanner(); g.gain.value = vol * Math.min(1, 12 / (d + 6)); p.pan.value = Math.max(-.8, Math.min(.8, -((x - eye.x) * Math.cos(eye.yaw) - (z - eye.z) * Math.sin(eye.yaw)) / (d + 4))); g.connect(p); p.connect(this.bus); return g; }
  ready(id, gap) { if (!this.ctx || this.ctx.state !== 'running') return false; const t = this.ctx.currentTime; if (t - (this.last[id] ?? -9) < gap) return false; this.last[id] = t; return true; }
  burst(to, type, f, q, vol, len, slide = 1) { const C = this.ctx, t = C.currentTime, s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain(); s.buffer = this.noiseBuf; b.type = type; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + len); b.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(b); b.connect(g); g.connect(to); s.start(t, Math.random()); s.stop(t + len + .05); }
  tone(to, type, f0, f1, vol, len, at = 0) { const C = this.ctx, t = C.currentTime + at, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g); g.connect(to); o.start(t); o.stop(t + len + .05); }
  /** power is roughly the closing speed; metal for car against car. */
  crash(x, z, eye, power, metal) {
    if (!this.ready('crash', .09)) return; const k = Math.min(1, power / 24), to = this.place(x, z, eye, .35 + .75 * k);
    this.tone(to, 'sine', 120, 34, .9, .22 + k * .2); this.burst(to, 'lowpass', 900 + 2600 * k, .7, .75, .16 + k * .35, .22);
    if (metal || k > .3) { for (const f of [517, 843, 1371, 2210]) this.tone(to, 'triangle', f * (.9 + Math.random() * .2), f * .82, .10 * (.4 + k), .18 + Math.random() * .3); this.burst(to, 'bandpass', 3400, 1.4, .30 * (.3 + k), .3 + k * .4, .7); }
    if (k > .45) for (let i = 0; i < 6; i++) this.tone(to, 'sine', 2600 + Math.random() * 3600, 2200 + Math.random() * 2000, .035, .09 + Math.random() * .12, .06 + Math.random() * .35);   // glass
  }
  /** On your marks, and off; and how it went. */
  countdown(go) { if (!this.ready('countdown', .2)) return; const f = go ? 1047 : 523; this.tone(this.bus, 'square', f, f, .07, go ? .55 : .2); this.tone(this.bus, 'triangle', f, f, .22, go ? .7 : .25); }
  win() { if (!this.ready('race', 1)) return; for (const [f, at] of [[523, 0], [659, .12], [784, .24], [1047, .38], [1319, .38]]) { this.tone(this.bus, 'triangle', f, f, .16, .5, at); this.tone(this.bus, 'square', f, f, .03, .3, at); } }
  lost() { if (!this.ready('race', 1)) return; for (const [f, at] of [[392, 0], [349, .2], [294, .42]]) { this.tone(this.bus, 'triangle', f, f * .97, .2, .45, at); this.tone(this.bus, 'sine', f / 2, f * .48, .14, .5, at); } }
  /** One more of whatever the player is up to: a short note, higher each time. */
  feat(n) { if (!this.ready('feat', .08)) return; const f = 392 * 2 ** ([0, 2, 4, 7, 9][n % 5] / 12 + Math.min(2, Math.floor(n / 5))); this.tone(this.bus, 'triangle', f, f, .15, .16); this.tone(this.bus, 'triangle', f * 1.5, f * 1.5, .1, .22, .06); }
  /** Upgrades: cards dealt, one chosen, and everything the player can do with them. */
  deal() { if (!this.ready('deal', .1)) return; for (const at of [0, .06, .12]) this.tone(this.bus, 'triangle', 620 + at * 2400, 880 + at * 2400, .1, .08, at); this.burst(this.bus, 'highpass', 3600, .6, .1, .12, .6); }
  chosen() { if (!this.ready('chosen', .1)) return; for (const [f, at] of [[392, 0], [587, .07], [784, .14], [1175, .21]]) { this.tone(this.bus, 'triangle', f, f, .15, .34, at); this.tone(this.bus, 'square', f, f, .025, .2, at); } }
  dud() { if (!this.ready('dud', .12)) return; this.tone(this.bus, 'square', 150, 110, .07, .09); }
  nitro(on) { if (!this.ready(on ? 'nitro' : 'burn', on ? .2 : .1)) return; if (on) { this.tone(this.bus, 'sine', 70, 170, .5, .35); this.burst(this.bus, 'bandpass', 700, .7, .5, .5, 3); } else this.burst(this.bus, 'bandpass', 900 + Math.random() * 300, .6, .2, .22, 1.5); }
  boing() { if (!this.ready('boing', .2)) return; for (const [f, at] of [[150, 0], [225, .07], [170, .15], [250, .22]]) this.tone(this.bus, 'triangle', f, f * 1.7, .26 - at * .6, .13, at); this.burst(this.bus, 'lowpass', 700, .8, .3, .1); }
  unfold(open) { if (!this.ready('unfold', .1)) return; this.burst(this.bus, 'bandpass', open ? 500 : 1300, .8, .34, .24, open ? 3 : .4); }
  quake(k) { if (!this.ready('quake', .2)) return; this.tone(this.bus, 'sine', 90, 24, .9 * k, .8); this.burst(this.bus, 'lowpass', 900, .6, .7 * k, .6, .15); }
  clank(k) { if (!this.ready('clank', .07)) return; for (const f of [311, 523, 987]) this.tone(this.bus, 'triangle', f, f * .97, .12 * k, .4); this.tone(this.bus, 'sine', 95, 40, .5 * k, .2); }
  splat() { if (!this.ready('splat', .1)) return; this.tone(this.bus, 'sine', 320, 70, .35, .16); this.burst(this.bus, 'lowpass', 1100, 1.4, .4, .22, .25); }
  zap() { if (!this.ready('zap', .2)) return; for (const m of [1, 1.26, 1.5]) this.tone(this.bus, 'sawtooth', 294 * m, 288 * m, .1, .55); for (let i = 0; i < 6; i++) this.tone(this.bus, 'square', 1800 + Math.random() * 1800, 300, .04, .07, .12 + i * .07); this.tone(this.bus, 'sine', 1200, 60, .3, .7, .05); }
  jets() { if (!this.ready('jets', .15)) return; this.burst(this.bus, 'bandpass', 2200, .7, .5, .26, .4); this.tone(this.bus, 'sine', 240, 90, .25, .2); }
  whip() { if (!this.ready('whip', .2)) return; this.burst(this.bus, 'bandpass', 900, 1.6, .5, .42, 2.4); this.tone(this.bus, 'sawtooth', 700, 520, .05, .34); }
  rewound() { if (!this.ready('rewound', .3)) return; for (let i = 0; i < 9; i++) this.tone(this.bus, 'square', 900 - i * 70, 1200 - i * 60, .04, .06, i * .06); this.burst(this.bus, 'bandpass', 600, 1.5, .4, .6, 5); }
  portal(through) { if (!this.ready('portal', .15)) return; for (const [f, at] of through ? [[220, 0], [440, .05], [880, .1]] : [[440, 0], [660, .1]]) this.tone(this.bus, 'sine', f, f * 1.6, .2, .36, at); this.burst(this.bus, 'bandpass', through ? 500 : 900, 2, .4, .4, through ? 5 : 2); }
  lay() { if (!this.ready('lay', .1)) return; this.tone(this.bus, 'square', 220, 90, .12, .07); this.tone(this.bus, 'square', 1500, 1500, .06, .05, .16); this.tone(this.bus, 'square', 1500, 1500, .06, .05, .28); }
  bang(k) { if (k < .03 || !this.ready('bang', .06)) return; this.tone(this.bus, 'sine', 120, 26, .9 * k, .6); this.burst(this.bus, 'lowpass', 1800, .6, .8 * k, .55, .12); this.burst(this.bus, 'highpass', 3000, .7, .2 * k, .2, .5); }
  arc() { if (!this.ready('arc', .07)) return; for (let i = 0; i < 4; i++) this.tone(this.bus, 'sawtooth', 900 + Math.random() * 1600, 200, .06, .06, i * .035); this.burst(this.bus, 'highpass', 4200, .8, .22, .16, .5); }
  pop() { if (!this.ready('pop', .08)) return; this.tone(this.bus, 'sine', 420, 130, .3, .09); this.burst(this.bus, 'bandpass', 1500, 1, .2, .06); }
  bonk() { if (!this.ready('bonk', .06)) return; this.tone(this.bus, 'triangle', 330, 210, .3, .1); this.tone(this.bus, 'sine', 660, 420, .1, .07); }
  smokes() { if (!this.ready('smokes', .3)) return; this.burst(this.bus, 'lowpass', 1400, .5, .55, 1.4, .4); this.tone(this.bus, 'sine', 170, 60, .3, .2); }
  /** Into the sea. */
  splash() { if (!this.ready('splash', .5)) return; this.burst(this.bus, 'lowpass', 1500, .6, .7, .9, .25); this.burst(this.bus, 'highpass', 2200, .5, .22, 1.3, .6); }
  /** The hollow whoomp of a hit hard enough to slow time. */
  boom() { if (!this.ready('boom', .6)) return; this.tone(this.bus, 'sine', 74, 26, .9, .7); this.burst(this.bus, 'lowpass', 260, .7, .6, .6, .3); }
  thud(k) { if (!this.ready('thud', .15)) return; this.tone(this.bus, 'sine', 95, 30, .75 * k, .26); this.burst(this.bus, 'lowpass', 420, .8, .5 * k, .18, .4); }
// Money: coins that rattle upwards while it comes in and downwards while it goes out, a till for a payment, a hollow drop for a big loss, and a reel running back to zero after an arrest
  tick(k, up) { if (!this.ready('tick', .055)) return; const f = (up ? 880 : 990) * 2 ** (k * (up ? 1.1 : -1.2)) * (.98 + Math.random() * .04); this.tone(this.bus, 'triangle', f, f * .96, .085, .06); this.tone(this.bus, 'sine', f * 2.76, f * 2.7, .03, .09); this.burst(this.bus, 'highpass', 5200, .7, .03, .025); }
  lose(n) { if (n < 1000 || !this.ready('lose', .5)) return; const k = Math.min(1, n / 9000), v = .13 + .1 * k; for (const [f, at] of [[330, .04], [247, .16]]) { this.tone(this.bus, 'triangle', f, f * .94, v, .3 + .2 * k, at); this.tone(this.bus, 'sine', f / 2, f * .46, v, .35 + .2 * k, at); } }
  earn(n) { if (!this.ready('till', .5)) return; const k = Math.min(1, n / 9000), v = .09 + .08 * k; this.burst(this.bus, 'bandpass', 2300, 1.2, .16 + .12 * k, .05); this.burst(this.bus, 'lowpass', 700, .8, .2, .08); for (const [f, at] of [[1568, .07], [2093, .15]]) for (const [m, w] of [[1, 1], [2.76, .35], [5.4, .12]]) this.tone(this.bus, 'sine', f * m, f * m * .998, v * w, (.45 + .4 * k) / Math.sqrt(m), at); }
  untick(k) { if (!this.ready('untick', .034 + .05 * (1 - k) ** 3)) return; const f = 230 + 900 * Math.sqrt(Math.max(0, k)); this.tone(this.bus, 'square', f, f * .72, .05, .035); this.tone(this.bus, 'triangle', f * .5, f * .34, .12, .05); this.burst(this.bus, 'bandpass', 1500 + 1800 * k, 2, .09, .02); }
  cleared() { if (!this.ready('cleared', 1)) return; this.tone(this.bus, 'sine', 110, 42, .5, .3); this.burst(this.bus, 'lowpass', 600, .8, .3, .1); for (const [f, at] of [[392, .05], [294, .19]]) this.tone(this.bus, 'triangle', f, f * .985, .16, .4, at); }
  /** A parcel landing on the roof, and one being set down. */
  load() { if (!this.ready('load', .3)) return; this.tone(this.bus, 'sine', 150, 62, .5, .16, .3); this.burst(this.bus, 'lowpass', 900, .8, .12, .1); for (const [f, at] of [[523, .32], [784, .43]]) { this.tone(this.bus, 'triangle', f, f, .15, .28, at); this.tone(this.bus, 'sine', f * 2, f * 2, .05, .3, at); } }
  unload() { if (!this.ready('load', .3)) return; this.tone(this.bus, 'sine', 130, 55, .5, .18, .3); this.burst(this.bus, 'lowpass', 700, .8, .12, .12); }
  /** Out of debt. */
  safe() { if (!this.ready('safe', 2)) return; for (const [f, at] of [[523, .1], [659, .2], [784, .3], [1047, .4]]) { this.tone(this.bus, 'triangle', f, f, .13, .5, at); this.tone(this.bus, 'sine', f / 2, f / 2, .09, .6, at); } }
  /** A siren winding down for good. */
  dying(x, z, eye) { if (!this.can(x, z, eye, 'dying', .3, 120)) return; const to = this.place(x, z, eye, .45); this.tone(to, 'square', 900, 90, .35, 1.3, .1); this.tone(to, 'sawtooth', 905, 84, .25, 1.3, .1); }
  scrape(x, z, eye, v) { if (!this.ready('scrape', .06)) return; this.burst(this.place(x, z, eye, Math.min(.3, .08 + v * .008)), 'bandpass', 1500 + v * 45 + Math.random() * 500, 1.6, .5, .13); }
  knock(x, z, eye, power) { if (!this.ready('knock', .06)) return; const to = this.place(x, z, eye, Math.min(.5, .12 + power * .018)); this.tone(to, 'triangle', 330 + Math.random() * 160, 130, .6, .09); this.burst(to, 'bandpass', 900, 1.2, .5, .08); }
  horn(x, z, eye, type) { if (!this.ready('horn', .35)) return; const C = this.ctx, to = this.place(x, z, eye, .34), t = C.currentTime, f0 = 330 + type % 4 * 38, n = Math.random() < .4 ? 2 : 1; for (let i = 0; i < n; i++) for (const m of [1, 1.26]) { const o = C.createOscillator(), b = C.createBiquadFilter(), g = C.createGain(), a = t + i * .24, len = n === 2 ? .16 : .5; o.type = 'sawtooth'; o.frequency.value = f0 * m; b.type = 'lowpass'; b.frequency.value = 1900; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(.4, a + .015); g.gain.setValueAtTime(.4, a + len); g.gain.linearRampToValueAtTime(0, a + len + .05); o.connect(b); b.connect(g); g.connect(to); o.start(a); o.stop(a + len + .1); } }
}
