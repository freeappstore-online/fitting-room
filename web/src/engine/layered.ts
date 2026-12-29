// Tells the layers of an outfit apart in a photo of somebody wearing it: where the top ends and the trousers or
// skirt begin, and what shows between the two sides of an open jacket. Colour alone can't: a jacket may have
// panels in the colour of the jeans. So each is found as one line, where the picture changes most along its whole length.
import { cost, mix } from './colourcut';
import { clamp } from './math';
import { type Body, toLine } from './worn';

interface Seen { L: Float32Array; w: number; h: number; cloth: Uint8Array }
/** A grid that stands with the wearer: u to the photo's right and d down from the shoulders, both in body lengths. */
function grid(B: Body, w: number, h: number) {
  const T = B.long, ax = (B.mid[0] - B.top[0]) / T, ay = (B.mid[1] - B.top[1]) / T;
  return (u: number, d: number) => { const x = Math.round(B.top[0] + (ay * u + ax * d) * T), y = Math.round(B.top[1] + (-ax * u + ay * d) * T); return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; };
}
/** How different the colours on two sides are, 0..1. */
const apart = (a: number[], b: number[]) => Math.min(1, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) / 26);
const mean = (L: Float32Array, ids: number[]): number[] | null => { if (!ids.length) return null; const m = [0, 0, 0]; for (const i of ids) for (let c = 0; c < 3; c++) m[c] = m[c]! + L[i * 3 + c]! / ids.length; return m; };

export interface Hem { at: (u: number) => number; sleeve: [boolean, boolean]; like?: Float32Array }
/** The line where the upper garment ends, from side to side. */
export function hemLine({ L, w, h, cloth, skin }: Seen & { skin: Uint8Array }, B: Body, arm: (i: number) => number, upSeed: (i: number) => boolean, lowSeed: (i: number) => boolean): Hem {
  const T = B.long, at = grid(B, w, h), n = w * h, C = 41, R = 150, wide = Math.max(B.wide * 0.62, T * 0.3) / T, u = (c: number) => (c / (C - 1) - 0.5) * 2 * wide, d = (r: number) => 0.45 + r * 0.01;
  // Is the lower half of each arm covered?
  const sleeve = [0, 1].map((s) => { let c = 0, k = 0; for (let t = 0.2; t < 0.85; t += 0.05) { const x = Math.round(B.el[s]![0] + (B.wr[s]![0] - B.el[s]![0]) * t), y = Math.round(B.el[s]![1] + (B.wr[s]![1] - B.el[s]![1]) * t), i = y * w + x; if (x < 0 || y < 0 || x >= w || y >= h) continue; if (cloth[i]) c++; if (skin[i]) k++; } return c > k; }) as [boolean, boolean];
  // Whatever covers an arm is the top, all the way to the wrist.
  const covered = (i: number) => { const x = i % w, y = (i - x) / w; return !!cloth[i] && [0, 1].some((s) => sleeve[s] && Math.min(toLine(x, y, B.sh[s]!, B.el[s]!), toLine(x, y, B.el[s]!, B.wr[s]!)) < T * 0.045); };
  const id = new Int32Array(C * R), mine = new Uint8Array(C * R), edge = new Float32Array(C * R);
  for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) { const i = at(u(c), d(r)); id[r * C + c] = i; mine[r * C + c] = i >= 0 && cloth[i] && arm(i) > T * 0.075 ? 1 : 0; }
  for (let c = 0; c < C; c++) for (let r = 0; r < R; r++) {
    if (!mine[r * C + c]) continue;
    const side = (g: number) => { const l: number[] = []; for (let k = 1; k <= 4; k++) { const q = r + g * k; if (q >= 0 && q < R && mine[q * C + c]) l.push(id[q * C + c]!); } return mean(L, l); }, a = side(-1), b = side(1);
    edge[r * C + c] = a && b ? Math.min(1, apart(a, b) * 1.8) : a ? 0.5 : 0;
  }
  let line = new Float32Array(C).fill(1.02), like: Float32Array | undefined;
  for (let pass = 0; pass < 3; pass++) {
    const past = (i: number) => { const x = i % w, y = (i - x) / w, U = ((x - B.top[0]) * (B.mid[1] - B.top[1]) - (y - B.top[1]) * (B.mid[0] - B.top[0])) / T / T, D = ((x - B.top[0]) * (B.mid[0] - B.top[0]) + (y - B.top[1]) * (B.mid[1] - B.top[1])) / T / T; return Math.abs(U) > wide ? NaN : D - line[clamp(Math.round((U / wide / 2 + 0.5) * (C - 1)), 0, C - 1)]!; };
    const deep = (i: number) => { const x = i % w, y = (i - x) / w; return ((x - B.top[0]) * (B.mid[0] - B.top[0]) + (y - B.top[1]) * (B.mid[1] - B.top[1])) / T / T; };
    const ups = (i: number) => upSeed(i) || covered(i) || (pass > 0 && !!cloth[i] && past(i) < -0.05 && past(i) > -0.9), lows = (i: number) => lowSeed(i) && !(past(i) < 0) || (pass > 0 && !!cloth[i] && past(i) > 0.05 && deep(i) > 1 && arm(i) > T * 0.1);
    let a = 0, b = 0; for (let i = 0; i < n; i++) { if (ups(i)) a++; if (lows(i)) b++; }
    like = undefined; let known: Float32Array | undefined, usual = 0;
    if (a > 30 && b > 30) { const A = mix(L, ups, n), Z = mix(L, lows, n); known = Float32Array.from({ length: n }, (_, i) => (cloth[i] ? cost(A, L, i) : 0)); const l: number[] = []; for (let i = 0; i < n; i += 3) if (cloth[i] && ups(i)) l.push(known[i]!); usual = l.sort((x, y) => x - y)[Math.floor(l.length * 0.7)] ?? 0; like = Float32Array.from({ length: n }, (_, i) => (cloth[i] ? clamp(cost(Z, L, i) - cost(A, L, i), -5, 5) : 0)); }
    // The best line, from left to right. Above it should look like the top, below it like the rest, with a clear change on it.
    const gain = new Float32Array(C * R);
    // A panel in a colour the top has elsewhere is no sign that the top has ended.
    const fresh = (r: number, c: number) => { if (!known) return 1; let t = 0, k = 0; for (let q = r + 1; q < Math.min(R, r + 7); q++) if (mine[q * C + c]) { t += known[id[q * C + c]!]!; k++; } return k ? 0.3 + 0.7 * clamp((t / k - usual) / 8, 0, 1) : 1; };
    for (let c = 0; c < C; c++) {
      let s = 0; const sum: number[] = [];
      for (let r = 0; r < R; r++) { const k = r * C + c; if (mine[k] && like) { const v = like[id[k]!]!; s += Math.sign(v) * Math.max(Math.abs(v) - 1.5, 0) * 0.18; } sum.push(s); }
      for (let r = 0; r < R; r++) { const q = (d(r) - 1.02) / (d(r) < 1.02 ? 0.17 : 0.4); gain[r * C + c] = 2 * sum[r]! - s + edge[r * C + c]! * 9 * fresh(r, c) - Math.min(q * q * 3.2, 7); }
    }
    const best = gain.slice(0), from = new Int16Array(C * R);
    for (let c = 1; c < C; c++) {
      // A step costs more the bigger it is, up to a limit: the two sides of a coat may end lower than what is under it.
      let top = -1e9, tr = 0; for (let r = 0; r < R; r++) if (best[r * C + c - 1]! > top) { top = best[r * C + c - 1]!; tr = r; }
      for (let r = 0; r < R; r++) { let v = top - 16, f = tr; for (let q = Math.max(0, r - 12); q <= Math.min(R - 1, r + 12); q++) { const e = best[q * C + c - 1]! - Math.abs(q - r) * 1.3; if (e > v) { v = e; f = q; } } best[r * C + c] = best[r * C + c]! + v; from[r * C + c] = f; }
    }
    let r = 0; for (let q = 0; q < R; q++) if (best[q * C + C - 1]! > best[r * C + C - 1]!) r = q;
    const next = new Float32Array(C); for (let c = C - 1; c >= 0; c--) { next[c] = d(r) + 0.005; r = from[r * C + c]!; }
    line = next;
  }
  return { sleeve, like, at: (x) => { const t = clamp((x / T / wide / 2 + 0.5) * (C - 1), 0, C - 1), c = Math.min(C - 2, Math.floor(t)); return line[c]! + (line[c + 1]! - line[c]!) * (t - c); } };
}

/** The strip between the two sides of an open front, or null where the front is closed. */
export function openFront({ L, w, h, cloth }: Seen, B: Body, hem: (u: number) => number): Uint8Array | null {
  const T = B.long, at = grid(B, w, h), C = 61, half = (B.wide * 0.42) / T, u = (c: number) => (c / (C - 1) - 0.5) * 2 * half, step = (2 * half) / (C - 1), end = hem(0), first = -0.12, R = 80, d = (r: number) => first + ((end - 0.015 - first) * r) / (R - 1), rows: Float32Array[] = [];
  const need = Math.max(1, Math.round(0.02 / step)), SEEN = 0.16;
  for (let r = 0; r < R; r++) {
    const e = new Float32Array(C), ids = Array.from({ length: C }, (_, c) => at(u(c), d(r)));
    const side = (c: number, g: number) => { const l: number[] = []; for (let k = 1; k <= need + 1; k++) { const i = ids[c + g * k]; if (i !== undefined && i >= 0) l.push(i); } return mean(L, l); };
    for (let c = 1; c < C - 1; c++) { const a = side(c, -1), b = side(c, 1), i = ids[c]!; if (a && b && i >= 0) e[c] = apart(a, b); }
    rows.push(e);
  }
  // Both edges at once, from the hem up to the neck.
  const min = Math.max(2, Math.round(0.035 / step)), max = Math.round((C - 1) * 0.62), S = C * C, turn = 0.05;
  let best = new Float32Array(S).fill(-1e9); const back: Uint8Array[] = [];
  for (let r = R - 1; r >= 0; r--) {
    const e = rows[r]!, next = new Float32Array(S).fill(-1e9), f = new Uint8Array(S);
    for (let a = 1; a < C - 1; a++) for (let b = a + min; b < Math.min(C - 1, a + max); b++) {
      const mid = Math.abs((a + b) / 2 - (C - 1) / 2) / C, own = Math.min(e[a]!, 0.6) + Math.min(e[b]!, 0.6) + Math.min(e[a]!, e[b]!, 0.4) - mid * 0.6;
      let v = r === R - 1 ? 0 : -1e9, g = 12;
      if (r < R - 1) for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) { const q = (a + x) * C + b + y; if (a + x < 0 || b + y >= C || b + y < 0 || a + x >= C) continue; const z = best[q]! - (Math.abs(x) + Math.abs(y)) * turn; if (z > v) { v = z; g = (x + 2) * 5 + y + 2; } }
      next[a * C + b] = v + own; f[a * C + b] = g;
    }
    best = next; back.push(f);
  }
  let k = 0; for (let i = 0; i < S; i++) if (best[i]! > best[k]!) k = i;
  let a = Math.floor(k / C), b = k % C; const lo = new Int16Array(R), hi = new Int16Array(R);
  for (let r = 0; r < R; r++) { lo[r] = a; hi[r] = b; const g = back[R - 1 - r]![a * C + b]!; a += Math.floor(g / 5) - 2; b += (g % 5) - 2; }
  // Open only when both edges can be seen most of the way down from the neck.
  let seen = 0, all = 0, run = 0, blank = 0;
  for (let r = 0; r < R; r++) { if (d(r) < 0.12) continue; all++; if (Math.min(rows[r]![lo[r]!]!, rows[r]![hi[r]!]!) > SEEN) { seen++; run = 0; } else blank = Math.max(blank, ++run); }
  if (seen < all * 0.72 || blank > all * 0.2) return null;
  const out = new Uint8Array(w * h), ax = (B.mid[0] - B.top[0]) / T, ay = (B.mid[1] - B.top[1]) / T;
  for (let i = 0; i < w * h; i++) if (cloth[i]) {
    const x = i % w, y = (i - x) / w, D = ((x - B.top[0]) * ax + (y - B.top[1]) * ay) / T, U = ((x - B.top[0]) * ay - (y - B.top[1]) * ax) / T, r = clamp(Math.round(((D - first) / (end - 0.015 - first)) * (R - 1)), 0, R - 1);
    if (D < first) continue;
    if (U > u(lo[r]!) - step * 0.2 && U < u(hi[r]!) + step * 0.2) out[i] = 1;
  }
  // At the neck more of what is underneath shows: whatever touches the strip there in a colour the jacket hasn't got.
  const near = (i: number) => { const x = i % w, y = (i - x) / w; return [((x - B.top[0]) * ay - (y - B.top[1]) * ax) / T, ((x - B.top[0]) * ax + (y - B.top[1]) * ay) / T] as const; }, own = (i: number) => { if (!cloth[i] || out[i]) return false; const [U, D] = near(i); return D > 0.1 && D < end && Math.abs(U) < half * 1.4; };
  const M = mix(L, own, w * h), l: number[] = []; for (let i = 0; i < w * h; i += 5) if (own(i)) l.push(cost(M, L, i));
  const odd = (l.sort((x, y) => x - y)[Math.floor(l.length * 0.97)] ?? 0) + 3, list: number[] = []; for (let i = 0; i < w * h; i++) if (out[i]) list.push(i);
  while (list.length) { const i = list.pop()!, x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && cloth[j] && !out[j]) { const [U, D] = near(j); if (D < 0.12 && Math.abs(U) < half * 0.8 && cost(M, L, j) > odd) { out[j] = 1; list.push(j); } } }
  return out;
}
