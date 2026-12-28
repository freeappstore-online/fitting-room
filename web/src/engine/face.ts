// Puts a face photo on the 3D head: the head is reshaped so its features sit where the
// photo's 478 face points are, and each point of the skin remembers where it is in the photo.
import { clamp, lerp, smooth, solveGeneral, type V3 } from './math';
import type { BodyData } from './body';

export type Landmark = { x: number; y: number; z: number };
export type FaceMap = [number, number, number, number, number, number][];
export interface FaceFit {
  /** Moves for every body vertex, in the rest pose (cm). */
  move: Float32Array;
  /** Photo position (0..1, y down) for every body vertex. */
  uv: Float32Array;
  /** How much of the photo shows at each vertex, 0..1. */
  show: Float32Array;
  eyes: [V3, V3];
  /** Head turn seen in the photo, degrees: left/right, up/down, tilt. */
  turn: V3;
  mouthOpen: number;
}
const INNER_LIPS = new Set([78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]);
const IRIS = [[469, 470, 471, 472, 468], [474, 475, 476, 477, 473]] as const;
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

/** Rotation, scale and shift that best carry points a onto b (Horn's quaternion method). */
export function align(a: V3[], b: V3[], w: number[]) {
  const W = w.reduce((s, x) => s + x, 0);
  const ca: V3 = [0, 0, 0], cb: V3 = [0, 0, 0];
  a.forEach((p, i) => { for (let k = 0; k < 3; k++) { ca[k] = ca[k]! + p[k]! * w[i]! / W; cb[k] = cb[k]! + b[i]![k]! * w[i]! / W; } });
  const S = new Float64Array(9);
  let va = 0;
  a.forEach((p, i) => {
    for (let r = 0; r < 3; r++) { va += w[i]! * (p[r]! - ca[r]!) ** 2; for (let c = 0; c < 3; c++) S[r * 3 + c] = S[r * 3 + c]! + w[i]! * (p[r]! - ca[r]!) * (b[i]![c]! - cb[c]!); }
  });
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S as unknown as number[] as [number, number, number, number, number, number, number, number, number];
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const shift = N.reduce((s, r) => Math.max(s, r.reduce((t, x) => t + Math.abs(x), 0)), 0);
  let q = [1, 0.01, 0.01, 0.01];
  for (let it = 0; it < 400; it++) {
    const n = N.map((r, i) => r.reduce((s, x, j) => s + x * q[j]!, 0) + shift * q[i]!);
    const l = Math.hypot(...n);
    q = n.map((x) => x / l);
  }
  const [e, x, y, z] = q as [number, number, number, number];
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y - e * z), 2 * (x * z + e * y), 2 * (x * y + e * z), 1 - 2 * (x * x + z * z), 2 * (y * z - e * x), 2 * (x * z - e * y), 2 * (y * z + e * x), 1 - 2 * (x * x + y * y)];
  let num = 0;
  a.forEach((p, i) => { for (let r = 0; r < 3; r++) num += w[i]! * (b[i]![r]! - cb[r]!) * (R[r * 3]! * (p[0] - ca[0]) + R[r * 3 + 1]! * (p[1] - ca[1]) + R[r * 3 + 2]! * (p[2] - ca[2])); });
  return { R, s: num / va, ca, cb };
}
type Fit = ReturnType<typeof align>;
const go = (f: Fit, p: V3): V3 => {
  const x = (p[0] - f.ca[0]) * f.s, y = (p[1] - f.ca[1]) * f.s, z = (p[2] - f.ca[2]) * f.s, R = f.R;
  return [R[0]! * x + R[1]! * y + R[2]! * z + f.cb[0], R[3]! * x + R[4]! * y + R[5]! * z + f.cb[1], R[6]! * x + R[7]! * y + R[8]! * z + f.cb[2]];
};
const back = (f: Fit, p: V3): V3 => {
  const x = p[0] - f.cb[0], y = p[1] - f.cb[1], z = p[2] - f.cb[2], R = f.R;
  return [(R[0]! * x + R[3]! * y + R[6]! * z) / f.s + f.ca[0], (R[1]! * x + R[4]! * y + R[7]! * z) / f.s + f.ca[1], (R[2]! * x + R[5]! * y + R[8]! * z) / f.s + f.ca[2]];
};

/** Head angles in the photo, in degrees, before any fitting. Used to coach the camera shot. */
export function headTurn(lm: Landmark[], w: number, h: number): V3 {
  const p = (i: number): V3 => [lm[i]!.x * w, -lm[i]!.y * h, -lm[i]!.z * w];
  const l = p(263), r = p(33), top = p(10), chin = p(152);
  const D = 180 / Math.PI;
  return [Math.atan2(l[2] - r[2], l[0] - r[0]) * D, Math.atan2(top[2] - chin[2], top[1] - chin[1]) * D, Math.atan2(l[1] - r[1], l[0] - r[0]) * D];
}
/** Gap between the lips as a share of the mouth's width. */
export const mouthGap = (lm: Landmark[], w: number, h: number) =>
  Math.hypot((lm[13]!.x - lm[14]!.x) * w, (lm[13]!.y - lm[14]!.y) * h) / Math.hypot((lm[78]!.x - lm[308]!.x) * w, (lm[78]!.y - lm[308]!.y) * h);

export function fitFace(D: BodyData, map: FaceMap, P: Float32Array, eyes: [V3, V3], lm: Landmark[], w: number, h: number): FaceFit {
  const on = (i: number): V3 => {
    const e = map[i]!;
    return [0, 1, 2].map((c) => P[e[0] * 3 + c]! * e[3] + P[e[1] * 3 + c]! * e[4] + P[e[2] * 3 + c]! * e[5]) as V3;
  };
  const photo: V3[] = lm.map((q) => [q.x * w, -q.y * h, -q.z * w]);
  const model: V3[] = [];
  for (let i = 0; i < 468; i++) model.push(on(i));
  const oval = new Set(OVAL);
  const weight = model.map((_, i) => (INNER_LIPS.has(i) ? 0 : oval.has(i) ? 0.5 : 1));
  const f = align(photo.slice(0, 468), model, weight);
  // Real size from the coloured part of the eye, which is close to 11.7 mm across in everyone.
  if (lm.length >= 478) {
    const px = IRIS.map((r) => (Math.hypot(photo[r[0]]![0] - photo[r[2]]![0], photo[r[0]]![1] - photo[r[2]]![1]) + Math.hypot(photo[r[1]]![0] - photo[r[3]]![0], photo[r[1]]![1] - photo[r[3]]![1])) / 2);
    const s = 1.17 / ((px[0]! + px[1]!) / 2);
    f.s = clamp(lerp(f.s, s, 0.5), f.s * 0.94, f.s * 1.06);
  }
  const gap = mouthGap(lm, w, h);
  // Targets: across the photo exactly where the feature is; in depth, a mix of the
  // detector's estimate and the average head, because depth from one photo is a guess.
  const pts: V3[] = [], goal: V3[] = [];
  for (let i = 0; i < 468; i++) {
    if (gap > 0.06 && INNER_LIPS.has(i)) continue;
    const cam = back(f, model[i]!), q = photo[i]!;
    pts.push(model[i]!); goal.push(go(f, [q[0], q[1], lerp(cam[2], q[2], 0.55)]));
  }
  const nFace = pts.length;
  // The rest of the head follows the face's overall width and height and fades out down the neck.
  const L = goal[nFace - 1]!; void L;
  const wide = (a: V3[], i: number, j: number) => Math.hypot(a[i]![0] - a[j]![0], a[i]![2] - a[j]![2]);
  const all: V3[] = [];
  for (let i = 0; i < 468; i++) { const q = photo[i]!; all.push(go(f, [q[0], q[1], lerp(back(f, model[i]!)[2], q[2], 0.55)])); }
  const sx = clamp(wide(all, 234, 454) / wide(model, 234, 454), 0.88, 1.14), sy = clamp((all[10]![1] - all[152]![1]) / (model[10]![1] - model[152]![1]), 0.88, 1.14);
  const c = eyes[0], mid: V3 = [0, (eyes[0][1] + eyes[1][1]) / 2, c[2] - 8];
  const brow: V3 = [(all[33]![0] + all[263]![0] - model[33]![0] - model[263]![0]) / 2, (all[33]![1] + all[263]![1] - model[33]![1] - model[263]![1]) / 2, 0];
  const lo = model[152]![1];
  const head: number[] = [];
  for (let i = 0; i < D.nBody; i++) if (P[i * 3 + 1]! > lo - 9 && Math.abs(P[i * 3]!) < 13) head.push(i);
  for (let k = 0; k < head.length; k += 9) {
    const i = head[k]!, x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    const behind = z < mid[2] + 1 || y > model[10]![1] + 3.5;
    if (!behind && y > lo - 2.5) continue;
    const fade = smooth(lo - 7, lo + 3, y);
    pts.push([x, y, z]);
    goal.push([x + ((x - mid[0]) * (sx - 1) + brow[0]) * fade, y + ((y - mid[1]) * (sy - 1) * (y > mid[1] ? 0.8 : 1) + brow[1]) * fade, z + (z - mid[2]) * ((sx + sy) / 2 - 1) * fade]);
  }
  // Smooth interpolation of the moves: kernel r with an affine part.
  const n = pts.length, N = n + 4, A = new Float64Array(N * N), b = new Float64Array(N * 3);
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    for (let j = 0; j < i; j++) { const q = pts[j]!, r = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); A[i * N + j] = r; A[j * N + i] = r; }
    A[i * N + i] = i < nFace ? -0.35 : -2.5;
    const row = [1, p[0], p[1] - mid[1], p[2]];
    for (let k = 0; k < 4; k++) { A[i * N + n + k] = row[k]!; A[(n + k) * N + i] = row[k]!; }
    for (let k = 0; k < 3; k++) b[i * 3 + k] = goal[i]![k]! - p[k]!;
  }
  solveGeneral(A, b, N, 3);
  const at = (x: number, y: number, z: number): V3 => {
    const o: V3 = [0, 0, 0];
    for (let j = 0; j < n; j++) { const q = pts[j]!, r = Math.hypot(x - q[0], y - q[1], z - q[2]); o[0] += r * b[j * 3]!; o[1] += r * b[j * 3 + 1]!; o[2] += r * b[j * 3 + 2]!; }
    for (let k = 0; k < 3; k++) o[k] = o[k]! + b[n * 3 + k]! + b[(n + 1) * 3 + k]! * x + b[(n + 2) * 3 + k]! * (y - mid[1]) + b[(n + 3) * 3 + k]! * z;
    return o;
  };
  const move = new Float32Array(D.nBody * 3), uv = new Float32Array(D.nBody * 2), show = new Float32Array(D.nBody);
  const N0 = new Float32Array(D.nBody * 3);
  for (const i of head) {
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, m = at(x, y, z), k = smooth(lo - 9, lo - 3, y);
    for (let q = 0; q < 3; q++) move[i * 3 + q] = m[q]! * k;
    N0[i * 3] = x + m[0] * k; N0[i * 3 + 1] = y + m[1] * k; N0[i * 3 + 2] = z + m[2] * k;
  }
  // Normals of the reshaped head, to know which skin faced the camera.
  const nm = new Float32Array(D.nBody * 3), inHead = new Uint8Array(D.nBody);
  for (const i of head) inHead[i] = 1;
  for (let t = 0; t < D.tri.length; t += 3) {
    const a = D.src[D.tri[t]!]!, bb = D.src[D.tri[t + 1]!]!, cc = D.src[D.tri[t + 2]!]!;
    if (!inHead[a] || !inHead[bb] || !inHead[cc]) continue;
    const u = [0, 1, 2].map((q) => N0[bb * 3 + q]! - N0[a * 3 + q]!), v = [0, 1, 2].map((q) => N0[cc * 3 + q]! - N0[a * 3 + q]!);
    const nn = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const i of [a, bb, cc]) for (let q = 0; q < 3; q++) nm[i * 3 + q] = nm[i * 3 + q]! + nn[q]!;
  }
  // Every point gets a place on the photo, so a triangle at the edge of the head can't sweep across the face.
  for (let i = 0; i < D.nBody; i++) if (!inHead[i]) { const q = back(f, [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!]); uv[i * 2] = q[0] / w; uv[i * 2 + 1] = -q[1] / h; }
  const view: V3 = [f.R[2]!, f.R[5]!, f.R[8]!];
  for (const i of head) {
    const q = back(f, [N0[i * 3]!, N0[i * 3 + 1]!, N0[i * 3 + 2]!]);
    uv[i * 2] = q[0] / w; uv[i * 2 + 1] = -q[1] / h;
    const l = Math.hypot(nm[i * 3]!, nm[i * 3 + 1]!, nm[i * 3 + 2]!) || 1;
    show[i] = smooth(0.12, 0.5, (nm[i * 3]! * view[0] + nm[i * 3 + 1]! * view[1] + nm[i * 3 + 2]! * view[2]) / l) * smooth(mid[2] - 1, mid[2] + 4, P[i * 3 + 2]!) * smooth(lo - 7, lo - 3, P[i * 3 + 1]!);
  }
  const eye = (k: 0 | 1): V3 => {
    const e = eyes[k], q = photo[k === 0 ? 473 : 468] ?? photo[k === 0 ? 386 : 159]!;
    // Lids: average move of the eye corners.
    const c2 = k === 0 ? [263, 362, 386, 374] : [33, 133, 159, 145];
    const d = c2.reduce((s, i) => [s[0] + (all[i]![0] - model[i]![0]) / 4, s[1] + (all[i]![1] - model[i]![1]) / 4, s[2] + (all[i]![2] - model[i]![2]) / 4] as V3, [0, 0, 0] as V3);
    void q;
    return [e[0] + d[0], e[1] + d[1], e[2] + d[2]];
  };
  return { move, uv, show, eyes: [eye(0), eye(1)], turn: headTurn(lm, w, h), mouthOpen: gap };
}
