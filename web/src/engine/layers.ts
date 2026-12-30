// Clothes worn over other clothes.
import { smooth } from './math';
type See = (j: number, u: number, v: number, w: number) => void;
/** Finds points by where they are: calls `see` with each one within `r` of a place, and the way there. */
function finder(P: Float32Array, n: number, r: number) {
  const cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / r) + 90) * 65536 + (Math.floor(y / r) + 90) * 256 + Math.floor(z / r) + 90;
  for (let i = 0; i < n; i++) { const k = key(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); }
  return (x: number, y: number, z: number, see: See) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of cells.get(key(x + a * r, y + b * r, z + c * r)) ?? []) {
      const u = P[j * 3]! - x, v = P[j * 3 + 1]! - y, w = P[j * 3 + 2]! - z; if (u * u + v * v + w * w < r * r) see(j, u, v, w);
    }
  };
}
/** Marks the body under a layer, however loosely it hangs: cloth lies straight out from there, faces the same way and isn't near its own hem, cuff or neck. */
export function under(body: Float32Array, dirs: Float32Array, n: number, X: Float32Array, N: Float32Array, edge: Float32Array, keep = 2.5, reach = 10): Uint8Array {
  const out = new Uint8Array(n), at = finder(X, edge.length, reach);
  for (let i = 0; i < n; i++) {
    const p = dirs[i * 3]!, q = dirs[i * 3 + 1]!, r = dirs[i * 3 + 2]!; let best = 12, on = -1;
    at(body[i * 3]!, body[i * 3 + 1]!, body[i * 3 + 2]!, (j, u, v, w) => {
      const h = u * p + v * q + w * r; if (h < -0.8 || N[j * 3]! * p + N[j * 3 + 1]! * q + N[j * 3 + 2]! * r < 0.3) return;
      const off = u * u + v * v + w * w - h * h; if (off < best) { best = off; on = j; }
    });
    if (on >= 0 && edge[on]! > keep) out[i] = 1;
  }
  return out;
}
/** Hides cloth worn on a marked part of the body, so a cuff or a fold of it can't poke out through the layer on top, unless it hangs out past that layer's own edge. */
export function buried(X: Float32Array, N: Float32Array, hide: Uint8Array, body: Float32Array, dirs: Float32Array, marks: Uint8Array, top: Float32Array, topN: Float32Array, edge: Float32Array, reach = 11) {
  const at = finder(body, marks.length, reach), over = finder(top, edge.length, 7);
  // The nearest point that faces the same way: a sleeve's inner side lies next to the body's side, and isn't worn on it.
  const near = (find: ReturnType<typeof finder>, D: Float32Array, i: number) => { let best = 1e9, on = -1; find(X[i * 3]!, X[i * 3 + 1]!, X[i * 3 + 2]!, (j, u, v, w) => { const d = u * u + v * v + w * w; if (d < best && facing(D, j * 3, N, i * 3) > 0) { best = d; on = j; } }); return on; };
  for (let i = 0; i < hide.length; i++) {
    if (hide[i]) continue;
    const on = near(at, dirs, i); if (on < 0 || !marks[on]) continue;
    const o = near(over, topN, i); if (o < 0 || edge[o]! > 0.5) hide[i] = 1;
  }
}
const facing = (A: Float32Array, a: number, B: Float32Array, b: number) => A[a]! * B[b]! + A[a + 1]! * B[b + 1]! + A[a + 2]! * B[b + 2]!;
/** Cloth as the next layer meets it: pressed against the body, however far it stands off by itself, and thinner still towards its hems, so a sleeve that ends there makes no bump. */
export function pressed(X: Float32Array, N: Float32Array, edge: Float32Array, body: Float32Array, dirs: Float32Array, n: number): { pos: Float32Array; nor: Float32Array } {
  const pos = Float32Array.from(X), nor = Float32Array.from(N), at = finder(body, n, 11);
  for (let i = 0; i < pos.length; i += 3) {
    let best = 1e9, on = -1; at(X[i]!, X[i + 1]!, X[i + 2]!, (j, u, v, w) => { const d = u * u + v * v + w * w; if (d < best) { best = d; on = j; } });
    const far = Math.sqrt(best), most = 0.1 + 1.1 * smooth(0, 9, edge[i / 3]!); if (on < 0 || far <= most) continue;
    for (let c = 0; c < 3; c++) { const b = body[on * 3 + c]!; pos[i + c] = b + ((X[i + c]! - b) * most) / far; nor[i + c] = dirs[on * 3 + c]!; }
  }
  return { pos, nor };
}
/** Draws cloth that shows past the edge of the layer on top back inside that edge, though not into the body, so it comes out from under it evenly. */
export function inside(X: Float32Array, N: Float32Array, top: Float32Array, dirs: Float32Array, edge: Float32Array, body: { at(x: number, y: number, z: number, g: Float64Array): number }, links: Uint16Array, gap = 0.6) {
  const at = finder(top, edge.length, 5), g = new Float64Array(3), M = new Float32Array(X.length);
  for (let a = 0; a < X.length; a += 3) {
    let best = 25, on = -1;
    at(X[a]!, X[a + 1]!, X[a + 2]!, (j, u, v, w) => { const d = u * u + v * v + w * w; if (d < best && facing(dirs, j * 3, N, a) > 0.2) { best = d; on = j * 3; } });
    if (on < 0) continue;
    const h = [0, 1, 2].reduce((t, c) => t + (X[a + c]! - top[on + c]!) * dirs[on + c]!, 0), k = (h + gap) * smooth(4, 2, Math.sqrt(Math.max(best - h * h, 0)));
    if (k <= 0) continue;
    for (let c = 0; c < 3; c++) M[a + c] = -dirs[on + c]! * k;
  }
  // The cloth round about comes along a little, or the edge would crumple.
  const size = (A: Float32Array, a: number) => Math.hypot(A[a]!, A[a + 1]!, A[a + 2]!), count = new Uint8Array(X.length / 3);
  for (let l = 0; l < links.length; l++) count[links[l]!]!++;
  for (let r = 0; r < 4; r++) {
    const S = new Float32Array(X.length);
    for (let l = 0; l < links.length; l += 2) { const a = links[l]! * 3, b = links[l + 1]! * 3; for (let c = 0; c < 3; c++) { S[a + c] = S[a + c]! + M[b + c]! / count[a / 3]!; S[b + c] = S[b + c]! + M[a + c]! / count[b / 3]!; } }
    for (let a = 0; a < X.length; a += 3) if (size(S, a) > size(M, a)) for (let c = 0; c < 3; c++) M[a + c] = S[a + c]!;
  }
  for (let a = 0; a < X.length; a += 3) {
    const k = size(M, a); if (k < 0.02) continue;
    for (let c = 0; c < 3; c++) X[a + c] = X[a + c]! + M[a + c]!;
    const d = body.at(X[a]!, X[a + 1]!, X[a + 2]!, g) - 0.4, l = Math.hypot(g[0]!, g[1]!, g[2]!);
    if (d < 0 && l > 0.05) for (let c = 0; c < 3; c++) X[a + c] = X[a + c]! - (g[c]! * Math.max(d, -k)) / l;
  }
}
/** Lays cloth flat round the neck, where too much of it would fold over a T-shirt's edge or a full chest and tear up a collar's lines. Its pattern keeps its shape, and the rim is only evened along itself. */
export function flat(X: Float32Array, edge: Float32Array, m: { e: Uint16Array; r: Float32Array; tri: Uint16Array }, neck: ArrayLike<number>, body: { at(x: number, y: number, z: number, g: Float64Array): number }, r = 24, rounds = 14) {
  const n = X.length / 3, k = new Float32Array(n), g = new Float64Array(3), rim = (i: number) => edge[i]! < 0.05, key = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
  for (let i = 0; i < n; i++) k[i] = 0.6 * smooth(r, r * 0.6, Math.hypot(X[i * 3]! - neck[0]!, X[i * 3 + 1]! - neck[1]!, X[i * 3 + 2]! - neck[2]!));
  // How much each neighbour counts comes from the flat pattern, so cloth that lies well already stays as it is.
  const long = new Map<number, number>(), W = new Map<number, number>();
  for (let l = 0; l < m.r.length; l++) long.set(key(m.e[l * 2]!, m.e[l * 2 + 1]!), m.r[l]!);
  for (let t = 0; t < m.tri.length; t += 3) for (let q = 0; q < 3; q++) {
    const a = m.tri[t + q]!, b = m.tri[t + ((q + 1) % 3)]!, o = m.tri[t + ((q + 2) % 3)]!, x = long.get(key(a, b)), y = long.get(key(b, o)), z = long.get(key(o, a)); if (!x || !y || !z) continue;
    const h = (x + y + z) / 2, area = Math.sqrt(Math.max(h * (h - x) * (h - y) * (h - z), 1e-6)); W.set(key(a, b), (W.get(key(a, b)) ?? 0) + (y * y + z * z - x * x) / (8 * area));
  }
  const near: [a: number, b: number, w: number][] = [], S = new Float32Array(X.length), sum = new Float32Array(n), c = new Uint8Array(n);
  for (let l = 0; l < m.r.length; l++) for (const [a, b] of [[m.e[l * 2]!, m.e[l * 2 + 1]!], [m.e[l * 2 + 1]!, m.e[l * 2]!]] as const) {
    if (!k[a] || (rim(a) && !rim(b))) continue; const w = rim(a) ? 1 / Math.max(m.r[l]!, 0.05) : Math.max(W.get(key(a, b)) ?? 0, 0.02); near.push([a, b, w]); sum[a] = sum[a]! + w; c[a]!++;
  }
  for (let q = 0; q < rounds; q++) {
    S.fill(0); for (const [a, b, w] of near) for (let d = 0; d < 3; d++) S[a * 3 + d] = S[a * 3 + d]! + (X[b * 3 + d]! * w) / sum[a]!;
    for (let i = 0; i < n; i++) {
      if (c[i]! < 2) continue; const a = i * 3;
      for (let d = 0; d < 3; d++) X[a + d] = X[a + d]! + (S[a + d]! - X[a + d]!) * k[i]!;
      const h = body.at(X[a]!, X[a + 1]!, X[a + 2]!, g) - 0.35, t = Math.hypot(g[0]!, g[1]!, g[2]!);
      if (h < 0 && t > 0.05) for (let d = 0; d < 3; d++) X[a + d] = X[a + d]! - (g[d]! * h) / t;
    }
  }
}
