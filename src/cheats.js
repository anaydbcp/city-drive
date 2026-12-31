// FOR TESTING ONLY: every upgrade for free, in the Escape menu. To take it out again, delete this file and the lines marked `cheats` in main.js.
import { UPGRADES, IDS, KEYS } from './upgrades.js';
import { icon } from './cards.js';
import { Line } from './lettering.js';

/** One more level of an upgrade, or none at all after the last. With every number key taken, the oldest one makes room. */
export function give(up, id) {
  const u = UPGRADES[id], drop = id => { up.levels[id] = 0; up.keys = up.keys.filter(k => k !== id); };
  if (up.levels[id] >= u.most) drop(id); else {
    if (!up.levels[id]++ && u.key) { if (up.keys.length >= KEYS) drop(up.keys[0]); up.keys.push(id); }
    if (id in up.charge) up.charge[id] = up.stock(id);
  }
  if (up.offer) up.next();   // cards already on the table may no longer fit
}

export function cheats(menu, up, sound, powers) {
  const css = document.createElement('style'); css.textContent = `
#menu>div{gap:.72em;padding-top:1em;padding-bottom:1.1em}
#cheats{display:grid;grid-template-columns:repeat(${Math.max(6, Math.ceil(IDS.length / 3))},1fr);gap:.24em;font-size:.86em}
#cheats>div{padding:.34em .4em .26em;background:#14172b;border-radius:.36em;color:#8d93b8;cursor:pointer}
#cheats>.on{color:#fff}
#cheats .icon{height:1.15em;margin:0 auto .26em;stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:2}
#cheats .fill{fill:#4a5078}
#cheats .on .fill{fill:var(--tone)}
#cheats span{display:flex;gap:.1em;height:.18em}
#cheats i{flex:1;border-radius:.06em;background:#2f3454}
#cheats i.own{background:#ffd84a}
#cheats+div{display:flex;flex-direction:column;align-items:center;gap:.35em;height:2.35em;font-size:.72em}
#cheats+div>svg+svg{color:#ffd84a}
#cheats+div+div{display:flex;gap:.5em;font-size:.72em}
#cheats+div+div>div{cursor:pointer;padding:.4em .8em;background:#14172b;border-radius:.42em;color:#ffd84a}
#cheats+div+div>.on{background:#ffd84a;color:#23263f}`; document.head.append(css);
  const grid = document.createElement('div'), info = document.createElement('div'), label = new Line(), does = new Line(), tell = id => { const u = UPGRADES[id]; label.set(u ? u.name.join(' ') + (u.needs ? ` - needs ${UPGRADES[u.needs].name.join(' ')}` : u.key ? ' - number key' : '') : 'Cheats'); does.set(u ? u.say.join(' ') : ''); }, row = document.createElement('div'), button = (t, go) => { const b = document.createElement('div'), l = new Line(); l.set(t); b.append(l.el); b.setAttribute('role', 'button'); b.addEventListener('click', () => { go(b); sound.start(); sound.chosen(); }); row.append(b); }, show = () => cells.forEach(([id, c, pips]) => { c.className = up.levels[id] ? 'on' : ''; pips.forEach((p, i) => { p.className = i < up.levels[id] ? 'own' : ''; }); });
  grid.id = 'cheats'; info.append(label.el, does.el); tell();
  const cells = IDS.map(id => { const c = document.createElement('div'), bar = document.createElement('span'), pips = Array.from({ length: UPGRADES[id].most }, () => document.createElement('i')); bar.append(...pips); c.append(icon(id), bar); c.setAttribute('role', 'button'); c.setAttribute('aria-label', UPGRADES[id].name.join(' ')); c.addEventListener('pointerenter', () => tell(id)); c.addEventListener('click', () => { give(up, id); sound.start(); sound.chosen(); show(); }); return [id, c, pips]; });
  grid.addEventListener('pointerleave', () => tell());
  // No waiting: everything that runs down is full again a moment later
  let endless = false; const step = up.step; up.step = function (...a) { step.apply(this, a); if (endless) for (const id in this.charge) this.charge[id] = this.stock(id);
    if (endless) { powers.twice = false; powers.gun.wait = Math.min(powers.gun.wait, .1); } };   // and any number of jumps in the air; the turret keeps to ten balls a second
  button('Infinite', b => { endless = !endless; b.className = endless ? 'on' : ''; b.setAttribute('aria-pressed', endless); }); button('Clear all', () => { for (const id of IDS) up.levels[id] = 0; up.keys = []; if (up.offer) up.next(); show(); });
  grid.append(...cells.map(c => c[1])); menu.box.firstChild.append(grid, info, row); const open = menu.show; menu.show = function (v) { show(); open.call(this, v); };
}
