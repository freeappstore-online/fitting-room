// Puts a sewn pattern on a body and lets it settle: position-based cloth on the body's distance grid.
import { type BodyData, type Pose, rig, skin, type Tape } from './body';
import { clamp, lerp, type M34, multiply, normals, smooth, type V3 } from './math';
import type { P2, Pattern } from './pattern';
import { Field } from './sdf';
import { type Sleeves, wrap } from './wrap';

export interface Dummy { D: BodyData; tape: Tape; rest: Float32Array; src: Uint16Array }
export interface Posed { Q: Float32Array; N: Float32Array; M: M34[]; field: Field; lift: number }
/** Extra solid layers (shoes, clothes already on), as points with normals. */
export interface Layer { pos: Float32Array; nor: Float32Array; inflate: number }

export function dummy(D: BodyData, tape: Tape, rest: Float32Array): Dummy { return { D, tape, rest, src: Uint16Array.from(D.tri, (i) => D.src[i]!) }; }

export function posed(b: Dummy, pose: Pose, layers: Layer[] = [], lift = 0, deep = true, cell = 1): Posed {
  const { D, tape, rest } = b, M = rig(D, tape, rest, pose), Q = skin(D, rest, M);
  let lo = 1e9;
  for (let i = 1; i < D.nBody * 3; i += 3) lo = Math.min(lo, Q[i]!);
  const up = lift - lo;
  for (let i = 1; i < Q.length; i += 3) Q[i] = Q[i]! + up;
  for (const m of M) m[7] = m[7]! + up;
  const N = normals(Q.subarray(0, D.nBody * 3) as Float32Array, b.src);
  const min: V3 = [1e9, 1e9, 1e9], max: V3 = [-1e9, -1e9, -1e9];
  const grow = (p: Float32Array, n: number) => { for (let i = 0; i < n * 3; i++) { const c = i % 3; min[c] = Math.min(min[c]!, p[i]!); max[c] = Math.max(max[c]!, p[i]!); } };
  grow(Q, D.nBody);
  for (const l of layers) grow(l.pos, l.pos.length / 3);
  const field = new Field([min[0] - 5, min[1] - 4, min[2] - 5], [max[0] + 5, max[1] + 4, max[2] + 5], cell);
  // Large triangles need points inside them too, or the grid would leak.
  const xs: number[] = [], ns: number[] = [];
  for (let t = 0; t < b.src.length; t += 3) {
    const i = b.src[t]! * 3, j = b.src[t + 1]! * 3, k = b.src[t + 2]! * 3;
    const e = Math.max(Math.hypot(Q[i]! - Q[j]!, Q[i + 1]! - Q[j + 1]!, Q[i + 2]! - Q[j + 2]!), Math.hypot(Q[k]! - Q[j]!, Q[k + 1]! - Q[j + 1]!, Q[k + 2]! - Q[j + 2]!));
    if (e < 1.8) continue;
    const m = Math.min(4, Math.ceil(e / 1.3));
    for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
      const a = u / m, c = v / m, w = 1 - a - c;
      for (let q = 0; q < 3; q++) { xs.push(Q[i + q]! * a + Q[j + q]! * c + Q[k + q]! * w); ns.push(N[i + q]! * a + N[j + q]! * c + N[k + q]! * w); }
    }
  }
  field.addSurface(Q, N, 0, D.nBody);
  if (xs.length) field.addSurface(xs, ns, 0, xs.length / 3);
  for (const l of layers) field.addSurface(l.pos, l.nor, 0, l.pos.length / 3, 2, 1.6, l.inflate);
  field.close(deep);
  return { Q, N, M, field, lift: up };
}

interface Mesh { n: number; e: Uint16Array; r: Float32Array; b: Uint16Array; br: Float32Array; t: Uint16Array; tr: Float32Array; tri: Uint16Array; rim: Uint16Array }
function mesh(p: Pattern): Mesh {
  const n = p.side.length, f = p.flat, tri = Uint16Array.from(p.tri, (i) => p.draw[i]!);
  const d = (a: number, b: number) => Math.hypot(f[a * 3]! - f[b * 3]!, f[a * 3 + 1]! - f[b * 3 + 1]!);
  const seen = new Map<number, number>(), e: number[] = [], b: number[] = [];
  for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) {
    const i = tri[t + c]!, j = tri[t + ((c + 1) % 3)]!, k = tri[t + ((c + 2) % 3)]!, key = i < j ? i * 65536 + j : j * 65536 + i, o = seen.get(key);
    if (o === undefined) { seen.set(key, k); e.push(i, j); } else if (p.side[o]! * p.side[k]! >= 0 && (p.side[i] !== 0 || p.side[j] !== 0) && o !== k) b.push(o, k);
  }
  // Links with cloth on one side only are the open edges: hems, cuffs and the neckline.
  const times = new Map<number, number>(), rim: number[] = [];
  for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const i = tri[t + c]!, j = tri[t + ((c + 1) % 3)]!, k = i < j ? i * 65536 + j : j * 65536 + i; times.set(k, (times.get(k) ?? 0) + 1); }
  for (const [k, v] of times) if (v === 1) rim.push(Math.floor(k / 65536), k % 65536);
  // Long ties stop cloth from stretching like rubber over many small links.
  // They must not jump the gap between a sleeve and the body, or between the legs.
  const walls = (['under', 'out', 'in'] as const).flatMap((k) => [p.lines[k + 'L'], p.lines[k + 'R']]).filter((l): l is P2[] => !!l);
  const crosses = (i: number, j: number) => {
    const ax = f[i * 3]!, ay = f[i * 3 + 1]!, bx = f[j * 3]!, by = f[j * 3 + 1]!;
    for (const l of walls) for (let q = 1; q < l.length; q++) {
      const [cx, cy] = l[q - 1]!, [ex, ey] = l[q]!;
      if (Math.max(cx, ex) < Math.min(ax, bx) || Math.min(cx, ex) > Math.max(ax, bx) || Math.max(cy, ey) < Math.min(ay, by) || Math.min(cy, ey) > Math.max(ay, by)) continue;
      const s1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), s2 = (bx - ax) * (ey - ay) - (by - ay) * (ex - ax), s3 = (ex - cx) * (ay - cy) - (ey - cy) * (ax - cx), s4 = (ex - cx) * (by - cy) - (ey - cy) * (bx - cx);
      if (s1 * s2 < 0 && s3 * s4 < 0) return true;
    }
    return false;
  };
  const t: number[] = [], bin = new Map<string, number[]>(), S = 3;
  const key = (s: number, x: number, y: number) => `${s}:${Math.round(x / S)}:${Math.round(y / S)}`;
  for (let i = 0; i < n; i++) for (const s of p.side[i] === 0 ? [1, -1] : [p.side[i]!]) { const k = key(s, f[i * 3]!, f[i * 3 + 1]!); const l = bin.get(k); if (l) l.push(i); else bin.set(k, [i]); }
  for (let i = 0; i < n; i++) {
    const s = p.side[i] || 1;
    for (const L of [6, 15]) for (const [dx, dy] of [[0, -1], [1, 0], [0.7, -0.7], [-0.7, -0.7]] as const) {
      const x = f[i * 3]! + dx * L, y = f[i * 3 + 1]! + dy * L, j = bin.get(key(s, x, y))?.[0], h = bin.get(key(s, f[i * 3]! + dx * L * 0.5, f[i * 3 + 1]! + dy * L * 0.5));
      if (j !== undefined && h && j !== i && !crosses(i, j)) t.push(i, j);
    }
  }
  const len = (a: number[]) => Float32Array.from({ length: a.length / 2 }, (_, i) => d(a[i * 2]!, a[i * 2 + 1]!));
  return { n, e: Uint16Array.from(e), r: len(e), b: Uint16Array.from(b), br: len(b), t: Uint16Array.from(t), tr: len(t), tri, rim: Uint16Array.from(rim) };
}

/** Evens out open edges, which have cloth on one side only and so end up ragged, and keeps them off the body. */
function evenRims(m: Mesh, X: Float32Array, F: Field, thick: number, rounds = 14) {
  const S = new Float32Array(m.n * 3), c = new Uint8Array(m.n), g = new Float64Array(3), on = [...new Set(m.rim)];
  const move = (k: number) => {
    for (const i of on) { c[i] = 0; S[i * 3] = S[i * 3 + 1] = S[i * 3 + 2] = 0; }
    for (let l = 0; l < m.rim.length; l += 2) { const i = m.rim[l]!, j = m.rim[l + 1]!; c[i]!++; c[j]!++; for (let q = 0; q < 3; q++) { S[i * 3 + q] = S[i * 3 + q]! + X[j * 3 + q]!; S[j * 3 + q] = S[j * 3 + q]! + X[i * 3 + q]!; } }
    for (const i of on) if (c[i] === 2) for (let q = 0; q < 3; q++) { const a = i * 3 + q; X[a] = X[a]! + k * (S[a]! / 2 - X[a]!); }
  };
  // A step in and a slightly larger step out smooths without shrinking the opening.
  for (let r = 0; r < rounds; r++) { move(0.6); move(-0.62); }
  for (const i of on) { const a = i * 3, d = F.at(X[a]!, X[a + 1]!, X[a + 2]!, g) - thick, l = Math.hypot(g[0]!, g[1]!, g[2]!); if (d < 0 && d > -1.5 && l > 0.05) for (let q = 0; q < 3; q++) X[a + q] = X[a + q]! - (g[q]! * d) / l; }
}

export interface Hold { y: Float32Array; k: Float32Array }
interface Run { steps: number; iters: number; gravity: number; friction: number; bend: number; thick: number; hold?: Hold; floor?: number; wide?: { e: Float32Array; t: Float32Array; b: Float32Array; at: (s: number) => number } }
/** Runs the cloth. X holds points in cm and is changed in place. */
function run(m: Mesh, X: Float32Array, F: Field, o: Run) {
  const n = m.n, V = new Float32Array(X), g = new Float64Array(3);
  const link = (E: Uint16Array, R: Float32Array, k: number, only: 0 | 1, flip: boolean) => {
    for (let q = 0, c = R.length; q < c; q++) {
      const l = flip ? c - 1 - q : q, a = E[l * 2]! * 3, b = E[l * 2 + 1]! * 3;
      const x = X[b]! - X[a]!, y = X[b + 1]! - X[a + 1]!, z = X[b + 2]! - X[a + 2]!, d = Math.sqrt(x * x + y * y + z * z) || 1e-6;
      if (only && d < R[l]!) continue;
      const s = (0.5 * k * (d - R[l]!)) / d;
      X[a] = X[a]! + x * s; X[a + 1] = X[a + 1]! + y * s; X[a + 2] = X[a + 2]! + z * s; X[b] = X[b]! - x * s; X[b + 1] = X[b + 1]! - y * s; X[b + 2] = X[b + 2]! - z * s;
    }
  };
  const base = [m.r, m.tr, m.br], live = o.wide ? base.map((r) => new Float32Array(r)) : base;
  for (let s = 0; s < o.steps; s++) {
    if (o.wide) { const k = o.wide.at(s); [o.wide.e, o.wide.t, o.wide.b].forEach((w, q) => { for (let i = 0; i < w.length; i++) live[q]![i] = base[q]![i]! + (w[i]! - base[q]![i]!) * k; }); }
    for (let i = 0; i < n * 3; i++) {
      const x = X[i]!, v = clamp((x - V[i]!) * 0.86, -1.2, 1.2);
      V[i] = x; X[i] = x + v - (i % 3 === 1 ? o.gravity : 0);
    }
    const collide = (last: boolean) => {
      for (let i = 0; i < n; i++) {
        const a = i * 3, d = F.at(X[a]!, X[a + 1]!, X[a + 2]!, g) - o.thick;
        if (d < 0) {
          const l = Math.hypot(g[0]!, g[1]!, g[2]!);
          if (l < 0.05) continue;
          const k = -Math.max(d, -3) / l;
          X[a] = X[a]! + g[0]! * k; X[a + 1] = X[a + 1]! + g[1]! * k; X[a + 2] = X[a + 2]! + g[2]! * k;
          if (last) {
            const nx = g[0]! / l, ny = g[1]! / l, nz = g[2]! / l, u = X[a]! - V[a]!, v = X[a + 1]! - V[a + 1]!, w = X[a + 2]! - V[a + 2]!, q = u * nx + v * ny + w * nz, f = o.friction;
            X[a] = X[a]! - (u - q * nx) * f; X[a + 1] = X[a + 1]! - (v - q * ny) * f; X[a + 2] = X[a + 2]! - (w - q * nz) * f;
          }
        }
        if (o.floor !== undefined && X[a + 1]! < o.floor) X[a + 1] = o.floor;
      }
    };
    for (let k = 0; k < o.iters; k++) {
      link(m.t, live[1]!, 0.7, 1, !!(k & 1));
      link(m.b, live[2]!, o.bend, 0, !!(k & 1));
      link(m.e, live[0]!, 1, 0, !!(k & 1));
      if (o.hold) for (let i = 0; i < n; i++) { const h = o.hold.k[i]!; if (h) X[i * 3 + 1] = X[i * 3 + 1]! + (o.hold.y[i]! - X[i * 3 + 1]!) * h; }
      if (k % 3 === 2 || k === o.iters - 1) collide(k === o.iters - 1);
    }
  }
}

const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Pose in which the laid-flat garment goes on most easily. */
export function dressPose(p: Pattern): Pose {
  const c = p.cm;
  if (p.kind === 'top' || p.kind === 'dress') {
    const ang = (S: 'L' | 'R') => {
      const cu = mid(c['cuffTop' + S]!, c['cuffBot' + S]!), nk = c['neck' + S]!, pit = c['pit' + S]!;
      const sh: P2 = [pit[0] * 0.92 + nk[0] * 0.08, (nk[1] * 0.75 + pit[1] * 0.25)];
      // Short sleeves hardly show an angle, so use the shoulder line as well.
      return (Math.atan2(Math.abs(cu[0] - sh[0]) + 0.01, Math.max(sh[1] - cu[1], 0.01)) * 180) / Math.PI;
    };
    return { arm: clamp((ang('L') + ang('R')) / 2, 24, 62), fwd: 0, elbow: 0, twist: 20, leg: 6, curl: 10 };
  }
  if (p.kind === 'trousers') {
    const L = mid(c.hemOutL!, c.hemInL!), R = mid(c.hemOutR!, c.hemInR!), w = Math.abs(R[0] - L[0]) / 2, h = c.crotch![1] - (L[1] + R[1]) / 2 + 12;
    return { arm: 50, elbow: 5, twist: 20, leg: clamp((Math.atan2(w - 9, h) * 180) / Math.PI, 2, 16), curl: 10 };
  }
  return { arm: 50, elbow: 5, twist: 20, leg: 4, curl: 10 };
}
export interface Fitting { part: string; garment: number; body: number }
export interface Worn { X: Float32Array; N: Float32Array; tri: Uint16Array; report: Fitting[]; m: Mesh; real: Float32Array; w: { i: Uint8Array; k: Float32Array }; from: M34[]; hold?: { y: Float32Array; k: Float32Array; base: number }; sleeves: Sleeves }

/** Girth of the body at height y (cm) in a posed state, torso or both legs. */
function girthAt(b: Dummy, Q: Float32Array, y: number) { return b.tape.ring(Q, y).girth; }

/** Dresses the body: from flat panels to cloth resting on it, in the dressing pose. */
export function putOn(b: Dummy, p: Pattern, layers: (pose: Pose) => Layer[] = () => []): Worn {
  const { D, tape } = b, pose = dressPose(p), S = posed(b, pose, layers(pose)), F = S.field, m = mesh(p), n = m.n, c = p.cm;
  const Q = S.Q, X = new Float32Array(n * 3), report: Fitting[] = [];
  const read = tape.read(b.rest), up = S.lift + 0; // rest floor is 0, posed floor is at `up` less the drop from the pose
  void up;
  const hipRest = tape.bone(b.rest, 'upperleg01.L')[1], hipPosed = tape.bone(Q, 'upperleg01.L')[1], dy = hipPosed - hipRest;
  const crotch = read.crotchY + dy, waistY = read.waistY + dy, hipsY = read.hipsY + dy, chestY = read.chestY + dy;
  // Flat width of the garment at a height. Sleeves that hang down beside it are left out.
  const near = c.pitL && c.pitR && c.hemL && c.hemR ? Math.max(Math.abs(c.pitL[0]), Math.abs(c.pitR[0]), Math.abs(c.hemL[0]), Math.abs(c.hemR[0])) * 1.12 : 1e9;
  const width = (y: number) => {
    let a = 1e9, z = -1e9;
    for (let i = 0; i < n; i++) if (p.side[i] === 0 && Math.abs(p.flat[i * 3]!) < near && Math.abs(p.flat[i * 3 + 1]! - y) < 1.4) { a = Math.min(a, p.flat[i * 3]!); z = Math.max(z, p.flat[i * 3]!); }
    return z > a ? z - a : 0;
  };
  let shift = 0, hold: Worn['hold'];
  if (p.kind === 'trousers' || p.kind === 'skirt') {
    const top = (c.waistL![1] + c.waistR![1]) / 2, W = Math.abs(c.waistR![0] - c.waistL![0]) * 2;
    let y: number;
    if (p.kind === 'trousers') y = clamp(crotch - 1 + (top - c.crotch![1]), hipsY + 4, waistY + 1);
    else { y = waistY; while (y > hipsY + 6 && girthAt(b, Q, y) < W) y -= 0.5; }
    shift = y - top;
    const g = girthAt(b, Q, y);
    report.push({ part: 'Waistband', garment: W, body: g });
    const hy = p.kind === 'trousers' ? Math.min(hipsY, y - 6) : hipsY;
    report.push({ part: 'Hips', garment: 2 * width(hy - shift), body: read.hips });
    // The waistband stays where it is worn, and a loose one is drawn in as if by a belt.
    hold = { y: new Float32Array(n), k: new Float32Array(n), base: 0 };
    for (let i = 0; i < n; i++) { const d = top - p.flat[i * 3 + 1]!; hold.y[i] = p.flat[i * 3 + 1]! + shift; hold.k[i] = 0.35 * smooth(5, 1, d); }
    const over = W > g * 1.03 ? (g * 1.03) / W : 1;
    for (const [E, R] of [[m.e, m.r], [m.t, m.tr], [m.b, m.br]] as const) for (let l = 0; l < R.length; l++) {
      const i = E[l * 2]!, j = E[l * 2 + 1]!, yy = (p.flat[i * 3 + 1]! + p.flat[j * 3 + 1]!) / 2, dx = Math.abs(p.flat[i * 3]! - p.flat[j * 3]!) / (R[l]! || 1);
      R[l] = R[l]! * (1 + (over - 1) * dx * dx * smooth(9, 1, top - yy));
      if (p.kind === 'trousers') { const q = Math.hypot((p.flat[i * 3]! + p.flat[j * 3]!) / 2 - c.crotch![0], yy - c.crotch![1]); R[l] = R[l]! * (1 + 0.2 * smooth(13, 2, q)); }
    }
  } else {
    // Hang the neck points on the shoulders: find how high the body is that far out.
    const nk = Math.max((Math.abs(c.neckL![0]) + Math.abs(c.neckR![0])) / 2, 6.5);
    const sh = tape.bone(Q, 'upperarm01.L'), head = tape.bone(Q, 'head');
    let hi = -1e9;
    for (let i = 0; i < D.nBody; i++) { const x = Math.abs(Q[i * 3]!), y = Q[i * 3 + 1]!; if (x > nk - 0.8 && x < nk + 0.8 && y < head[1] - 1.5 && y > sh[1] - 12) hi = Math.max(hi, y); }
    if (hi < 0) hi = sh[1] + 6;
    shift = hi + 0.4 - (c.neckL![1] + c.neckR![1]) / 2;
    const cw = Math.abs(c.pitR![0] - c.pitL![0]); // the width its owner measures, armpit to armpit
    report.push({ part: 'Chest', garment: 2 * cw, body: read.chest });
    const hem = (c.hemL![1] + c.hemR![1]) / 2 + shift, isDress = p.kind === 'dress' || p.kind === 'strapdress';
    if (hem < waistY - 1) report.push({ part: 'Waist', garment: 2 * width(waistY - shift), body: read.waist });
    if (hem < hipsY + 1 || isDress) report.push({ part: 'Hips', garment: 2 * width(Math.max(hipsY - shift, (c.hemL![1] + c.hemR![1]) / 2 + 2)), body: read.hips });
    if (p.kind === 'top' || p.kind === 'dress') {
      const cuff = mid(c.cuffTopL!, c.cuffBotL!), slv = Math.hypot(cuff[0] - c.neckL![0], cuff[1] - c.neckL![1]);
      report.push({ part: 'Sleeve', garment: slv, body: Math.max(sh[0] - nk, 4) * 1.06 + read.arm });
    }
    void chestY;
  }
  // Heights on the garment turned into heights on the body; a short rise is stretched to reach the crotch.
  let to = (y: number) => y + shift;
  if (p.kind === 'trousers') { const t = (c.waistL![1] + c.waistR![1]) / 2, y0 = c.crotch![1], y1 = Math.min(y0 + shift, crotch - 0.8); to = (y) => (y > y0 ? lerp(y1, t + shift, (y - y0) / Math.max(t - y0, 1)) : y - y0 + y1); }
  const W = wrap(b, p, Q, F, to), real = Float32Array.from(m.r);
  X.set(W.X); 
  // Clothes that are too small stretch over the body instead of cutting through it.
  const wide = [[m.e, m.r], [m.t, m.tr], [m.b, m.br]].map(([E, R]) => Float32Array.from(R as Float32Array, (r, l) => {
    const a = E![l * 2]!, z = E![l * 2 + 1]!, f = (W.tight[a]! + W.tight[z]!) / 2, d = Math.hypot(X[a * 3]! - X[z * 3]!, X[a * 3 + 1]! - X[z * 3 + 1]!, X[a * 3 + 2]! - X[z * 3 + 2]!);
    if (f > 1.01) (R as Float32Array)[l] = Math.max(r, Math.min(d * 0.97, r * f));
    return Math.max((R as Float32Array)[l]!, Math.min(d, r * 1.5));
  }));
  const h = hold && { y: hold.y, k: hold.k };
  run(m, X, F, { steps: 80, iters: 12, gravity: 0.03, friction: 0.35, bend: 0.12, thick: 0.4, hold: h, floor: 0.3, wide: { e: wide[0]!, t: wide[1]!, b: wide[2]!, at: (s) => Math.max(1 - s / 30, 0) } });
  const w = bind(b, S, X, m);
  return { X, N: normals(X, m.tri), tri: m.tri, report, m, real, w, from: S.M, hold, sleeves: W.sleeves };
}

/** Which bones each cloth point follows, taken from the nearest skin and evened out over the cloth. */
function bind(b: Dummy, S: Posed, X: Float32Array, m: Mesh) {
  const { D } = b, B = D.bones.length, n = m.n, W = new Float32Array(n * B), C = 6, bins = new Map<number, number[]>();
  const k3 = (x: number, y: number, z: number) => (Math.floor(x / C) + 64) * 65536 + (Math.floor(y / C) + 64) * 256 + Math.floor(z / C) + 64;
  for (let i = 0; i < D.nBody; i += 1) { const k = k3(S.Q[i * 3]!, S.Q[i * 3 + 1]!, S.Q[i * 3 + 2]!), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); }
  for (let i = 0; i < n; i++) {
    const x = X[i * 3]!, y = X[i * 3 + 1]!, z = X[i * 3 + 2]!;
    let best = 1e9, at = 0;
    for (let r = 1; r < 6 && best > 1e8; r++) for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let e = -r; e <= r; e++) for (const j of bins.get(k3(x + a * C, y + c * C, z + e * C)) ?? []) {
      const d = (S.Q[j * 3]! - x) ** 2 + (S.Q[j * 3 + 1]! - y) ** 2 + (S.Q[j * 3 + 2]! - z) ** 2;
      if (d < best) { best = d; at = j; }
    }
    for (let q = 0; q < 4; q++) { const o = i * B + D.bi[at * 4 + q]!; W[o] = W[o]! + D.bw[at * 4 + q]! / 255; }
  }
  const T = new Float32Array(W.length), cnt = new Float32Array(n);
  for (let r = 0; r < 14; r++) {
    T.set(W); cnt.fill(1);
    for (let l = 0; l < m.r.length; l++) { const i = m.e[l * 2]!, j = m.e[l * 2 + 1]!; for (let q = 0; q < B; q++) { T[i * B + q] = T[i * B + q]! + W[j * B + q]!; T[j * B + q] = T[j * B + q]! + W[i * B + q]!; } cnt[i] = cnt[i]! + 1; cnt[j] = cnt[j]! + 1; }
    for (let i = 0; i < n; i++) for (let q = 0; q < B; q++) W[i * B + q] = T[i * B + q]! / cnt[i]!;
  }
  const oi = new Uint8Array(n * 6), ok = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const r = [...Array(B).keys()].sort((a, c) => W[i * B + c]! - W[i * B + a]!).slice(0, 6), s = r.reduce((a, q) => a + W[i * B + q]!, 0) || 1;
    r.forEach((q, j) => { oi[i * 6 + j] = q; ok[i * 6 + j] = W[i * B + q]! / s; });
  }
  return { i: oi, k: ok };
}
const inverse = (m: M34): M34 => {
  const r = new Float64Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 4 + j] = m[j * 4 + i]!;
  for (let i = 0; i < 3; i++) r[i * 4 + 3] = -(r[i * 4]! * m[3]! + r[i * 4 + 1]! * m[7]! + r[i * 4 + 2]! * m[11]!);
  return r;
};
/** Pushes a sleeve that runs on past the wrist up the arm, as people wear one, or the hand would come out through it. Says if it changed anything. */
export function pushUp(p: Pattern, w: Worn, X: Float32Array, joint: (bone: string) => ArrayLike<number>, past = 2.5): boolean {
  const m = w.m, k = (['L', 'R'] as const).map((s, h) => {
    const e = joint('lowerarm01.' + s), t = joint('wrist.' + s), l = Math.hypot(t[0]! - e[0]!, t[1]! - e[1]!, t[2]! - e[2]!) || 1; let sum = 0, c = 0;
    for (let i = 0; i < m.n; i++) if (w.sleeves.on[i] === 1 + h && p.edge[i]! < 0.3) { for (let q = 0; q < 3; q++) sum += ((X[i * 3 + q]! - t[q]!) * (t[q]! - e[q]!)) / l; c++; }
    const over = c ? sum / c - past : 0;
    return over > 0.7 ? Math.max(1 - (over * 1.05) / w.sleeves.long[h]!, 0.6) : 1;
  });
  if (k[0] === 1 && k[1] === 1) return false;
  for (const [E, R] of [[m.e, m.r], [m.t, m.tr], [m.b, m.br]] as const) for (let l = 0; l < R.length; l++) {
    const i = E[l * 2]!, j = E[l * 2 + 1]!, h = w.sleeves.on[i]! - 1; if (h < 0 || w.sleeves.on[j]! - 1 !== h || k[h] === 1) continue;
    const dx = p.flat[j * 3]! - p.flat[i * 3]!, dy = p.flat[j * 3 + 1]! - p.flat[i * 3 + 1]!, t = (dx * w.sleeves.way[h]![0] + dy * w.sleeves.way[h]![1]) / (Math.hypot(dx, dy) || 1);
    R[l] = R[l]! * Math.sqrt(1 + (k[h]! * k[h]! - 1) * t * t);
  }
  // The cloth starts out from there too, or the hand would still be caught in the cuff.
  for (let i = 0; i < m.n; i++) {
    const h = w.sleeves.on[i]! - 1; if (h < 0 || k[h] === 1) continue;
    const o = w.sleeves.start[h]!, v = w.sleeves.way[h]!, u = Math.max((p.flat[i * 3]! - o[0]) * v[0] + (p.flat[i * 3 + 1]! - o[1]) * v[1], 0) * (1 - k[h]!);
    for (let q = 0; q < 3; q++) w.X[i * 3 + q] = w.X[i * 3 + q]! - w.sleeves.arm[h]![q]! * u;
  }
  return true;
}
/** Carries dressed cloth to another pose. */
export function carry(w: Worn, to: Posed): Float32Array {
  const n = w.m.n, X = new Float32Array(n * 3), R = to.M.map((m, i) => multiply(m, inverse(w.from[i]!)));
  for (let i = 0; i < n; i++) {
    const x = w.X[i * 3]!, y = w.X[i * 3 + 1]!, z = w.X[i * 3 + 2]!;
    for (let q = 0; q < 6; q++) { const k = w.w.k[i * 6 + q]!, m = R[w.w.i[i * 6 + q]!]!; if (k) for (let c = 0; c < 3; c++) X[i * 3 + c] = X[i * 3 + c]! + k * (m[c * 4]! * x + m[c * 4 + 1]! * y + m[c * 4 + 2]! * z + m[c * 4 + 3]!); }
  }
  return X;
}
/** Carries dressed cloth to another pose and lets it settle there. */
export function settle(p: Pattern, w: Worn, to: Posed, steps = 60, from?: Float32Array): { X: Float32Array; N: Float32Array } {
  const n = w.m.n, X = from ?? carry(w, to);
  let hold: Hold | undefined;
  if (w.hold) { hold = { y: new Float32Array(n), k: w.hold.k }; for (let i = 0; i < n; i++) hold.y[i] = X[i * 3 + 1]!; }
  run(w.m, X, to.field, { steps, iters: 12, gravity: 0.03, friction: 0.4, bend: 0.12, thick: 0.4, hold, floor: 0.3 });
  evenRims(w.m, X, to.field, 0.4);
  return { X, N: normals(X, w.m.tri) };
}

/** Marks points that sit just under cloth, away from its open edges, so they can be left undrawn. */
export function covered(points: Float32Array, dirs: Float32Array, count: number, X: Float32Array, XN: Float32Array, edge: Float32Array, hidden: Uint8Array, keep = 1.6, reach = 3.4, under = 0.8) {
  const C = 3.4, bins = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / C) + 90) * 65536 + (Math.floor(y / C) + 90) * 256 + Math.floor(z / C) + 90;
  for (let i = 0; i < edge.length; i++) { const k = key(X[i * 3]!, X[i * 3 + 1]!, X[i * 3 + 2]!), l = bins.get(k); if (l) l.push(i); else bins.set(k, [i]); }
  for (let i = 0; i < count; i++) {
    if (hidden[i]) continue;
    const x = points[i * 3]!, y = points[i * 3 + 1]!, z = points[i * 3 + 2]!, p = dirs[i * 3]!, q = dirs[i * 3 + 1]!, r = dirs[i * 3 + 2]!;
    let best = 1e9, at = -1;
    // The cloth point most nearly straight out from here.
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of bins.get(key(x + a * C, y + b * C, z + c * C)) ?? []) {
      const u = X[j * 3]! - x, v = X[j * 3 + 1]! - y, w = X[j * 3 + 2]! - z, h = u * p + v * q + w * r;
      if (h < -under || h > reach) continue;
      // Cloth facing the other way belongs to another part, like a shirt's side next to the arm.
      if (XN[j * 3]! * p + XN[j * 3 + 1]! * q + XN[j * 3 + 2]! * r < 0.1) continue;
      const s = u * u + v * v + w * w - h * h;
      if (s < best) { best = s; at = j; }
    }
    if (at >= 0 && best < 3.4 && edge[at]! > keep) hidden[i] = 1;
  }
}
