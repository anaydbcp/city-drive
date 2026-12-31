import * as THREE from 'three';
import { loadModels, loadVariants } from './assets.js';
import { MODEL_LIST, TRAFFIC_MODELS, FLEET, buildCity } from './city.js';
import { CarPhysics, createCarModel, TOP_SPEED } from './car.js';
import { Sky, createWater, createPipeline } from './world.js';
import { U, Glow, skyAt } from './lighting.js';
import { Traffic, PURSUIT, pointOn } from './traffic.js';
import { Services } from './services.js';
import { Wanted } from './wanted.js';
import { Bill } from './bill.js';
import { Stats } from './stats.js';
import { Mirror } from './mirror.js';
import { Net } from './net.js';
import { Others, PAINT } from './others.js';
import { Race } from './race.js';
import { RaceView } from './raceview.js';
import { Menu } from './menu.js';
import { Courier } from './courier.js';
import { PLACES } from './places.js';
import { CourierView } from './courierview.js';
import { Life, registerStreetModels } from './life.js';
import { loadVehicles, TrafficView, SignalView, createLampView } from './trafficview.js';
import { Skids, Particles, Shake } from './effects.js';
import { Wreckage } from './wreckage.js';
import { Feats } from './feats.js';
import { Upgrades, N } from './upgrades.js';
import { Powers } from './powers.js';
import { Cards, digit } from './cards.js';
import { cheats } from './cheats.js';   // cheats: for testing, to be removed
import { Kit, BallView, Ground, Tricks } from './kit.js';
import { Shortcut } from './shortcut.js';
import { Sound } from './audio.js';
import { wx, wz, cellX, cellZ, T, RISE } from './network.js';
import { Trains, Boats } from './trains.js';

const canvas = document.getElementById('view'), CARS = 66;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.86;
renderer.info.autoReset = false;

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.8, 1020);
const [kinds] = await Promise.all([loadVehicles(TRAFFIC_MODELS), loadModels(MODEL_LIST), loadVariants([['industrial', 'variation-a'], ['industrial', 'variation-b'], ['industrial', 'variation-c'], ['roads', 'variation-a'], ['commercial', 'variation-a'], ['commercial', 'variation-b'], ['suburban', 'variation-a'], ['suburban', 'variation-b'], ['suburban', 'variation-c']])]);

kinds.forEach((k, i) => Object.assign(k, { role: FLEET[i][1], weight: FLEET[i][2] })); registerStreetModels();
const sky = new Sky(renderer, scene), waterTime = createWater(scene, -2.6);
const city = buildCity(scene), props = city.buildProps();
const car = new CarPhysics(city.ground, city.solid, wx(5), wz(21) + 0.15 * T, Math.PI / 2);
const model = await createCarModel(PAINT, true); scene.add(model.root);
const smoke = createSmoke(city.smoke), lampView = createLampView(scene, city.bulbs), signals = new SignalView(scene, city.signals);
const skids = new Skids(scene), dust = new Particles(scene, city.ground), shake = new Shake(), sound = new Sound(), ownGlow = new Glow(scene, 72), wreckage = new Wreckage(scene, city.ground), feats = new Feats(sound);
const trains = new Trains(scene, city.lines), boats = new Boats(scene, city.boats.fleet, city.boats.level), trainGlow = new Glow(scene, 40);
const composer = createPipeline(renderer, scene, camera), mirror = new Mirror(scene);

// ---- traffic
const frustum = new THREE.Frustum(), fm = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 3);
const visible = p => { const d = Math.hypot(p.x - car.x, p.z - car.z); if (d > 250) return false; ball.center.set(p.x, p.y + 1, p.z); return frustum.intersectsSphere(ball) || mirror.sees(ball); }, watched = p => visible(p) || net.close(p, 95);   // nothing appears or vanishes in front of other players either
const parked = city.parkedCars.map((p, i) => { const type = TRAFFIC_MODELS.indexOf(p.id), k = kinds[type]; return { id: 1e6 + i, type, role: 'parked', state: 'parked', half: k.half, wide: k.wide, mass: k.mass, x: p.x, y: p.y, z: p.z, yaw: p.yaw, home: [p.x, p.y, p.z, p.yaw], pitch: 0, roll: 0, v: 0, vx: 0, vy: 0, vz: 0, w: 0, sf: 0, sb: 0, still: 0, age: 0, acc: 0, burn: 0, moved: false, asleep: false, holds: new Set(), leaving: [] }; });
const traffic = new Traffic(city.net, kinds, { parked, count: CARS, ground: city.ground, solid: city.solid, near: 70, far: 330, busy: true }), trafficView = new TrafficView(scene, kinds, 120);
for (let i = 0; i < 400 && traffic.cars.length < CARS; i++) traffic.spawn(car, 26, 330);

// ---- the life of the city
const beside = (l, p = pointOn(l, l.len / 2)) => { const n = Math.hypot(p.dx, p.dz) || 1, k = Math.round(p.y / RISE); return city.zoneAt(k, cellX(p.x - p.dz / n * 12), cellZ(p.z + p.dx / n * 12)) || 'W'; }, zones = new Map();
const services = new Services(traffic, { visible: watched, sites: city.built, sight: (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 2.5); for (let i = 1; i < n; i++) if (city.solid.hit(a.x + dx * i / n, a.z + dz * i / n, .15, Math.max(a.y, b.y) + 1.4, .4)) return false; return true; }, zone: l => { if (!zones.has(l)) zones.set(l, beside(l)); return zones.get(l); } });
const life = new Life({ scene, city, traffic, services, props, dust, sound, sky, shake, trains }), forward = new THREE.Vector3();

// ---- money, shown top right: damage takes it away, and the further below zero it goes the harder the police try. Being caught wipes the debt, along with the player's place in the city
const wanted = new Wanted((amount, victim) => { if (race.on) return; services.debt = wanted.own; if (amount > 0) services.offence(amount, victim); }), bill = new Bill(sound), tally = new Stats(); let bust = null;
const special = props.onHit; props.onHit = (p, mine) => { special(p); if (mine) wanted.prop(p.id); };
services.onCaught = () => { if (!bust?.mine) { bust = { t: 0, mine: true, from: wanted.money, time: wanted.time, parcels: wanted.parcels, total: wanted.total, done: false }; if (net.on) { net.bust(); if (courier.job) net.say({ t: 'lost' }); } wanted.frozen = true; powers.clear(); shake.add(.5); } };
/** Second-hand damage counts too: a car the player has just sent flying hits something else. */
const chain = (c, o, hit) => { if (sim - (c.byPlayer ?? -99) < 5) { o.byPlayer = c.byPlayer; wanted.vehicle(TRAFFIC_MODELS[o.type], o.id, hit.power * .8, 1, o); powers.bounce(c, o, hit); } };
const push = { c: null, t: 0, f: 0, l: 0, run: 0, end: -9 };   // the vehicle being shoved along, and where the two cars touch
const blame = (c, hit, share) => { powers.touched(c); if (share > .15) { const s = Math.sin(car.yaw), k = Math.cos(car.yaw), dx = hit.x - car.x, dz = hit.z - car.z; if (push.c !== c || sim - push.end > .8) { push.run = 0; push.done = false; if (hit.power > 2.2) feats.hit(sim); } push.end = sim; Object.assign(push, { c, t: .25, f: dx * s + dz * k, l: dx * k - dz * s }); if (c.hunting || c.beaten) return; c.byPlayer = sim; wanted.vehicle(TRAFFIC_MODELS[c.type], c.id, hit.power, share, c); } };   // hitting back at the police during a chase is free
// ---- courier work: drive through a parcel's circle, then through the one where it is going, and the debt is wiped out
const courier = new Courier(traffic, { list: PLACES }), courierView = new CourierView(scene, city, model, dust);
courier.onPick = o => { powers.forget(); if (up.has('express')) up.start(Math.min(...o.from.lanes.map(l => courier.toGo({ link: l, s: o.from.s }, o.to)))); if (net.on) { report(true); net.take(o.id); } sound.load(); courierView.hop(o.from, true); };
courier.onDrop = o => { if (net.on) { report(true); net.drop(); } sound.unload(); wanted.settle(); courierView.hop(o.to, false); courierView.glitter(o.to); if (up.deliver()) sound.win(); offered = 0; up.douse(); powers.forget(); };

// ---- upgrades: every delivery earns one, an arrest takes them all. See upgrades.js for the rules, powers.js for what they do
const up = new Upgrades(); let offered = 0, toldKit = '', kitT = 0;
/** One of another game's cars is run from here from now on. */
const seize = g => {
  const c = Object.assign(services.blank(null, 0), { id: traffic.uid++, type: g.type, role: g.role, half: g.half, wide: g.wide, mass: g.mass, x: g.x, y: g.y, z: g.z, yaw: g.yaw, vx: g.vx, vz: g.vz, v: Math.hypot(g.vx, g.vz), w: g.w, pitch: g.pitch, beaten: g.beaten, burn: g.burn, state: 'crash', still: 0, age: 0, vy: 0 });
  traffic.cars.push(c); net.claim(g); traffic.guests = traffic.guests.filter(q => q !== g); return c;
};
const powers = new Powers(up, car, traffic, services, { ground: city.ground, solid: city.solid, roof: city.ceiling, hooks: {
  free: c => ![...courier.offers.flatMap(o => [o.from, o.to]), courier.job?.to, ...(courier.course || [])].some(p => p && Math.hypot(p.x - c.x, p.z - c.z) < 16 && Math.abs(p.y - c.y) < 5),   // no portals in the circles in use
  pad: (c, reach) => shortcut.pad(c, reach), soon: c => shortcut.soon(c),
  adopt: g => g.hunting || !net.guests.has(g.key) ? null : seize(g), tell: m => { if (crowd.length) net.say({ t: 'x', ...m }); },
  blame(c, power, ball) { c.links = 0; if (c.hunting) { if (ball && power > 2.5) services.rammed(c, power, 1, STEP); return; } if (c.beaten) return; c.byPlayer = sim; wanted.vehicle(TRAFFIC_MODELS[c.type], c.id, power, 1, c); },
} });
const cards = new Cards(up, sound, i => { const id = up.choose(i); sound.chosen(); if (!up.offer) powers.shut = 1; offered = 0; }), kit = new Kit(model), ballView = new BallView(scene), pairView = new BallView(scene), tricks = new Tricks(scene, city.ground, powers), shortcut = new Shortcut(courier, { ground: city.ground, solid: city.solid, roof: city.ceiling }), paintwork = new Ground(scene, city.ground, powers.puddles);
/** Time almost stands still while the cards are up. Other players' clocks do not wait, so with company the car is protected instead: for a while, not for as long as anybody likes. */
let hush = 1; const choosing = () => !!up.offer && !bust?.mine, dawdle = dt => { const want = choosing() && !crowd.length ? .04 : 1; hush += (want - hush) * (1 - Math.exp(-(want < 1 ? 16 : 5) * dt)); if (Math.abs(want - hush) < .004) hush = want; return hush; };
/** Fire from a pair of exhausts. */
const nozzle = new THREE.Vector3(); let blazeT = 0;
function blaze(root, c, dt) { for (let n = Math.min(4, (blazeT += dt * 90) | 0); n > 0; n--) for (const s of [-.36, .36]) { const r = Math.random; nozzle.set(s, .38, -2.25).applyMatrix4(root.matrixWorld); dust.add({ x: nozzle.x, y: nozzle.y, z: nozzle.z, vx: c.vx * .8 + (r() - .5), vy: (r() - .3) * 1.2, vz: c.vz * .8 + (r() - .5), drag: 2, size: .34 + r() * .2, grow: -.5, r: .5 + r() * 1.6, gr: 1.2 + r() * .5, b: 3.4, a: .8, glow: 1, life: .12 + r() * .14 }); if (r() < .35) dust.flame(nozzle.x, nozzle.y, nozzle.z, c.vx * .8, c.vz * .8, 1); } blazeT %= 1; }
/** What the upgrades have been up to, seen and heard. */
function flourish() {
  for (const { type, what: q } of powers.events) {
    if (type === 'dud') { sound.dud(); continue; } const x = car.x, y = car.y, z = car.z, r = Math.random;
    if (type === 'light') { sound.nitro(true); shake.add(.22); cam.punch = Math.max(cam.punch || 0, .35); cards.tap('nitro'); }
    else if (type === 'hop') { sound.boing(); dust.ring(x, y, z, .5); for (let i = 0; i < 10; i++) dust.smoke(x + (r() - .5) * 2, y, z + (r() - .5) * 3, car.vx, car.vz, .7); cards.tap('springs'); }
    else if (type === 'wings') { sound.unfold(q); if (q) cards.tap('glider'); }
    else if (type === 'kick') { sound.nitro(true); shake.add(.12 + .12 * q); for (const [f, l] of WHEELS.slice(2)) { const s = Math.sin(car.yaw), c = Math.cos(car.yaw), a = x + s * f + c * l, b = z + c * f - s * l; dust.sparks(a, y + .1, b, car.vx, car.vz, 10 + 16 * q | 0, q); for (let i = 0; i < 5; i++) dust.flame(a, y + .25, b, car.vx * .8, car.vz * .8, 1); } }
    else if (type === 'miss') sound.feat(3);
    else if (type === 'oil') { sound.splat(); cards.tap('oil'); }
    else if (type === 'slip') { if (Math.hypot(q.x - x, q.z - z) < 140) { sound.brakes(q.x, q.z, eye); for (let i = 0; i < 6; i++) dust.smoke(q.x, q.y, q.z, q.vx, q.vz, .8); } }
    else if (type === 'emp') { sound.zap(); paintwork.wave(q.x, q.y, q.z, q.reach, [.25, 1.1, 1.5], .75, 5); if (Math.hypot(q.x - x, q.z - z) < 60) shake.add(.25); cards.tap('emp'); }
    else if (type === 'quake') { sound.quake(q.k); shake.add(.6); paintwork.wave(q.x, q.y, q.z, q.r, [1.5, .75, .2], .45, 2.6); dust.ring(q.x, q.y, q.z, 1); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, c = Math.cos(a), s = Math.sin(a); dust.smoke(q.x + c * 2, q.y, q.z + s * 2, c * 60, s * 60, 1, [.8, .76, .7]); } }
    else if (type === 'pin') { sound.feat(q.n); dust.sparks(q.x, q.y, q.z, 0, 0, 22 + q.n * 6, 1); dust.ring(q.x, q.y - .7, q.z, .5); }
    else if (type === 'ram') { dust.sparks(q.x, q.y, q.z, car.vx, car.vz, 18, .8); sound.clank(.6); }
    else if (type === 'smack') { sound.clank(Math.min(1, .3 + q.power / 20)); impact(q.x, q.y, q.z, q.vx * .5, q.vz * .5, q.power * 1.1, true); }
    else if (type === 'dash') { sound.jets(); cards.tap('dash'); const c = Math.cos(car.yaw), s = Math.sin(car.yaw); for (let i = 0; i < 16; i++) { const f = -.8 + (r() - .5) * .5; nozzle.set(x + s * f - c * q * 1.2, y + .45, z + c * f + s * q * 1.2); dust.flame(nozzle.x, nozzle.y, nozzle.z, car.vx - c * q * 14, car.vz + s * q * 14, .8); dust.smoke(nozzle.x, y + .2, nozzle.z, car.vx - c * q * 26, car.vz + s * q * 26, .6); } }
    else if (type === 'flip') { sound.whip(); shake.add(.16); cards.tap('flip'); }
    else if (type === 'back') { sound.rewound(); cards.tap('back'); }
    else if (type === 'gate') { sound.portal(false); cards.tap('gate'); ringed(q, .8); }
    else if (type === 'cross') { sound.portal(true); shake.add(.2); cam.punch = Math.max(cam.punch || 0, .4); for (const g of q) ringed(g, 1.3); }
    else if (type === 'mine') { sound.lay(); cards.tap('mine'); }
    else if (type === 'bang') { blast(q.x, q.y, q.z, 5); }
    else if (type === 'boom') { blast(q.x, q.y, q.z, q.r); }
    else if (type === 'smoke') { sound.smokes(); cards.tap('smoke'); }
    else if (type === 'arc') { sound.arc(); tricks.bolt(q.a, q.b); dust.sparks(q.b.x, q.b.y, q.b.z, 0, 0, 10, 1); }
    else if (type === 'row') { sound.feat(q.n); if (q.n > 2) dust.ring(q.c.x, q.c.y, q.c.z, q.n / 10); }
    else if (type === 'saw') { sound.clank(.35); dust.sparks(q.x, q.y, q.z, car.vx, car.vz, 14, .7); }
    else if (type === 'shot') { sound.pop(); dust.smoke(q.x, q.y - .2, q.z, q.vx * .3, q.vz * .3, .4); }
    else if (type === 'bonk') { sound.bonk(); dust.ring(q.x, q.y - .5, q.z, .1); }
  } powers.events.length = 0;
}
const ringed = (g, k) => { for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, R = 2.6 * k; dust.add({ x: g.x + Math.cos(g.yaw) * Math.cos(a) * R, y: g.y + 2 + Math.sin(a) * R, z: g.z - Math.sin(g.yaw) * Math.cos(a) * R, vx: car.vx * .1 + (Math.random() - .5) * 4, vy: (Math.random() - .5) * 4, vz: car.vz * .1 + (Math.random() - .5) * 4, drag: 2, size: .14, r: .7, gr: 1.8, b: 3, glow: 1, life: .5 + Math.random() * .3 }); } };
function blast(x, y, z, R) {
  const d = Math.hypot(x - car.x, z - car.z), r = Math.random; sound.bang(Math.max(0, 1 - d / 150)); if (d > 220) return; shake.add(Math.max(0, .7 - d / 60)); paintwork.wave(x, y, z, R, [1.8, .8, .2], .4, 2.4); dust.ring(x, y, z, 1); dust.sparks(x, y + .6, z, 0, 0, 26, 1); dust.debris(x, y + .6, z, 0, 0, 12);
  for (let i = 0; i < 18; i++) { const a = r() * 6.283, v = 4 + r() * 9; dust.flame(x + Math.cos(a), y + .5 + r(), z + Math.sin(a), Math.cos(a) * v, Math.sin(a) * v, 1.6); if (i % 2) dust.smoke(x + Math.cos(a) * 1.5, y + r() * 1.5, z + Math.sin(a) * 1.5, Math.cos(a) * v * 2, Math.sin(a) * v * 2, 1.2, [.32, .3, .34]); }
}
const screen = (o, dt) => { const s = Math.sin(o.yaw), c = Math.cos(o.yaw), r = Math.random; for (let n = (dt * 80 + r()) | 0; n > 0; n--) { const q = r() < .5 ? -.75 : .75; dust.add({ x: o.x - s * (1.5 + r()) + c * q, y: o.y + 1 + r() * .6, z: o.z - c * (1.5 + r()) - s * q, vx: o.vx * .12 + (r() - .5) * 5, vy: .5 + r() * 1.4, vz: o.vz * .12 + (r() - .5) * 5, drag: 1.1, size: 1.1 + r() * .8, grow: 2.4, r: .8, gr: .81, b: .86, a: .62, life: 1.9 + r() * 1.3 }); } };
const portals = [];
/** Everything about the upgrades that is drawn, once a frame. a: how far between two steps. */
function dress(dt, a) {
  kit.set(up.any ? up.levels : null); kit.update(dt, car.airborne, powers.wings, powers.gun); const w = powers.pair, b = powers.ball, wx = w.px + (w.x - w.px) * a, wz = w.pz + (w.z - w.pz) * a; if (w.level) pairView.update(w.hx, w.hy, w.hz, wx, w.py + (w.y - w.py) * a, wz, w.r, w.vx, w.vz, dt); else pairView.hide(); if (b.level && powers.whirling > 0 && up.has('whirl')) ballView.update(b.hx, b.hy, b.hz, b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pz + (b.z - b.pz) * a, b.r, b.vx, b.vz, dt); else if (b.level) ballView.update(model.root.position.x - Math.sin(model.root.rotation.y) * 1.9, model.root.position.y + .55, model.root.position.z - Math.cos(model.root.rotation.y) * 1.9, b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pz + (b.z - b.pz) * a, b.r, b.vx, b.vz, dt); else ballView.hide();
  if (up.fire && dt) { blaze(model.root, car, dt); sound.nitro(false); } if (dt && powers.wings && Math.random() < dt * 40) { const s = Math.random() < .5 ? -2.9 : 2.9; nozzle.set(s, .9, -.3).applyMatrix4(model.root.matrixWorld); dust.add({ x: nozzle.x, y: nozzle.y, z: nozzle.z, vx: car.vx * .1, vz: car.vz * .1, drag: 1, size: .12, grow: .5, r: .95, gr: .97, b: 1, a: .35, life: .7 }); }
  for (const c of traffic.cars) if (c.dead > 0) { c.dead -= dt; if (Math.random() < dt * 16 && Math.hypot(c.x - car.x, c.z - car.z) < 130) for (let i = 0; i < 3; i++) { const q = Math.random, k = q() * 6.28; dust.add({ x: c.x + Math.cos(k) * .9, y: c.y + .6 + q(), z: c.z + Math.sin(k) * 1.4, vx: Math.cos(k) * 4, vy: 2 + q() * 4, vz: Math.sin(k) * 4, g: 16, drag: .6, size: .08, r: .8, gr: 3, b: 4.5, glow: 1, life: .3 + q() * .3, bounce: true }); } }
  if (dt) { for (const f of powers.fuses) if (Math.random() < dt * 50) dust.flame(f.c.x + (Math.random() - .5), f.c.y + 1, f.c.z + (Math.random() - .5), f.c.vx, f.c.vz, 1.1); if (powers.cloud > 0) screen(car, dt); for (const o of crowd) if (o.smoky) screen(o, dt); }
  portals.length = 0; for (const o of crowd) if (o.gates && portals.length < 6) portals.push(o.gates[0], o.gates[1]); tricks.update(dt, portals, bust?.mine ? null : courier.trail?.jump, courierView.u.col.value); cards.twice = shortcut.flown = powers.twice; cards.cue = bust?.mine ? null : shortcut.cue(car, up);
  paintwork.update(dt); cards.flying = car.airborne; cards.update(!!bust?.mine);
  if (crowd.length && net.on) { const fire = (up.fire ? 1 : 0) + (powers.cloud > 0 ? 2 : 0), g = powers.gates.map(g => g && [g.x, g.y, g.z, g.yaw].map(v => +v.toFixed(2))), now = up.code + fire + (powers.wings ? 1 : 0) + g; if ((kitT -= dt) <= 0 && (up.any || toldKit) || now !== toldKit) { kitT = 2.5; toldKit = now; net.say({ t: 'x', k: 'up', l: up.code, f: fire, w: powers.wings ? 1 : 0, g: g[0] || g[1] ? g : undefined }); } }
}

// ---- everybody else: one city, one purse, one run. See net.js for who runs what
const WORLD = import.meta.env.DEV && new URLSearchParams(location.search).get('world') || import.meta.env.VITE_WORLD || 'wss://city-drive.boatrunners-server.workers.dev/world', others = new Others(scene, city, (root, o, dt) => blaze(root, o, dt)); let crowd = [], trainT = 0, tellT = 0, settle = 0; if (WORLD !== 'off') courier.restock = 4;
const show = () => { if (net.on) wanted.follow(net.counters); };
const net = new Net(WORLD === 'off' ? null : WORLD, kinds, {
  hello(m) {
    courier.world = null; wanted.rubs.clear(); if (!net.met) { net.met = true; settle = 1.5; }
    if (courier.job) net.say({ t: 'carry', to: courier.places.indexOf(courier.job.to) });
    traffic.time = Math.max(traffic.time, net.clock);
  },
  gone() { courier.world = courier.alone; courier.world.offers = new Map(courier.offers.map(o => [o.id, [courier.places.indexOf(o.from), courier.places.indexOf(o.to)]])); courier.world.next = Math.max(1, ...courier.offers.map(o => o.id + 1)); wanted.shared = false; wanted.still = 0; },
  state: show, stock: (add, del) => courier.stock(add, del),
  refused() { powers.forget(); if (courier.job) { up.stop(); courier.reset(); courierView.clear(); } },   // somebody else got there first
  bust(last) { wanted.own = 0; if (bust) return; bust = { t: .8, mine: false, from: last.money, time: last.time, parcels: last.parcels, total: last.total, done: true }; },
  trains: m => trains.hear(m.l, Math.max(0, Math.min(8, (net.now() + net.skew - m.now) / 1000))),
  parked(by, q) {   // somebody has shoved a parked car
    const c = parked[q.id], asleep = !!(q.flags & 4096); if (!c || c.state !== 'parked' || !c.by && c.moved && !c.gone && (!c.asleep || asleep && net.id < by)) return;
    c.by = by; c.heard = sim; c.to = q; c.moved = c.asleep = true; c.gone = false; if (Math.hypot(q.x - c.x, q.z - c.z) > 14) Object.assign(c, { x: q.x, y: q.y, z: q.z, yaw: q.yaw });
  },
  event(m) {
    const at = [m.x, m.y, m.z].every(Number.isFinite); if (m.k === 'race') race.hear(m, car, net.players);
    else if (m.k === 'up') { const o = net.players.get(m.by); if (o) { o.kit = Upgrades.read(m.l); o.fire = !!(m.f & 1); o.smoky = !!(m.f & 2); o.winged = !!m.w; if (!o.kit.mine) for (const b of powers.mines) if (b.by === m.by) b.left = 0; o.gates = Array.isArray(m.g) && m.g.length === 2 ? m.g.map(g => Array.isArray(g) && g.length === 4 && g.every(Number.isFinite) ? g : null) : null; } }
    else if (m.k === 'lay') { const b = at && powers.bury(m.x, m.y, m.z, N.toss[m.n] ? m.n : 1); if (b) b.by = m.by; }
    else if (m.k === 'bang') powers.defuse(m.x, m.z);
    else if (m.k === 'boom') { if (at && m.r > 0) blast(m.x, m.y, m.z, Math.min(12, m.r)); }
    else if (m.k === 'oil') { if (at && m.r > 0) powers.pour(m.x, m.y, m.z, Math.min(3.5, m.r)); }
    else if (m.k === 'emp') { if (at && N.emp[m.n]) powers.zap(m.x, m.y, m.z, N.emp[m.n], N.stall[m.n]); }
    else if (m.k === 'mine') { const c = traffic.cars.find(c => (c.id & 32767) === m.i && !c.hunting); if (c) traffic.remove(c); }
    else if (m.k === 'hit') { const c = traffic.cars.find(c => (c.id & 32767) === m.i); if (c && [m.vx, m.vz, m.w, m.p].every(Number.isFinite)) { const far = 70, cap = v => Math.max(-far, Math.min(far, v)); traffic.crash(c); c.vx = cap(m.vx); c.vz = cap(m.vz); c.w = Math.max(-5, Math.min(5, m.w)); c.v = Math.hypot(c.vx, c.vz); if (m.s > .4) services.rammed(c, m.p, 1, 0); } }   // a friend has rammed one of the officers after this player
    else if (m.k === 'fx' && [m.x, m.y, m.z, m.vx, m.vz, m.p].every(Number.isFinite) && Math.hypot(m.x - car.x, m.z - car.z) < 200) { m.p = Math.min(40, m.p); const k = Math.min(1, m.p / 26); dust.sparks(m.x, m.y, m.z, m.vx, m.vz, Math.round(6 + k * 60)); if (k > .15) { dust.debris(m.x, m.y, m.z, m.vx, m.vz, Math.round(k * 34)); for (let i = 0; i < 3 + k * 7; i++) dust.smoke(m.x, m.y - .5, m.z, m.vx * .5, m.vz * .5, .9, [.62, .62, .66]); } sound.crash(m.x, m.z, eye, m.p, !!m.m); }
  },
});
wanted.onCharge = a => net.charge(a);
// ---- a race against whoever is alongside. The police sit it out, the parcels wait
let warp = false, poised = false; const raceView = new RaceView(sound), race = new Race(courier, {
  say: m => net.say({ t: 'x', k: 'race', ...m }), clock: () => net.clock, id: () => net.id, busy: () => !!(bust || services.hunt || wanted.frozen || up.offer), mode: () => menu.old,
  begin(p, old) {
    push.t = 0; powers.rest(); powers.leg(); poised = true; drive(old); line(p); warp = true; for (const c of [...traffic.cars]) if (Math.hypot(c.x - car.x, c.z - car.z) < 60 && Math.abs(c.y - car.y) < 6) traffic.remove(c); report(true);
  },
  half() { powers.leg(); },
  end(result) { drive(menu.old); raceView.end(result); report(true); },
});
/** Put the car on the starting line. */
const line = p => { car.x = p.x; car.y = p.y; car.z = p.z; car.yaw = p.yaw; car.vx = car.vz = car.vy = car.yawRate = car.steer = car.slip = car.pitch = car.roll = car.push = 0; car.airborne = false; px = car.x; py = car.y; pz = car.z; pyaw = car.yaw; };
/** Say where this car is and what it is running. */
const report = force => net.report(Object.assign(Object.create(car), { parcel: !!courier.job && !race.on, taken: race.taken }), traffic.cars, parked, undefined, force);
/** Start on a free stretch of road, not on top of somebody. */
function berth() {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), x0 = car.x, z0 = car.z; for (const d of [0, 9, -9, 18, -18, 27, -27, 36, -36, 45]) {
    const x = x0 + s * d, z = z0 + c * d, g = city.ground(x, z, car.y + 1.6); if (g.kind !== 'road' || Math.abs(g.y - car.y) > .5 || city.solid.hit(x, z, 1.6, g.y + .2, 1.4) || crowd.some(o => Math.hypot(o.x - x, o.z - z) < 7)) continue; car.x = px = x; car.z = pz = z; return true;
  } px = car.x; pz = car.z; return false;
}
/** R: over to another player, the next one along with each press. Tried for a few seconds, in case they are in the air or in a tight spot. */
const join = { t: 0, id: 0 };
function visit(dt) {
  if (join.t <= 0) return; join.t -= dt; const o = crowd.find(q => q.id === join.id); if (!o || bust || race.on) { join.t = 0; return; }
  const was = { x: car.x, y: car.y, z: car.z, yaw: car.yaw }, g = city.ground(o.x, o.z, o.y + 1.6), v = [car.vx, car.vz, car.vy, car.yawRate, car.steer, car.slip, car.pitch, car.roll, car.push, car.airborne]; line({ x: o.x, y: g.y, z: o.z, yaw: o.yaw });
  if (!berth()) { line(was); [car.vx, car.vz, car.vy, car.yawRate, car.steer, car.slip, car.pitch, car.roll, car.push, car.airborne] = v; return; }
  join.t = push.t = sunk = 0; warp = true; powers.moved(); dry.length = 0; dry.push({ x: car.x, y: car.y, z: car.z, yaw: car.yaw }); for (const c of [...traffic.cars]) if (Math.hypot(c.x - car.x, c.z - car.z) < 9 && Math.abs(c.y - car.y) < 6) traffic.remove(c); report(true);
}
const other = () => { const l = [...crowd].sort((a, b) => a.id - b.id); return l.find(o => o.id > join.id) || l[0]; };
function together(dt) {
  if (settle > 0 && (settle -= dt, crowd.some(o => Math.hypot(o.x - car.x, o.z - car.z) < 6))) { settle = 0; if (Math.abs(car.speed) < 2) berth(); }
  net.step(dt); crowd = [...net.players.values()]; visit(dt); traffic.others = crowd; traffic.guests = [...net.guests.values()]; courier.rivals = crowd.filter(o => !o.parcel); if (net.on) { if (!bust?.mine) show(); const late = net.clock - traffic.time; if (late > 1) traffic.time += late; else traffic.time += Math.max(-dt * .3, late * dt); }
  if (!bust?.mine) services.debt = performance.now() - lastKey > 60000 && Math.abs(car.speed) < 1 && !services.hunt?.caught || race.on ? 0 : wanted.own;   // the police go after each player for their own damage only, and nobody bothers with a player who has walked away from the keys
  for (const c of parked) if (c.by) { if (sim - c.heard > 3) { c.by = 0; continue; } const q = c.to, k = 1 - Math.exp(-11 * dt); q.x += q.vx * dt; q.z += q.vz * dt; q.vx *= Math.exp(-2 * dt); q.vz *= Math.exp(-2 * dt); c.vx = q.vx; c.vz = q.vz; c.v = Math.hypot(q.vx, q.vz); c.x += (q.x - c.x) * k; c.z += (q.z - c.z) * k; c.y += (q.y - c.y) * k; let a = q.yaw - c.yaw; a -= Math.round(a / 6.283185) * 6.283185; c.yaw += a * k; }
  if (net.on && crowd.length && (trainT -= dt) <= 0) { trainT = 4; if (crowd.every(o => o.id > net.id)) net.say({ t: 'tr', l: trains.tell() }); }
}
/** Bumping into other players, and into cars that their games are running. */
function meetOthers() {
  for (const o of crowd) if (Math.abs(o.x - car.x) < 6 && Math.abs(o.z - car.z) < 6) { const hit = car.meet(o, Traffic.collide); if (hit) impact(hit.x, hit.y, hit.z, (car.vx + o.vx) / 2, (car.vz + o.vz) / 2, hit.power * 1.1, true); }
  for (const g of traffic.guests) {
    if (Math.abs(g.x - car.x) > 6 || Math.abs(g.z - car.z) > 6 || !net.guests.has(g.key)) continue; const share = Wanted.share(car, g), mass = g.mass; if (g.post) g.mass = .22; const hit = car.meet(g, Traffic.collide); g.mass = mass; if (!hit) continue; impact(hit.x, hit.y, hit.z, (car.vx + g.vx) / 2, (car.vz + g.vz) / 2, hit.power * 1.1, true);
    if (g.hunting) { if (hit.power > 1.5 && !(g.told > sim)) { g.told = sim + .15; net.say({ t: 'x', to: g.by, k: 'hit', i: g.theirs, vx: +g.vx.toFixed(2), vz: +g.vz.toFixed(2), w: +(g.w || 0).toFixed(2), p: +hit.power.toFixed(1), s: +share.toFixed(2) }); Object.assign(g.to, { vx: g.vx, vz: g.vz, w: g.w }); } continue; }
    const c = seize(g); blame(c, hit, share); powers.ram(c, hit);   // anybody else's car becomes this game's to run the moment it is hit
    if (hit.power > 8.5 && !c.beaten) services.accident(c, hit.power);
  }
}

function startOver() {
  services.release(); push.t = 0; for (const i of services.incidents) i.closing = true; wanted.clear(); wanted.frozen = false; services.debt = 0; car.reset(); berth(); px = car.x; py = car.y; pz = car.z; pyaw = car.yaw;
  for (const c of [...traffic.cars]) if (Math.hypot(c.x - car.x, c.z - car.z) < 34 && Math.abs(c.y - car.y) < 6) traffic.remove(c);
  courier.reset(); courierView.clear();
  for (const c of parked) if (c.moved && c.state === 'parked') { [c.x, c.y, c.z, c.yaw] = c.home; Object.assign(c, { vx: 0, vz: 0, w: 0, v: 0, pitch: 0, roll: 0, moved: false, asleep: false, gone: false, byPlayer: undefined }); }
}
/** Fade to black, show how the run went, count everything down to nothing, start again. Returns true on the frame the car is moved. */
function arrest(dt) {
  if (!bust) { bill.show(wanted.money, wanted.t, dt); tally.show(wanted); return false; } bust.t += dt; const t = bust.t - .8, k = Math.max(0, Math.min(1, (t - 1.5) / 1.9)); let moved = false;
  if (bust.mine) bill.fade(t < 3.8 ? Math.max(0, Math.min(1, t / .9)) : Math.max(0, 1 - (t - 3.8) / .9)); const left = (1 - k) ** 2.2; bill.count(Math.round(bust.from * left), k > 0 && k < 1); tally.show(k < 1 ? { time: bust.time * left, parcels: bust.parcels * left, total: bust.total * left } : wanted); if (t > 1.15 && !bust.done) { bust.done = moved = true; startOver(); } if (t > 4.7) { bust = null; bill.fade(0); } return moved;
}

// ---- input: WASD or arrow keys to drive, space for the mirror
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'mirror' };
let lastKey = performance.now(); const held = new Set(), on = d => !(bust?.mine && bust.t < 4.6) && [...held].some(k => KEYS[k] === d);   // no driving while under arrest
const drive = old => { car.setMode(old); traffic.chase = PURSUIT[old ? 'old' : 'new']; }, menu = new Menu(old => { if (!race.on) drive(old); }, (v, byHand) => { sound.volume(v); if (byHand) { sound.start(); sound.tick(.4, true); } });   // a change during a race counts from the end of it
cheats(menu, up, sound, powers);   // cheats: for testing, to be removed
addEventListener('keydown', e => { lastKey = performance.now(); if (menu.key(e)) return; const n = digit(e); if (menu.open ? n : !bust?.mine && cards.key(e)) return; if (n) { held.add(e.code); if (!e.repeat && !bust?.mine && !race.held) powers.press(n); return; } if (e.code === 'KeyR' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !menu.open && !bust && !race.on && crowd.length) { join.id = other().id; join.t = 3; } if (e.code === 'KeyE' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) race.ask(car); if (KEYS[e.code] && !e.metaKey && !e.ctrlKey && !e.altKey) { held.add(e.code); e.preventDefault(); sound.start(); } });
addEventListener('keyup', e => { held.delete(e.code); if (digit(e)) powers.release(digit(e)); if (e.key === 'Meta') held.clear(); });
addEventListener('blur', () => { held.clear(); up.douse(); });
document.addEventListener('visibilitychange', () => { cards.pause(); if (document.hidden) { held.clear(); up.douse(); race.quit(); net.say({ t: 'away' }); } net.hidden = document.hidden; sound.pause(document.hidden); });

// ---- resolution adapts to keep the frame rate smooth
let cap = 1.75, ratio = 1;
function resize() {
  const w = innerWidth, h = Math.max(1, innerHeight);
  ratio = Math.min(devicePixelRatio || 1, cap, Math.max(1, Math.sqrt(3.4e6 / (w * h))));   // a pixel budget keeps large windows smooth
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h);
}
addEventListener('resize', resize); resize();

// ---- chase camera
const cam = { yaw: car.yaw, dist: 9.5, y: car.y, fov: 58, blocked: 1, dip: 0 }, look = new THREE.Vector3();
function chase(x, y, z, yaw, dt, snap) {
  const v = Math.abs(car.speed) / TOP_SPEED, k = r => snap ? 1 : 1 - Math.exp(-r * dt);
  let d = yaw + car.drift * .4 * Math.atan2(car.slip, Math.max(6, Math.abs(car.speed))) - cam.yaw;   // look a little towards where the car is really going
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; cam.yaw += d * k(4.6);
  cam.y += (y - cam.y) * k(9); cam.dip *= Math.exp(-7 * dt);
  cam.dist += (8.6 + v * 2.6 - cam.dist) * k(3);
  cam.punch = Math.max(0, (cam.punch || 0) - dt * 2.2); cam.fov += (56 + Math.min(1.35, v * v) * 17 + (v > 1 ? Math.min(.5, v - 1) * 26 : 0) - cam.punch * 13 - cam.fov) * k(cam.punch ? 9 : 3);
  const sx = -Math.sin(cam.yaw), sz = -Math.cos(cam.yaw), up = 3.7;
  // Pull in when a wall is between the camera and the car
  let clear = 1; for (let i = 2; i <= 10; i++) { const t = i / 10; if (city.solid.hit(x + sx * cam.dist * t, z + sz * cam.dist * t, 0.45, cam.y + 1 + up * t * .8, 0.4)) { clear = (i - 1.4) / 10; break; } }
  cam.blocked += (clear - cam.blocked) * k(clear < cam.blocked ? 16 : 3);
  const r = cam.dist * cam.blocked, h = up + (1 - cam.blocked) * 1.6;
  camera.position.set(x + sx * r, cam.y + h - cam.dip, z + sz * r);
  const roof = Math.min(city.ceiling(x, z, y + 1.5), city.ceiling(camera.position.x, camera.position.z, y + 1.5)) - .7, floor = city.ground(camera.position.x, camera.position.z, camera.position.y + .6).y + 1.1;
  camera.position.y = Math.max(floor, Math.min(roof, camera.position.y));
  look.set(x - sx * 6, cam.y + 1.5 - cam.dip * .5, z - sz * 6); camera.lookAt(look); shake.apply(camera);
  if (Math.abs(camera.fov - cam.fov) > .01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  sky.aim(x - sx * 80, z - sz * 80);
}

function createSmoke(sources) {
  const N = 14, n = sources.length * N, g = new THREE.BufferGeometry(), src = new Float32Array(n * 4), ph = new Float32Array(n), pos = new Float32Array(n * 3);
  sources.forEach((s, i) => { for (let j = 0; j < N; j++) { src.set(s, (i * N + j) * 4); ph[i * N + j] = j / N + (i * .37) % 1; } });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('src', new THREE.BufferAttribute(src, 4)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, h: { value: 1 }, fogC: { value: scene.fog.color }, amb: U.uAmb },
    vertexShader: `attribute vec4 src;attribute float ph;uniform float t,h;varying float a,f;varying vec2 r;
      void main(){float k=fract(ph+t*.055),s=src.w;vec3 p=src.xyz+vec3(k*k*15.+sin(ph*40.+t*.4)*k*1.2,k*19.,k*k*6.)*(.55+.45*s);
      vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=(1.2+k*7.)*s*projectionMatrix[1][1]*h/-v.z;
      a=smoothstep(0.,.08,k)*pow(1.-k,1.4)*.62*smoothstep(8.,26.,-v.z);f=smoothstep(170.,980.,-v.z);r=vec2(cos(ph*99.),sin(ph*99.));}`,
    fragmentShader: `varying float a,f;varying vec2 r;uniform vec3 fogC,amb;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;
      float l=.5+.5*dot(p,normalize(vec2(-.7,-.7)));vec3 c=mix(vec3(.62,.66,.78),vec3(1.,.97,.93),l)*amb;gl_FragColor=vec4(mix(c,fogC,f),a*pow(1.-d,.8));}`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  return t => { m.uniforms.t.value = t; m.uniforms.h.value = renderer.domElement.height / 2; };
}

// ---- contact, tyres and everything they kick up
const stats = { crashes: 0, worst: 0, horns: 0 }, eye = { x: 0, y: 0, z: 0, yaw: 0 };
function impact(x, y, z, vx, vz, power, metal) {
  if (power < 2.2) return; const k = Math.min(1, power / 26), hard = Math.max(0, (power - 9) / 17), near = Math.hypot(x - car.x, z - car.z) < 140;
  if (hard && near) { dust.ring(x, city.ground(x, z, y + 1).y, z, Math.min(1, hard)); if (metal) wreckage.shed(x, y, z, vx, vz, Math.min(6, 1 + hard * 4 | 0)); for (let i = 0; i < 5 + hard * 9; i++) dust.flame(x + (Math.random() - .5), y, z + (Math.random() - .5), vx, vz, 1); }
  shake.add(.16 + k * .75); dust.sparks(x, y, z, vx, vz, Math.round(6 + k * 60), k * .6); if (k > .15) dust.debris(x, y, z, vx, vz, Math.round(k * 34)); if (k > .15) for (let i = 0; i < 3 + k * 7; i++) dust.smoke(x, y - .5, z, vx * .5, vz * .5, .9, [.62, .62, .66]);
  sound.crash(x, z, eye, power, metal); if (power > 5 && crowd.length && sim - tellT > .2) { tellT = sim; const r = v => +v.toFixed(1); net.say({ t: 'x', k: 'fx', x: r(x), y: r(y), z: r(z), vx: r(vx), vz: r(vz), p: r(power), m: metal ? 1 : 0 }); }
}
// A big hit is worth seeing: the car goes up in the air, and time holds its breath
const calm = () => !race.on && !bust && !crowd.length, warpT = { t: 0, next: 0 };   // never while others share the road, or against the clock
function smash(c, hit) {
  const p = hit.power; if (p < 8 || c.hunting || c.state === 'tow') return; const side = (hit.x - c.x) * Math.cos(c.yaw) - (hit.z - c.z) * Math.sin(c.yaw), far = Math.min(1, (p - 8) / 20);
  if (!traffic.launch(c, 2.6 + far * 8.4, p > 15 ? side > 0 ? 1 : -1 : 0)) return;
  if (p > 19 && calm() && sim > warpT.next) { warpT.t = .62; warpT.next = sim + 5; cam.punch = 1; sound.boom(); }
}
/** How fast the world runs: nearly stopped for the blink of the impact, then easing back. */
const pace = dt => { if (warpT.t <= 0) return 1; warpT.t -= dt; return warpT.t > .55 ? .06 : warpT.t > 0 ? .28 + .72 * (1 - warpT.t / .55) ** 2 : 1; };
const hot = (id, x, y, z, k, up) => skids.mark(id, x, y, z, k, time, up ? .09 : .07, up);
const WHEELS = [[1.02, .82], [1.02, -.82], [-1.02, .82], [-1.02, -.82]]; let puffT = 0, rubbed = 0, sunk = 0, dryT = 0; const dry = [];
function tyres(dt) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), v = Math.abs(car.speed), grip = !car.airborne, soft = car.kind === 'grass';
  const pace = Math.min(1, Math.hypot(car.vx, car.vz) / 9), before = Math.max(0, Math.abs(car.slip) - 3.3) / 5, slide = car.old ? before : Math.max(0, car.slideR - 1.15) * .75 * pace, scrub = car.old ? before : Math.max(0, car.slideF - 1.3) * .5 * pace, stop = car.braking && v > 6 ? car.old ? .75 : Math.max(0, car.pedal - .72) * 2.7 : 0, spin = on('up') && car.speed > .3 && car.speed < 8 ? .7 * (1 - car.speed / 9) : 0; car.squeal = grip && !soft ? Math.min(1, Math.max(slide * (car.old ? 1.3 : 1.2), scrub, stop * .8, spin)) : 0;
  WHEELS.forEach(([f, l], i) => { const k = grip ? Math.min(1, Math.max(i > 1 ? slide : scrub, stop, i > 1 ? spin : 0)) : 0, x = car.x + s * f + c * l, z = car.z + c * f - s * l; skids.mark('p' + i, x, k > .06 ? city.ground(x, z, car.y + 1.6).y : car.y, z, soft && v > 5 ? .35 : k, time); });
  if (v > 38 && Math.random() < dt * Math.min(20, v - 38) * 4.5) { const a = Math.random() * 6.28, r = 3.2 + Math.random() * 6, o = 26 + Math.random() * 22; dust.rush(car.x + s * o + c * Math.cos(a) * r, car.y + .6 + Math.abs(Math.sin(a)) * r * .8, car.z + c * o - s * Math.cos(a) * r, Math.min(1, (v - 38) / 14)); }
  puffT += dt; if (puffT > .028) { puffT = 0; for (const [f, l] of WHEELS.slice(2)) { const x = car.x + s * f + c * l, z = car.z + c * f - s * l; if (car.squeal > .22 && Math.random() < car.squeal + .2) dust.smoke(x, car.y, z, car.vx, car.vz, car.squeal * 1.1); if (grip && soft && v > 6) dust.smoke(x, car.y, z, car.vx, car.vz, Math.min(1, v / 22), [.72, .66, .48]); } }
  for (const o of crowd) if (o.squeal > .1 && !o.airborne && Math.hypot(o.x - car.x, o.z - car.z) < 130) { const S = Math.sin(o.yaw), C = Math.cos(o.yaw); WHEELS.forEach(([f, l], i) => { const x = o.x + S * f + C * l, z = o.z + C * f - S * l; skids.mark('o' + o.id + i, x, o.y, z, o.squeal, time); if (i > 1 && Math.random() < dt * 36 * o.squeal) dust.smoke(x, o.y, z, o.vx, o.vz, o.squeal * 1.1); }); }
  for (const t of [...traffic.cars, ...traffic.guests]) {   // everyone else's tyres
    if (Math.hypot(t.x - car.x, t.z - car.z) > 130) continue; const ts = Math.sin(t.yaw), tc = Math.cos(t.yaw), k = t.state === 'crash' ? Math.min(1, t.v / 7) : t.state === 'hound' ? Math.max(0, Math.min(1, (t.slip - 3) / 5)) : t.dodge?.on && t.v > 4 && (t.dodge.acc < 0 || Math.abs(t.sideT - t.sf) > .4) ? .75 : t.acc < -8.5 && t.v > 5 ? .6 : 0;
    WHEELS.forEach(([f, l], i) => { const id = t.id * 8 + i; if (k > .1 || skids.last.has(id)) { const x = t.x + ts * f * 1.1 + tc * l, z = t.z + tc * f * 1.1 - ts * l; skids.mark(id, x, t.y, z, k > .1 ? k : 0, time); } });
    if (t.state === 'crash' && t.v > 4 && Math.random() < dt * 24) dust.smoke(t.x - ts * 1.4, t.y, t.z - tc * 1.4, t.vx, t.vz, .8);
  }
}

// ---- main loop: fixed-step physics, interpolated rendering
const STEP = 1 / 120; let acc = 0, time = 0, sim = 0, last = performance.now(), frames = 0, slow = 0;
let px = car.x, py = car.y, pz = car.z, pyaw = car.yaw, odd = false; const knockers = [];
function simulate() {
  px = car.x; py = car.y; pz = car.z; pyaw = car.yaw; sim += STEP; wanted.tick(STEP, Math.abs(car.speed) > 1); eye.x = car.x; eye.y = car.y; eye.z = car.z; eye.yaw = cam.yaw;
  const before = car.impact, bx = car.vx, bz = car.vz, knocked = props.hits || 0;
  car.step(STEP, bust?.mine && bust.t < 4.6 ? -(car.speed > .5) : on('up') - on('down'), on('left') - on('right'));   // under arrest the car pulls up by itself
  powers.foot = on('up'); powers.step(STEP, !!bust?.mine);   // somebody else's arrest resets the score and nothing more: only the one who was caught loses their upgrades
  if (powers.warped) { powers.warped = false; warp = true; push.t = 0; px = car.x; py = car.y; pz = car.z; pyaw = car.yaw; } if (up.offer) offered += STEP; services.shield = powers.shield || !!up.offer; wanted.shield = powers.shield || !!up.offer && offered < 8;   // nobody is arrested while the cards are up, so they stay until one is chosen; hits are free only at first
  if (race.held) line(race.on.pose); else if (poised) { poised = false; const n = up.keys.indexOf('nitro') + 1; if (n && race.on && (held.has('Digit' + n) || held.has('Numpad' + n))) powers.press(n); }   // nitro held down on the line starts with the race
  if (powers.ball.level) { knockers.length = 0; for (const o of crowd) knockers.push(o); knockers.push(powers.ball); if (powers.pair.level) knockers.push(powers.pair); props.step(car, STEP, knockers); } else props.step(car, STEP, crowd); meetOthers();
  if ((props.hits || 0) > knocked) { sound.knock(car.x, car.z, eye, Math.abs(car.speed)); shake.add(.05); }
  if (car.impact > before + 2.2) { wanted.building(car.impact); const p = car.impact, dx = bx - car.vx, dz = bz - car.vz, d = Math.hypot(dx, dz) || 1; impact(car.x + dx / d * 1.3, car.y + .7, car.z + dz / d * 1.3, car.vx, car.vz, p, false); }
  if (push.t > 0) {   // shoving a vehicle along: sparks, tyre smoke and bits flying off for as long as it lasts
    push.t -= STEP; const c = push.c, v = Math.hypot(c.vx, c.vz), s = Math.sin(car.yaw), k = Math.cos(car.yaw), same = (c.vx * car.vx + c.vz * car.vz) / (v * Math.hypot(car.vx, car.vz) || 1);
    if (v > 2.5 && same > .5) {
      if (!c.hunting && !c.beaten) { wanted.drag(TRAFFIC_MODELS[c.type], v * STEP, c); c.byPlayer = sim; } const x = car.x + s * push.f + k * push.l, z = car.z + k * push.f - s * push.l, m = Math.min(1, v / 22), r = Math.random; push.run += v * STEP; const heat = Math.min(1, push.run / 70);   // the further it goes, the wilder it gets
      shake.add(.0035 * (.4 + m)); sound.scrape(x, z, eye, v); const mile = feats.run('DRAG', v * STEP, sim); push.hot = .3;
      if (mile) { dust.sparks(x, car.y + .5, z, c.vx, c.vz, 26 + 26 * heat, heat); wreckage.shed(x, car.y + .6, z, c.vx, c.vz, 1 + (heat > .6)); shake.add(.12 + .14 * heat); for (let i = 0; i < 6; i++) dust.flame(x, car.y + .5, z, c.vx, c.vz, 1); }
      if (r() < .35 + m * .5 + heat * .15) dust.sparks(x + k * (r() - .5) * 1.8, car.y + .25 + r() * .6, z - s * (r() - .5) * 1.8, c.vx * .9, c.vz * .9, 2 + (r() * (5 * m + 5 * heat) | 0), heat);
      const S = Math.sin(c.yaw), C = Math.cos(c.yaw); if (r() < .25 + m * .3) { const a = r() < .5 ? 1.1 : -1.1, b = r() < .5 ? .85 : -.85, wx = c.x + S * a + C * b, wz = c.z + C * a - S * b; dust.smoke(wx, c.y, wz, c.vx, c.vz, .9 + m * .5 + heat * .4, [.8 - heat * .45, .8 - heat * .46, .84 - heat * .48]); if (r() < .5) dust.sparks(wx, c.y + .12, wz, c.vx * .6, c.vz * .6, 2 + (m * 4 | 0)); }
      if (heat > .35 && r() < heat * .4) dust.flame(x + (r() - .5) * 1.2, car.y + .5, z + (r() - .5) * 1.2, c.vx, c.vz, heat);
      if (r() < .05 + m * .09 + heat * .06) dust.debris(x, car.y + .7, z, c.vx * 1.1, c.vz * 1.1, 2);
      if (v > 7) for (const q of [-.7, .7]) { const a = -Math.sign(push.f || 1) * (c.half - .5) * Math.sign(S * s + C * k || 1), gx = c.x - S * a + C * q, gz = c.z - C * a - S * q; hot('drag' + q, gx, city.ground(gx, gz, c.y + 1.6).y, gz, 1.02 + heat, false); }   // bare metal on the road leaves two glowing lines
    }
  } else if (push.c && push.run > 30 && !push.done && sim - push.end > .4) {   // let go after a long shove: it flies off on its own
    const c = push.c, s = Math.sin(car.yaw), k = Math.cos(car.yaw), h = Math.min(1, push.run / 90); push.done = true;
    if (c.state === 'crash' && !c.hunting && Math.hypot(c.vx, c.vz) > 6 && Math.hypot(c.x - car.x, c.z - car.z) < 14 && traffic.launch(c, 4.5 + 4.5 * h, h > .5 ? Math.random() < .5 ? 1 : -1 : 0)) { c.vx += s * 3; c.vz += k * 3; dust.sparks(c.x, c.y + .4, c.z, c.vx, c.vz, 50, 1); dust.ring(c.x, c.y, c.z, h); wreckage.shed(c.x, c.y + .5, c.z, c.vx, c.vz, 3); for (let i = 0; i < 12; i++) dust.flame(c.x, c.y + .6, c.z, c.vx, c.vz, 1); shake.add(.3); sound.crash(c.x, c.z, eye, 14, true); }
  }
  if (push.hot > 0 && (push.hot -= STEP) <= 0) for (const q of [-.7, .7]) skids.mark('drag' + q, 0, 0, 0, 0, time);
  if (car.rub > 0) {   // grinding along a wall
    const nx = car.rubX, nz = car.rubZ, along = Math.abs(car.vx * nz - car.vz * nx); if (along > 2) { wanted.scrape(along * STEP); shake.add(.0012 * Math.min(20, along)); sound.scrape(car.x, car.z, eye, along); const hx = car.x - nx * .93, hz = car.z - nz * .93, heat = Math.min(1, along / 40), mile = feats.run('SCRAPE', along * STEP, sim); if (Math.random() < along * .03) dust.sparks(car.x - nx * 1.0 + car.vx * .02, car.y + .5, car.z - nz * 1.0 + car.vz * .02, car.vx * 1.3 + nx * 5, car.vz * 1.3 + nz * 5, 3 + 3 * heat, heat); if (mile) { dust.sparks(hx, car.y + .5, hz, car.vx, car.vz, 30, 1); shake.add(.1); if (Math.random() < .5) wreckage.shed(hx + nx, car.y + .5, hz + nz, car.vx, car.vz, 1); }
      if (along > 6) { rubbed = .1; hot('rubA', hx, car.y + .5, hz, 1.02 + heat, true); hot('rubB', hx, car.y + .74, hz, 1.02 + heat * .6, true); } if (Math.random() < along * .006) dust.smoke(car.x - nx * 1.1, car.y + .3, car.z - nz * 1.1, car.vx, car.vz, .7, [.7, .69, .68]); }
  }
  if (rubbed > 0 && (rubbed -= STEP) <= 0) for (const id of ['rubA', 'rubB']) skids.mark(id, 0, 0, 0, 0, time);
  if (car.airborne && !car.old) feats.run('AIR', Math.hypot(car.vx, car.vz) * STEP, sim); if (py > -2.4 && car.y <= -2.4 && !race.held) { dust.splash(car.x, -2.4, car.z, 1); sound.splash(); shake.add(.5); }
  // Fished out of the sea: back on the road at the last place the car stood firmly on it, a moment after the splash
  if (car.y < -2.4) { if ((sunk += STEP) > 1.1 && dry[0]) { line(dry[0]); warp = true; sunk = 0; push.t = 0; dry.length = 1; } } else { sunk = 0; if (!car.airborne && !race.held && car.kind === 'road' && sim - dryT > .6) { dryT = sim; dry.push({ x: car.x, y: car.y, z: car.z, yaw: car.yaw }); if (dry.length > 3) dry.shift(); } }
  if (car.landing) { const k = Math.min(1, car.landing / 22); if (car.landing > 3) { shake.add(k * .8); cam.dip = k * 1.1; sound.thud(k); for (let i = 0; i < 12 * k; i++) dust.smoke(car.x, car.y, car.z, car.vx + (Math.random() - .5) * 26, car.vz + (Math.random() - .5) * 26, .8); if (k > .4) { dust.sparks(car.x, car.y + .1, car.z, car.vx, car.vz, 16); dust.ring(car.x, car.y, car.z, k); } } car.landing = 0; }
  if (odd = !odd) { together(STEP * 2); traffic.tide = 1 - Math.abs(2 * sky.night - 1); traffic.step(STEP * 2, car, watched); services.goal = courier.job?.to; services.step(STEP * 2, car); life.step(STEP * 2, car, eye); manners(); powers.slow(STEP * 2, traffic.guests); race.step(STEP * 2, car, net.players); if ((!bust || race.on) && !powers.back && powers.hold <= 0) courier.step(STEP * 2, car); if (!bust?.mine) shortcut.step(up, car); }   // straight after a portal or a rewind the parcels wait until everybody knows where the car is now
  // car against car
  const cars = traffic.cars;
  for (const c of traffic.parked) {   // parked cars get shoved, spun and dented like any other
    if (c.gone || c.state !== 'parked') continue;
    if (Math.abs(c.x - car.x) < 6 && Math.abs(c.z - car.z) < 6) { const share = Wanted.share(car, c), hit = car.meet(c, Traffic.collide); if (hit) { c.moved = true; c.asleep = false; c.by = 0; blame(c, hit, share); if (hit.power > 2.2) stats.crashes++; impact(hit.x, hit.y, hit.z, (car.vx + c.vx) / 2, (car.vz + c.vz) / 2, hit.power * 1.1, true); if (hit.power > 11) services.accident(c, hit.power); smash(c, hit); powers.ram(c, hit); } }
    if (!c.moved || c.asleep) continue;
    for (const o of traffic.parked) if (o !== c && !o.gone && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) { const hit = Traffic.collide(c, o); if (hit) { chain(c, o, hit); o.moved = true; o.asleep = false; o.by = 0; if (hit.power > 3) impact(hit.x, hit.y, hit.z, o.vx, o.vz, hit.power * .7, true); } }
    for (const o of cars) if (o.state !== 'tow' && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6 && c.v > .5) { const hit = Traffic.collide(c, o); if (hit) { chain(c, o, hit); traffic.crash(o); if (hit.power > 3) impact(hit.x, hit.y, hit.z, o.vx, o.vz, hit.power * .7, true); } }
  }
  for (const c of cars) if (c.state === 'hound') for (const list of [cars, traffic.parked]) for (const o of list) if (o !== c && !o.gone && o.state !== 'tow' && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) {   // officers push through whatever is in the way
    const hit = Traffic.collide(c, o); if (!hit) continue; if (list === cars) traffic.crash(o); else { o.moved = true; o.asleep = false; o.by = 0; } if (hit.power > 3) impact(hit.x, hit.y, hit.z, o.vx, o.vz, hit.power * .7, true);
  }
  for (const c of cars) if (c.state === 'drive' && !c.parked && c.v > 2) for (const o of cars) if (o !== c && (o.state === 'drive' || o.state === 'crash') && (c.siren || !o.siren) && Math.abs(c.y - o.y) < 2 && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) { const a = { ...c }, b = { ...o }, hit = Traffic.collide(a, b); if (hit && hit.depth > .3) { traffic.crash(o); Traffic.collide(c, o); c.v = Math.hypot(c.vx, c.vz); impact(hit.x, hit.y, hit.z, c.vx, c.vz, Math.min(9, hit.power + 3), true); } }   // anyone who squeezes too close leaves a scrape
  for (const c of cars) {
    if (Math.abs(c.x - car.x) < 6 && Math.abs(c.z - car.z) < 6) { const share = Wanted.share(car, c), mass = c.mass; if (c.post || c.flung > sim) c.mass = .22; const hit = car.meet(c, Traffic.collide); c.mass = mass; if (hit) { if (c.post && hit.power > 2.5) { c.flung = sim + 4; const S = Math.sin(car.yaw), K = Math.cos(car.yaw), side = (c.x - car.x) * K - (c.z - car.z) * S > 0 ? 1 : -1, k = 4 + Math.abs(car.speed) * .22; c.vx += K * side * k; c.vz -= S * side * k; c.w += side * 2.5; } const tow = c.state === 'tow'; traffic.crash(tow ? c.tow.truck : c); blame(c, hit, share); if (c.hunting) { c.v = Math.hypot(c.vx, c.vz); services.rammed(c, hit.power, share, STEP); } if (hit.power > 8.5 && !tow) { if (!c.siren && !c.beaten) services.accident(c, hit.power); smash(c, hit); } if (!tow) powers.ram(c, hit); if (hit.power > 2.2) { stats.crashes++; stats.worst = Math.max(stats.worst, hit.power); } impact(hit.x, hit.y, hit.z, (car.vx + c.vx) / 2, (car.vz + c.vz) / 2, hit.power * 1.1, true); } }
    if (c.state !== 'crash' || c.v < .5) continue;   // one at rest knocks nobody: otherwise two that touch keep each other there for ever
    for (const o of traffic.parked) if (!o.gone && o.state === 'parked' && c.v > .5 && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) { const hit = Traffic.collide(c, o); if (hit) { chain(c, o, hit); o.moved = true; o.asleep = false; o.by = 0; if (hit.power > 3) impact(hit.x, hit.y, hit.z, o.vx, o.vz, hit.power * .7, true); } }
    for (const o of cars) if (o !== c && o.state !== 'tow' && Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) { const hit = Traffic.collide(c, o); if (hit) { chain(c, o, hit); traffic.crash(o); if (hit.power > 3) impact(hit.x, hit.y, hit.z, o.vx, o.vz, hit.power * .7, true); } }
  }
  if (traffic.guests.length) for (const c of cars) if (c.state === 'crash' || c.state === 'hound') for (const g of traffic.guests) if (g.state !== 'tow' && Math.abs(c.x - g.x) < 6 && Math.abs(c.z - g.z) < 6) { const hit = Traffic.collide(c, { ...g }); if (hit) { if (c.state === 'hound') c.v = Math.hypot(c.vx, c.vz); if (hit.power > 3) impact(hit.x, hit.y, hit.z, c.vx, c.vz, hit.power * .7, true); } }   // each game moves its own car out of the way
  for (const e of traffic.events.splice(0)) if (e.type === 'screech') sound.brakes(e.car.x, e.car.z, eye); else if (e.type === 'horn') { stats.horns++; sound.horn(e.car.x, e.car.z, eye, e.car.type); } else if (e.type === 'land') { if (Math.hypot(e.x - car.x, e.z - car.z) < 120) { const p = e.power; sound.crash(e.x, e.z, eye, p * 1.2, true); dust.sparks(e.x, e.y + .15, e.z, e.car.vx, e.car.vz, p * 2 | 0); for (let i = 0; i < p; i++) dust.smoke(e.x, e.y, e.z, e.car.vx + (Math.random() - .5) * 20, e.car.vz + (Math.random() - .5) * 20, .7); if (p > 6) { dust.ring(e.x, e.y, e.z, .4); wreckage.shed(e.x, e.y + .3, e.z, e.car.vx, e.car.vz, 1); } } } else if (Math.hypot(e.x - car.x, e.z - car.z) < 90) { dust.sparks(e.x, e.y, e.z, e.car.vx, e.car.vz, Math.round(e.power * 1.2)); sound.crash(e.x, e.z, eye, e.power * .7, true); }
}
// Drivers who are nearly hit lean on the horn
const honked = new Map();
function manners() {
  for (const c of traffic.cars) { if (c.state !== 'drive' || Math.abs(c.y - car.y) > 2) continue; const dx = c.x - car.x, dz = c.z - car.z; if (dx * dx + dz * dz < 30 && Math.hypot(c.vx - car.vx, c.vz - car.vz) > 17 && !(honked.get(c.id) > sim)) { honked.set(c.id, sim + 6); traffic.events.push({ type: 'horn', car: c }); } } if (honked.size > 200) honked.clear();
}
const head = new THREE.Vector3(), tmp = new THREE.Vector3(); let headI = 0;
const glows = () => [ownGlow, trainGlow, life.glow, trafficView.glow, signals.glow, ...lampView.glows], sprites = () => [...glows(), dust].map(g => g.m?.uniforms.h).filter(Boolean);
function draw(dt, snap) {
  if (arrest(dt) || warp) { acc = 0; snap = true; warp = false; } raceView.update(race, dt);
  time += dt; const a = acc / STEP, x = px + (car.x - px) * a, y = py + (car.y - py) * a, z = pz + (car.z - pz) * a, yaw = pyaw + (car.yaw - pyaw) * a, v = Math.abs(car.speed);
  report(); if (dt) sky.update(dt, net.clock); shake.rumble = car.airborne ? 0 : Math.min(1.6, Math.max(0, (v - 30) / 16)) * .012 + (car.kind === 'grass' ? Math.min(.05, v * .003) : 0); shake.update(dt);
  model.update(car, x, y, z, yaw, dt); chase(x, y, z, yaw, dt, snap);
  // headlights come on at dusk and in tunnels
  const cover = skyAt(x, y, z), want = Math.max(sky.night, cover < .28 ? 1 : 0); headI += (want - headI) * (snap ? 1 : 1 - Math.exp(-5 * dt)); model.root.updateMatrixWorld();
  U.uHeadP.value.copy(head.set(0, .95, 1.72).applyMatrix4(model.root.matrixWorld)); U.uHeadD.value.copy(tmp.set(0, .95 - .11, 2.72).applyMatrix4(model.root.matrixWorld)).sub(head).normalize(); U.uHeadR.value.set(.62, .95, 1.72).applyMatrix4(model.root.matrixWorld).sub(head); U.uHeadI.value = headI * 3;
  ownGlow.begin();
  for (const q of [-.54, .54]) { tmp.set(q, .8, -1.98).applyMatrix4(model.root.matrixWorld); const k = car.braking ? 1.9 : .7 * headI; if (k > .03) ownGlow.add(tmp.x, tmp.y, tmp.z, k, k * .06, k * .03, car.braking ? 1.6 : 1); } others.update(net.players, dt, ownGlow, sky.night); ownGlow.end();
  if (dt) tyres(dt); const hh = renderer.domElement.height / 2; dust.step(dt, hh, camera.position); wreckage.step(dt); feats.show(sim, dt, race.on || bust); skids.m.uniforms.t.value = time;
  fm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()); frustum.setFromProjectionMatrix(fm);
  mirror.aim(on('mirror'), model.root, dt); everyone(dt); courierView.update(courier, car, dt, camera.position);
  flourish(); dress(dt, a); signals.update(traffic.time, camera.position, sky.night); lampView.update(sky.night, time);
  for (const g of glows()) { g.m.uniforms.h.value = hh; g.m.uniforms.fog.value.set(170, 900); }
  sound.update({ speed: car.speed, throttle: on('up') ? 1 : 0, slip: car.squeal || 0, more: car.top - TOP_SPEED, air: car.airborne, grass: car.kind === 'grass', tunnel: Math.max(0, .5 - cover) * 2 }, [...traffic.cars, ...traffic.guests, ...crowd], eye);
  trains.step(dt); trainGlow.begin(); trains.update(trainGlow, sky.night); trainGlow.end(); boats.update(net.clock ?? time);
  waterTime.value = time; smoke(time); for (const [m, s] of city.mills) m.rotation.x = time * s;
  render(dt);
}
/** Moving traffic, plus whatever is parked nearby and in view. */
function everyone(dt) { camera.getWorldDirection(forward); const p = camera.position; trafficView.update([...traffic.cars, ...traffic.guests, ...parked.filter(c => !c.gone && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < 260 ** 2 && (mirror.k > 0 || (c.x - p.x) * forward.x + (c.z - p.z) * forward.z > -24))], time, dt, p, sky.night, crowd); }
function render(dt) { city.cull(camera.position); composer.bloom.strength = .16 + .16 * sky.night; composer.bloom.threshold = 1.05 - .15 * sky.night; renderer.info.reset(); composer.render(dt); if (mirror.k) mirror.render(renderer, tally.box.offsetLeft + tally.box.offsetWidth, sprites()); }
let paused = false;
function frame(now) {
  requestAnimationFrame(frame); if (paused) { last = now; return; }
  const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now;
  const flow = dt * pace(dt) * dawdle(dt); acc += flow; while (acc >= STEP) { simulate(); acc -= STEP; }
  draw(flow);
  if (++frames > 90 && !document.hidden && real < .25) {
    slow = slow * .985 + (real > 1 / 48 ? .015 : 0);
    if (slow > .22 && ratio > 1) { cap = Math.max(1, ratio - .25); slow = 0; frames = 0; resize(); }
  }
}
const sample = await others.sample(); draw(0, true); scene.remove(sample); canvas.classList.add('ready'); requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__drive = {
  net, race, menu, others, services, wanted, bill, tally, mirror, courier, courierView, get bust() { return bust; }, life, parked, trains, boats, car, city, props, composer, camera, renderer, scene, held, THREE, cam, sky, traffic, up, powers, cards, kit, shortcut, tricks, dust, skids, shake, wreckage, feats, sound, stats, trafficView, signals, U,
  /** What belongs in places.js: every spot with open sky above it. */
  places: () => new Courier(traffic, { clear: (x, z, y) => city.ceiling(x, z, y) - y }).table(),
  pause(v) { paused = v; }, get ratio() { return ratio; }, get time() { return time; },
  /** Advance deterministically without waiting for real time. */
  run(sec, keys = []) { held.clear(); keys.forEach(k => held.add(k)); for (let i = 0; i < Math.round(sec * 120); i++) simulate(); held.clear(); },
  shot() { acc = 0; px = car.x; py = car.y; pz = car.z; pyaw = car.yaw; draw(1 / 60, true); },
  /** Advance with rendering-side effects, one 60 Hz frame at a time. */
  play(sec, keys = []) { held.clear(); keys.forEach(k => held.add(k)); for (let i = 0; i < Math.round(sec * 60); i++) { simulate(); simulate(); acc = 0; draw(1 / 60, false); } held.clear(); },
  hour(a) { sky.angle = a * Math.PI; sky.apply(); },
  view(p, t, fov = 50) { model.root.position.set(car.x, car.y, car.z); camera.position.set(...p); camera.lookAt(...t); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); sky.aim(t[0], t[2]); everyone(0); signals.update(traffic.time, camera.position, sky.night); lampView.update(sky.night, time); render(0); camera.fov = cam.fov; },
};
