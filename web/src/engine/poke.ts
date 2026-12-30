// Keeps the body from showing through the clothes that cover it.
import { clamp } from './math';

export type Limb = 0 | 1 | 2 | 3 | 4; // trunk, left arm, right arm, left leg, right leg
/** The limb each bone belongs to. */
export const limbs = (bones: string[]): Limb[] => bones.map((b) => { const r = b.endsWith('.R') ? 1 : 0; return (/^(upperarm|lowerarm|wrist|finger|metacarp)/.test(b) ? 1 + r : /^(upperleg|lowerleg|foot|toe)/.test(b) ? 3 + r : 0) as Limb; });
/** The limb each point mostly follows. */
export function limbOf(n: number, per: number, i: ArrayLike<number>, k: ArrayLike<number>, of: Limb[]): Uint8Array {
  const o = new Uint8Array(n), s = new Float32Array(5);
  for (let a = 0; a < n; a++) {
    s.fill(0); for (let q = 0; q < per; q++) { const l = of[i[a * per + q]!]!; s[l] = s[l]! + k[a * per + q]!; }
    let b = 0; for (let q = 1; q < 5; q++) if (s[q]! > s[b]!) b = q;
    o[a] = b;
  }
  return o;
}
export interface Cloth { X: Float32Array; N: Float32Array; edge: Float32Array; limb: Uint8Array; sleeves: boolean }
export interface Skin { count: number; Q: Float32Array; N: Float32Array; limb: Uint8Array; joint: (bone: string) => ArrayLike<number> }

/** Hides skin that a garment covers: an arm inside its sleeve, and any part that comes out through cloth worn on that same part. A hand that only rests on a coat stays.
 *  Skin that comes out just inside a neckline or hem isn't hidden, since it can be seen from above: `sink` gets how far it has to go in, cm. */
export function tucked(b: Skin, c: Cloth, hidden: Uint8Array, sink?: Float32Array) {
  const { Q, N } = b, C = 3, bins = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / C) + 90) * 65536 + (Math.floor(y / C) + 90) * 256 + Math.floor(z / C) + 90;
  for (let i = 0; i < c.edge.length; i++) { const k = key(c.X[i * 3]!, c.X[i * 3 + 1]!, c.X[i * 3 + 2]!), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); }
  const ends = c.sleeves ? (['L', 'R'] as const).map((s, h) => {
    const sh = b.joint('upperarm01.' + s), e = b.joint('lowerarm01.' + s), w = b.joint('wrist.' + s), rim: number[] = [];
    let far = -1e9, dir = [0, 0, 0];
    const run = (p: number) => { const q = p * 3, up = (e[0]! - sh[0]!) * (c.X[q]! - e[0]!) + (e[1]! - sh[1]!) * (c.X[q + 1]! - e[1]!) + (e[2]! - sh[2]!) * (c.X[q + 2]! - e[2]!); return up; };
    for (let i = 0; i < c.edge.length; i++) if (c.limb[i] === 1 + h && c.edge[i]! < 0.3) { rim.push(i); far = Math.max(far, run(i)); }
    if (rim.length < 4) return null;
    // The cuff lies across the forearm or the upper arm, wherever the sleeve ends.
    const o = far > 0 ? e : sh, t = far > 0 ? w : e, l = Math.hypot(t[0]! - o[0]!, t[1]! - o[1]!, t[2]! - o[2]!) || 1;
    dir = [0, 1, 2].map((q) => (t[q]! - o[q]!) / l);
    return { rim, dir };
  }) : [null, null];
  /** Whether this limb's own cloth really lies straight out from a point. */
  const round = (x: number, y: number, z: number, p: number, q: number, r: number, limb: number) => {
    for (let a = -3; a <= 3; a++) for (let e = -3; e <= 3; e++) for (let f = -3; f <= 3; f++) for (const j of bins.get(key(x + a * C, y + e * C, z + f * C)) ?? []) {
      if (c.limb[j] !== limb || c.N[j * 3]! * p + c.N[j * 3 + 1]! * q + c.N[j * 3 + 2]! * r < 0.1) continue;
      const u = c.X[j * 3]! - x, v = c.X[j * 3 + 1]! - y, w = c.X[j * 3 + 2]! - z, h = u * p + v * q + w * r;
      if (h > -2 && u * u + v * v + w * w - h * h < 6) return true;
    }
    return false;
  };
  for (let i = 0; i < b.count; i++) {
    if (hidden[i]) continue;
    const x = Q[i * 3]!, y = Q[i * 3 + 1]!, z = Q[i * 3 + 2]!, p = N[i * 3]!, q = N[i * 3 + 1]!, r = N[i * 3 + 2]!, limb = b.limb[i]!, end = limb === 1 || limb === 2 ? ends[limb - 1] : null;
    if (end) {
      let best = 1e9, on = -1; for (const j of end.rim) { const d = (c.X[j * 3]! - x) ** 2 + (c.X[j * 3 + 1]! - y) ** 2 + (c.X[j * 3 + 2]! - z) ** 2; if (d < best) { best = d; on = j * 3; } }
      const in_ = (c.X[on]! - x) * end.dir[0]! + (c.X[on + 1]! - y) * end.dir[1]! + (c.X[on + 2]! - z) * end.dir[2]!;
      if (in_ > 4 && round(x, y, z, p, q, r, limb)) { hidden[i] = 1; continue; }
      if (in_ < 0.4) continue;
    }
    let best = 8, at = -1, off = 0;
    for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) for (const j of bins.get(key(x + a * C, y + e * C, z + f * C)) ?? []) {
      if ((c.limb[j]! === 1 || c.limb[j]! === 2 || limb === 1 || limb === 2) && c.limb[j] !== limb) continue;
      const nx = c.N[j * 3]!, ny = c.N[j * 3 + 1]!, nz = c.N[j * 3 + 2]!; if (nx * p + ny * q + nz * r < 0.2) continue;
      const u = x - c.X[j * 3]!, v = y - c.X[j * 3 + 1]!, w = z - c.X[j * 3 + 2]!, h = u * nx + v * ny + w * nz; if (h < -0.25 || h > 2) continue;
      const s = u * u + v * v + w * w - h * h; if (s < best) { best = s; at = j; off = h; }
    }
    if (at < 0) continue;
    const from = c.edge[at]!;
    if (from <= (end ? 0.4 : 0.9)) continue;
    if (end || !sink || from > 4) hidden[i] = 1; else sink[i] = Math.max(sink[i]!, off + 0.3, 0);
  }
}

/** How many degrees further out the arms must hang so that the hands clear the sides of what is worn. `X` is the cloth as it starts out in this pose. */
export function spread(b: Skin, clothes: { X: Float32Array; limb: Uint8Array }[]): number {
  let most = 0;
  (['L', 'R'] as const).forEach((s, h) => {
    const sh = b.joint('upperarm01.' + s), sg = sh[0]! > 0 ? 1 : -1, wide = new Map<number, number>(), B = 3;
    // The inner side of the hand and forearm, row by row, with how far front to back it reaches.
    const rows = new Map<number, { x: number; a: number; z: number }>();
    for (let i = 0; i < b.count; i++) { if (b.limb[i] !== 1 + h) continue; const y = b.Q[i * 3 + 1]!; if (y > sh[1]! - 34) continue; const k = Math.floor(y / B), v = b.Q[i * 3]! * sg, z = b.Q[i * 3 + 2]!, r = rows.get(k); if (r) { r.x = Math.min(r.x, v); r.a = Math.min(r.a, z); r.z = Math.max(r.z, z); } else rows.set(k, { x: v, a: z, z }); }
    for (const c of clothes) for (let i = 0; i < c.limb.length; i++) {
      if (c.limb[i] === 1 || c.limb[i] === 2) continue;
      const k = Math.floor(c.X[i * 3 + 1]! / B), r = rows.get(k), z = c.X[i * 3 + 2]!; if (!r || z < r.a - 1 || z > r.z + 1) continue;
      wide.set(k, Math.max(wide.get(k) ?? -1e9, c.X[i * 3]! * sg));
    }
    for (const [k, w] of wide) { const d = w + 0.8 - rows.get(k)!.x; if (d > 0) most = Math.max(most, (Math.atan2(d, sh[1]! - (k + 0.5) * B) * 180) / Math.PI); }
  });
  return clamp(most, 0, 20);
}
