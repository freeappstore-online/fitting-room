// Turns a casual close-up of some fabric into a piece that repeats with no visible seams:
// evens out the light, sets the pattern straight, finds where it repeats and joins the edges.
import { blur, crop, lin, type Pic, pic, toByte } from './pixels';

export interface Tile { tile: Pic; /** How much of the photo's width one repeat covers, 0..1. */ span: number; turned: number; repeats: boolean }

/** Solves a small set of equations, least squares style. */
function solve(A: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]!) > Math.abs(A[p * n + i]!)) p = r;
    if (Math.abs(A[p * n + i]!) < 1e-12) continue;
    if (p !== i) { for (let c = 0; c < n; c++) { const t = A[i * n + c]!; A[i * n + c] = A[p * n + c]!; A[p * n + c] = t; } const t = b[i]!; b[i] = b[p]!; b[p] = t; }
    for (let r = 0; r < n; r++) if (r !== i) { const k = A[r * n + i]! / A[i * n + i]!; if (k) { for (let c = i; c < n; c++) A[r * n + c]! -= k * A[i * n + c]!; b[r]! -= k * b[i]!; } }
  }
  return b.map((v, i) => (Math.abs(A[i * n + i]!) < 1e-12 ? 0 : v / A[i * n + i]!));
}
const light = (p: Pic, i: number) => 0.3 * lin(p.data[i]!) + 0.59 * lin(p.data[i + 1]!) + 0.11 * lin(p.data[i + 2]!);

/** Takes shadows and uneven light out of a fabric photo, keeping its colours. */
export function evenLight(p: Pic): Pic {
  const n = 48, s = crop(p, 0, 0, p.width, p.height, n, n), L = new Float32Array(n * n), w = new Float32Array(n * n).fill(1);
  for (let i = 0; i < n * n; i++) L[i] = Math.log(light(s, i * 4) + 0.004);
  const terms = (x: number, y: number) => [1, x, y, x * x, x * y, y * y], k = 6;
  let c = new Float64Array(k);
  // Fitted a few times over, so the darkest and lightest parts of the pattern pull on it less.
  for (let go = 0; go < 6; go++) {
    const A = new Float64Array(k * k), b = new Float64Array(k), off: number[] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, t = terms((2 * x) / (n - 1) - 1, (2 * y) / (n - 1) - 1);
      for (let a = 0; a < k; a++) { b[a]! += w[i]! * t[a]! * L[i]!; for (let d = 0; d < k; d++) A[a * k + d]! += w[i]! * t[a]! * t[d]!; }
    }
    c = solve(A, b, k) as Float64Array<ArrayBuffer>;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const t = terms((2 * x) / (n - 1) - 1, (2 * y) / (n - 1) - 1); let f = 0; for (let a = 0; a < k; a++) f += c[a]! * t[a]!; off.push(L[y * n + x]! - f); }
    const sd = Math.sqrt(off.reduce((a, q) => a + q * q, 0) / off.length) + 0.02;
    for (let i = 0; i < off.length; i++) w[i] = 1 / (1 + (off[i]! / sd) ** 2);
  }
  const o = pic(p.width, p.height), mean = c[0]! + (c[3]! + c[5]!) / 3;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const t = terms((2 * x) / (p.width - 1) - 1, (2 * y) / (p.height - 1) - 1), i = (y * p.width + x) * 4; let f = 0;
    for (let a = 0; a < k; a++) f += c[a]! * t[a]!;
    const g = Math.exp(Math.min(Math.max(mean - f, -1.1), 1.1));
    for (let q = 0; q < 3; q++) o.data[i + q] = toByte(lin(p.data[i + q]!) * g);
    o.data[i + 3] = 255;
  }
  return o;
}

/** How far a striped or checked photo is tilted, in degrees, or 0 when the pattern has no clear direction. */
export function tilt(p: Pic): number {
  const n = 176, s = crop(p, 0, 0, p.width, p.height, n, n), R = n / 2 - 1, chan = 3;
  const score = (deg: number) => {
    const c = Math.cos((deg * Math.PI) / 180), d = Math.sin((deg * Math.PI) / 180), m = 2 * Math.ceil(R) + 3;
    const sum = [new Float64Array(m * chan), new Float64Array(m * chan)], num = [new Float64Array(m), new Float64Array(m)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = x - n / 2 + 0.5, Y = y - n / 2 + 0.5; if (X * X + Y * Y > R * R) continue;
      const at = [X * c + Y * d, -X * d + Y * c], i = (y * n + x) * 4;
      for (let k = 0; k < 2; k++) { const f = at[k]! + R + 1, a = f | 0, t = f - a; num[k]![a]! += 1 - t; num[k]![a + 1]! += t; for (let q = 0; q < chan; q++) { const v = s.data[i + q]!; sum[k]![a * chan + q]! += v * (1 - t); sum[k]![(a + 1) * chan + q]! += v * t; } }
    }
    let out = 0;
    for (let k = 0; k < 2; k++) for (let q = 0; q < chan; q++) {
      // Only changes from line to line count, so a leftover shadow doesn't.
      for (let a = 3; a < m - 1; a++) if (num[k]![a]! > R * 0.6 && num[k]![a - 2]! > R * 0.6) out += (sum[k]![a * chan + q]! / num[k]![a]! - sum[k]![(a - 2) * chan + q]! / num[k]![a - 2]!) ** 2;
    }
    return out;
  };
  const at: number[] = [], v: number[] = [];
  for (let a = -45; a < 45; a += 1) { at.push(a); v.push(score(a)); }
  let b = 0; for (let i = 1; i < v.length; i++) if (v[i]! > v[b]!) b = i;
  const mid = [...v].sort((x, y) => x - y)[v.length >> 1]!;
  if (v[b]! < mid * 3 + 4 || Math.abs(at[b]!) > 25) return 0;
  let best = at[b]!, top = v[b]!;
  for (const step of [0.5, 0.25, 0.12]) for (const a of [best - step, best + step]) { const q = score(a); if (q > top) { top = q; best = a; } }
  return best;
}
/** The straightened middle of a photo, as big a square as fits. */
function straight(p: Pic, deg: number): Pic {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), S = Math.min(p.width, p.height), n = Math.floor(S / (Math.abs(c) + Math.abs(s))) - 1, o = pic(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x - n / 2 + 0.5, Y = y - n / 2 + 0.5; put(p, p.width / 2 + X * c - Y * s, p.height / 2 + X * s + Y * c, o.data, (y * n + x) * 4); }
  return o;
}
/** Reads a picture between its pixels. */
function put(p: Pic, x: number, y: number, out: Uint8ClampedArray, q: number) {
  x = Math.min(Math.max(x - 0.5, 0), p.width - 1.001); y = Math.min(Math.max(y - 0.5, 0), p.height - 1.001);
  const a = x | 0, b = y | 0, f = x - a, g = y - b, i = (b * p.width + a) * 4, j = i + p.width * 4, d = p.data;
  for (let k = 0; k < 3; k++) out[q + k] = (d[i + k]! * (1 - f) + d[i + 4 + k]! * f) * (1 - g) + (d[j + k]! * (1 - f) + d[j + 4 + k]! * f) * g;
  out[q + 3] = 255;
}
/** Mean difference between a picture and itself moved by (dx, dy). */
function apart(p: Pic, dx: number, dy: number, step = 1): number {
  const { width: w, height: h, data: d } = p, x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy); let e = 0, n = 0;
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4; for (let k = 0; k < 3; k++) { const q = d[i + k]! - d[j + k]!; e += q * q; } n += 3; }
  return n ? e / n : 1e9;
}
/** The move after which the pattern looks the same again, across (or down) the photo. */
function again(p: Pic, down: boolean): { x: number; y: number; ok: boolean } {
  const n = 112, s = crop(p, 0, 0, p.width, p.height, n, n), lo = Math.round(n * 0.14), hi = Math.round(n * 0.7), side = Math.round(n * 0.07), all: { a: number; b: number; e: number; flat: number }[] = [];
  const move = (a: number, b: number, step: number, q = s) => (down ? apart(q, b, a, step) : apart(q, a, b, step));
  let sum = 0;
  for (let a = lo; a <= hi; a++) { let m = 1e9, at = 0, e0 = 0; for (let b = -side; b <= side; b++) { const e = move(a, b, 2), f = e + Math.abs(b) * 0.4; if (f < m) { m = f; at = b; } if (!b) sum += e0 = e; } all.push({ a, b: at, e: m, flat: e0 }); }
  const mean = sum / all.length, low = Math.min(...all.map((q) => q.e)), ok = low < mean * 0.35 && mean > 12;
  // Of the moves that match about equally well, the longest shows the least repetition.
  // With no true repeat, a big piece moved straight along is best.
  const best = ok ? all.filter((q) => q.e <= low + (mean - low) * 0.12 + 6).reduce((x, y) => (y.e - y.a * 0.5 < x.e - x.a * 0.5 ? y : x)) : { ...all.filter((q) => q.a >= n * 0.5).reduce((x, y) => (y.flat - y.a * 0.5 < x.flat - x.a * 0.5 ? y : x)), b: 0 };
  const k = p.width / n;
  let X = Math.round((down ? best.b : best.a) * k), Y = Math.round((down ? best.a : best.b) * k), e = 1e9;
  if (ok) for (const r of [3, 1]) { const cx = X, cy = Y; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const q = apart(p, cx + i * r, cy + j * r, 5) + (Math.abs(down ? cx + i * r : cy + j * r) / k) * 0.4; if (q < e) { e = q; X = cx + i * r; Y = cy + j * r; } } }
  return { x: X, y: Y, ok };
}
/** Whether a piece of cloth has a pattern of its own, 0..1. Creases are soft and faint next to the edges of a print, a stripe or a check. */
function patterned(p: Pic): number {
  const n = 48, s = crop(p, 0, 0, p.width, p.height, n, n), L = Float32Array.from({ length: n * n }, (_, i) => Math.log(light(s, i * 4) + 0.01)), far = blur(L, n, n, 5, 1), all: number[] = []; let e = 0;
  for (let i = 0; i < n * n; i++) e += (L[i]! - far[i]!) ** 2;
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const i = y * n + x; all.push(Math.hypot(L[i + 1]! - L[i]!, L[i + n]! - L[i]!)); }
  const d = Math.sqrt(e / (n * n)), g = all.sort((a, b) => a - b)[Math.floor(all.length * 0.95)]!, up = (v: number, a: number, b: number) => Math.min(Math.max((v - a) / (b - a), 0), 1);
  return Math.max(up(d, 0.3, 0.35), up(d, 0.12, 0.18) * up(g / Math.max(d, 0.01), 3, 3.3));
}
/** Smooths folds and creases out of a fabric of one colour; a fabric with a pattern is left as it is. */
function uncrease(p: Pic): Pic {
  const n = 64, s = crop(p, 0, 0, p.width, p.height, n, n), L: number[] = [], C: number[][] = [[], []], each = [0, 1, 2].map((c) => Float32Array.from({ length: n * n }, (_, i) => Math.log(lin(s.data[i * 4 + c]!) + 0.01)));
  for (let i = 0; i < n * n; i++) { const r = lin(s.data[i * 4]!) + 0.01, g = lin(s.data[i * 4 + 1]!) + 0.01, b = lin(s.data[i * 4 + 2]!) + 0.01; L.push(Math.log(0.3 * r + 0.59 * g + 0.11 * b)); C[0]!.push(Math.log(r / g)); C[1]!.push(Math.log(b / g)); }
  const sd = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const much = Math.min(Math.max((0.2 - Math.max(sd(C[0]!), sd(C[1]!))) / 0.08, 0), 1) * Math.min(Math.max((0.62 - sd(L)) / 0.2, 0), 1);
  if (much <= 0) return p;
  const soft = each.map((a) => blur(a, n, n, 2, 2)), mean = each.map((a) => a.reduce((x, y) => x + y, 0) / a.length), o = pic(p.width, p.height);
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const u = Math.min(Math.max(((x + 0.5) / p.width) * n - 0.5, 0), n - 1.001), v = Math.min(Math.max(((y + 0.5) / p.height) * n - 0.5, 0), n - 1.001), a = u | 0, b = v | 0, f = u - a, g = v - b, q = b * n + a, i = (y * p.width + x) * 4;
    for (let c = 0; c < 3; c++) {
      const t = soft[c]!, m = (t[q]! * (1 - f) + t[q + 1]! * f) * (1 - g) + (t[q + n]! * (1 - f) + t[q + n + 1]! * f) * g;
      o.data[i + c] = toByte(lin(p.data[i + c]!) * Math.exp((mean[c]! - m) * much));
    }
    o.data[i + 3] = 255;
  }
  return o;
}
/** The least visible path to join two overlapping strips along, one position for each row. */
function seam(cost: Float32Array, w: number, h: number): Int32Array {
  // Run round three times, so the path ends where it starts and joins itself.
  const H = h * 3, c = new Float32Array(w * H), from = new Int8Array(w * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    let m = 0, f = 0;
    if (y) { m = c[(y - 1) * w + x]!; for (const d of [-1, 1]) if (x + d >= 0 && x + d < w && c[(y - 1) * w + x + d]! + 2 < m) { m = c[(y - 1) * w + x + d]! + 2; f = d; } }
    c[y * w + x] = m + cost[(y % h) * w + x]!; from[y * w + x] = f;
  }
  let x = 0; for (let i = 1; i < w; i++) if (c[(H - 1) * w + i]! < c[(H - 1) * w + x]!) x = i;
  const out = new Int32Array(h);
  for (let y = H - 1; y >= h; y--) { if (y < 2 * h) out[y - h] = x; x += from[y * w + x]!; }
  return out;
}
/** Joins a picture that is `over` pixels too wide into one that wraps round from right to left. */
function wrapX(p: Pic, W: number): Pic {
  const over = p.width - W, h = p.height, cost = new Float32Array(over * h), o = pic(W, h), soft = Math.max(2, over * 0.12);
  for (let y = 0; y < h; y++) for (let x = 0; x < over; x++) { const i = (y * p.width + x) * 4, j = i + W * 4; let e = 0; for (let k = 0; k < 3; k++) e += (p.data[i + k]! - p.data[j + k]!) ** 2; cost[y * over + x] = e + (x < soft || x > over - soft ? 3e4 : 0); }
  const cut = seam(cost, over, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    const i = (y * p.width + x) * 4, j = i + W * 4, q = (y * W + x) * 4, t = x >= over ? 1 : Math.min(Math.max((x - cut[y]!) / soft / 2 + 0.5, 0), 1);
    for (let k = 0; k < 3; k++) o.data[q + k] = t >= 1 ? p.data[i + k]! : p.data[i + k]! * t + p.data[j + k]! * (1 - t);
    o.data[q + 3] = 255;
  }
  return o;
}
const flip = (p: Pic): Pic => { const o = pic(p.height, p.width); for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) for (let k = 0; k < 4; k++) o.data[(x * p.height + y) * 4 + k] = p.data[(y * p.width + x) * 4 + k]!; return o; };

/** Makes a piece that repeats without seams out of a square photo of fabric. */
export function makeTile(photo: Pic, smooth = true): Tile {
  const lit = evenLight(photo), deg = tilt(lit), set = Math.abs(deg) > 0.2 ? straight(lit, deg) : lit, n = set.width;
  const A = again(set, false), B = again(set, true), p = (A.ok && B.ok) || !smooth ? set : uncrease(set);
  // One repeat, plus an overlap to join it in. The two moves need not be quite square to each other.
  const W = Math.round(Math.hypot(A.x, A.y)), H = Math.round(Math.hypot(B.x, B.y));
  const room = Math.min(0.22, (n - Math.abs(B.x) - A.x) / A.x - 0.01, (n - Math.abs(A.y) - B.y) / B.y - 0.01), over = Math.max(6, Math.floor(Math.min(W, H) * Math.max(room, 0.03)));
  const wide = pic(W + over, H + over), ex = Math.min(0, B.x * (1 + over / H)), ey = Math.min(0, A.y * (1 + over / W)), sx = -ex + Math.max(0, n - Math.abs(B.x) - A.x * (1 + over / W)) / 2, sy = -ey + Math.max(0, n - Math.abs(A.y) - B.y * (1 + over / H)) / 2;
  for (let y = 0; y < H + over; y++) for (let x = 0; x < W + over; x++) { const u = (x + 0.5) / W, v = (y + 0.5) / H; put(p, sx + u * A.x + v * B.x, sy + u * A.y + v * B.y, wide.data, (y * (W + over) + x) * 4); }
  const tile = flip(wrapX(flip(wrapX(wide, W)), H));
  return { tile, span: W / photo.width, turned: deg, repeats: A.ok && B.ok };
}

/** A tile from a piece of a whole garment. Such a piece has creases, which would come back like a pattern, so they are taken out where the cloth has no pattern of its own. `plain` says which it is; left out, the cloth itself tells. */
export function tileOf(p: Pic, plain?: boolean): Tile & { plain: boolean } {
  const has = plain === undefined ? patterned(p) : plain ? 0 : 1; if (has >= 1) return { ...makeTile(p, false), plain: false };
  const t = makeTile(p); return t.repeats && plain === undefined ? { ...t, plain: false } : { ...makeTile(calm(p, 1 - has)), plain: has < 0.5 };
}
function calm(p: Pic, much: number): Pic {
  const w = p.width, h = p.height, n = w * h, r = Math.max(2, Math.round(Math.min(w, h) / 40)), o = pic(w, h);
  const log = [0, 1, 2].map((c) => Float32Array.from({ length: n }, (_, i) => Math.log(lin(p.data[i * 4 + c]!) + 0.008))), soft = log.map((a) => blur(a, w, h, r, 2)), mean = soft.map((a) => a.reduce((x, y) => x + y, 0) / n);
  // What is left is the weave, and the sharp part of a crease. The weave is about as strong everywhere, so what is stronger in one place is a crease.
  const fine = Float32Array.from({ length: n }, (_, i) => 0.3 * (log[0]![i]! - soft[0]![i]!) + 0.59 * (log[1]![i]! - soft[1]![i]!) + 0.11 * (log[2]![i]! - soft[2]![i]!)), strong = blur(fine.map((v) => v * v), w, h, r, 2).map((v) => Math.sqrt(Math.max(v, 0))), weave = Math.max([...strong.filter((_, i) => i % 7 === 0)].sort((a, b) => a - b)[Math.floor(n / 7 * 0.3)] ?? 0, 0.004);
  for (let i = 0; i < n; i++) {
    const k = 1 - much * (1 - 0.85 * Math.min(1, weave / Math.max(strong[i]!, 1e-6)) ** 1.15), top = weave * 2.6;
    for (let c = 0; c < 3; c++) { const v = log[c]![i]!, m = soft[c]![i]!, d = (v - m) * k, f = much > 0.5 ? Math.min(Math.max(d, -top), top) : d; o.data[i * 4 + c] = toByte(Math.min(1, Math.max(0, Math.exp(m + (mean[c]! - m) * much + f) - 0.008))); }
    o.data[i * 4 + 3] = 255;
  }
  return o;
}
