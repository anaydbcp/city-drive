// The few words a race needs: the invitation, the countdown and how it ended.
import { Line } from './lettering.js';

const COUNT = { 3: '#ff5146', 2: '#ff9f2e', 1: '#ffd84a' };
export class RaceView {
  constructor(sound) {
    this.sound = sound; const css = document.createElement('style'); css.textContent = `
#race{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;pointer-events:none;user-select:none}
#race svg{position:absolute;display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square;opacity:0}
#race .edge{stroke:#23263f;stroke-width:2.9;filter:drop-shadow(0 .5px 0 #23263f)}
#race .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}
#race svg:nth-child(1){bottom:clamp(26px,7vh,80px);font-size:clamp(22px,2.4vw,38px);color:#fff;transition:opacity .18s}
#race svg:nth-child(2){top:24%;font-size:clamp(90px,19vh,220px)}
#race svg:nth-child(3){top:26%;font-size:clamp(52px,11vh,130px)}`; document.head.append(css);
    this.box = document.createElement('div'); this.box.id = 'race'; [this.ask, this.num, this.word] = [0, 0, 0].map(() => { const l = new Line(); this.box.append(l.el); return l; }); this.ask.set('Press E to race'); document.body.append(this.box); this.was = 0; this.t = 9; this.beat = 0;
  }
  end(result) { if (!result) return; this.t = 0; this.word.set(result === 'win' ? 'You win' : 'You lose'); this.word.el.style.color = result === 'win' ? '#7dffa0' : '#ff5146'; if (result === 'win') this.sound.win(); else this.sound.lost(); }
  update(race, dt) {
    this.ask.el.style.opacity = race.offer !== null ? 1 : 0; const n = race.count; this.beat += dt;
    if (n !== this.was) { if (n) { this.num.set(String(n)); this.num.el.style.color = COUNT[n]; this.beat = 0; this.sound.countdown(false); } else if (this.was === 1 && race.on) this.sound.countdown(true); this.was = n; }
    this.num.el.style.opacity = n ? 1 : 0; if (n) this.num.el.style.transform = `scale(${(1 + .45 * Math.exp(-11 * this.beat)).toFixed(3)})`;
    this.t += dt; const k = this.t < 2.4 ? Math.min(1, this.t / .12) : Math.max(0, 1 - (this.t - 2.4) / .4); this.word.el.style.opacity = k.toFixed(2); if (k) this.word.el.style.transform = `scale(${(1 + .35 * Math.exp(-9 * this.t)).toFixed(3)})`;
  }
}
