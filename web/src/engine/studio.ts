// Cutting an item out of a shop picture, whose backdrop is one even colour.
import { joined, lab, type Cut } from './colourcut';
import { blur, type Pic } from './pixels';

/** Cuts out the thing under a point of a shop picture, whose backdrop is one even colour. Null for any other picture. */
export function studioCut(photo: Pic, x: number, y: number, size = 420): Cut | null {
  const { L, w, h } = lab(photo, size), n = w * h, rim: number[] = [];
  for (let i = 0; i < n; i++) { const a = i % w, b = (i - a) / w; if (a < 2 || b < 2 || a >= w - 2 || b >= h - 2) rim.push(i); }
  const mid = [0, 1, 2].map((c) => rim.map((i) => L[i * 3 + c]!).sort((a, b) => a - b)[rim.length >> 1]!);
  const off = (i: number) => Math.hypot(L[i * 3]! - mid[0]!, L[i * 3 + 1]! - mid[1]!, L[i * 3 + 2]! - mid[2]!);
  // An even backdrop runs along nearly the whole rim. An item may touch a small part of it.
  const near = rim.filter((i) => off(i) < 1.6);
  if (near.length < rim.length * 0.93) return null;
  const noise = near.map(off).sort((a, b) => a - b)[Math.floor(near.length * 0.98)]!, slack = Math.max(1.8, noise * 1.3);
  // The backdrop, and any soft grey shadow that fades into it without an edge.
  const step = (i: number, j: number) => Math.hypot(L[i * 3]! - L[j * 3]!, L[i * 3 + 1]! - L[j * 3 + 1]!, L[i * 3 + 2]! - L[j * 3 + 2]!);
  const tint = (i: number) => Math.hypot(L[i * 3 + 1]! - mid[1]!, L[i * 3 + 2]! - mid[2]!);
  const cut = (grey: number, jump: number, deep: number): { data: Float32Array; body: Uint8Array; area: number } => {
    const shade = (i: number) => L[i * 3]! < mid[0]! && mid[0]! - L[i * 3]! < deep && tint(i) < grey;
    const out = new Uint8Array(n), todo = near.slice();
    for (const i of todo) out[i] = 1;
    while (todo.length) {
      const i = todo.pop()!, a = i % w;
      for (const j of [a ? i - 1 : -1, a < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !out[j] && (off(j) < slack || (shade(j) && step(i, j) < jump))) { out[j] = 1; todo.push(j); }
    }
    // Narrow leaks through a pale edge are closed, then whatever the backdrop can't reach is the item.
    const item = Float32Array.from(out, (v) => (v ? 0 : 1)), wide = blur(item, w, h, 3, 2), shut = blur(Float32Array.from(wide, (v) => (v > 0.3 ? 1 : 0)), w, h, 3, 2);
    const open = joined(w, h, rim, (i) => !item[i] && !(wide[i]! > 0.3 && shut[i]! > 0.72)), full = Float32Array.from(open, (v) => (v ? 0 : 1)), soft = blur(full, w, h, 1, 1);
    const at = Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(x * w)), body = joined(w, h, [at], (i) => soft[i]! > 0.62);
    let area = 0; for (const v of body) area += v;
    return { data: Float32Array.from(blur(Float32Array.from(body), w, h, 1, 1)), body, area };
  };
  let got = cut(1.5, 0.55, 14);
  const tints: number[] = [];
  for (let i = 0; i < n; i += 3) if (got.body[i]) tints.push(tint(i));
  const own = tints.sort((a, b) => a - b)[tints.length >> 1] ?? 0;
  // An item with a colour of its own can't be mistaken for its grey shadow, so a harder shadow goes too, unless that eats into the item.
  if (own > 3) { const more = cut(Math.min(3, own * 0.45), 2.5, 30); if (more.area > got.area * 0.8) got = more; }
  return got.area < n * 0.02 || got.area > n * 0.9 ? null : { data: got.data, w, h };
}
