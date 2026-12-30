// The run so far, top left: how long it has lasted, parcels delivered, and everything broken along the way. Being caught ends it.
import { Line } from './lettering.js';

const ICON = [
  '<path d="M8 .9v2.6M5.9.9h4.2M12.7 4.3l1-1"/><circle cx="8" cy="9.2" r="5.6" fill="#fff"/><path d="M8 9.2V6.1M8 9.2l2.1 1.5"/>',
  '<path d="M2 4.6 8 1.8l6 2.8v7.2l-6 2.8-6-2.8z" fill="#f0944a"/><path d="M2 4.6 8 7.4l6-2.8M8 7.4v7.2"/>',
  '<path d="M8 .9l1.7 3.6 3.6-1.7-1 3.9 3 2-3.5 1.5.4 4.1-3.4-2.1-2.6 3-.9-3.9-4.2-.1 2.3-3.2L1 5l4 .1z" fill="#ff5146"/>',
];
export const clock = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, '0'); return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };

export class Stats {
  constructor() {
    const css = document.createElement('style'); css.textContent = `
#stats{position:fixed;top:clamp(12px,2.2vh,26px);left:clamp(14px,1.8vw,32px);display:flex;gap:1em;font-size:clamp(21px,2.3vw,37px);color:#fff;pointer-events:none;user-select:none}
#stats>div{display:flex;align-items:center;gap:.3em}
#stats svg{display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square}
#stats .icon{width:.86em;height:.86em;stroke:#23263f;stroke-width:1.6;stroke-linecap:round}
#stats .edge{stroke:#23263f;stroke-width:2.9;filter:drop-shadow(0 .5px 0 #23263f)}
#stats .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}`; document.head.append(css);
    this.box = document.createElement('div'); this.box.id = 'stats'; this.lines = ['Run time', 'Packages delivered', 'Total damage'].map((name, i) => { const cell = document.createElement('div'), icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = new Line(); cell.title = name; icon.setAttribute('viewBox', '0 0 16 16'); icon.setAttribute('class', 'icon'); icon.setAttribute('aria-label', name); icon.innerHTML = ICON[i]; cell.append(icon, line.el); this.box.append(cell); return line; }); document.body.append(this.box);
  }
  show({ time, parcels, total }) { [clock(time), String(Math.round(parcels)), '$' + (Math.round(total / 10) * 10).toLocaleString('en-US')].forEach((t, i) => this.lines[i].set(t)); }
}
