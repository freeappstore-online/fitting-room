// A distance grid round the body (and round clothes already on), so cloth and hair can rest on it.
import { clamp } from './math';

export class Field {
  readonly nx: number; readonly ny: number; readonly nz: number; readonly d: Float32Array;
  constructor(readonly min: [number, number, number], max: [number, number, number], readonly cell = 1) {
    this.nx = Math.ceil((max[0] - min[0]) / cell) + 1; this.ny = Math.ceil((max[1] - min[1]) / cell) + 1; this.nz = Math.ceil((max[2] - min[2]) / cell) + 1;
    this.d = new Float32Array(this.nx * this.ny * this.nz).fill(1e3);
  }
  /** Adds a surface given by points with outward normals about `gap` cm apart. */
  addSurface(pos: ArrayLike<number>, nor: ArrayLike<number>, from: number, to: number, band = 3, gap = 1.3, inflate = 0) {
    const { nx, ny, nz, cell, min, d } = this, best = new Float32Array(d.length).fill(1e3), sd = new Float32Array(d.length).fill(1e3);
    const r = Math.ceil(band / cell);
    for (let i = from; i < to; i++) {
      const x = (pos[i * 3]! - min[0]) / cell, y = (pos[i * 3 + 1]! - min[1]) / cell, z = (pos[i * 3 + 2]! - min[2]) / cell;
      const a = nor[i * 3]!, b = nor[i * 3 + 1]!, c = nor[i * 3 + 2]!;
      const xi = Math.round(x), yi = Math.round(y), zi = Math.round(z);
      for (let k = Math.max(0, zi - r); k <= Math.min(nz - 1, zi + r); k++) for (let j = Math.max(0, yi - r); j <= Math.min(ny - 1, yi + r); j++) {
        const dy = j - y, dz = k - z, e = dy * dy + dz * dz;
        for (let l = Math.max(0, xi - r); l <= Math.min(nx - 1, xi + r); l++) {
          const dx = l - x, q = (dx * dx + e) * cell * cell, o = (k * ny + j) * nx + l;
          if (q >= best[o]!) continue;
          best[o] = q;
          const h = (dx * a + dy * b + dz * c) * cell, side = Math.sqrt(Math.max(q - h * h, 0));
          // Close to the point the surface is its tangent plane; further off, use the true distance.
          sd[o] = side < gap ? h : (h < 0 ? -1 : 1) * Math.sqrt(q - gap * gap * 0.5 > h * h ? q - gap * gap * 0.5 : h * h);
        }
      }
    }
    for (let o = 0; o < d.length; o++) if (sd[o]! < 900) d[o] = Math.min(d[o]!, sd[o]! - inflate);
  }
  /** Spreads distances beyond the narrow band; cells enclosed by the surface end up negative. */
  close(deep = true) {
    const { nx, ny, nz, cell, d } = this, FAR = 900, n = d.length;
    // Outside = reachable from the grid border without crossing the band.
    const out = new Uint8Array(n), st: number[] = [];
    const push = (o: number) => { if (!out[o] && d[o]! > FAR) { out[o] = 1; st.push(o); } };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!i || !j || !k || i === nx - 1 || j === ny - 1 || k === nz - 1) push((k * ny + j) * nx + i);
    while (st.length) {
      const o = st.pop()!, i = o % nx, j = Math.floor(o / nx) % ny, k = Math.floor(o / (nx * ny));
      if (i) push(o - 1); if (i < nx - 1) push(o + 1); if (j) push(o - nx); if (j < ny - 1) push(o + nx); if (k) push(o - nx * ny); if (k < nz - 1) push(o + nx * ny);
    }
    for (let o = 0; o < n; o++) if (d[o]! > FAR) d[o] = out[o] ? 60 : -60;
    if (!deep) return;
    // Fast sweeping: true straight-line distances away from the band, inside and out.
    const Z = nx * ny, fixed = new Uint8Array(n);
    for (let o = 0; o < n; o++) if (Math.abs(d[o]!) < 59) fixed[o] = 1;
    const solve = (o: number, i: number, j: number, k: number) => {
      const s = d[o]! < 0 ? -1 : 1;
      const m = (p: number, q: number, lo: boolean, hi: boolean) => { const u = lo ? Math.max(s * d[p]!, 0) : 60, v = hi ? Math.max(s * d[q]!, 0) : 60; return u < v ? u : v; };
      let a = m(o - 1, o + 1, i > 0, i < nx - 1), b = m(o - nx, o + nx, j > 0, j < ny - 1), c = m(o - Z, o + Z, k > 0, k < nz - 1), t: number;
      if (a > b) { t = a; a = b; b = t; } if (b > c) { t = b; b = c; c = t; } if (a > b) { t = a; a = b; b = t; }
      let x = a + cell;
      if (x > b) { x = (a + b + Math.sqrt(Math.max(2 * cell * cell - (a - b) * (a - b), 0))) / 2; if (x > c) { const S = a + b + c; x = (S + Math.sqrt(Math.max(S * S - 3 * (a * a + b * b + c * c - cell * cell), 0))) / 3; } }
      if (x < s * d[o]!) d[o] = s * x;
    };
    for (let sweep = 0; sweep < 8; sweep++) {
      const fx = sweep & 1, fy = sweep & 2, fz = sweep & 4;
      for (let kk = 0; kk < nz; kk++) { const k = fz ? nz - 1 - kk : kk; for (let jj = 0; jj < ny; jj++) { const j = fy ? ny - 1 - jj : jj; for (let ii = 0; ii < nx; ii++) { const i = fx ? nx - 1 - ii : ii, o = (k * ny + j) * nx + i; if (!fixed[o]) solve(o, i, j, k); } } }
    }
  }
  copy(): Field { const f = Object.create(Field.prototype) as Field; Object.assign(f, this, { d: Float32Array.from(this.d) }); return f; }
  /** Distance and gradient at a point; returns the distance and writes the gradient to g. */
  at(x: number, y: number, z: number, g: Float64Array): number {
    const { nx, ny, nz, cell, min, d } = this;
    const u = clamp((x - min[0]) / cell, 0, nx - 1.001), v = clamp((y - min[1]) / cell, 0, ny - 1.001), w = clamp((z - min[2]) / cell, 0, nz - 1.001);
    const i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, o = (k * ny + j) * nx + i, Y = nx, Z = nx * ny;
    const d000 = d[o]!, d100 = d[o + 1]!, d010 = d[o + Y]!, d110 = d[o + Y + 1]!, d001 = d[o + Z]!, d101 = d[o + Z + 1]!, d011 = d[o + Z + Y]!, d111 = d[o + Z + Y + 1]!;
    const x00 = d000 + (d100 - d000) * a, x10 = d010 + (d110 - d010) * a, x01 = d001 + (d101 - d001) * a, x11 = d011 + (d111 - d011) * a;
    const y0 = x00 + (x10 - x00) * b, y1 = x01 + (x11 - x01) * b;
    g[0] = ((d100 - d000) * (1 - b) + (d110 - d010) * b) * (1 - c) + ((d101 - d001) * (1 - b) + (d111 - d011) * b) * c;
    g[1] = (x10 - x00) * (1 - c) + (x11 - x01) * c;
    g[2] = y1 - y0;
    return y0 + (y1 - y0) * c;
  }
}
