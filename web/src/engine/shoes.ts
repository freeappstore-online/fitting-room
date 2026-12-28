// Turns one side-on shoe photo into a pair: the outline is filled out to a foot's width.
import Delaunator from 'delaunator';
import { clamp, normals, smooth } from './math';
import { inside, type P2, resample } from './pattern';

export interface ShoeInfo { length: number; toeLeft: boolean; heel?: number; open?: boolean }
export interface Shoe {
  /** cm: x from heel to toe, y up from the floor, z to the wearer's outside. */
  pos: Float32Array; nor: Float32Array; uv: Float32Array; tri: Uint16Array; sole: Float32Array;
  heel: number; fore: number; top: number; length: number;
}
/** Heel height read from the gap under the arch, in cm. */
export function guessHeel(o: P2[], cm: (q: P2) => P2, L: number): number {
  let gap = 0;
  for (let t = 0.22; t < 0.52; t += 0.03) { let lo = 1e9; for (let i = 0; i < o.length; i++) { const a = cm(o[i]!), b = cm(o[(i + 1) % o.length]!); if (a[0] <= t * L !== b[0] <= t * L) lo = Math.min(lo, Math.min(a[1], b[1])); } if (lo < 1e8) gap = Math.max(gap, lo); }
  return gap > 1.4 ? clamp(gap + 1.3, 2.5, 13) : 2.6;
}
/** Turn in radians that sets the sole level: the line under the lowest points of the two halves. */
export function guessTilt(o: P2[]): number {
  let x0 = 1e9, x1 = -1e9; for (const q of o) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }
  const low = (a: number, b: number, sl: number) => { let v = -1e9, p: P2 = [0, 0]; for (const q of o) { const t = (q[0] - x0) / (x1 - x0), d = q[1] - sl * q[0]; if (t >= a && t <= b && d > v) { v = d; p = q; } } return p; };
  let sl = 0;
  for (let k = 0; k < 6; k++) { const a = low(0, 0.42, sl), b = low(0.58, 1, sl); sl = (b[1] - a[1]) / Math.max(b[0] - a[0], 1); }
  return clamp(Math.atan(sl), -0.5, 0.5);
}
export function makeShoe(photo: P2[], w: number, h: number, info: ShoeInfo): Shoe {
  const turn = guessTilt(photo), ct = Math.cos(turn), st = Math.sin(turn);
  const outline = photo.map((q): P2 => [q[0] * ct + q[1] * st, q[1] * ct - q[0] * st]);
  let x0 = 1e9, x1 = -1e9, y1 = -1e9, y0 = 1e9;
  for (const q of outline) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const L = info.length, k = L / (x1 - x0), cm = (q: P2): P2 => [(info.toeLeft ? x1 - q[0] : q[0] - x0) * k, (y1 - q[1]) * k];
  const back = (q: P2): P2 => { const x = info.toeLeft ? x1 - q[0] / k : x0 + q[0] / k, y = y1 - q[1] / k; return [(x * ct - y * st) / w, (y * ct + x * st) / h]; };
  const heel = info.heel ?? guessHeel(outline, cm, L), H = (y1 - y0) * k, gap = 0.7;
  let ring = resample(outline.map(cm), gap, 2);
  const ar = ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  if (ar < 0) ring = ring.reverse(); // counter-clockwise: the sole runs heel to toe
  const n = ring.length;
  // Opening: the top edge from the back of the collar to the tongue.
  const tall = H > 14 + heel;
  let peak = 0;
  ring.forEach((q, i) => { if (q[0] > L * 0.16 && q[0] < L * 0.62 && q[1] > ring[peak]![1] - 0.01) peak = i; });
  let rear = 0, best = -1e9;
  ring.forEach((q, i) => { const s = q[1] - q[0] * (tall ? 0.5 : 0.9); if (q[0] < L * 0.3 && s > best) { best = s; rear = i; } });
  const isOpen = new Uint8Array(n);
  if (peak !== rear) for (let i = peak; ; i = (i + 1) % n) { isOpen[i] = 1; if (i === rear) break; }
  if (isOpen.reduce((a, b) => a + b, 0) > n * 0.45) isOpen.fill(0);
  const isSole = ring.map((_, i) => { const a = ring[(i + n - 2) % n]!, b = ring[(i + 2) % n]!; return !isOpen[i] && b[0] - a[0] > Math.abs(b[1] - a[1]) * 0.9; });
  const walls = ring.filter((_, i) => !isSole[i] && !isOpen[i]);
  const ankle = 3.9 * (L / 28);
  // Half width of the last seen from above.
  const plan = (t: number) => { const W = 0.178 * L; const u = clamp(t, 0, 1); const heelW = 0.66, base = heelW + (1 - heelW) * smooth(0.32, 0.7, u) - 0.05 * smooth(0.2, 0.4, u) * (1 - smooth(0.4, 0.6, u)); const front = u > 0.74 ? Math.sqrt(Math.max(1 - ((u - 0.74) / 0.27) ** 2.3, 0)) : 1, rearR = u < 0.12 ? Math.sqrt(Math.max(1 - ((0.12 - u) / 0.125) ** 2, 0)) : 1; return W * base * Math.min(front, rearR); };
  const half = (q: P2, open: boolean) => {
    let d = 1e9;
    for (let i = 0; i < walls.length; i++) d = Math.min(d, Math.hypot(q[0] - walls[i]![0], q[1] - walls[i]![1]));
    if (open) d = Math.max(d, 1.2);
    const up = smooth(4.5 + heel * 0.6, 9 + heel, q[1]), W = plan(q[0] / L) * (1 - up) + ankle * up;
    const R = Math.min(W, 4.2), t = clamp(d / R, 0, 1);
    return Math.min(W, Math.max(W, 0.2) * Math.sqrt(Math.max(1 - (1 - t) ** 2.4, 0)) + 0.05);
  };
  const pts: P2[] = [...ring], id0 = ring.length;
  for (let j = 0, y = gap / 2; y < H; y += gap * 1.0, j++) for (let x = (j % 2) * gap * 0.55; x < L; x += gap * 1.1) if (inside(ring, x, y) && ring.every((q) => Math.hypot(q[0] - x, q[1] - y) > gap * 0.55)) pts.push([x, y]);
  const d = Delaunator.from(pts).triangles, flat: number[] = [];
  for (let i = 0; i < d.length; i += 3) { const [A, B, C] = [pts[d[i]!]!, pts[d[i + 1]!]!, pts[d[i + 2]!]!]; if (!inside(ring, (A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3)) continue; const a = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(a) < 1e-3) continue; if (a > 0) flat.push(d[i]!, d[i + 1]!, d[i + 2]!); else flat.push(d[i]!, d[i + 2]!, d[i + 1]!); }
  const pos: number[] = [], uv: number[] = [], sole: number[] = [], tri: number[] = [], N = pts.length;
  const hw = pts.map((q, i) => half(q, i < id0 && isOpen[i] === 1));
  for (const s of [1, -1]) pts.forEach((q, i) => { const lean = 0.35 * smooth(0.35, 0.8, q[0] / L) * (1 - smooth(4, 8, q[1])); pos.push(q[0], q[1], s * hw[i]! - lean); uv.push(...back(q)); sole.push(0); });
  for (let i = 0; i < flat.length; i += 3) { tri.push(flat[i]!, flat[i + 1]!, flat[i + 2]!); tri.push(flat[i]! + N, flat[i + 2]! + N, flat[i + 1]! + N); }
  // Close the sole, the seams and (darkly) the inside of the opening.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, kind = isOpen[i] && isOpen[j] ? 2 : isSole[i] || isSole[j] ? 1 : 0, b = pos.length / 3;
    for (const [q, s] of [[i, 0], [j, 0], [j, 1], [i, 1]] as const) { const o = (q + s * N) * 3; pos.push(pos[o]!, pos[o + 1]! - (kind === 2 ? 1.1 : 0), pos[o + 2]!); uv.push(uv[(q + s * N) * 2]!, uv[(q + s * N) * 2 + 1]!); sole.push(kind); }
    tri.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const P = Float32Array.from(pos), T = Uint16Array.from(tri);
  const top = isOpen.some((x) => x) ? Math.min(ring[peak]![1], ring[rear]![1]) : H;
  return { pos: P, nor: normals(P, T), uv: Float32Array.from(uv), tri: T, sole: Float32Array.from(sole), heel, fore: heel > 4 ? 1.2 : 1.8, top, length: L };
}
/** The toe is the lower end of a shoe seen from the side. */
export function guessToeLeft(o: P2[]): boolean {
  let x0 = 1e9, x1 = -1e9; for (const q of o) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }
  const tall = (t: number) => { const x = x0 + (x1 - x0) * t; let a = 1e9, b = -1e9; o.forEach((q, i) => { const p = o[(i + 1) % o.length]!; if (q[0] <= x !== p[0] <= x) { a = Math.min(a, q[1], p[1]); b = Math.max(b, q[1], p[1]); } }); return b - a; };
  return tall(0.1) + tall(0.2) < tall(0.8) + tall(0.9);
}
/** EU size and foot length: one size is two thirds of a centimetre. */
export const footFromEU = (eu: number) => eu / 1.5 - 1.5;
export const euFromFoot = (cm: number) => (cm + 1.5) * 1.5;
