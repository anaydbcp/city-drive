// The upgrade cards after a delivery, and the row of number keys they fill. All the text is in the game's own lettering, on the menu's panels.
import { Line } from './lettering.js';
import { UPGRADES } from './upgrades.js';

// Drawn like the letters: one heavy stroke with cut corners, on a grid of 16. The first path of each is filled with the accent colour
const ICON = {
  engine: ['M4.4 5h7.2v7H4.4z', 'M4.4 7H1.6v3.4h2.8M11.6 6.8h1.6l1.2 1.2v3.4h-2.8M6 5V2.4h4V5M6.4 12v1.8h3.2V12'],
  nitro: ['M5 6.4 6.6 4.8h2.8L11 6.4v7l-.8.8H5.8L5 13.4z', 'M8 4.8V2M5.8 2h4.4M5 9h6'],
  drift: ['M9.4 1.8h4.8v4.8z', 'M11.4 4.6 8.8 7.2v2.4L5.6 12.8v1.4M6.6 4 4.2 6.4v2.4L1.8 11.2v3M12.4 9.6v1.6l-2.2 2.2v.8'],
  springs: ['M3 1.6h10v3H3z', 'M11.6 6.6 4.4 8l7.2 1.6-7.2 1.6M3 14.2h10'],
  glider: ['M8 3 15 9.4H9.4L8 7.6 6.6 9.4H1z', 'M8 7.6v5.6M5.8 13.2h4.4'],
  bull: ['M2 5.4h12v4.8H2z', 'M5.8 2.8v10.6M10.2 2.8v10.6M3.6 2.8h8.8'],
  shock: ['M6.2 1.8h3.6v2.8H12L8 8.6 4 4.6h2.2z', 'M4.6 11.4h6.8M1.6 11.4v2.8h12.8v-2.8'],
  pinball: ['M10.6 1.8h2.2l1.4 1.4v2.2l-1.4 1.4h-2.2L9.2 5.4V3.2z', 'M8.8 7.2 6.4 11 4.2 7.6 1.8 14.2M8.6 14.2h5.6'],
  ball: ['M7.6 6.8h3.6l3 3v2l-2.4 2.4H7.6L5 11.6V9.4z', 'M6.2 7.8 1.8 2M1.8 5V2h3'],
  oil: ['M8 1.8 11.4 6v2.6L9.8 10.2H6.2L4.6 8.6V6z', 'M4 12.2H1.8v2h12.4v-2H12'],
  emp: ['M1.8 6v4h2.6L8.4 13.4V2.6L4.4 6z', 'M10.8 6v4M13.8 3.6v8.8'],
  express: ['M5.8 4.4h4.4L13 7.2v4.2l-2.8 2.8H5.8L3 11.4V7.2z', 'M8 4.4V1.8M5.8 1.8h4.4M8 7v2.6h2'],
  burn: ['M4 1.8h8v4.4H4z', 'M4.4 8.8v2.4M8 8.8v5.4M11.6 8.8v2.4'],
  tip: ['M8.8 2 14.2 6.6 8.8 11.2z', 'M1.8 6.6h5.4M1.8 14.2h12.4'],
  hill: ['M1.8 5.4 13 14.2H1.8z', 'M7.4 2.2 13 7M13.6 2.8v4.8H8.8'],
  twin: ['M8 1.8 12.6 6.6H3.4z', 'M3.4 10.8 8 8l4.6 2.8M3.4 14.6 8 11.8l4.6 2.8'],
  saw: ['M6.4 4.8h3.2l1.6 1.6v3.2l-1.6 1.6H6.4L4.8 9.6V6.4z', 'M8 4.6V1.8M8 11.4v2.8M4.6 8H1.8M11.4 8h2.8M5 5 3.4 3.4M11 11l1.6 1.6M11 5l1.6-1.6M5 11l-1.6 1.6'],
  volt: ['M9.6 1.6 3.4 9h4l-1 5.4L12.6 7h-4z'],
  pair: ['M3 8.2h2.8l1.6 1.6v2.6L5.8 14H3l-1.4-1.6V9.8z', 'M10.6 8.2h2.6l1.4 1.6v2.6L13.2 14h-2.6L9.2 12.4V9.8zM4.6 7.8 7 2.2h2l2.8 5.6'],
  whirl: ['M6.8 6h2.4l1.2 1.2v2.2l-1.2 1.2H6.8L5.6 9.4V7.2z', 'M13.8 9.6v2L11.4 14H4.6L2.2 11.6V4.4L4.6 2h5.8l2.4 2.4M14.2 1.4v4h-4'],
  boom: ['M8 1.6 9.8 5.2 14 4.2 11.8 8 14 11.8 9.8 10.8 8 14.4 6.2 10.8 2 11.8 4.2 8 2 4.2 6.2 5.2z'],
  snow: ['M9.6 4.6h2.8l1.8 1.8v2.8L12.4 11H9.6L7.8 9.2V6.4z', 'M1.8 14.2h12.4M1.8 5h3.4M1.8 9.4h3.4'],
  turret: ['M3.4 6.4h6.2v4.2H3.4z', 'M9.8 8.4h4.6M6.4 10.8v3.2M2.4 14.2h8M6.4 6.2V2.8M4.6 2.4h3.6'],
  cut: ['M10 7h5l-2.5 3.8z', 'M12.4 6.6V5L10 2.6H6L3.6 5v6M1.4 14.2h4.4M10.2 14.2h4.4'],
  dash: ['M5.2 4v8L1.2 8z', 'M8 2.6v10.8M11 4.6 14.4 8 11 11.4'],
  flip: ['M1.6 8.4h6L4.6 12.6z', 'M4.6 8V4.6l2.2-2.2h3.4l2.2 2.2v9.6'],
  back: ['M7.4 3.4v9.2L1.8 8z', 'M13.8 3.6v8.8L8.8 8z'],
  gate: ['M3.6 2.2h1.8l1.6 2v7.6l-1.6 2H3.6L2 11.8V4.2z', 'M10.6 2.2h1.8l1.6 2v7.6l-1.6 2h-1.8l-1.6-2V4.2z'],
  mine: ['M5.4 6.8h5.2l2 2v2.6l-2 2H5.4l-2-2V8.8z', 'M8 6.6V3M6.2 2.4h3.6M3.6 6 2 4.4M12.4 6 14 4.4'],
  smoke: ['M4.2 6.4 6.2 3.6h3.4l1.8 2.4h1.4l1.6 1.8v2.4l-1.6 1.4H3.2l-1.6-1.4V8z', 'M3.2 14.4h4.4M10.6 14.4h2'],
};
const TONE = { drive: '#ffd84a', smash: '#ff5146', escape: '#7dffa0', work: '#ff9f2e' }, OWN = '#ffd84a', NS = 'http://www.w3.org/2000/svg', WAIT = 420, GO = 260;
const el = (tag, name, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...kids); return e; }, text = t => { const l = new Line(); l.set(t); return l.el; };
export const icon = id => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', 'icon'); s.style.setProperty('--tone', TONE[UPGRADES[id].kind]); ICON[id].forEach((d, i) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); if (!i) p.setAttribute('class', 'fill'); s.append(p); }); return s; };

export class Cards {
  /** choose(i): the player has decided. From outside: flying, twice: in the air, and the second hop used up; cue: the key a shortcut wants pressed now. */
  constructor(up, sound, choose) {
    Object.assign(this, { up, sound, choose, shown: null, ready: 0, busy: 0, row: '', cells: [], open: false, flying: false, twice: false, cue: null }); const css = document.createElement('style'); css.textContent = `
#deck{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.7em;font-size:clamp(22px,min(3vw,5vh),44px);pointer-events:none;user-select:none;visibility:hidden;transition:visibility .2s}
#deck.open{visibility:visible}
#deck>div{display:flex;gap:.6em}
#deck svg,#keys svg{display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square}
#deck .edge,#keys .edge{display:none}
#deck .face,#keys .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}
#deck .icon,#keys .icon{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:2}
#deck .fill,#keys .fill{fill:var(--tone)}
.card{all:unset;box-sizing:border-box;width:6em;display:flex;flex-direction:column;align-items:center;padding:.4em .4em .55em;background:#23263f;border-radius:.55em;color:#fff;cursor:pointer;opacity:0;transform:translateY(1.4em);transition:opacity .16s,transform .2s cubic-bezier(.2,1.5,.5,1)}
#deck.in .card{opacity:1;transform:none}
#deck.in .card:nth-child(2){transition-delay:.05s}
#deck.in .card:nth-child(3){transition-delay:.1s}
#deck.gone .card{opacity:0;transition-delay:0s;transform:translateY(.6em)}
#deck.gone .card.won{opacity:1;transform:scale(1.09)}
.card>.art{align-self:stretch;display:flex;justify-content:center;padding:.5em 0;background:#14172b;border-radius:.42em}
#deck .art .icon{height:2.5em}
.card>.name{display:flex;flex-direction:column;align-items:center;justify-content:center;height:1.75em;margin:.26em 0 .14em}
.card>.name svg{font-size:.98em;margin:-.09em 0}
.card>.say{display:flex;flex-direction:column;align-items:center;justify-content:center;height:1.3em;color:#aeb3d2}
.card>.say svg{font-size:.72em;margin:-.05em 0}
.pips{display:flex;gap:.18em;height:.3em;margin:.42em 0 .5em}
.pips i{width:.62em;height:.3em;border-radius:.09em;background:#14172b}
.pips i.own{background:${OWN}}
.pips i.new{background:#fff}
.cap{display:flex;align-items:center;justify-content:center;min-width:1.5em;height:1.4em;box-sizing:border-box;border-radius:.34em;background:${OWN};color:#23263f}
#deck.in .card{pointer-events:auto}
#keys{position:fixed;left:clamp(12px,1.8vw,32px);bottom:clamp(12px,2.2vh,26px);display:flex;gap:.32em;font-size:clamp(23px,2.6vw,42px);pointer-events:none;user-select:none;color:#fff}
#keys>div{position:relative;box-sizing:border-box;width:2.1em;padding:.24em .24em .26em;background:#23263f;border-radius:.42em;transition:color .14s,transform .12s}
#keys>.no{color:#8d93b8}
#keys>.no .fill{fill:#4a5078}
#keys>.hit{transform:translateY(-.14em)}
#keys>.cue{color:#23263f;background:${OWN};transform:translateY(-.14em) scale(1.12)}
#keys>.cue .digit{color:inherit}
#keys>.cue .fill{fill:#fff}
#keys .icon{height:1.02em;margin:.02em 0 .2em auto}
#keys .digit{position:absolute;left:.3em;top:.12em;font-size:.86em;color:${OWN}}
#keys .no .digit{color:inherit}
#keys .bar{display:flex;gap:.1em;height:.2em}
#keys .bar i{flex:1;border-radius:.08em;background:linear-gradient(90deg,${OWN} var(--v),#14172b var(--v))}
#keys .no .bar i{background:linear-gradient(90deg,#8d93b8 var(--v),#14172b var(--v))}
#keys>.clock{display:flex;align-items:center;gap:.3em;width:auto;padding:.24em .5em .24em .4em}
#keys>.clock .icon{margin:0}
#keys>.clock .digit{position:static;font-size:1em;color:inherit;margin:0}`; document.head.append(css);
    this.box = el('div'); this.box.id = 'deck'; this.line = el('div'); this.box.append(this.line); this.keys = el('div'); this.keys.id = 'keys'; document.body.append(this.keys, this.box);
    this.box.addEventListener('pointerdown', e => e.preventDefault());
    this.clock = el('div', 'clock', icon('express')); this.time = new Line(); this.time.el.classList.add('digit'); this.clock.append(this.time.el);
  }
  /** True if the key was for the cards: while they are up the number keys do nothing else. */
  key(e) {
    if (!this.up.offer) return false; const n = digit(e); if (n) { if (!e.repeat) this.pick(n - 1); return true; } return false;
  }
  /** A key pressed in the first moment was meant for something else. */
  get deaf() { return !this.open || performance.now() < Math.max(this.ready, this.busy); }
  pick(i) { if (this.deaf || !this.up.offer?.[i]) return; const card = this.line.children[i]; card.classList.add('won'); this.box.classList.add('gone'); this.busy = performance.now() + GO; this.choose(i); }
  /** Somebody has been away: start listening afresh. */
  pause() { this.ready = performance.now() + WAIT; }
  hide() { this.shown = null; this.open = false; this.box.className = ''; }
  lay(offer) {
    this.shown = offer; this.line.replaceChildren(...offer.map((id, i) => {
      const u = UPGRADES[id], has = this.up.has(id), pips = el('span', 'pips', ...Array.from({ length: u.most }, (_, n) => el('i', n < has ? 'own' : n === has ? 'new' : ''))), c = el('button', 'card', el('span', 'art', icon(id)), el('span', 'name', ...u.name.map(text)), el('span', 'say', ...(has && u.more || u.say).map(text)), pips, el('span', 'cap', text(String(i + 1))));
      c.type = 'button'; c.tabIndex = -1; c.setAttribute('aria-label', u.name.join(' ')); c.addEventListener('click', () => this.pick(i)); return c;
    }));
    this.box.className = 'open'; void this.box.offsetWidth; this.box.classList.add('in'); this.ready = performance.now() + WAIT; this.open = true; this.sound.deal();
  }
  /** Once a frame, in real time. hold: not now (a race, an arrest). */
  update(hold) {
    const now = performance.now(), { up } = this; if (now >= this.busy) { const l = hold ? null : up.offer; if (l && l !== this.shown) this.lay(l); else if (!l && this.open) this.hide(); }
    // The row: built again only when there is something new in it, filled in steps of a fiftieth
    const parts = id => up.stock(id), row = hold ? '' : up.keys.map(id => id + parts(id)).join() + (up.clock ? '+' : ''); if (row !== this.row) { this.row = row; this.cells = hold ? [] : up.keys.map((id, i) => { const digit = text(String(i + 1)); digit.classList.add('digit'); const bars = Array.from({ length: parts(id) }, () => el('i')), cell = el('div', '', digit, icon(id), el('span', 'bar', ...bars)); return { id, cell, bars, was: '' }; }); this.keys.replaceChildren(...this.cells.map(c => c.cell), ...(row.endsWith('+') ? [this.clock] : [])); this.tone = ''; }
    for (const c of this.cells) { const on = c.id === 'glider' ? this.flying : c.id === 'springs' && this.flying ? up.has('twin') && !this.twice : up.ready(c.id), look = c.id === this.cue ? 'cue' : `${on ? '' : 'no'}${c.hit > now ? ' hit' : ''}`; if (c.look !== look) c.cell.className = c.look = look; const w = Math.round(up.charge[c.id] * 50); if (w === c.was) continue; c.was = w; c.bars.forEach((b, i) => b.style.setProperty('--v', Math.max(0, Math.min(1, w / 50 - i)) * 100 + '%')); }
    if (up.clock) { const s = Math.max(0, Math.ceil(up.clock.left)), tone = !s ? '#8d93b8' : s <= 10 ? '#ff5146' : '#fff'; this.time.set(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); if (tone !== this.tone) this.clock.style.color = this.tone = tone; }
  }
  /** A key was used: its tile jumps. */
  tap(id) { const c = this.cells.find(c => c.id === id); if (c) c.hit = performance.now() + 130; }
}
/** 1 to 9 for a number key, on either side of the keyboard. Nothing for any other key. */
export const digit = e => { const d = e.metaKey || e.ctrlKey || e.altKey ? null : /^(?:Digit|Numpad)(\d)$/.exec(e.code); return d ? +d[1] : 0; };
