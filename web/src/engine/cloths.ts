// Pictures for the cloth: the front from the photo, its edges carried outwards, and a likely back.
import { blur, crop, type Pic, pic } from './pixels';
import type { P2 } from './pattern';

/** Spreads the garment's own colours past its outline, so no background shows at the seams. */
export function bleed(p: Pic, mask: Float32Array): Pic {
  const { width: w, height: h } = p, out = pic(w, h);
  out.data.set(p.data);
  // Work from slightly inside the outline.
  const m = blur(Float32Array.from(mask, (x) => (x > 0.5 ? 1 : 0)), w, h, Math.max(2, Math.round(w / 120)), 1);
  const src = new Int32Array(w * h).fill(-1);
  let q: number[] = [];
  for (let i = 0; i < w * h; i++) if (m[i]! > 0.96) { src[i] = i; q.push(i); }
  while (q.length) {
    const nx: number[] = [];
    for (const i of q) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && src[j] === -1) { src[j] = src[i]!; nx.push(j); } }
    q = nx;
  }
  for (let i = 0; i < w * h; i++) { const s = src[i]!; if (s >= 0) for (let c = 0; c < 3; c++) out.data[i * 4 + c] = p.data[s * 4 + c]!; out.data[i * 4 + 3] = 255; }
  return out;
}
export type BackStyle = 'plain' | 'same';
/** Is there a picture in the middle only (a print), or does the pattern run right to the sides? */
export function guessBack(p: Pic, mask: Float32Array): BackStyle {
  const { width: w, height: h } = p, step = Math.max(2, Math.round(w / 70)), edge = Math.round(w / 25), found: number[] = [];
  const light = (x: number, y: number) => { const i = (y * w + x) * 4; return p.data[i]! * 0.3 + p.data[i + 1]! * 0.59 + p.data[i + 2]! * 0.11; };
  const on = (x: number, y: number) => mask[y * w + x]! > 0.5;
  for (let y = Math.floor(h * 0.3) + edge; y < h * 0.92 - edge; y += 3) {
    let a = -1, z = -1;
    for (let x = 0; x < w; x++) if (on(x, y)) { if (a < 0) a = x; z = x; }
    if (z - a < w * 0.2) continue;
    // Fine detail near the sides, away from any rim: folds and shadows are too soft to count, and a chest print never gets there.
    for (let x = a + edge; x < z - edge; x += 3) {
      const t = (x - a) / (z - a);
      if ((t < 0.24 || t > 0.76) && on(x - edge, y) && on(x + edge, y) && on(x, y - edge) && on(x, y + edge)) found.push(Math.abs(light(x - step, y) + light(x + step, y) - 2 * light(x, y)));
    }
  }
  found.sort((a, b) => a - b);
  return found.length > 60 && found[Math.floor(found.length * 0.75)]! > 40 ? 'same' : 'plain';
}
/** A plain back in the garment's own colours, row by row from its sides, so stripes carry on round. */
export function plainBack(front: Pic, mask: Float32Array, bottom: boolean): Pic {
  const { width: w, height: h } = front, out = pic(w, h);
  const col = new Float32Array(h * 3), has = new Uint8Array(h);
  const span = (y: number) => { let a = -1, z = -1; for (let x = 0; x < w; x++) if (mask[y * w + x]! > 0.5) { if (a < 0) a = x; z = x; } return [a, z] as const; };
  // The piece in the middle, without sleeves that hang beside it.
  const run = (y: number) => { const c = w >> 1; if (!(mask[y * w + c]! > 0.5)) return span(y); let a = c, z = c; while (a > 0 && mask[y * w + a - 1]! > 0.5) a--; while (z < w - 1 && mask[y * w + z + 1]! > 0.5) z++; return [a, z] as const; };
  // Sleeves widen the upper rows, and their shaded ends would draw a band across the back, so a top's colours come from its body only.
  const low: (readonly [number, number])[] = [], mid = (k: 0 | 1) => low.map((s) => s[k]).sort((p, q) => p - q)[low.length >> 1]!;
  for (let y = Math.floor(h * 0.6); y < h * 0.95; y += 4) { const s = run(y); if (s[1] - s[0] > w * 0.08) low.push(s); }
  const body = !bottom && low.length > 4 ? [mid(0), mid(1)] as const : null;
  for (let y = 0; y < h; y++) {
    let [a, z] = span(y);
    if (body && a >= 0 && Math.min(z, body[1]) - Math.max(a, body[0]) > w * 0.08) { a = Math.max(a, body[0]); z = Math.min(z, body[1]); }
    if (z - a < w * 0.08) continue;
    const c: number[][] = [[], [], []];
    for (const [f, t] of [[0.1, 0.2], [0.8, 0.9]] as const) for (let x = a + (z - a) * f; x < a + (z - a) * t; x++) { const i = (y * w + Math.round(x)) * 4; if (mask[i / 4]! > 0.5) for (let k = 0; k < 3; k++) c[k]!.push(front.data[i + k]!); }
    if (c[0]!.length < 3) continue;
    // The pixel most like all the others: a mean or a median of two colours would be a third one.
    let best = 0, least = 1e12; const n = c[0]!.length, hop = Math.max(1, Math.floor(n / 40));
    for (let i = 0; i < n; i += hop) { let t = 0; for (let j = 0; j < n; j += hop) t += Math.hypot(c[0]![i]! - c[0]![j]!, c[1]![i]! - c[1]![j]!, c[2]![i]! - c[2]![j]!); if (t < least) { least = t; best = i; } }
    for (let k = 0; k < 3; k++) col[y * 3 + k] = c[k]![best]!;
    has[y] = 1;
  }
  let last = has.indexOf(1);
  if (last < 0) return front;
  for (let y = 0; y < last; y++) for (let k = 0; k < 3; k++) col[y * 3 + k] = col[last * 3 + k]!;
  for (let y = last; y < h; y++) if (has[y]) last = y; else for (let k = 0; k < 3; k++) col[y * 3 + k] = col[last * 3 + k]!;
  // A little weave and soft folding, so it doesn't look painted.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, n = (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1, g = 1 + (n - 0.5) * 0.05 + 0.025 * Math.sin(x / (w * 0.045) + Math.sin(y / (h * 0.09)) * 1.4);
    // The back of a sleeve looks like its front.
    const arm = body && mask[i]! > 0.5 ? Math.min(1, Math.max(0, Math.max(body[0] - x, x - body[1]) / (w * 0.03))) : 0;
    for (let k = 0; k < 3; k++) out.data[i * 4 + k] = col[y * 3 + k]! * g * (1 - arm) + front.data[i * 4 + k]! * arm;
    out.data[i * 4 + 3] = 255;
  }
  return out;
}
/** Trims a photo and its mask to the garment, at most `size` pixels on the long side. */
export function trim(p: Pic, mask: Float32Array, size = 1024): { pic: Pic; mask: Float32Array; map: (q: P2) => P2; scale: number } | null {
  const { width: w, height: h } = p;
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]! > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04) + 2;
  x0 -= pad; y0 -= pad; x1 += pad + 1; y1 += pad + 1;
  const bw = x1 - x0, bh = y1 - y0, k = Math.min(1, size / Math.max(bw, bh)), W = Math.round(bw * k), H = Math.round(bh * k);
  const c = crop(p, x0, y0, bw, bh, W, H), m = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.round(x0 + (x + 0.5) / k - 0.5), v = Math.round(y0 + (y + 0.5) / k - 0.5); m[y * W + x] = u >= 0 && v >= 0 && u < w && v < h ? mask[v * w + u]! : 0; }
  return { pic: c, mask: m, map: (q) => [(q[0] - x0) * k, (q[1] - y0) * k], scale: k };
}
