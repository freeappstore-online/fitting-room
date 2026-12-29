// Practice fabrics, drawn to look like quick phone photos: a little tilted, with a shadow across them.
import { type Pic, pic } from './pixels';

export type Swatch = 'stripes' | 'checks' | 'print' | 'denim' | 'tweed';
/** How wide the drawn piece of fabric is, cm. */
export const SWATCH_CM: Record<Swatch, number> = { stripes: 18, checks: 24, print: 26, denim: 12, tweed: 14 };
const spots = (seed: number) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const grain = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

export function swatch(kind: Swatch, n = 768): Pic {
  const o = pic(n, n), cm = SWATCH_CM[kind], deg = { stripes: 6, checks: -4, print: 3, denim: 2, tweed: -3 }[kind], a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), r = spots(7);
  // Flowers of the print, on a loose grid that repeats every 9 cm.
  const flowers = Array.from({ length: 9 }, (_, i) => ({ x: ((i % 3) + 0.2 + r() * 0.6) * 3, y: (Math.floor(i / 3) + 0.2 + r() * 0.6) * 3, r: 0.75 + r() * 0.5, t: r() * 6.3, c: ([[232, 116, 97], [246, 205, 120], [240, 236, 226]] as const)[i % 3]! }));
  const m = (v: number, k: number) => ((v % k) + k) % k;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = ((x - n / 2) / n) * cm, Y = ((y - n / 2) / n) * cm, u = X * c - Y * s, v = X * s + Y * c, w = grain(Math.floor(u * 24), Math.floor(v * 24)) - 0.5;
    let q: readonly [number, number, number];
    if (kind === 'stripes') q = m(v, 2.4) < 0.9 ? [34, 48, 86] : [238, 234, 224];
    else if (kind === 'checks') {
      const A = m(u, 6), B = m(v, 6), wide = (t: number) => (t < 2.6 ? 1 : 0), thin = (t: number) => t > 4.2 && t < 4.5;
      const k = (wide(A) + wide(B)) / 2; q = [178 - 118 * k, 44 - 18 * k, 48 - 12 * k];
      if (thin(A) || thin(B)) q = [226, 190, 110];
    } else if (kind === 'print') {
      q = [38, 78, 82];
      const U = m(u, 9), V = m(v, 9);
      for (const f of flowers) for (const dx of [-9, 0, 9]) for (const dy of [-9, 0, 9]) { const p = U - f.x + dx, l = V - f.y + dy, d = Math.hypot(p, l); if (d > 2) continue; const rim = f.r * (0.72 + 0.28 * Math.cos(5 * Math.atan2(l, p) + f.t)); if (d < f.r * 0.24) q = [120, 70, 40]; else if (d < rim) q = f.c; else if (d < f.r * 1.5 && Math.abs(Math.atan2(l, p) - f.t / 2 + 1.5) < 0.22) q = [112, 150, 96]; }
    } else if (kind === 'denim') { const t = m(u * 9 + v * 14, 1); q = t < 0.4 ? [104, 128, 164] : [58, 80, 122]; }
    else { const t = m(u, 1.6) < 0.8 ? v * 1.4 + u : v * 1.4 - u; q = m(t, 0.9) < 0.45 ? [122, 104, 86] : [186, 170, 146]; }
    const px = x / n, py = y / n, light = (1.08 - 0.42 * px * (0.5 + py)) * (1 + w * 0.13), i = (y * n + x) * 4;
    for (let k = 0; k < 3; k++) o.data[i + k] = q[k]! * light; o.data[i + 3] = 255;
  }
  return o;
}
