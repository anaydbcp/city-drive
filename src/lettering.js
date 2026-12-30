// The game's own lettering: one heavy stroke with cut corners, like the low-poly city it sits on.
// Each glyph is a width and some strokes on a grid 6 units high; a trailing z closes the stroke.
const G = {
  0: [4, '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 z'], 1: [4, '.7,1.1 .9,1.1 2,0 2.2,0 2.2,6', '.7,6 3.7,6'], 2: [4, '0,1.5 0,1 1,0 3,0 4,1 4,2.3 0,5.1 0,6 4,6'], 3: [4, '0,0 3,0 4,1 4,2 3,3 1.2,3', '3,3 4,4 4,5 3,6 0,6'], 4: [4, '3.2,6 3.2,0 2.6,0 0,3.4 0,4.4 4.1,4.4'],
  5: [4, '4,0 0,0 0,2.5 3,2.5 4,3.5 4,5 3,6 0,6'], 6: [4, '3.7,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.5 3,2.5 0,2.5'], 7: [4, '0,0 4,0 4,1.3 2,4.3 2,6'], 8: [4, '1,0 3,0 4,1 4,2 3,3 1,3 0,2 0,1 z', '1,3 3,3 4,4 4,5 3,6 1,6 0,5 0,4 z'], 9: [4, '.3,6 3,6 4,5 4,1 3,0 1,0 0,1 0,2.5 1,3.5 4,3.5'],
  $: [4, '4,1.1 4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5 0,4.9', '2,-.9 2,0', '2,6 2,6.9'], ',': [.2, '.1,6 .1,7.1'], ':': [.2, '.1,1.7 .1,1.9', '.1,4.4 .1,4.6'], '+': [3, '0,3 3,3', '1.5,1.5 1.5,4.5'], '-': [2.4, '0,3 2.4,3'], "'": [.2, '.1,0 .1,1.4'], ' ': [1.3],
  A: [4, '0,6 0,1.3 1.3,0 2.7,0 4,1.3 4,6', '0,3.8 4,3.8'], B: [4, '0,0 3,0 4,1 4,2 3,3 0,3', '3,3 4,4 4,5 3,6 0,6 0,0 1,0'], C: [3.8, '4,0 1,0 0,1 0,5 1,6 4,6'], D: [4, '0,0 2.8,0 4,1.2 4,4.8 2.8,6 0,6 z'], E: [3.6, '4,0 0,0 0,6 4,6', '0,3 3.3,3'], F: [3.6, '4,0 0,0 0,6', '0,3.1 3.3,3.1'], G: [4, '4,0 1,0 0,1 0,5 1,6 4,6 4,3.2 2.3,3.2'], H: [4, '0,0 0,6', '4,0 4,6', '0,3 4,3'], I: [0, '0,0 0,6'], J: [3.4, '3.4,0 3.4,5 2.4,6 1,6 0,5 0,4.4'], K: [3.8, '0,0 0,6', '0,3 1.3,3 3.8,.2 3.8,0', '0,3 1.3,3 3.8,5.8 3.8,6'], L: [3.4, '0,0 0,6 3.5,6'], M: [5, '0,6 0,0 .5,0 2.1,2.6 2.9,2.6 4.5,0 5,0 5,6'], N: [4, '0,6 0,0 .5,0 3.5,6 4,6 4,0'], O: [4, '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 z'], P: [4, '0,6 0,0 3,0 4,1 4,2.6 3,3.6 0,3.6'], Q: [4, '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 z', '2.5,4.5 3.8,5.8'], R: [4, '0,6 0,0 3,0 4,1 4,2.4 3,3.4 0,3.4', '2.5,3.8 4,5.4 4,6'], S: [4, '4,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 0,6'], T: [4, '0,0 4,0', '2,0 2,6'], U: [4, '0,0 0,5 1,6 3,6 4,5 4,0'], V: [4, '0,0 0,2.6 1.7,6 2.3,6 4,2.6 4,0'], W: [5.4, '0,0 0,4 1,6 1.6,6 2.3,3.2 3.1,3.2 3.8,6 4.4,6 5.4,4 5.4,0'], X: [4, '0,0 0,.6 4,5.4 4,6', '4,0 4,.6 0,5.4 0,6'], Y: [4, '0,0 0,1.6 1.5,3.3 2.5,3.3 4,1.6 4,0', '2,3.3 2,6'], Z: [4, '0,0 4,0 4,.9 0,5.1 0,6 4,6'],
};
const GAP = 2.15, cache = new Map();
/** Text as one SVG path, starting at x = 0, and its width. */
export function letters(text) {
  let x = 0, d = ''; for (const ch of text.toUpperCase()) { const g = G[ch]; if (!g) continue; for (const s of g.slice(1)) { const key = s + x; let q = cache.get(key); if (!q) { if (cache.size > 4000) cache.clear(); cache.set(key, q = 'M' + s.replace(' z', 'Z').replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, b) => `${+(+a + x).toFixed(2)} ${b}`)); } d += q; } x += g[0] + (ch === ' ' ? 1 : GAP); } return { d, w: Math.max(0, x - GAP) };
}
const NS = 'http://www.w3.org/2000/svg', EDGE = 1.5;   // room round the outside for the outline
/** An element that shows a line of this lettering, right-aligned, `em` high. */
export class Line {
  constructor() { const mk = (t, c) => { const e = document.createElementNS(NS, t); if (c) e.setAttribute('class', c); return e; }; this.el = mk('svg'); this.back = mk('path', 'edge'); this.front = mk('path', 'face'); this.el.append(this.back, this.front); this.text = null; }
  set(text) { if (text === this.text) return; this.text = text; const { d, w } = letters(text), W = w + EDGE * 2, H = 9 + EDGE * 2; this.el.setAttribute('viewBox', `${-EDGE} ${-1.5 - EDGE} ${W.toFixed(2)} ${H}`); this.el.style.width = (W / H).toFixed(3) + 'em'; this.el.setAttribute('aria-label', text); this.back.setAttribute('d', d); this.front.setAttribute('d', d); }
}
