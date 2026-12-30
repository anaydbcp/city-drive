// Escape opens this: one switch, between the two ways the car can drive. The city carries on behind it.
import { Line } from './lettering.js';

const KEY = 'city-drive-handling';
export class Menu {
  /** onMode(old): called with the saved choice at once, and again on every change. */
  constructor(onMode) {
    this.onMode = onMode; this.open = false; try { this.old = localStorage.getItem(KEY) === 'old'; } catch { this.old = false; }
    const css = document.createElement('style'); css.textContent = `
#menu{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(20,23,43,.38);opacity:0;visibility:hidden;transition:opacity .14s,visibility .14s;user-select:none}
#menu.open{opacity:1;visibility:visible}
#menu>div{display:flex;flex-direction:column;align-items:center;gap:1em;padding:1.35em 1.6em 1.5em;font-size:clamp(20px,2.3vw,34px);background:#23263f;border-radius:.55em;color:#fff}
#menu svg{display:block;height:1em;overflow:visible;fill:none;stroke-linejoin:round;stroke-linecap:square}
#menu .edge{display:none}
#menu .face{stroke:currentColor;stroke-width:1.5;stroke-linejoin:miter;stroke-miterlimit:1.6}
#menu button{all:unset;position:relative;display:grid;grid-template-columns:1fr 1fr;padding:.22em;background:#14172b;border-radius:.42em;cursor:pointer}
#menu button::before{content:'';position:absolute;top:.22em;bottom:.22em;left:.22em;width:calc(50% - .22em);background:#ffd84a;border-radius:.3em;transition:transform .16s ease-out}
#menu button[aria-checked=true]::before{transform:translateX(100%)}
#menu button span{position:relative;display:flex;justify-content:center;padding:.55em 1.25em;color:#8d93b8;transition:color .16s}
#menu button[aria-checked=false] span:first-child,#menu button[aria-checked=true] span:last-child{color:#23263f}`; document.head.append(css);
    const text = t => { const l = new Line(); l.set(t); return l.el; }, half = t => { const s = document.createElement('span'); s.append(text(t)); return s; };
    this.box = document.createElement('div'); this.box.id = 'menu'; const panel = document.createElement('div'); this.button = document.createElement('button'); this.button.type = 'button'; this.button.tabIndex = -1; this.button.setAttribute('role', 'switch'); this.button.setAttribute('aria-label', 'Old driving mode'); this.button.append(half('New'), half('Old')); panel.append(text('Driving'), this.button); this.box.append(panel); document.body.append(this.box);
    this.button.addEventListener('pointerdown', e => e.preventDefault()); this.button.addEventListener('mousedown', e => e.preventDefault());   // the keys stay with the car
    this.button.addEventListener('click', () => this.set(!this.old)); this.box.addEventListener('click', e => { if (e.target === this.box) this.show(false); }); this.set(this.old);
  }
  show(open) { this.open = open; this.box.classList.toggle('open', open); }
  set(old) { this.old = old; this.button.setAttribute('aria-checked', old); try { localStorage.setItem(KEY, old ? 'old' : 'new'); } catch { /* private window: it lasts until the page is closed */ } this.onMode(old); }
  /** True if the key was for the menu. */
  key(e) {
    if (e.code === 'Escape') { if (!e.repeat) this.show(!this.open); return true; }
    if (this.open && (e.code === 'Enter' || e.code === 'NumpadEnter')) { if (!e.repeat) this.set(!this.old); e.preventDefault(); return true; } return false;
  }
}
