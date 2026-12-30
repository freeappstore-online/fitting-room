// Finds one piece of clothing of a known kind in a photo. The recognition tool gives several first answers, asked at
// different spots; a wrong one usually has a second garment, a hanger or a bit of bed in it. The photo is then split into
// patches of one colour, and patches are taken off or put on as long as the shape gets more like that kind of garment, and its left more like its right.
import { makeBlank, type Shape } from './blank';
import { lab } from './colourcut';
import type { Kind } from './pattern';
import { fill, type Pic } from './pixels';

export interface Mask { data: Float32Array | Uint8Array; w: number; h: number }
/** `sure` is 0..1: how much the shape is like the kind that was asked for. `data` is 0 or 1. */
export interface Found { data: Float32Array; w: number; h: number; sure: number }
/** Where to ask the recognition tool: spots that are on the item for most photos of its kind, 0..1 across and down. */
export const SPOTS: Record<Kind, [number, number][]> = (() => {
  const top: [number, number][] = [[0.5, 0.4], [0.4, 0.45], [0.6, 0.45], [0.5, 0.6], [0.5, 0.5]], low: [number, number][] = [[0.5, 0.25], [0.41, 0.35], [0.59, 0.35], [0.38, 0.6], [0.62, 0.6]], mid: [number, number][] = [[0.5, 0.5], [0.42, 0.55], [0.58, 0.55], [0.5, 0.38], [0.5, 0.65]];
  return { top, sleeveless: top, dress: mid, strapdress: mid, trousers: low, skirt: mid };
})();

const N = 40, SIDE = 200;
interface Form { ratio: number; on: Uint8Array; n: number }
const forms = new Map<Kind, Form[]>();
/** What a kind of garment can look like, in all its lengths and widths, each stretched into a square. */
function formsOf(kind: Kind): Form[] {
  const old = forms.get(kind); if (old) return old;
  const z = { height: 175, hips: 99, inseam: 80, shoulders: 41 }, all: Form[] = [], low = kind === 'trousers' || kind === 'skirt', dress = kind === 'dress' || kind === 'strapdress', legs = low || dress ? (['slim', 'straight', 'wide'] as const) : [undefined], longs = kind === 'trousers' || dress ? (['short', 'regular', 'long', 'full'] as const) : (['short', 'regular', 'long'] as const), sleeves = kind === 'top' || kind === 'dress' ? (['short', 'elbow', 'long'] as const) : [undefined];
  for (const loose of [0, 1, 2] as const) for (const leg of legs) for (const long of longs) for (const sleeve of sleeves) {
    const s: Shape = { long, ...(leg ? { leg } : {}), ...(sleeve ? { sleeve } : {}), ...(low ? {} : { neck: 'round' as const }) }, b = makeBlank(kind, s, (low ? 41 : 50) + loose * (low ? 2 : 5), loose, z, false, 160), m = fill(b.outline, b.w, b.h);
    const [x0, y0, x1, y1] = [Math.min(...b.outline.map((p) => p[0])), Math.min(...b.outline.map((p) => p[1])), Math.max(...b.outline.map((p) => p[0])), Math.max(...b.outline.map((p) => p[1]))];
    const on = new Uint8Array(N * N); let n = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (m[Math.floor(y0 + ((j + 0.5) / N) * (y1 - y0)) * b.w + Math.floor(x0 + ((i + 0.5) / N) * (x1 - x0))]) { on[j * N + i] = 1; n++; }
    all.push({ ratio: (x1 - x0) / (y1 - y0), on, n });
  }
  forms.set(kind, all); return all;
}
/** How much a shape is like that kind of garment: 1 is just like one of its forms. */
export function likeness(on: Uint8Array, w: number, h: number, kind: Kind): number {
  const X = new Float64Array(w), Y = new Float64Array(h); let n = 0;
  for (let i = 0; i < w * h; i++) if (on[i]) { n++; X[i % w]!++; Y[(i / w) | 0]!++; }
  if (n < w * h * 0.02) return 0;
  // A thread or a hook that sticks out doesn't count for the size.
  const end = (a: Float64Array, back: boolean) => { let s = 0; for (let k = 0; k < a.length; k++) { const i = back ? a.length - 1 - k : k; s += a[i]!; if (s > n * 0.004) return i; } return 0; };
  const x0 = end(X, false), x1 = end(X, true) + 1, y0 = end(Y, false), y1 = end(Y, true) + 1, W = x1 - x0, H = y1 - y0, g = new Uint8Array(N * N); let c = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (on[Math.floor(y0 + ((j + 0.5) / N) * H) * w + Math.floor(x0 + ((i + 0.5) / N) * W)]) { g[j * N + i] = 1; c++; }
  let best = 0;
  for (const f of formsOf(kind)) { let both = 0; for (let i = 0; i < N * N; i++) both += g[i]! & f.on[i]!; const v = both / (c + f.n - both) - 0.3 * Math.abs(Math.log(W / H / f.ratio)); if (v > best) best = v; }
  return best;
}
/** Splits the photo into patches of about one colour. Gives each dot's patch. */
function patches(L: Float32Array, w: number, h: number, colours = 12): { of: Int32Array; size: number[] } {
  const n = w * h, m: number[][] = [], near = new Float32Array(n).fill(1e9), of = new Int32Array(n);
  // Starts from colours that lie far apart, so a small second garment gets one of its own.
  for (let k = 0, at = (h >> 1) * w + (w >> 1); k < colours; k++) { m.push([L[at * 3]!, L[at * 3 + 1]!, L[at * 3 + 2]!]); let far = -1; for (let i = 0; i < n; i++) { const d = (L[i * 3]! - m[k]![0]!) ** 2 + (L[i * 3 + 1]! - m[k]![1]!) ** 2 + (L[i * 3 + 2]! - m[k]![2]!) ** 2; if (d < near[i]!) near[i] = d; if (i % 7 === 0 && near[i]! > far) { far = near[i]!; at = i; } } }
  for (let r = 0; r < 8; r++) {
    const s = m.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { let b = 1e9, k = 0; for (let q = 0; q < colours; q++) { const c = m[q]!, d = (L[i * 3]! - c[0]!) ** 2 + (L[i * 3 + 1]! - c[1]!) ** 2 + (L[i * 3 + 2]! - c[2]!) ** 2; if (d < b) { b = d; k = q; } } of[i] = k; const t = s[k]!; t[0]! += L[i * 3]!; t[1]! += L[i * 3 + 1]!; t[2]! += L[i * 3 + 2]!; t[3]!++; }
    s.forEach((t, k) => { if (t[3]) m[k] = [t[0]! / t[3]!, t[1]! / t[3]!, t[2]! / t[3]!]; });
  }
  // The most common colour of the dots around, twice, so that a pattern doesn't fall apart into crumbs.
  for (let r = 0; r < 2; r++) { const was = of.slice(), c = new Int32Array(colours); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { c.fill(0); let b = was[y * w + x]!; for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const k = was[v * w + u]!; if (++c[k]! > c[b]!) b = k; } of[y * w + x] = b; } }
  const id = new Int32Array(n).fill(-1), size: number[] = [];
  for (let s = 0; s < n; s++) if (id[s]! < 0) { const k = of[s]!, todo = [s], me = size.length; id[s] = me; let c = 0; while (todo.length) { const i = todo.pop()!, x = i % w; c++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && id[j]! < 0 && of[j] === k) { id[j] = me; todo.push(j); } } size.push(c); }
  return { of: id, size };
}
/** The biggest piece of a shape, without threads and small holes. */
function solid(on: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h, seen = new Uint8Array(n); let best: number[] = [];
  const flood = (s: number, v: number) => { const todo = [s], got: number[] = []; seen[s] = 1; while (todo.length) { const i = todo.pop()!, x = i % w; got.push(i); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && on[j] === v) { seen[j] = 1; todo.push(j); } } return got; };
  const gaps: number[][] = []; for (let s = 0; s < n; s++) if (!seen[s]) { const got = flood(s, on[s]!); if (on[s]) { if (got.length > best.length) best = got; } else gaps.push(got); }
  const o = new Uint8Array(n); for (const i of best) o[i] = 1;
  for (const g of gaps) if (g.length < best.length * 0.01 && !g.some((i) => i % w === 0 || i % w === w - 1 || i < w || i >= n - w)) for (const i of g) o[i] = 1;
  return o;
}
/** How one-sided the colours of a shape are, 0..1. Clothes are the same left and right; with a second garment beside them they aren't. */
export function lopsided(on: Uint8Array, L: Float32Array, w: number, h: number): number {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < w * h; i++) if (on[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const B = 16, c = new Float64Array(B * B * 4); let bad = 0, all = 0; if (x1 - x0 < B || y1 - y0 < B) return 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if (!on[i]) continue; const b = (Math.floor(((y - y0) * B) / (y1 - y0 + 1)) * B + Math.floor(((x - x0) * B) / (x1 - x0 + 1))) * 4; for (let k = 0; k < 3; k++) c[b + k]! += L[i * 3 + k]!; c[b + 3]!++; }
  const least = ((x1 - x0) * (y1 - y0)) / (B * B) / 2.5;
  for (let j = 0; j < B; j++) for (let i = 0; i < B / 2; i++) {
    const a = (j * B + i) * 4; if (c[a + 3]! < least) continue; let near = 1e9;
    // A print or a fold that sits a little off is no sign of anything: the most alike of the cells around the mirrored one counts.
    for (let v = Math.max(0, j - 1); v <= Math.min(B - 1, j + 1); v++) for (let u = B - 2 - i; u <= Math.min(B - 1, B - i); u++) { const b = (v * B + u) * 4; if (c[b + 3]! >= least) near = Math.min(near, Math.hypot(((c[a]! / c[a + 3]!) - c[b]! / c[b + 3]!) * 0.5, c[a + 1]! / c[a + 3]! - c[b + 1]! / c[b + 3]!, c[a + 2]! / c[a + 3]! - c[b + 2]! / c[b + 3]!)); }
    if (near < 1e9) { all++; bad += Math.min(1, Math.max(0, near - 5) / 9); }
  }
  return all ? bad / all : 0;
}
/** The photo without its small detail: what each spot looks like from further off, and in the first number also how busy it is. */
function blurred(L: Float32Array, w: number, h: number, r: number, busy: number): Float32Array {
  const o = new Float32Array(L.length), W = w + 1, S = new Float64Array(W * (h + 1) * 4);
  for (let y = 0; y < h; y++) { const q = [0, 0, 0, 0]; for (let x = 0; x < w; x++) { const i = (y * w + x) * 3, t = ((y + 1) * W + x + 1) * 4; q[0]! += L[i]!; q[1]! += L[i + 1]!; q[2]! += L[i + 2]!; q[3]! += L[i]! ** 2; for (let k = 0; k < 4; k++) S[t + k] = S[t + k - W * 4]! + q[k]!; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1), n = (b - a) * (d - c), g = (k: number) => (S[(d * W + b) * 4 + k]! - S[(c * W + b) * 4 + k]! - S[(d * W + a) * 4 + k]! + S[(c * W + a) * 4 + k]!) / n, m = g(0); o[(y * w + x) * 3] = m * 0.7 + busy * Math.sqrt(Math.max(0, g(3) - m * m)); o[(y * w + x) * 3 + 1] = g(1); o[(y * w + x) * 3 + 2] = g(2); }
  return o;
}
const same = (a: Uint8Array, b: Uint8Array) => { let x = 0, y = 0; for (let i = 0; i < a.length; i++) { x += a[i]! & b[i]!; y += a[i]! | b[i]!; } return y ? x / y : 0; };

/** The item of this kind, from the photo and the first answers about it. Null when there is nothing to go by. */
export function findItem(photo: Pic, firsts: Mask[], kind: Kind): Found | null {
  const { L, w, h } = lab(photo, SIDE), n = w * h;
  const at = (m: Mask) => { const o = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = m.data[Math.min(m.h - 1, Math.floor(((y + 0.5) * m.h) / h)) * m.w + Math.min(m.w - 1, Math.floor(((x + 0.5) * m.w) / w))]! > 0.5 ? 1 : 0; return solid(o, w, h); };
  const all = firsts.map(at).filter((m) => { const c = m.reduce((a, b) => a + b, 0); return c > n * 0.03 && c < n * 0.97; }); if (!all.length) return null;
  const rim = (m: Uint8Array) => { let c = 0; for (let x = 0; x < w; x++) c += m[x]! + m[n - 1 - x]!; for (let y = 0; y < h; y++) c += m[y * w]! + m[y * w + w - 1]!; return c / (2 * (w + h)); };
  const score = (m: Uint8Array) => likeness(m, w, h, kind) - 0.35 * rim(m) - 0.3 * lopsided(m, L, w, h), agree = all.map((a) => all.reduce((s, b) => s + same(a, b), 0) / all.length);
  const order = all.map((m, i) => ({ m, s: score(m) + 0.4 * agree[i]! })).sort((a, b) => b.s - a.s), starts: Uint8Array[] = [];
  for (const o of order) if (starts.length < 3 && !starts.some((m) => same(m, o.m) > 0.93)) starts.push(o.m);
  const far = blurred(L, w, h, 5, 1.5), sets = [{ ...patches(L, w, h), P: L, gap: 2, least: 13 }, { ...patches(far, w, h, 7), P: far, gap: 5, least: 9 }], any = new Uint8Array(n); for (const m of all) for (let i = 0; i < n; i++) any[i]! |= m[i]!;
  let best: { m: Uint8Array; s: number; total: number } | null = null;
  starts.forEach((first) => {
    let m = first, s = score(m); const total0 = 0.4 * (agree[all.indexOf(first)] ?? 0);
    for (let turn = 0; turn < 14; turn++) {
      // What each patch has on the item, and what of it could still join. Once by colour, and once from further off, where a print or stripes are one patch.
      let next: { m: Uint8Array; s: number } | null = null; let area = 0; for (let i = 0; i < n; i++) area += m[i]!;
      for (const { of, size, P, gap, least } of sets) {
      const inn = new Map<number, number>(), out = new Map<number, number>();
      for (let i = 0; i < n; i++) { if (m[i]) { inn.set(of[i]!, (inn.get(of[i]!) ?? 0) + 1); } else if (any[i]) out.set(of[i]!, (out.get(of[i]!) ?? 0) + 1); }
      const attempt = (k: number, on: 0 | 1) => {
        // A new edge may only run where the colours really change: shade and folds are no edge.
        let diff = 0, c0 = 0; const t = m.slice(); for (let i = 0; i < n; i++) if (of[i] === k && (on ? any[i] : 1)) t[i] = on;
        for (let y = gap + 1; y < h - gap - 1; y++) for (let x = gap + 1; x < w - gap - 1; x++) { const i = y * w + x; if (of[i] !== k || t[i] === m[i]) continue; for (const j of [i - 1, i + 1, i - w, i + w]) if (of[j] !== k && m[j]) { const a = i + (i - j) * gap, b = j + (j - i) * gap; diff += Math.hypot(P[a * 3]! - P[b * 3]!, P[a * 3 + 1]! - P[b * 3 + 1]!, P[a * 3 + 2]! - P[b * 3 + 2]!); c0++; } }
        if (c0 && (on ? 0 : 1) && diff / c0 < least) return; const c = solid(t, w, h), v = score(c); if (v > s + 0.01 && (!next || v > next.s)) next = { m: c, s: v }; };
      for (const [k, c] of inn) if (c > area * 0.006 && c < area * 0.5) attempt(k, 0);
      for (const [k, c] of out) if (c > area * 0.006 && c > size[k]! * 0.3) attempt(k, 1);
      }
      if (!next) break; ({ m, s } = next as { m: Uint8Array; s: number });
    }
    if (!best || s + total0 > best.total) best = { m, s, total: s + total0 };
  });
  const b = best as { m: Uint8Array; s: number } | null; return b && { data: Float32Array.from(b.m), w, h, sure: likeness(b.m, w, h, kind) };
}

/** A square of cloth in the photo, in its pixels, and how wide it really is. */
export interface Swath { x: number; y: number; size: number; cm: number }
/** The cleanest square of an item's main cloth: no edge, little shade or fold, and away from the buttons in the middle. */
export function bestSwath(photo: Pic, f: Found, kind: Kind, wide: number, open: boolean): Swath | null {
  const { L, w, h } = lab(photo, SIDE), n = w * h, k = photo.width / w; if (f.w !== w || f.h !== h) return null;
  // How far each dot is from the edge, in steps along a square.
  const deep = new Int16Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (f.data[i]! > 0.5) deep[i] = x && y ? 1 + Math.min(deep[i - 1]!, deep[i - w]!, deep[i - w - 1]!) : 1; }
  const rows: number[] = []; let y0 = h, y1 = 0, area = 0, cx = 0; for (let i = 0; i < n; i++) if (f.data[i]! > 0.5) { area++; cx += i % w; const y = (i / w) | 0; y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (!area) return null; cx /= area;
  // The item's width, from the rows where only the body is: about the narrowest third of them.
  for (let y = Math.round(y0 + (y1 - y0) * 0.3); y < y0 + (y1 - y0) * 0.92; y++) { let a = Math.round(cx), b = a; if (!(f.data[y * w + a]! > 0.5)) continue; while (a > 0 && f.data[y * w + a - 1]! > 0.5) a--; while (b < w - 1 && f.data[y * w + b + 1]! > 0.5) b++; rows.push(b - a + 1); }
  const low = kind === 'trousers', across = low ? Math.sqrt(area) * 0.62 : rows.sort((a, b) => a - b)[Math.floor(rows.length * 0.3)] ?? Math.sqrt(area) * 0.8, cm = wide / across;
  const tone = [0, 1, 2].map((c) => { const v: number[] = []; for (let i = 0; i < n; i += 3) if (deep[i]! > 4) v.push(L[i * 3 + c]!); return v.sort((a, b) => a - b)[v.length >> 1] ?? 0; });
  let best: { x: number; y: number; q: number; s: number } | null = null;
  for (const want of [30, 24, 19, 15, 12, 9, 7]) {
    const q = Math.round(want / cm); if (q < 9 || q > Math.min(w, h)) continue; const m = Math.max(1, Math.round(1.2 / cm)), step = Math.max(1, q >> 3);
    for (let y = y0 + q; y <= y1; y += step) for (let x = q; x < w; x += step) {
      if (deep[y * w + x]! < q + m) continue;
      const X = x - q + 1, Y = y - q + 1, B = 4, mean = new Float64Array(B * B * 3), num = new Float64Array(B * B);
      for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) { const b = Math.floor((v * B) / q) * B + Math.floor((u * B) / q), i = ((Y + v) * w + X + u) * 3; num[b]!++; for (let c = 0; c < 3; c++) mean[b * 3 + c]! += L[i + c]!; }
      // Parts of the square that differ from one another are shade, folds, seams or a print; the whole should be the item's own colour.
      let rough = 0, off = 0; const all = [0, 0, 0]; for (let b = 0; b < B * B; b++) for (let c = 0; c < 3; c++) { mean[b * 3 + c]! /= num[b]!; all[c]! += mean[b * 3 + c]! / (B * B); }
      for (let b = 0; b < B * B; b++) rough += Math.hypot(...[0, 1, 2].map((c) => mean[b * 3 + c]! - all[c]!)) / (B * B); off = Math.hypot(...all.map((v, c) => v - tone[c]!));
      const mid = X + q / 2 - cx, seam = open && !low && Math.abs(mid) < q / 2 + 2 / cm ? 1 : 0, s = Math.log(want) * 1.5 - rough * 0.16 - Math.max(0, off - 4) * 0.08 - seam * 1.4;
      if (!best || s > best.s) best = { x: X, y: Y, q, s };
    }
  }
  return best && { x: best.x * k, y: best.y * k, size: best.q * k, cm: best.q * cm };
}
/** Whether the item has something in one place, like a print, a band or a logo, and not the same cloth all over. */
export function placed(photo: Pic, f: Found): boolean {
  const { L, w, h } = lab(photo, SIDE); let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < w * h; i++) if (f.data[i]! > 0.5) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const B = 11, c: number[][] = []; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const s = [0, 0, 0]; let n = 0, all = 0; for (let y = Math.round(y0 + ((y1 - y0) * j) / B); y < y0 + ((y1 - y0) * (j + 1)) / B; y++) for (let x = Math.round(x0 + ((x1 - x0) * i) / B); x < x0 + ((x1 - x0) * (i + 1)) / B; x++) { all++; const o = y * w + x; if (f.data[o]! > 0.5) { n++; for (let k = 0; k < 3; k++) s[k]! += L[o * 3 + k]!; } } if (n > all * 0.9) c.push(s.map((v) => v / n)); }
  if (c.length < 12) return false;
  const mid = [0, 1, 2].map((k) => c.map((q) => q[k]!).sort((a, b) => a - b)[c.length >> 1]!);
  // Lighter and darker is mostly light; another colour isn't.
  const off = c.map((q) => Math.hypot((q[0]! - mid[0]!) * 0.55, q[1]! - mid[1]!, q[2]! - mid[2]!));
  return off.filter((v) => v > 11).length >= c.length * 0.07 || off.filter((v) => v > 18).length >= 2;
}
