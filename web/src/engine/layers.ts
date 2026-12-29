// Clothes worn over other clothes.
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
/** Hides cloth worn on a marked part of the body, so a cuff or a fold of it can't poke out through the layer on top. */
export function buried(X: Float32Array, hide: Uint8Array, body: Float32Array, marks: Uint8Array, reach = 11) {
  const at = finder(body, marks.length, reach);
  for (let i = 0; i < hide.length; i++) {
    if (hide[i]) continue;
    let best = 1e9, on = -1;
    at(X[i * 3]!, X[i * 3 + 1]!, X[i * 3 + 2]!, (j, u, v, w) => { const d = u * u + v * v + w * w; if (d < best) { best = d; on = j; } });
    if (on >= 0 && marks[on]) hide[i] = 1;
  }
}
