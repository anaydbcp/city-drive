// Top right: the player's money. Below zero is debt.
import { Line } from './lettering.js';

const money = n => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US');

// Out of debt is the safe zone. Below that, the same steps at which the police get more serious (services.js)
const LEVELS = [[-Infinity, '#7dffa0'], [1, '#ffffff'], [6000, '#ffd84a'], [12000, '#ff9f2e'], [40000, '#ff5146'], [100000, '#ff4fc3']];

export class Bill {
  constructor(sound) {
    this.sound = sound; const css = document.createElement('style'); css.textContent = `
#black{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none}
#bill{position:fixed;top:clamp(8px,1.6vh,20px);right:clamp(12px,1.8vw,32px);display:flex;flex-direction:column;align-items:flex-end;pointer-events:none;user-select:none}
#bill svg{display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square}
#bill svg:first-child{font-size:clamp(50px,6.4vw,104px);transform-origin:100% 40%}
#bill .edge{stroke:#23263f;stroke-width:2.9;filter:drop-shadow(0 .5px 0 #23263f)}
#bill .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}`; document.head.append(css);
    const el = (t, id) => { const e = document.createElement(t); if (id) e.id = id; return e; }; this.black = el('div', 'black'); this.box = el('div', 'bill'); this.box.setAttribute('role', 'status'); this.num = new Line(); this.box.append(this.num.el); document.body.append(this.black, this.box); this.shown = this.target = this.pop = this.level = 0; this.num.el.style.color = LEVELS[0][1];
  }
  /** One flat colour per level, with an extra kick when a new one is reached or the debt is gone. */
  look(n, quiet) { const debt = -n; let k = 0; while (k + 1 < LEVELS.length && debt >= LEVELS[k + 1][0]) k++; if (k === this.level) return; if (k > 1 && k > this.level || !k && this.level) this.pop = 2.2; if (!k && this.level && !quiet) this.sound.safe(); this.level = k; this.num.el.style.color = LEVELS[k][1]; }
  show(cash, now, dt) {
    const d = cash - this.target; if (d) { const up = d > 0; if (up) this.sound.earn(d); else this.sound.lose(-d); this.run = up === this.up && now - (this.moved ?? -9) < 1 ? (this.run || 0) + 1 : 0; this.up = up; this.moved = now; this.pop = Math.max(this.pop, Math.min(1, .25 + Math.abs(d) / 400)); this.target = cash; }
    const gap = cash - this.shown; if (Math.abs(gap) > 5) this.sound.tick(gap > 0 ? 1 - Math.min(1, gap / 3000) : Math.min(1, (this.run || 0) / 60), gap > 0);
    this.shown = Math.abs(gap) < 6 ? cash : this.shown + (gap > 0 ? Math.min(gap, Math.max(gap * (1 - Math.exp(-4 * dt)), 700 * dt)) : gap * (1 - Math.exp(-9 * dt))); const n = this.shown === cash ? cash : Math.round(this.shown / 10) * 10;
    this.look(n); this.pop *= Math.exp(-7 * dt); this.num.set(money(n)); this.num.el.style.transform = this.pop > .01 ? `scale(${(1 + .16 * this.pop).toFixed(3)})` : '';
  }
  fade(k) { this.black.style.opacity = k.toFixed(3); }
  /** After an arrest: the debt runs back to nothing. */
  count(n, moving) {
    if (!moving && n < 0) this.from = n; if (moving && this.shown !== n) this.sound.untick(n / (this.from || n)); if (!n && this.shown < 0) this.sound.cleared(); this.shown = this.target = n || 0; this.num.el.style.transform = ''; this.num.set(money(n)); this.look(n, true); this.pop = 0;
  }
}
