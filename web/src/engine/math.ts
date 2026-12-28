// Small vector and 3x4 matrix helpers. Matrices are row-major [r00 r01 r02 tx, r10 …].
export type V3 = [number, number, number];
export type M34 = Float64Array;

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export const identity = (): M34 => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
export function multiply(a: M34, b: M34): M34 {
  const o = new Float64Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      o[r * 4 + c] = a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0);
    }
  }
  return o;
}
export const apply = (m: M34, p: V3): V3 => [
  m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!,
  m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!,
  m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!,
];
/** Rotation by `angle` about `axis`, keeping `centre` fixed. */
export function rotation(axis: V3, angle: number, centre: V3 = [0, 0, 0]): M34 {
  const [x, y, z] = norm(axis);
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const m = new Float64Array([
    t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0,
  ]);
  const q = apply(m, centre);
  m[3] = centre[0] - q[0]; m[7] = centre[1] - q[1]; m[11] = centre[2] - q[2];
  return m;
}
/** The shortest rotation about `centre` that turns direction a into direction b, scaled by `amount`. */
export function turn(a: V3, b: V3, centre: V3, amount = 1): M34 {
  const u = norm(a), v = norm(b);
  const ax = cross(u, v);
  const l = len(ax);
  if (l < 1e-7) return identity();
  return rotation(ax, Math.atan2(l, dot(u, v)) * amount, centre);
}

/** Solves the symmetric positive system A x = b in place (Cholesky). */
export function solve(A: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j]!;
      for (let k = 0; k < j; k++) s -= A[i * n + k]! * A[j * n + k]!;
      if (i === j) A[i * n + i] = Math.sqrt(Math.max(s, 1e-12));
      else A[i * n + j] = s / A[j * n + j]!;
    }
  }
  for (let i = 0; i < n; i++) {
    let s = b[i]!;
    for (let k = 0; k < i; k++) s -= A[i * n + k]! * b[k]!;
    b[i] = s / A[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let k = i + 1; k < n; k++) s -= A[k * n + i]! * b[k]!;
    b[i] = s / A[i * n + i]!;
  }
  return b;
}
/** Solves a general square system with several right-hand sides (Gaussian elimination, partial pivoting). */
export function solveGeneral(A: Float64Array, B: Float64Array, n: number, m: number): Float64Array {
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]!) > Math.abs(A[p * n + c]!)) p = r;
    if (p !== c) {
      for (let k = c; k < n; k++) { const t = A[c * n + k]!; A[c * n + k] = A[p * n + k]!; A[p * n + k] = t; }
      for (let k = 0; k < m; k++) { const t = B[c * m + k]!; B[c * m + k] = B[p * m + k]!; B[p * m + k] = t; }
    }
    const d = A[c * n + c]! || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c]! / d;
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r * n + k] = A[r * n + k]! - f * A[c * n + k]!;
      for (let k = 0; k < m; k++) B[r * m + k] = B[r * m + k]! - f * B[c * m + k]!;
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    const d = A[c * n + c]! || 1e-12;
    for (let k = 0; k < m; k++) {
      let s = B[c * m + k]!;
      for (let j = c + 1; j < n; j++) s -= A[c * n + j]! * B[j * m + k]!;
      B[c * m + k] = s / d;
    }
  }
  return B;
}

export function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (q: [number, number][]) => {
    const h: [number, number][] = [];
    for (const c of q) {
      while (h.length > 1) {
        const a = h[h.length - 2]!, b = h[h.length - 1]!;
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(c);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}
export function perimeter(p: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    s += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return s;
}
/** Area-weighted vertex normals. */
export function normals(pos: Float32Array, tri: ArrayLike<number>, out = new Float32Array(pos.length)): Float32Array {
  out.fill(0);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t]! * 3, b = tri[t + 1]! * 3, c = tri[t + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { out[i] = out[i]! + nx; out[i + 1] = out[i + 1]! + ny; out[i + 2] = out[i + 2]! + nz; }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!) || 1;
    out[i] = out[i]! / l; out[i + 1] = out[i + 1]! / l; out[i + 2] = out[i + 2]! / l;
  }
  return out;
}
