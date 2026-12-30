// 2D collision shapes with height ranges, in a uniform spatial hash.
const S = 16;
export class Colliders {
  constructor() { this.grid = new Map(); this.count = 0; }
  _add(o, x0, z0, x1, z1) {
    this.count++; o.stamp = 0;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
      const k = i * 4096 + j; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(o);
    }
  }
  box(x0, z0, x1, z1, y0, y1) { this._add({ t: 0, x0, z0, x1, z1, y0, y1 }, x0, z0, x1, z1); }
  circle(x, z, r, y0, y1) { this._add({ t: 1, x, z, r, y0, y1 }, x - r, z - r, x + r, z + r); }
  segment(ax, az, bx, bz, r, y0, y1) { this._add({ t: 2, ax, az, bx, bz, r, y0, y1 }, Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r); }

  /** Deepest overlap of a vertical cylinder with the world, or null. */
  hit(x, z, r, y, h) {
    let best = null, depth = 1e-6;
    for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++) for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) {
      const cell = this.grid.get(i * 4096 + j); if (!cell) continue;
      for (const o of cell) {
        if (y >= o.y1 || y + h <= o.y0) continue;
        let px, pz, rad = r;
        if (o.t === 0) {
          px = Math.max(o.x0, Math.min(x, o.x1)); pz = Math.max(o.z0, Math.min(z, o.z1));
          if (px === x && pz === z) {   // centre inside: leave through the nearest face
            const d = [x - o.x0, o.x1 - x, z - o.z0, o.z1 - z], m = Math.min(...d), q = d.indexOf(m), D = m + r;
            if (D > depth) { depth = D; best = { nx: q === 0 ? -1 : q === 1 ? 1 : 0, nz: q === 2 ? -1 : q === 3 ? 1 : 0, depth: D }; }
            continue;
          }
        } else if (o.t === 1) { px = o.x; pz = o.z; rad += o.r; }
        else {
          const dx = o.bx - o.ax, dz = o.bz - o.az, t = Math.max(0, Math.min(1, ((x - o.ax) * dx + (z - o.az) * dz) / (dx * dx + dz * dz || 1)));
          px = o.ax + dx * t; pz = o.az + dz * t; rad += o.r;
        }
        const ex = x - px, ez = z - pz, d2 = ex * ex + ez * ez;
        if (d2 >= rad * rad) continue;
        const d = Math.sqrt(d2) || 1e-6, D = rad - d;
        if (D > depth) { depth = D; best = { nx: ex / d, nz: ez / d, depth: D }; }
      }
    }
    return best;
  }
}
