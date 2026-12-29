// Lays a garment that somebody is wearing in a photo out flat, as if it were on the floor: the body part straight,
// the sleeves or legs spread, and each part as wide as the cloth that goes half way round the wearer.
import { clamp, smooth } from './math';
import { bleed } from './cloths';
import { type Kind, type Marks, type P2 } from './pattern';
import { blur, fill, median, type Pic, pic } from './pixels';
import { lerp2, readPose, toLine } from './worn';

export interface Flat { front: Pic; outline: P2[]; marks: Marks; hidden: number }
/** How much wider cloth is laid flat than it looks on a body: round the trunk, and round an arm or a leg. */
const ROUND = 1.3, LIMB = 1.42;
const smoothed = (a: number[], r: number) => { const b = a.map((_, i) => median(a.slice(Math.max(0, i - r), i + r + 1))); return b.map((_, i) => { const c = b.slice(Math.max(0, i - r), i + r + 1); return c.reduce((x, y) => x + y, 0) / c.length; }); };

/** An open front, drawn shut: tells where a point of the closed front lies in the photo. Null when it is closed already. */
function closed(out: (u: number, d: number) => P2, on: (x: number, y: number) => boolean, T: number, W: number, end: number) {
  const N = 60, a: number[] = [], b: number[] = [], st = T / 200, at = (r: number) => (end * 0.99 * r) / N; let open = 0;
  for (let r = 0; r <= N; r++) {
    // The empty stretch nearest the middle that has cloth on both sides.
    let from = NaN, best: [number, number] | null = null, seen = false;
    for (let u = -W * 0.34; u <= W * 0.34; u += st) {
      if (!on(...out(u, at(r)))) { if (seen && Number.isNaN(from)) from = u; continue; }
      seen = true;
      if (!Number.isNaN(from)) { if (u - from > T * 0.02 && Math.abs(u + from) / 2 < W * 0.17 && (!best || u - from > best[1] - best[0])) best = [from - st, u]; from = NaN; }
    }
    if (best) open++;
    a.push(best ? best[0] : NaN); b.push(best ? best[1] : NaN);
  }
  if (open < N * 0.6) return null;
  // Where a row shows nothing, the nearest one that does decides; then both edges run smoothly.
  const whole = (l: number[]) => { const q = l.map((v, i) => { if (!Number.isNaN(v)) return v; for (let k = 1; k <= N; k++) for (const j of [i + k, i - k]) if (l[j] !== undefined && !Number.isNaN(l[j]!)) return l[j]!; return 0; }), m = q.map((_, i) => median(q.slice(Math.max(0, i - 2), i + 3))); return m.map((_, i) => { const w = m.slice(Math.max(0, i - 1), i + 2); return w.reduce((x, y) => x + y, 0) / w.length; }); }, A = whole(a), B = whole(b), IN = T * 0.018;
  // Around the collar the gap is the neck, not the front, so the rows just below it speak for those above.
  const lap = (l: number[]) => median(l.slice(5, 12)), la = lap(A), lb = lap(B); for (let i = 0; i < 6; i++) { A[i] = la; B[i] = lb; }
  /** How far the middle of the collar is from where the fronts meet, once they do. */
  const lean = (l: number, r: number) => clamp((l - la + r - lb) / 2, -T * 0.05, T * 0.05);
  const place = (u: number, d: number, half: number) => {
    const t = clamp(d / (end * 0.99), 0, 1) * N, i = Math.min(N - 1, Math.floor(t)), f = t - i, l = A[i]! + (A[i + 1]! - A[i]!) * f - IN, r = B[i]! + (B[i + 1]! - B[i]!) * f + IN;
    // True to size along the front edges, stretched more and more towards the sides, which the photo shows at a slant.
    const g = u < 0 ? -1 : 1, edge = u < 0 ? -l : r, room = Math.max(half * 0.94 - edge, half * 0.4), s = Math.min(Math.abs(u) / half, 1), k = Math.min(half / room, 1.9);
    let x = g * (edge + room * (k * s - (k - 1) * s * s)) + (Math.abs(u) > half ? u - g * half : 0);
    // A sliver of the gap still in view takes the cloth of its own side.
    if (Math.abs(u) < T * 0.1 && !on(...out(x, d))) for (let j = st; j < T * 0.06; j += st) if (on(...out(x + g * j, d))) { x += g * (j + st); break; }
    return x;
  };
  return { place, lean };
}
/** `mask` marks the garment in the photo (0..1), `pts` are the wearer's 33 body points in photo pixels. */
export function unfold(photo: Pic, mask: Float32Array, pts: P2[], kind: Kind, size = 1024): Flat | null {
  const { width: w, height: h } = photo, B = readPose(pts), T = B.long, W = B.wide, lower = kind === 'trousers' || kind === 'skirt', full = kind === 'top' || kind === 'dress', dress = kind === 'dress' || kind === 'strapdress';
  const on = (x: number, y: number) => { const i = Math.round(x), j = Math.round(y); return i >= 0 && j >= 0 && i < w && j < h && mask[j * w + i]! > 0.5; }, away = (x: number, y: number) => x < 1 || y < 1 || x > w - 2 || y > h - 2;
  // A frame that stands up straight with the wearer: u to the photo's right, d down, from the shoulders or the hips.
  const O = lower ? B.mid : B.top, dn: P2 = lower ? [0, 1] : [(B.mid[0] - B.top[0]) / T, (B.mid[1] - B.top[1]) / T], rt: P2 = [dn[1], -dn[0]];
  const out = (u: number, d: number): P2 => [O[0] + rt[0] * u + dn[0] * d, O[1] + rt[1] * u + dn[1] * d], into = (q: P2): P2 => [(q[0] - O[0]) * rt[0] + (q[1] - O[1]) * rt[1], (q[0] - O[0]) * dn[0] + (q[1] - O[1]) * dn[1]];
  const st = Math.max(1, T / 160), sh = B.sh.map(into), hip = B.hip.map(into), hipD = lower ? 0 : T, hw = Math.max((hip[1]![0] - hip[0]![0]) / 2, W * 0.24);
  /** From a point outwards to where the cloth ends, stepping over small gaps such as a hand or a strap. */
  const reach = (u: number, d: number, du: number, dd: number, max: number, gap = T * 0.04) => { let last = 0; for (let k = 0; k <= max; k += st) { if (on(...out(u + du * k, d + dd * k))) last = k; else if (k - last > gap) break; } return last; };
  const arms = [0, 1].map((s) => [B.sh[s]!, B.el[s]!, B.wr[s]!] as const), byArm = (s: number, u: number, d: number) => { const [x, y] = out(u, d), a = arms[s]!; return Math.min(toLine(x, y, a[0], a[1]), toLine(x, y, a[1], a[2])); };
  const trunk = W * 0.5;
  // Where the cloth starts and ends down the middle.
  const cols = (lower ? [-0.14, -0.07, 0, 0.07, 0.14] : [-0.26, -0.19, -0.1, 0, 0.1, 0.19, 0.26]).map((f) => { let a = NaN, z = NaN; for (let d = lower ? -T * 0.55 : -T * 0.2; d < T * 4; d += st) if (on(...out(f * W, d))) { if (Number.isNaN(a)) a = d; if (!lower || !(kind === 'trousers' && d > T * 0.3)) z = d; } return [a, z] as const; }).filter((c) => !Number.isNaN(c[0]));
  if (cols.length < 2) return null;
  let start = median(cols.map((c) => c[0])), end = median(cols.map((c) => c[1]));
  if (!lower && end < T * 0.45) return null;
  // Cut off by the edge of the picture: carried on to where such things usually end.
  if (!lower && away(...out(0, end + st * 3))) end = Math.max(end, T * (dress ? 1.7 : 1.12));
  if (kind === 'skirt' && away(...out(0, end + st * 3))) end = Math.max(end, T * 1.1);
  const seenFrom = start;
  // An open jacket is roomier than its two sides show in the photo, with deeper armholes.
  const shut = full ? closed(out, on, T, W, end) : null, round = shut ? ROUND * 1.1 : ROUND, pitD = T * (shut ? 0.38 : 0.25);
  // A top worn over the waistband hides it.
  if (lower) start = Math.min(start, -T * 0.16);
  const expect = (d: number) => { const t = clamp((d - (lower ? -T * 0.3 : pitD)) / (hipD - (lower ? -T * 0.3 : pitD) || 1), 0, 1), waist = lower ? hw * 1.45 : trunk * 0.96, hips = hw * 1.85; return waist + (hips - waist) * t; };
  /** The half width of the body part at each depth, without the arms. */
  const sides = [0, 1].map((s) => {
    const g = s ? 1 : -1, a: number[] = [];
    const from = lower ? start : pitD, to = kind === 'trousers' ? T * 0.12 : end;
    for (let i = 0; i <= 60; i++) {
      const d = Math.max(from + ((to - from) * i) / 60, lower ? seenFrom + T * 0.02 : -1e9), e = expect(d), m = reach(0, d, g, 0, T * (d > hipD ? 1.6 : 0.8), T * 0.1), arm = byArm(s, g * m, d) < T * 0.21 || byArm(s, g * e, d) < T * 0.1;
      const v = arm && !lower ? clamp(m, e * 0.9, e * 1.08) : clamp(m, e * 0.8, !lower && d < T * 0.95 ? e * 1.35 : 1e9), up = from + ((to - from) * i) / 60;
      // Hidden under a top: a little narrower towards the waist.
      a.push(up < d ? v * (1 - 0.35 * (d - up) / T) : v);
    }
    return smoothed(a, 4);
  });
  // Sides that a hanging arm hides differently are really alike.
  if (shut) for (let i = 0; i <= 60; i++) { const v = (sides[0]![i]! + sides[1]![i]!) / 2; sides[0]![i] = v; sides[1]![i] = v; }
  const half = (s: number, d: number) => { const from = lower ? start : pitD, to = kind === 'trousers' ? T * 0.12 : end, t = clamp((d - from) / (to - from), 0, 1) * 60, i = Math.min(59, Math.floor(t)), a = sides[s]!; return a[i]! + (a[i + 1]! - a[i]!) * (t - i); };
  type Strip = { poly: P2[]; src: (u: number, d: number) => P2 };
  const strips: Strip[] = [], line: P2[] = [], M: Marks = {};
  const N = 24, up = <X,>(f: (t: number) => X) => Array.from({ length: N + 1 }, (_, i) => f(i / N));
  if (lower) {
    const seat = kind === 'trousers' ? (() => {
      // The gap between the legs shows the crotch; legs that touch hide it.
      const k: P2 = lerp2(into(B.kn[0]), into(B.kn[1]), 0.5); let d = k[1]; if (!on(...out(k[0], d))) { while (d > 0 && !on(...out(k[0] * (d / k[1]), d))) d -= st; if (d > T * 0.04 && d < T * 0.4) return d; }
      return T * 0.17;
    })() : end;
    const edge = (s: number, d: number): P2 => [(s ? 1 : -1) * half(s, d) * ROUND, d];
    M.waistL = edge(0, start); M.waistR = edge(1, start);
    if (kind === 'skirt') {
      M.hemL = edge(0, end); M.hemR = edge(1, end);
      line.push(...up((t) => edge(1, start + (end - start) * t)), ...up((t) => edge(0, end + (start - end) * t)));
      strips.push({ poly: line, src: (u, d) => out(u / ROUND, d) });
    } else {
      M.crotch = [0, seat];
      const legs = [0, 1].map((s) => {
        const g = s ? 1 : -1, H = into(B.hip[s]!), K = into(B.kn[s]!), A = into(B.an[s]!), foot = A[1] + T * 0.05, path: P2[] = [];
        const top: P2 = lerp2(H, K, clamp((seat - H[1]) / (K[1] - H[1] || 1), 0, 0.9)), walk = (a: P2, b: P2, n: number) => { for (let i = 0; i < n; i++) path.push(lerp2(a, b, i / n)); };
        const n1 = Math.max(2, Math.round(Math.hypot(K[0] - top[0], K[1] - top[1]) / (T * 0.03))), n2 = Math.max(2, Math.round(Math.hypot(A[0] - K[0], A[1] - K[1]) / (T * 0.03)));
        walk(top, K, n1); walk(K, [A[0], foot], n2); path.push([A[0], foot]);
        let last = 1, miss = 0, off = false;
        for (let i = 0; i < path.length; i++) { const q = out(...path[i]!); if (on(...q)) { last = i; miss = 0; } else if (away(...q)) { off = true; break; } else if (++miss > 3) break; }
        if (off) last = path.length - 1;
        const other = [B.hip[1 - s]!, B.kn[1 - s]!, B.an[1 - s]!].map(into), near = (q: P2, l: readonly P2[]) => Math.min(toLine(...q, l[0]!, l[1]!), toLine(...q, l[1]!, l[2]!)), mine = [H, K, A] as const;
        const c: P2[] = [], r: number[] = [], len = [0];
        for (let i = 0; i <= last; i++) {
          const q = path[i]!, side = (dx: number) => { let m = 0; for (let k = 0; k < T * 0.42; k += st) { const p: P2 = [q[0] + dx * k, q[1]]; if (!on(...out(...p))) { if (k - m > T * 0.02) break; continue; } if (near(p, other) < near(p, mine)) break; m = k; } return m; };
          const L = side(-1), R = side(1); c.push([q[0] + (R - L) / 2, q[1]]); r.push(Math.max((L + R) / 2, T * 0.05));
          if (i) len.push(len[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
        }
        const cs = smoothed(c.map((q) => q[0]), 3), rs = smoothed(r, 3), all = len[last]!;
        // Laid out: straight down from the seat, a little apart.
        const wTop = half(s, seat) * ROUND, c0 = (g * wTop) / 2, spread = all * 0.06 + Math.max(0, Math.max(...rs.map((v) => v * LIMB)) - wTop / 2);
        const at = (t: number) => { const x = t * last, i = Math.min(last - 1, Math.floor(x)), f = x - i; return { c: cs[i]! + (cs[i + 1]! - cs[i]!) * f, y: c[i]![1] + (c[i + 1]![1] - c[i]![1]) * f, r: rs[i]! + (rs[i + 1]! - rs[i]!) * f, d: seat + len[i]! + (len[i + 1]! - len[i]!) * f }; };
        const box = (t: number) => { const a = at(t), k = smooth(0, Math.max(0.16, Math.min(0.9, (T * 0.3) / all)), t), R = (wTop / 2) * (1 - k) + a.r * LIMB * k; return { ...a, R, m: c0 + g * spread * t }; };
        const outer = up((t): P2 => { const b = box(t); return [b.m + g * b.R, b.d]; }), inner = up((t): P2 => { const b = box(t); return [b.m - g * b.R, b.d]; }); inner[0] = [0, seat];
        strips.push({ poly: [...outer, ...[...inner].reverse()], src: (u, d) => { let t = clamp((d - seat) / all, 0, 1); for (let n = 0; n < 4; n++) t = clamp(t + (d - at(t).d) / all, 0, 1); const b = box(t); return out(b.c + ((u - b.m) / (b.R || 1)) * b.r * 0.97, b.y); } });
        return { outer, inner };
      });
      const body = [...up((t) => edge(1, start + (seat - start) * t)), ...up((t) => edge(0, seat + (start - seat) * t))];
      strips.unshift({ poly: body, src: (u, d) => out(u / ROUND, d) });
      M.hemOutR = legs[1]!.outer[N]!; M.hemInR = legs[1]!.inner[N]!; M.hemInL = legs[0]!.inner[N]!; M.hemOutL = legs[0]!.outer[N]!;
      line.push(...up((t) => edge(1, start + (seat - start) * t)), ...legs[1]!.outer.slice(1), ...[...legs[1]!.inner].reverse(), ...legs[0]!.inner.slice(1), ...[...legs[0]!.outer].reverse(), ...up((t) => edge(0, seat + (start - seat) * t)).slice(1));
    }
  } else {
    // Wider round the chest than across the shoulders.
    const wide = (d: number) => 1.06 + (round - 1.06) * smooth(0, pitD, d), topD = (u: number) => { for (let d = -T * 0.32; d < T * 0.5; d += st) if (on(...out(u, d))) return d; return NaN; };
    const neck = [0, 1].map((s): P2 => { const g = s ? 1 : -1; let best: P2 = [g * W * 0.24, -T * 0.1], v = 1e9; for (let t = 0.14; t <= (full ? 0.38 : 0.6); t += 0.01) { const d = topD(g * W * t); if (Number.isNaN(d)) continue; const e = d + Math.abs(t - 0.24) * W * (full ? 0.5 : 0.12); if (e < v) { v = e; best = [g * W * t, d]; } } return best; });
    // Both sides of the neck sit at much the same height.
    const ny = clamp((neck[0]![1] + neck[1]![1]) / 2, -T * 0.24, T * 0.12), nx = clamp((neck[1]![0] - neck[0]![0]) / 2, W * 0.16, W * (full ? 0.38 : 0.5));
    // A front that was open closes right up to the collar.
    const nk = shut ? 1.2 : 1.06, nL: P2 = [-nx * nk, ny], nR: P2 = [nx * nk, ny], mid = topD(0), sway = shut ? shut.lean(neck[0]![0], neck[1]![0]) : 0, low = clamp(Number.isNaN(mid) ? ny + nx * 0.4 : mid, ny + nx * 0.18, shut ? ny + nx * 1.2 : ny + T * 0.42);
    M.neckL = nL; M.neckR = nR; M.neckF = [0, low];
    const tip = [0, 1].map((s): P2 => { const g = s ? 1 : -1, x = Math.max(Math.abs(sh[s]![0]), W * 0.42) + (full ? T * 0.05 : -W * 0.03); let d = topD(g * (x - T * 0.03)); if (!full) for (let k = x; k > nx * 1.25 && Number.isNaN(d); k -= st) d = topD(g * k); if (Number.isNaN(d) || Math.abs(d - ny) > T * 0.22) d = ny + T * 0.09; return [g * x * 1.06, clamp(d, ny + T * 0.02, ny + T * 0.2)]; });
    if (!full) tip.forEach((q, s) => { // The strap's own outer edge, at the height of the shoulder.
      const g = s ? 1 : -1, d0 = q[1] + T * 0.03, m = reach(g * nx * 1.15, d0, g, 0, W * 0.5, T * 0.02); q[0] = g * clamp(nx * 1.15 + m, nx * 1.2, Math.max(Math.abs(q[0]), nx * 1.25)) * 1.06; });
    const side = (s: number, d: number): P2 => [(s ? 1 : -1) * half(s, d) * wide(d), d], pit = [side(0, pitD), side(1, pitD)];
    M.pitL = pit[0]!; M.pitR = pit[1]!; M.hemL = side(0, end); M.hemR = side(1, end);
    const sleeve = (s: number) => {
      const g = s ? 1 : -1, [S, E, R] = arms[s]!, path: P2[] = [], len = [0], walk = (a: P2, b: P2) => { const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (T * 0.025))); for (let i = 0; i < n; i++) path.push(lerp2(a, b, i / n)); };
      walk(S, E); walk(E, R); path.push(R);
      for (let i = 1; i < path.length; i++) len.push(len[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
      let last = 3, miss = 0, off = false;
      for (let i = 0; i < path.length; i++) { if (on(...path[i]!)) { last = Math.max(3, i); miss = 0; } else if (away(...path[i]!)) { off = true; break; } else if (++miss > 6) break; }
      // Arms folded over each other: the cloth goes on after the hand that covers it.
      const low = path.slice(path.length >> 1).filter((q) => on(...q)).length / (path.length / 2);
      if (off || (low > 0.6 && path.slice(last + 3).some((q) => on(...q)))) last = path.length - 1;
      // An arm that points at the camera or is folded looks short; the lengths of a body put that right.
      const el = path.findIndex((q) => q[0] === E[0] && q[1] === E[1]), a0 = len[el]!, a1 = len[len.length - 1]! - a0, k0 = clamp(a0, T * 0.61, T * 0.7) / (a0 || 1), k1 = clamp(a1, T * 0.48, T * 0.56) / (a1 || 1);
      for (let i = 0; i < len.length; i++) len[i] = i <= el ? len[i]! * k0 : a0 * k0 + (len[i]! - a0) * k1;
      const r: number[] = [];
      const cross = (i: number): P2 => { const a = path[Math.max(0, i - 3)]!, b = path[Math.min(path.length - 1, i + 3)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let q: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; if ((q[0] * rt[0] + q[1] * rt[1]) * g - (q[0] * dn[0] + q[1] * dn[1]) * 0.7 < 0) q = [-q[0], -q[1]]; return q; };
      for (let i = 0; i <= last; i++) { const q = path[i]!, c = cross(i), m = (k: number) => { let x = 0; for (let j = 0; j < T * 0.2; j += st) { if (!on(q[0] + c[0] * k * j, q[1] + c[1] * k * j)) { if (j - x > T * 0.015) break; continue; } x = j; } return x; }; const o = m(1), n = m(-1); r.push(clamp((o + Math.min(n, o * 1.3)) / 2, T * 0.055, T * (0.17 - (0.07 * i) / path.length))); }
      const rs = smoothed(r, 4), all = len[last]!, wc = median(rs.slice(Math.floor(last * 0.7)));
      // Laid out: straight, half way between hanging and held out.
      const a = 0.8, dir: P2 = [g * Math.cos(a), Math.sin(a)], nor: P2 = [g * Math.sin(a), -Math.cos(a)], j0: P2 = [sh[s]![0] * 1.06, sh[s]![1]];
      const cuff: P2 = [j0[0] + dir[0] * all, j0[1] + dir[1] * all], R1 = wc * LIMB, top: P2 = [cuff[0] + nor[0] * R1, cuff[1] + nor[1] * R1], bot: P2 = [cuff[0] - nor[0] * R1, cuff[1] - nor[1] * R1];
      const poly: P2[] = [tip[s]!, top, bot, pit[s]!];
      strips.push({ poly, src: (u, d) => {
        const p: P2 = [u - j0[0], d - j0[1]], along = clamp(p[0] * dir[0] + p[1] * dir[1], 0, all), across = p[0] * nor[0] + p[1] * nor[1], t = along / all;
        let i = 1; while (i < last && len[i]! < along) i++;
        const f = clamp((along - len[i - 1]!) / (len[i]! - len[i - 1]! || 1), 0, 1), q = lerp2(path[i - 1]!, path[i]!, f), c = cross(i), big = (T * 0.2) * (1 - t) + R1 * t, v = clamp(across / big, -1, 1) * (rs[i - 1]! + (rs[i]! - rs[i - 1]!) * f) * 0.96;
        return [q[0] + c[0] * v, q[1] + c[1] * v];
      } });
      M['cuffTop' + (s ? 'R' : 'L')] = top; M['cuffBot' + (s ? 'R' : 'L')] = bot;
      return [top, bot] as const;
    };
    const cl = full ? sleeve(0) : null, cr = full ? sleeve(1) : null;
    const bodyTop: P2[] = [nL, [0, ny + nx * 0.14], nR, tip[1]!], right = up((t) => side(1, pitD + (end - pitD) * t)), left = up((t) => side(0, end + (pitD - end) * t));
    if (!full) { M.shoulderL = tip[0]!; M.shoulderR = tip[1]!; }
    // Armholes of a sleeveless top curve in below the shoulder.
    const hole = (s: number): P2[] => full ? [] : [0.3, 0.6, 0.85].map((t) => [tip[s]![0] + (pit[s]![0] - tip[s]![0]) * t ** 2.2, tip[s]![1] + (pit[s]![1] - tip[s]![1]) * t]);
    strips.push({ poly: [...bodyTop, ...hole(1), ...right, ...left, ...hole(0).reverse(), tip[0]!], src: (u, d) => { const v = u / wide(d); return out(shut ? shut.place(v + sway * (1 - smooth(low, low + T * 0.3, d)), d, half(v < 0 ? 0 : 1, Math.max(d, pitD))) : v, d); } });
    line.push(...bodyTop, ...(cr ?? []), ...hole(1), ...right, ...left, ...hole(0).reverse(), ...(cl ? [cl[1], cl[0]] : []), tip[0]!);
  }
  // Draw it: every point of the flat garment takes its colour from the same place on the wearer.
  const X = line.map((q) => q[0]), Y = line.map((q) => q[1]), x0 = Math.min(...X), y0 = Math.min(...Y), bw = Math.max(...X) - x0, bh = Math.max(...Y) - y0;
  if (![bw, bh].every((v) => Number.isFinite(v) && v > 8)) return null;
  const k = Math.min(size / Math.max(bw, bh) / 1.06, 2), pad = Math.max(bw, bh) * 0.03, OW = Math.round((bw + pad * 2) * k), OH = Math.round((bh + pad * 2) * k), to = (q: P2): P2 => [(q[0] - x0 + pad) * k, (q[1] - y0 + pad) * k];
  const flat = pic(OW, OH), good = new Float32Array(OW * OH), outline = line.map(to), whole = fill(outline, OW, OH);
  let seen = 0, area = 0;
  for (const s of strips) {
    const m = fill(s.poly.map(to), OW, OH);
    for (let i = 0; i < m.length; i++) if (m[i]) {
      const x = i % OW, y = (i - x) / OW, q = s.src((x + 0.5) / k + x0 - pad, (y + 0.5) / k + y0 - pad), fx = clamp(q[0], 0, w - 1.001), fy = clamp(q[1], 0, h - 1.001), a = fx | 0, b = fy | 0, u = fx - a, v = fy - b, o = (b * w + a) * 4;
      for (let c = 0; c < 3; c++) flat.data[i * 4 + c] = (photo.data[o + c]! * (1 - u) + photo.data[o + 4 + c]! * u) * (1 - v) + (photo.data[o + w * 4 + c]! * (1 - u) + photo.data[o + w * 4 + 4 + c]! * u) * v;
      flat.data[i * 4 + 3] = 255; good[i] = on(...q) ? 1 : 0;
    }
  }
  for (let i = 0; i < whole.length; i++) if (whole[i]) { area++; if (good[i]) seen++; }
  if (seen < area * 0.25) return null;
  const marks: Marks = {}; for (const [n, q] of Object.entries(M)) marks[n] = to(q);
  // Whatever hid the cloth, such as a hand, takes the colours next to it.
  const front = bleed(flat, good), soft = blur(Float32Array.from(good), OW, OH, 2, 1);
  for (let i = 0; i < good.length; i++) if (soft[i]! > 0.98) for (let c = 0; c < 3; c++) front.data[i * 4 + c] = flat.data[i * 4 + c]!;
  return { front, outline, marks, hidden: 1 - seen / area };
}
