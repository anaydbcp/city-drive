// The grid the whole city stands on.
export const T = 16;            // world units per road tile
export const RISE = 0.5 * T;    // height between levels
export const LEVELS = 6;        // street, terrace, skyway, summit, crown loop, skyline drive
export const CX = 27, CZ = 21;  // grid cell at the world origin
export const wx = c => (c - CX) * T;
export const wz = c => (c - CZ) * T;
export const cellX = x => Math.round(x / T + CX);
export const cellZ = z => Math.round(z / T + CZ);

// Directions, counter-clockwise seen from above: E N W S. Rotating a tile by k quarter turns adds k.
export const DX = [1, 0, -1, 0], DZ = [0, -1, 0, 1];
export const key = (x, z) => (x + 64) + (z + 64) * 256;
export const unkey = k => [(k % 256) - 64, Math.floor(k / 256) - 64];
