// A second way to cut an item out of a photo, by colour alone, for browsers where the recognition tool can't run.
// The edges of the photo teach it the floor, the middle and everything unlike the floor teach it the item.
import { blur, crop, lin, type Pic } from './pixels';

export interface Cut { data: Float32Array; w: number; h: number }
const K = 5;
export interface Mix { m: Float64Array; v: Float64Array; p: Float64Array }
/** A few average colours, with their spread, for the points that `on` picks. */
export function mix(L: Float32Array, on: (i: number) => boolean, n: number): Mix {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) if (on(i)) ids.push(i);
  const step = Math.max(1, Math.floor(ids.length / 6000)), s = ids.filter((_, i) => i % step === 0), m = new Float64Array(K * 3), v = new Float64Array(K * 3), p = new Float64Array(K), who = new Uint8Array(s.length);
  const by = [...s].sort((a, b) => L[a * 3]! - L[b * 3]!);
  for (let k = 0; k < K; k++) { const i = by[Math.floor(((k + 0.5) / K) * by.length)] ?? 0; for (let c = 0; c < 3; c++) m[k * 3 + c] = L[i * 3 + c]!; }
  for (let r = 0; r < 9; r++) {
    s.forEach((i, q) => { let best = 1e9; for (let k = 0; k < K; k++) { const d = (L[i * 3]! - m[k * 3]!) ** 2 + (L[i * 3 + 1]! - m[k * 3 + 1]!) ** 2 + (L[i * 3 + 2]! - m[k * 3 + 2]!) ** 2; if (d < best) { best = d; who[q] = k; } } });
    const c = new Float64Array(K), t = new Float64Array(K * 3), u = new Float64Array(K * 3);
    s.forEach((i, q) => { const k = who[q]!; c[k] = c[k]! + 1; for (let j = 0; j < 3; j++) { const x = L[i * 3 + j]!; t[k * 3 + j] = t[k * 3 + j]! + x; u[k * 3 + j] = u[k * 3 + j]! + x * x; } });
    for (let k = 0; k < K; k++) { p[k] = c[k]! / Math.max(s.length, 1); if (c[k]) for (let j = 0; j < 3; j++) { const a = t[k * 3 + j]! / c[k]!; m[k * 3 + j] = a; v[k * 3 + j] = Math.max(u[k * 3 + j]! / c[k]! - a * a, 0) + 6; } }
  }
  return { m, v, p };
}
export const cost = (g: Mix, L: Float32Array, i: number) => {
  let best = 1e9;
  for (let k = 0; k < K; k++) if (g.p[k]! > 0.004) { let d = -2 * Math.log(g.p[k]!); for (let c = 0; c < 3; c++) d += (L[i * 3 + c]! - g.m[k * 3 + c]!) ** 2 / g.v[k * 3 + c]! + Math.log(g.v[k * 3 + c]!); best = Math.min(best, d); }
  return best;
};
/** Points joined to `from` through points that pass. */
export function joined(w: number, h: number, from: number[], ok: (i: number) => boolean) {
  const seen = new Uint8Array(w * h), todo = from.filter(ok);
  for (const i of todo) seen[i] = 1;
  while (todo.length) { const i = todo.pop()!, x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && ok(j)) { seen[j] = 1; todo.push(j); } }
  return seen;
}
/** A small copy of a photo in colours that lie as far apart as they look. */
export function lab(photo: Pic, size: number) {
  const s = Math.min(1, size / Math.max(photo.width, photo.height)), w = Math.max(8, Math.round(photo.width * s)), h = Math.max(8, Math.round(photo.height * s)), n = w * h, P = crop(photo, 0, 0, photo.width, photo.height, w, h), L = new Float32Array(n * 3);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < n; i++) {
    const r = lin(Math.round(P.data[i * 4]!)), g = lin(Math.round(P.data[i * 4 + 1]!)), b = lin(Math.round(P.data[i * 4 + 2]!)), X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    // Lightness counts for less, since shadows change it.
    L[i * 3] = (116 * Y - 16) * 0.75; L[i * 3 + 1] = 500 * (X - Y) * 1.3; L[i * 3 + 2] = 200 * (Y - Z) * 1.3;
  }
  return { L, w, h };
}
/** Cuts out the thing under a point (0..1 across and down). */
export function colourCut(photo: Pic, x: number, y: number, size = 300): Cut {
  const { L, w, h } = lab(photo, size), n = w * h;
  const px = Math.min(w - 1, Math.floor(x * w)), py = Math.min(h - 1, Math.floor(y * h)), rim = Math.max(2, Math.round(Math.min(w, h) * 0.05)), R = Math.min(w, h) * 0.05;
  const edge = (i: number) => { const a = i % w, b = (i - a) / w; return a < rim || b < rim || a >= w - rim || b >= h - rim; }, near = (i: number) => Math.hypot((i % w) - px, Math.floor(i / w) - py) < R;
  // The first guess: whatever is unlike the floor.
  let floor = mix(L, (i) => edge(i) && !near(i), n);
  const far = Float32Array.from({ length: n }, (_, i) => cost(floor, L, i)), base = [...far].filter((_, i) => edge(i)).sort((a, b) => a - b), cut = base[Math.floor(base.length * 0.93)] ?? 0;
  let on = Uint8Array.from(far, (d, i) => (near(i) || (d > cut + 2 && !edge(i)) ? 1 : 0));
  // How unlike two neighbours are decides how cheap it is to put the outline between them.
  const link = (i: number, j: number) => Math.exp(-((L[i * 3]! - L[j * 3]!) ** 2 + (L[i * 3 + 1]! - L[j * 3 + 1]!) ** 2 + (L[i * 3 + 2]! - L[j * 3 + 2]!) ** 2) / 60);
  for (let r = 0; r < 5; r++) {
    const item = mix(L, (i) => !!on[i], n); if (r) floor = mix(L, (i) => !on[i], n);
    let D = Float32Array.from({ length: n }, (_, i) => Math.max(-14, Math.min(14, cost(floor, L, i) - cost(item, L, i))));
    D = blur(D, w, h, 1, 1) as Float32Array<ArrayBuffer>;
    const next = Uint8Array.from(D, (d) => (d > 0 ? 1 : 0));
    for (let q = 0; q < 12; q++) for (let i = 0; i < n; i++) {
      const a = i % w; let e = D[i]!;
      for (const j of [a ? i - 1 : -1, a < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n) e += (next[j] ? 1 : -1) * 5 * link(i, j);
      next[i] = near(i) || (e > 0 && !(edge(i) && i % w && e < 9)) ? 1 : 0;
    }
    const mine = joined(w, h, [py * w + px], (i) => !!next[i]), rest: number[] = [];
    for (let i = 0; i < n; i++) if (i % w === 0 || i % w === w - 1 || i < w || i >= n - w) rest.push(i);
    const out = joined(w, h, rest, (i) => !mine[i]);
    on = Uint8Array.from(out, (v) => (v ? 0 : 1));
  }
  // Thin threads left by shadows and floor lines are rubbed off.
  const soft = blur(Float32Array.from(on), w, h, 2, 2), body = joined(w, h, [py * w + px], (i) => soft[i]! > 0.55 || near(i));
  const grown = blur(Float32Array.from(body), w, h, 1, 1);
  return { data: Float32Array.from(grown, (v, i) => (on[i] ? Math.min(1, v * 1.6) : Math.min(v, 0.45))), w, h };
}
