// Wraps a flat garment round the body: every row of cloth goes on a ring just outside the skin, sleeves on rings round the arms.
import type { Dummy } from './cloth';
import { clamp, hull, lerp, norm, smooth, type V3 } from './math';
import { inside, type P2, type Pattern } from './pattern';
import type { Field } from './sdf';

const GAP = 0.7, N = 40;
interface Row { out: number; inn: number; front: Float32Array; back: Float32Array; tight: number }
/** Even points along a polyline up to a given length. */
function walk(l: P2[], upTo: number): Float32Array {
  const o = new Float32Array((N + 1) * 2);
  let i = 0, s = 0, d = l.length > 1 ? Math.hypot(l[1]![0] - l[0]![0], l[1]![1] - l[0]![1]) : 0;
  for (let k = 0; k <= N; k++) {
    const t = (upTo * k) / N;
    while (i < l.length - 2 && s + d < t) { s += d; i++; d = Math.hypot(l[i + 1]![0] - l[i]![0], l[i + 1]![1] - l[i]![1]); }
    const f = clamp((t - s) / (d || 1), 0, 1), a = l[i]!, b = l[Math.min(i + 1, l.length - 1)]!;
    o[k * 2] = lerp(a[0], b[0], f); o[k * 2 + 1] = lerp(a[1], b[1], f);
  }
  return o;
}
const total = (l: P2[]) => l.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - l[i - 1]![0], q[1] - l[i - 1]![1]) : 0), 0);
const sums = (l: P2[]) => { const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1])); return s; };
const at = (l: P2[], s: number[], t: number): P2 => { const L = s[s.length - 1]! * t; let i = 0; while (i < l.length - 2 && s[i + 1]! < L) i++; const f = clamp((L - s[i]!) / (s[i + 1]! - s[i]! || 1), 0, 1); return [lerp(l[i]![0], l[i + 1]![0], f), lerp(l[i]![1], l[i + 1]![1], f)]; };
/** x of a line at each whole cm of height, filled beyond its ends and evened out. */
function edgeOf(l: P2[], lo: number, count: number): Float32Array {
  const v = new Float32Array(count).fill(NaN);
  for (let j = 0; j < count; j++) {
    const y = lo + j; let s = 0, m = 0;
    for (let i = 1; i < l.length; i++) { const a = l[i - 1]!, b = l[i]!; if ((a[1] < y) === (b[1] < y)) continue; s += lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])); m++; }
    if (m) v[j] = s / m;
  }
  let first = v.findIndex((x) => !Number.isNaN(x));
  if (first < 0) { v.fill(l[0]![0]); return v; }
  for (let j = 0; j < first; j++) v[j] = v[first]!;
  for (first++; first < count; first++) if (Number.isNaN(v[first]!)) v[first] = v[first - 1]!;
  const o = v.slice();
  for (let j = 0; j < count; j++) { let s = 0, m = 0; for (let d = -2; d <= 2; d++) { const q = v[j + d]; if (q !== undefined) { s += q; m++; } } o[j] = s / m; }
  return o;
}

export interface Wrapped { X: Float32Array; tight: Float32Array; sleeves: Sleeves }
/** Which points are on a sleeve (1 at the left arm, 2 at the right), the way each sleeve runs in the photo, where it starts there and how long it is, cm, and the way the arm runs in this pose. */
export interface Sleeves { on: Uint8Array; way: P2[]; start: P2[]; long: number[]; arm: V3[] }
/** Places cloth points in cm for a body posed as Q; `up` turns garment heights into body heights. */
export function wrap(b: Dummy, p: Pattern, Q: Float32Array, F: Field, up: (y: number) => number): Wrapped {
  const n = p.side.length, X = new Float32Array(n * 3), tight = new Float32Array(n).fill(1), sleeves: Sleeves = { on: new Uint8Array(n), way: [[0, 0], [0, 0]], start: [[0, 0], [0, 0]], long: [0, 0], arm: [[0, 0, 0], [0, 0, 0]] }, c = p.cm, g = new Float64Array(3), legs = p.kind === 'trousers';
  let y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) { const y = p.flat[i * 3 + 1]!; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const lo = Math.floor(y0) - 1, H = Math.ceil(y1) - lo + 2, upper = !legs && p.kind !== 'skirt', pit = upper ? (c.pitL![1] + c.pitR![1]) / 2 : 1e9;
  const L = p.lines, yc = legs ? c.crotch![1] : -1e9;
  // Photo right is the wearer's left, at +x.
  const outs = [edgeOf(L.outR!, lo, H), edgeOf(L.outL!, lo, H)], inn = legs ? [edgeOf(L.inR!, lo, H), edgeOf(L.inL!, lo, H)] : null;
  const crotchX = legs ? c.crotch![0] : 0, D = b.D;
  const rows: Row[][] = [1, -1].map((sg, h) => {
    const list: Row[] = [];
    for (let j = 0; j < H; j++) {
      const y = lo + j, by = clamp(up(y), 1.5, 260);
      const o0 = outs[h]![j]!, i0 = legs ? (y < yc ? inn![h]![j]! : crotchX) : (outs[0]![j]! + outs[1]![j]!) / 2;
      const w = Math.max(Math.abs(o0 - i0), 1.5);
      const pts = b.tape.cut(Q, b.tape.torso, [0, by, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
      const under = legs && y < yc, h0 = hull(under ? pts.filter((q) => q[0] * sg > 0) : pts);
      if (h0.length < 3) { const q = list[list.length - 1]; if (q) list.push({ ...q, out: o0, inn: i0 }); else list.push({ out: o0, inn: i0, front: new Float32Array(2 * N + 2), back: new Float32Array(2 * N + 2), tight: 1 }); continue; }
      // From the outermost point round the front and round the back, on this half of the body.
      let far = 0; h0.forEach((q, i) => { if (q[0] * sg > h0[far]![0] * sg) far = i; });
      const go = (dir: 1 | -1): P2[] => {
        const l: P2[] = [h0[far]!];
        let near = far; h0.forEach((q, i) => { if (q[0] * sg < h0[near]![0] * sg) near = i; });
        for (let i = far; i !== near;) { const k = (i + dir + h0.length) % h0.length, a = h0[i]!, q = h0[k]!; if (!under && q[0] * sg <= 0) { const t = a[0] / (a[0] - q[0] || 1); l.push([0, lerp(a[1], q[1], t)]); break; } l.push(q); i = k; }
        return l;
      };
      let A = go(1), B = go(-1);
      const midZ = (l: P2[]) => l.reduce((s, q) => s + q[1], 0) / l.length;
      if (midZ(A) < midZ(B)) [A, B] = [B, A];
      let LA = total(A), LB = total(B);
      if (under) {
        // Meet at the middle of the inner side of the leg.
        const e = A[A.length - 1]!; void e;
      } else if (legs) {
        const zf = A[A.length - 1]![1], zb = B[B.length - 1]![1], t = smooth(yc + 11, yc, y), half = ((zf - zb) / 2) * t;
        A.push([0, (zf + zb) / 2]); B.push([0, (zf + zb) / 2]); LA += half; LB += half;
      }
      const arc = (LA + LB) / 2 + GAP * 1.57, s = clamp(w / arc, 1, 1.3);
      let cx = 0, cz = 0; for (const q of h0) { cx += q[0]; cz += q[1]; } cx /= h0.length; cz /= h0.length; if (!legs) cx = 0; else if (!under) cx = (h0[far]![0]) / 2;
      const swell = (v: Float32Array, off: boolean) => { for (let k = 0; k <= N; k++) { const dx = v[k * 2]! - cx, dz = v[k * 2 + 1]! - cz, r = Math.hypot(dx, dz) || 1; let x = cx + dx * s + (dx / r) * GAP; if (legs) x = sg > 0 ? Math.max(x, 0.05) : Math.min(x, -0.05); if (off && k === N) x = 0; v[k * 2] = x; v[k * 2 + 1] = cz + dz * s + (dz / r) * GAP; } return v; };
      list.push({ out: o0, inn: i0, front: swell(walk(A, LA), !legs), back: swell(walk(B, LB), !legs), tight: Math.max(arc / w, 1) });
    }
    return list.map((r, j) => { let s = 0, m = 0; for (let d = -3; d <= 3; d++) { const q = list[j + d]; if (q) { s += q.tight; m++; } } return { ...r, tight: s / m }; });
  });
  const ring = (x: number, y: number, side: number): [number, number, number] => {
    const v = clamp(y - lo, 0, H - 1.001), j = v | 0, f = v - j, mid0 = legs ? crotchX : (rows[0]![j]!.inn);
    let h = x >= mid0 ? 0 : 1;
    if (legs && y < yc) { const r0 = rows[0]![j]!, r1 = rows[1]![j]!; h = x > (r0.inn + r1.inn) / 2 ? 0 : 1; }
    const one = (r: Row): [number, number, number] => { const u = clamp((x - r.out) / (r.inn - r.out || 1), 0, 1) * N, k = Math.min(u | 0, N - 1), t = u - k; let a = 0, z = 0, m = 0; for (const s of side > 0 ? [r.front] : side < 0 ? [r.back] : [r.front, r.back]) { a += lerp(s[k * 2]!, s[k * 2 + 2]!, t); z += lerp(s[k * 2 + 1]!, s[k * 2 + 3]!, t); m++; } return [a / m, z / m, r.tight]; };
    const a = one(rows[h]![j]!), q = one(rows[h]![j + 1]!);
    return [lerp(a[0], q[0], f), lerp(a[1], q[1], f), lerp(a[2], q[2], f)];
  };
  // Over the shoulders the cloth hangs down from the top of the body, front and back.
  let over: ((x: number, y: number, side: number) => V3) | null = null;
  if (upper) {
    const sh = b.tape.bone(Q, 'upperarm01.L'), W = 40, crest = new Float32Array(W * 2 + 1), crestZ = new Float32Array(W * 2 + 1), line = new Float32Array(W * 2 + 1);
    const nR = c.neckR![0], nL = c.neckL![0], topY = up(0) + 8;
    for (let i = -W; i <= W; i++) {
      const x = i * 0.75; let hi = sh[1] - 14, z = sh[2];
      if (Math.abs(x) > 3) for (let q = sh[2] - 9; q <= sh[2] + 9; q += 1) for (let y = topY; y > hi; y -= 0.5) if (F.at(x, y, q, g) < 0) { hi = y; z = q; break; }
      crest[i + W] = hi; crestZ[i + W] = z;
      const t = x >= 0 ? L.topR! : L.topL!; let ly = NaN;
      for (let k = 1; k < t.length; k++) { const a = t[k - 1]!, q = t[k]!; if ((a[0] < x) !== (q[0] < x)) { ly = lerp(a[1], q[1], (x - a[0]) / (q[0] - a[0])); break; } }
      line[i + W] = ly;
    }
    const get = (v: Float32Array, x: number) => { const u = clamp(x / 0.75 + W, 0, 2 * W - 0.001), k = u | 0; return lerp(v[k]!, v[k + 1]!, u - k); };
    over = (x, y, side) => {
      const ly = get(line, x);
      let h = up(y);
      if (!Number.isNaN(ly) && (x > nR || x < nL)) { const d = clamp(get(crest, x) + 0.4 - up(ly), -9, 5) * smooth(0, 3, x > nR ? x - nR : nL - x); h += d * clamp((y - pit) / Math.max(ly - pit, 1), 0, 1); }
      const cz = get(crestZ, x);
      if (!side) return [x, h, cz];
      let z = cz + side * 17;
      while ((z - cz) * side > 0.4 && F.at(x, h, z, g) > GAP) z -= side * 0.4;
      return [x, h, z];
    };
  }
  for (let i = 0; i < n; i++) {
    const x = p.flat[i * 3]!, y = p.flat[i * 3 + 1]!, s = p.side[i]!, r = ring(x, y, s);
    let q: V3 = [r[0], up(y), r[1]];
    tight[i] = r[2];
    if (over && y > pit - 1) { const k = smooth(pit - 1, pit + 7, y), o = over(x * lerp(r[2], 1, 0.4), y, s); q = [lerp(q[0], o[0], k), lerp(q[1], o[1], k), lerp(q[2], o[2], k)]; tight[i] = lerp(r[2], 1, k); }
    X[i * 3] = q[0]; X[i * 3 + 1] = q[1]; X[i * 3 + 2] = q[2];
  }
  if (p.kind === 'top' || p.kind === 'dress') for (const S of ['L', 'R'] as const) {
    const T = L['top' + S]!, U = L['under' + S]!;
    if (T.length < 3 || U.length < 2) continue;
    const sg = S === 'R' ? 1 : -1, bone = S === 'R' ? 'L' : 'R', a = b.tape.bone(Q, 'upperarm01.' + bone), e = b.tape.bone(Q, 'lowerarm01.' + bone), w = b.tape.bone(Q, 'wrist.' + bone);
    let from = 0;
    T.forEach((q, i) => { if (Math.hypot(q[0] - U[0]![0], q[1] - U[0]![1]) < Math.hypot(T[from]![0] - U[0]![0], T[from]![1] - U[0]![1])) from = i; });
    const top = T.slice(from), ts = sums(top), us = sums(U), K = 48;
    if (top.length < 3) continue;
    const mid: P2[] = [], up1: P2[] = [], un: P2[] = [], half: number[] = [];
    for (let k = 0; k <= K; k++) { const u = at(top, ts, k / K), v = at(U, us, k / K); up1.push(u); un.push(v); mid.push([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]); half.push(Math.hypot(u[0] - v[0], u[1] - v[1])); }
    // The lines across a sleeve are not always square to it.
    const cs = sums(mid), slen = cs[K]!;
    for (let k = 0; k <= K; k++) { const m0 = mid[Math.max(k - 2, 0)]!, m1 = mid[Math.min(k + 2, K)]!, l = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1, u = up1[k]!, v = un[k]!; half[k] = Math.max(Math.abs(((u[0] - v[0]) * (m1[1] - m0[1]) - (u[1] - v[1]) * (m1[0] - m0[0])) / l), 3); }
    const l1 = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]), l2 = Math.hypot(w[0] - e[0], w[1] - e[1], w[2] - e[2]);
    const neck = Math.abs(c['neck' + S]![0]), s0 = clamp(sums(T)[from]! - (Math.abs(a[0]) - neck), 3, 15), kS = Math.min((l1 + l2 + 4 - s0) / slen, 1), h = bone === 'L' ? 0 : 1, wx = mid[K]![0] - mid[0]![0], wy = mid[K]![1] - mid[0]![1], wl = Math.hypot(wx, wy) || 1;
    sleeves.way[h] = [wx / wl, wy / wl]; sleeves.start[h] = mid[0]!; sleeves.long[h] = slen; sleeves.arm[h] = norm([w[0] - a[0], w[1] - a[1], w[2] - a[2]]);
    const prof = mid.map((_, k) => {
      const s = s0 + cs[k]! * kS, second = s > l1, o0 = second ? e : a, q0 = second ? w : e, l = second ? l2 : l1, d: V3 = [(q0[0] - o0[0]) / l, (q0[1] - o0[1]) / l, (q0[2] - o0[2]) / l], r = second ? s - l1 : s;
      const o: V3 = [o0[0] + d[0] * r, o0[1] + d[1] * r, o0[2] + d[2] * r], q = Math.hypot(d[0], d[1]), nr: V3 = [(-d[1] / q) * sg, (d[0] / q) * sg, 0];
      // Third direction: towards the front.
      const f: V3 = [nr[1] * d[2] * 1 - nr[2] * d[1], nr[2] * d[0] - nr[0] * d[2], nr[0] * d[1] - nr[1] * d[0]], fs = f[2] < 0 ? -1 : 1, R: number[] = [];
      let sum = 0;
      for (let t = 0; t < 12; t++) { const ph = (t / 12) * 2 * Math.PI, cu = Math.cos(ph), sn = Math.sin(ph) * fs; let m = 0.5; while (m < 8 && F.at(o[0] + (nr[0] * cu + f[0] * sn) * m, o[1] + (nr[1] * cu + f[1] * sn) * m, o[2] + (nr[2] * cu + f[2] * sn) * m, g) < 0) m += 0.3; R.push(m); }
      const even = R.map((_, t) => (R[(t + 11) % 12]! + 2 * R[t]! + R[(t + 1) % 12]!) / 4); for (const v of even) sum += v / 12;
      const girth = 2 * Math.PI * (sum + GAP), own = 2 * half[k]!;
      return { o, nr, f: [f[0] * fs, f[1] * fs, f[2] * fs] as V3, R: even, s: clamp(own / girth, 1, slen < 22 ? 1.12 : 1.3), t: Math.max(girth / own, 1) };
    });
    const area: P2[] = [...top, ...[...U].reverse()];
    for (let i = 0; i < n; i++) {
      const x = p.flat[i * 3]!, y = p.flat[i * 3 + 1]!, sd = p.side[i]!;
      if (p.seam[i] ? x * sg < 0 : sd === 0 || !inside(area, x, y)) continue;
      let best = 1e9, bk = 0, bv = 0.5;
      for (let k = 0; k < K; k++) {
        // Finds where the point sits between two neighbouring lines across the sleeve.
        for (const h of [0, 0.5]) { const u: P2 = [lerp(up1[k]![0], up1[k + 1]![0], h), lerp(up1[k]![1], up1[k + 1]![1], h)], v: P2 = [lerp(un[k]![0], un[k + 1]![0], h), lerp(un[k]![1], un[k + 1]![1], h)], dx = v[0] - u[0], dy = v[1] - u[1], t = clamp(((x - u[0]) * dx + (y - u[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(x - u[0] - dx * t, y - u[1] - dy * t); if (d < best) { best = d; bk = k + h; bv = t; } }
      }
      if (bk === 0 || best > 2.5) continue;
      const k0 = bk | 0, fr = bk - k0, m = smooth(0, Math.min(8, slen * 0.6), lerp(cs[k0]!, cs[k0 + 1]!, fr)), pos: V3 = [0, 0, 0];
      let tg = 0;
      for (const [r, wt] of [[prof[k0]!, 1 - fr], [prof[k0 + 1]!, fr]] as const) {
        const ph = Math.PI * bv, cu = Math.cos(ph), sn = Math.sin(ph) * sd, u = (sd < 0 ? 2 * Math.PI - ph : ph) / (2 * Math.PI) * 12, k = u | 0;
        const rad = (lerp(r.R[k % 12]!, r.R[(k + 1) % 12]!, u - k) + GAP) * r.s;
        const flatSeam = sd === 0 ? (bv < 0.5 ? 1 : -1) : 0, C = flatSeam || cu, Z = flatSeam ? 0 : sn;
        for (let q = 0; q < 3; q++) pos[q] = pos[q]! + wt * (r.o[q]! + (r.nr[q]! * C + r.f[q]! * Z) * rad);
        tg += wt * r.t;
      }
      for (let q = 0; q < 3; q++) X[i * 3 + q] = lerp(X[i * 3 + q]!, pos[q]!, m);
      tight[i] = lerp(tight[i]!, tg, m); sleeves.on[i] = 1 + h;
    }
  }
  // Anything left inside the body is lifted out.
  for (let r = 0; r < 12; r++) for (let i = 0; i < n; i++) {
    const o = i * 3, d = F.at(X[o]!, X[o + 1]!, X[o + 2]!, g) - 0.45;
    if (d >= 0) continue;
    const s = p.side[i]!; if (s && g[2]! * s < 0 && d < -2) g[2] = s;
    const l = Math.hypot(g[0]!, g[1]!, g[2]!) || 1; for (let q = 0; q < 3; q++) X[o + q] = X[o + q]! - (g[q]! / l) * Math.max(d, -2);
  }
  return { X, tight, sleeves };
}
