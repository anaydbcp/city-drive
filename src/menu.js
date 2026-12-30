// Escape opens this: a switch between the two ways the car can drive, and the volume. The city carries on behind it.
import { Line } from './lettering.js';

const KEY = 'city-drive-handling', LOUD = 'city-drive-volume';
export class Menu {
  /** onMode(old), onVolume(0..1, by hand): called with the saved choice at once, and again on every change. */
  constructor(onMode, onVolume) {
    this.onMode = onMode; this.onVolume = onVolume; this.open = false; try { this.old = localStorage.getItem(KEY) === 'old'; } catch { this.old = false; }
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
#menu button[aria-checked=false] span:first-child,#menu button[aria-checked=true] span:last-child{color:#23263f}
#menu button+svg{margin-top:.45em}
#menu input{all:unset;box-sizing:border-box;width:100%;height:1.5em;padding:0 .3em;border-radius:.42em;background:#14172b;cursor:pointer;touch-action:none}
#menu input::-webkit-slider-runnable-track{height:.42em;border-radius:.21em;background:linear-gradient(90deg,#ffd84a var(--v),#8d93b8 var(--v))}
#menu input::-webkit-slider-thumb{-webkit-appearance:none;width:.62em;height:1.06em;margin-top:-.32em;border-radius:.2em;background:#fff}
#menu input::-moz-range-track{height:.42em;border-radius:.21em;background:#8d93b8}
#menu input::-moz-range-progress{height:.42em;border-radius:.21em;background:#ffd84a}
#menu input::-moz-range-thumb{width:.62em;height:1.06em;border:0;border-radius:.2em;background:#fff}`; document.head.append(css);
    const text = t => { const l = new Line(); l.set(t); return l.el; }, half = t => { const s = document.createElement('span'); s.append(text(t)); return s; };
    this.box = document.createElement('div'); this.box.id = 'menu'; const panel = document.createElement('div'); this.button = document.createElement('button'); this.button.type = 'button'; this.button.tabIndex = -1; this.button.setAttribute('role', 'switch'); this.button.setAttribute('aria-label', 'Old driving mode'); this.button.append(half('New'), half('Old')); this.slider = document.createElement('input'); Object.assign(this.slider, { type: 'range', min: 0, max: 100, step: 1, tabIndex: -1 }); this.slider.setAttribute('aria-label', 'Volume'); panel.append(text('Driving'), this.button, text('Volume'), this.slider); this.box.append(panel); document.body.append(this.box);
    this.button.addEventListener('pointerdown', e => e.preventDefault()); this.button.addEventListener('mousedown', e => e.preventDefault());   // the keys stay with the car
    this.slider.addEventListener('input', () => this.loud(this.slider.value / 100, true)); for (const t of ['change', 'pointerup']) this.slider.addEventListener(t, () => this.slider.blur());
    let v = 1; try { v = parseFloat(localStorage.getItem(LOUD) ?? 1); } catch { /* as below */ } this.loud(v >= 0 && v <= 1 ? v : 1);
    this.button.addEventListener('click', () => this.set(!this.old)); this.box.addEventListener('click', e => { if (e.target === this.box) this.show(false); }); this.set(this.old);
  }
  show(open) { this.open = open; this.box.classList.toggle('open', open); }
  set(old) { this.old = old; this.button.setAttribute('aria-checked', old); try { localStorage.setItem(KEY, old ? 'old' : 'new'); } catch { /* private window: it lasts until the page is closed */ } this.onMode(old); }
  loud(v, byHand = false) { this.slider.value = Math.round(v * 100); this.slider.style.setProperty('--v', v * 100 + '%'); if (byHand) try { localStorage.setItem(LOUD, v); } catch { /* the same */ } this.onVolume(v, byHand); }
  /** True if the key was for the menu. */
  key(e) {
    if (e.code === 'Escape') { if (!e.repeat) this.show(!this.open); return true; }
    if (this.open && (e.code === 'Enter' || e.code === 'NumpadEnter')) { if (!e.repeat) this.set(!this.old); e.preventDefault(); return true; } return false;
  }
}
