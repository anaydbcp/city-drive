// What the player is getting away with right now: cars hit in a row and metres dragged, scraped or flown. Hits and flights are shown low in the
// middle of the screen; drags and scrapes are only counted, for the sparks and sounds that build up along the way.
import { Line } from './lettering.js';

const HOLD = 1.5, STEPS = { DRAG: 20, SCRAPE: 30, AIR: 12 }, LEAST = { AIR: 9 }, COLOURS = ['#ffffff', '#ffd84a', '#ff9f2e', '#ff5146', '#ff4fc3'];

export class Feats {
  constructor(sound) {
    this.sound = sound; const css = document.createElement('style'); css.textContent = `
#feat{position:fixed;left:50%;bottom:clamp(30px,8vh,90px);transform:translateX(-50%);opacity:0;pointer-events:none;user-select:none;font-size:clamp(26px,3.3vw,52px)}
#feat svg{display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square}
#feat .edge{stroke:#23263f;stroke-width:3;filter:drop-shadow(0 .5px 0 #23263f)}
#feat .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}`; document.head.append(css);
    this.box = document.createElement('div'); this.box.id = 'feat'; this.line = new Line(); this.box.append(this.line.el); document.body.append(this.box); this.kind = null; this.n = 0; this.at = -9; this.pop = 0; this.shown = 0;
  }
  start(kind, now) { if (this.kind !== kind || now - this.at > HOLD) { this.kind = kind; this.n = 0; this.level = 0; } this.at = now; }
  bump(level) { this.pop = 1; this.level = level; this.sound.feat(level); }
  /** Another car hit before the last one was forgotten. */
  hit(now) { if (this.kind === 'DRAG' && now - this.at < .4) return; this.start('HIT', now); this.n++; if (this.n > 1) this.bump(this.n - 1); }
  /** Returns true each time the distance passes another step. */
  run(kind, metres, now) { if (this.kind === 'HIT' && this.n > 1 && now - this.at < .7 && kind !== 'DRAG' || this.kind === 'DRAG' && kind === 'SCRAPE' && now - this.at < .4) return false; this.start(kind, now); this.n += metres; const l = Math.floor(this.n / STEPS[kind]); if (l <= this.level) return false; this.bump(l); return true; }
  show(now, dt, off) {
    const on = !off && this.kind && now - this.at < HOLD && (this.kind === 'HIT' ? this.n > 1 : this.n >= (LEAST[this.kind] ?? Infinity)); this.shown += ((on ? 1 : 0) - this.shown) * (1 - Math.exp(-(on ? 18 : 7) * dt)); this.pop *= Math.exp(-8 * dt);
    if (on) this.line.set(this.kind === 'HIT' ? `HIT X${this.n}` : `${this.kind} ${Math.round(this.n)} M`); if (this.shown < .01 && !this.was) return; this.was = this.shown >= .01;
    this.box.style.opacity = this.was ? this.shown.toFixed(2) : '0'; this.box.style.color = COLOURS[Math.min(COLOURS.length - 1, this.level || 0)]; this.box.style.transform = `translateX(-50%) scale(${(1 + .3 * this.pop).toFixed(3)}) rotate(${(this.pop * -3).toFixed(2)}deg)`;
  }
}
