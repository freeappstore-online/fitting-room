// Plain pixel work on RGBA pictures, shared by the face, clothes and shoe scans.
import { clamp, smooth } from './math';
export interface Pic { data: Uint8ClampedArray; width: number; height: number }
export const pic = (width: number, height: number): Pic => ({ data: new Uint8ClampedArray(width * height * 4), width, height });
export const toLinear = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
export const toByte = (x: number) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.max(x, 0) ** (1 / 2.4) - 0.055);
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLinear(i));
export const lin = (b: number) => LIN[b]!;

/** Resamples the box (x, y, w, h) of a picture to a new size, averaging when shrinking. */
export function crop(p: Pic, x: number, y: number, w: number, h: number, W: number, H: number): Pic {
  const o = pic(W, H), sx = w / W, sy = h / H, nx = Math.max(1, Math.round(sx)), ny = Math.max(1, Math.round(sy));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) {
      const px = clamp(x + (i + (u + 0.5) / nx) * sx - 0.5, 0, p.width - 1), py = clamp(y + (j + (v + 0.5) / ny) * sy - 0.5, 0, p.height - 1);
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, x1 = Math.min(x0 + 1, p.width - 1), y1 = Math.min(y0 + 1, p.height - 1);
      for (const [k, q] of [[(1 - fx) * (1 - fy), y0 * p.width + x0], [fx * (1 - fy), y0 * p.width + x1], [(1 - fx) * fy, y1 * p.width + x0], [fx * fy, y1 * p.width + x1]] as const) {
        r += k * p.data[q * 4]!; g += k * p.data[q * 4 + 1]!; b += k * p.data[q * 4 + 2]!; a += k * p.data[q * 4 + 3]!;
      }
    }
    const n = nx * ny, q = (j * W + i) * 4;
    o.data[q] = r / n; o.data[q + 1] = g / n; o.data[q + 2] = b / n; o.data[q + 3] = a / n;
  }
  return o;
}
/** Box blur of a one-channel map, run three times (close to a Gaussian). */
export function blur(a: Float32Array, w: number, h: number, r: number, times = 3): Float32Array {
  if (r < 1) return a;
  let s = a, t = new Float32Array(a.length);
  if (s === a) s = Float32Array.from(a);
  for (let n = 0; n < times; n++) {
    for (let y = 0; y < h; y++) {
      let q = 0;
      for (let x = -r; x <= r; x++) q += s[y * w + clamp(x, 0, w - 1)]!;
      for (let x = 0; x < w; x++) { t[y * w + x] = q / (2 * r + 1); q += s[y * w + Math.min(x + r + 1, w - 1)]! - s[y * w + Math.max(x - r, 0)]!; }
    }
    for (let x = 0; x < w; x++) {
      let q = 0;
      for (let y = -r; y <= r; y++) q += t[clamp(y, 0, h - 1) * w + x]!;
      for (let y = 0; y < h; y++) { s[y * w + x] = q / (2 * r + 1); q += t[Math.min(y + r + 1, h - 1) * w + x]! - t[Math.max(y - r, 0) * w + x]!; }
    }
  }
  return s;
}
/** Fills a polygon into a mask with value 1. */
export function fill(poly: [number, number][], w: number, h: number, out = new Float32Array(w * h), v = 1): Float32Array {
  for (let y = 0; y < h; y++) {
    const xs: number[] = [], yy = y + 0.5;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      if (a[1] <= yy !== b[1] <= yy) xs.push(a[0] + ((yy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k]! - 0.5)); x < Math.min(w, xs[k + 1]! - 0.5 + 1e-6); x++) out[y * w + x] = v;
  }
  return out;
}
export const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1]! : 0; };
export type RGB = [number, number, number];
export const hex = (c: RGB) => '#' + c.map((x) => Math.round(clamp(toByte(x), 0, 255)).toString(16).padStart(2, '0')).join('');
export const rgb = (h: string): RGB => [1, 3, 5].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16))) as RGB;
export { smooth };
