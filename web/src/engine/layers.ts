// Clothes worn over other clothes.
/** Marks cloth worn over a part of the body that a layer on top covers, so a cuff or a fold can't poke out through a sleeve. */
export function buried(X: Float32Array, hide: Uint8Array, body: Float32Array, under: Uint8Array, reach = 7) {
  const C = reach, bins = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / C) + 90) * 65536 + (Math.floor(y / C) + 90) * 256 + Math.floor(z / C) + 90;
  for (let i = 0; i < under.length; i++) { const k = key(body[i * 3]!, body[i * 3 + 1]!, body[i * 3 + 2]!), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); }
  for (let i = 0; i < hide.length; i++) {
    if (hide[i]) continue;
    const x = X[i * 3]!, y = X[i * 3 + 1]!, z = X[i * 3 + 2]!; let best = reach * reach, at = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of bins.get(key(x + a * C, y + b * C, z + c * C)) ?? []) {
      const u = body[j * 3]! - x, v = body[j * 3 + 1]! - y, w = body[j * 3 + 2]! - z, d = u * u + v * v + w * w;
      if (d < best) { best = d; at = j; }
    }
    if (at >= 0 && under[at]) hide[i] = 1;
  }
}
