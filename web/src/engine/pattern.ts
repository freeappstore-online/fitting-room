// Turns the cut-out shape of a garment photo into front and back panels sewn at the sides.
import Delaunator from 'delaunator';
import { layOut, type Sleeve } from './spread';
import { clamp } from './math';

export type Kind = 'top' | 'sleeveless' | 'dress' | 'strapdress' | 'trousers' | 'skirt';
export type P2 = [number, number];
/** Points on the garment, in photo pixels (y down). L and R are the photo's left and right. */
export type Marks = Record<string, P2>;
export const MARKS: Record<Kind, string[]> = {
  top: ['neckL', 'neckR', 'neckF', 'cuffTopL', 'cuffBotL', 'pitL', 'hemL', 'hemR', 'pitR', 'cuffBotR', 'cuffTopR'],
  dress: ['neckL', 'neckR', 'neckF', 'cuffTopL', 'cuffBotL', 'pitL', 'hemL', 'hemR', 'pitR', 'cuffBotR', 'cuffTopR'],
  sleeveless: ['neckL', 'neckR', 'neckF', 'shoulderL', 'pitL', 'hemL', 'hemR', 'pitR', 'shoulderR'],
  strapdress: ['neckL', 'neckR', 'neckF', 'shoulderL', 'pitL', 'hemL', 'hemR', 'pitR', 'shoulderR'],
  trousers: ['waistL', 'waistR', 'crotch', 'hemOutL', 'hemInL', 'hemInR', 'hemOutR'],
  skirt: ['waistL', 'waistR', 'hemL', 'hemR'],
};

/** Outline of the largest solid shape in a mask, clockwise on screen, holes ignored. */
export function trace(mask: Float32Array, w: number, h: number, cut = 0.5): P2[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]! > cut;
  const seen = new Uint8Array(w * h);
  let best: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || mask[s]! <= cut) continue;
    const st = [s], got: number[] = [];
    seen[s] = 1;
    while (st.length) {
      const o = st.pop()!, x = o % w;
      got.push(o);
      for (const p of [x ? o - 1 : -1, x < w - 1 ? o + 1 : -1, o - w, o + w]) if (p >= 0 && p < w * h && !seen[p] && mask[p]! > cut) { seen[p] = 1; st.push(p); }
    }
    if (got.length > best.length) best = got;
  }
  if (best.length < 20) return [];
  const keep = new Uint8Array(w * h);
  for (const o of best) keep[o] = 1;
  const k = (x: number, y: number) => on(x, y) && keep[y * w + x] === 1;
  // Walk the pixel edges with the shape on the right-hand side.
  let start = best.reduce((a, b) => Math.min(a, b));
  let x = start % w, y = Math.floor(start / w), d = 0;
  const x0 = x, y0 = y, out: P2[] = [];
  const step = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  // The two pixels ahead of a corner, left and right of the heading.
  const ahead = [[[0, -1], [0, 0]], [[0, 0], [-1, 0]], [[-1, 0], [-1, -1]], [[-1, -1], [0, -1]]] as const;
  for (let n = 0; n < 4 * w * h; n++) {
    out.push([x, y]);
    x += step[d]![0]; y += step[d]![1];
    const [l, r] = ahead[d]!;
    if (k(x + l[0], y + l[1])) d = (d + 3) % 4; else if (!k(x + r[0], y + r[1])) d = (d + 1) % 4;
    if (x === x0 && y === y0) break;
  }
  void start;
  return out;
}
/** Tidies a cut-out: takes off thin bits such as hanger hooks and clips, and opens closed gaps between sleeve and side or between the legs. */
export function tidy(mask: Float32Array, w: number, h: number): Float32Array {
  const n = w * h, on = Uint8Array.from(mask, (v) => (v > 0.5 ? 1 : 0));
  let count = 0;
  for (const v of on) count += v;
  const r = Math.max(1, Math.round(Math.sqrt(count) * 0.022));
  // Distance to the other side by two sweeps, good enough for shrinking and growing.
  const near = (a: Uint8Array, v: number) => {
    const d = new Float32Array(n), at = (o: number, ok: boolean, e: number) => (ok ? d[o]! + e : v ? 1e6 : 1);
    for (let o = 0; o < n; o++) { const x = o % w; d[o] = a[o] === v ? 0 : Math.min(at(o - 1, x > 0, 1), at(o - w, o >= w, 1), at(o - w - 1, x > 0 && o >= w, 1.414), at(o - w + 1, x < w - 1 && o >= w, 1.414)); }
    for (let o = n - 1; o >= 0; o--) { const x = o % w; if (d[o]) d[o] = Math.min(d[o]!, at(o + 1, x < w - 1, 1), at(o + w, o < n - w, 1), at(o + w + 1, x < w - 1 && o < n - w, 1.414), at(o + w - 1, x > 0 && o < n - w, 1.414)); }
    return d;
  };
  const core = Uint8Array.from(near(on, 0), (d) => (d > r ? 1 : 0)), back = near(core, 1);
  const out = Float32Array.from(mask, (v, o) => (back[o]! <= r + 1.6 ? v : 0));
  // Closed gaps: background that does not reach the picture's edge.
  const seen = new Uint8Array(n), fill = (s: number) => { const st = [s], got: number[] = []; seen[s] = 1; while (st.length) { const o = st.pop()!, x = o % w; got.push(o); for (const p of [x ? o - 1 : -1, x < w - 1 ? o + 1 : -1, o - w, o + w]) if (p >= 0 && p < n && !seen[p] && out[p]! <= 0.5) { seen[p] = 1; st.push(p); } } return got; };
  for (let o = 0; o < n; o++) { const x = o % w; if ((x === 0 || x === w - 1 || o < w || o >= n - w) && !seen[o] && out[o]! <= 0.5) fill(o); }
  for (let o = 0; o < n; o++) if (!seen[o] && out[o]! <= 0.5) {
    const got = fill(o), top = Math.floor(got[0]! / w), low = got.reduce((a, b) => Math.max(a, b)), len = Math.floor(low / w) - top;
    if (got.length < count * 0.0008 || len < Math.sqrt(count) * 0.1) continue;
    // Cut straight down from the bottom of the gap if the way out is short.
    const x = low % w; let y = Math.floor(low / w), e = y;
    while (e < h && !(seen[e * w + x] && e > y + 1 && out[e * w + x]! <= 0.5)) e++;
    if (e - y > Math.max(len * 0.8, Math.sqrt(count) * 0.12)) continue;
    for (; y < Math.min(e + 1, h); y++) for (const q of [-1, 0, 1]) if (x + q >= 0 && x + q < w) out[y * w + x + q] = 0;
  }
  return out;
}
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Smooths and evenly resamples a closed outline. */
export function resample(p: P2[], gap: number, soft = 2): P2[] {
  let q = p;
  for (let n = 0; n < soft; n++) q = q.map((_, i) => { const a = q[(i + q.length - 1) % q.length]!, b = q[i]!, c = q[(i + 1) % q.length]!; return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4]; });
  return along([...q, q[0]!], gap).slice(0, -1);
}
/** Evenly spaced points along an open line, both ends kept. */
export function along(p: P2[], gap: number): P2[] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1]! + dist(p[i - 1]!, p[i]!));
  const L = s[s.length - 1]!, n = Math.max(1, Math.round(L / gap)), o: P2[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const t = (L * i) / n;
    while (j < p.length - 2 && s[j + 1]! < t) j++;
    const f = clamp((t - s[j]!) / (s[j + 1]! - s[j]! || 1), 0, 1), a = p[j]!, b = p[j + 1]!;
    o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return o;
}
const area = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const inside = (p: P2[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i]!, b = p[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
};
const nearest = (p: P2[], q: P2) => { let b = 0, d = 1e18; p.forEach((a, i) => { const e = dist(a, q); if (e < d) { d = e; b = i; } }); return b; };

/** Pockets between a shape and its convex hull: where they start and end, and the deepest point. */
function pockets(p: P2[]) {
  const n = p.length, idx = [...p.keys()].sort((a, b) => p[a]![0] - p[b]![0] || p[a]![1] - p[b]![1]);
  const half = (o: number[]) => { const h: number[] = []; for (const c of o) { while (h.length > 1) { const a = p[h[h.length - 2]!]!, b = p[h[h.length - 1]!]!, q = p[c]!; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break; h.pop(); } h.push(c); } h.pop(); return h; };
  const h = [...half(idx), ...half([...idx].reverse())].sort((a, b) => a - b);
  return h.map((a, i) => {
    const b = h[(i + 1) % h.length]!, A = p[a]!, B = p[b]!, L = dist(A, B) || 1;
    let deep = 0, at = a;
    for (let j = a; j !== b; j = (j + 1) % n) { const q = p[j]!, d = Math.abs((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0])) / L; if (d > deep) { deep = d; at = j; } }
    return { a, b, at, deep };
  });
}
/** First guess at the points on the garment; the person can drag them afterwards. */
export function guessMarks(kind: Kind, outline: P2[]): Marks {
  const p = resample(outline, Math.max(2, Math.sqrt(Math.abs(area(outline))) / 90));
  if (area(p) < 0) p.reverse(); // clockwise on screen (y down): top edge runs left to right
  const n = p.length, X = p.map((q) => q[0]), Y = p.map((q) => q[1]);
  const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), W = x1 - x0, H = y1 - y0;
  const cx = (() => { let s = 0, a = 0; for (let i = 0; i < n; i++) { const u = p[i]!, v = p[(i + 1) % n]!, c = u[0] * v[1] - v[0] * u[1]; s += (u[0] + v[0]) * c; a += c; } return s / (3 * a); })();
  const far = (dx: number, dy: number, ok: (q: P2) => boolean = () => true) => p.reduce((b, q) => (ok(q) && q[0] * dx + q[1] * dy > b[0] * dx + b[1] * dy ? q : b), p.find(ok) ?? p[0]!);
  const pk = pockets(p), mid = (k: (typeof pk)[number]) => p[k.at]!;
  const row = (y: number): [number, number] => { const xs: number[] = []; for (let i = 0; i < n; i++) { const a = p[i]!, b = p[(i + 1) % n]!; if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); } return xs.length ? [Math.min(...xs), Math.max(...xs)] : [cx - W / 4, cx + W / 4]; };
  const wl = row(y0 + H * 0.06), ww = wl[1] - wl[0], wm = (wl[0] + wl[1]) / 2;
  if (kind === 'trousers') {
    // The seat is about 0.72 of the waistband's width deep; a gap between the legs that starts near there is the crotch itself.
    const rise = clamp(ww * 0.75, H * 0.2, H * 0.72), legs = pk.filter((k) => p[k.a]![1] > y0 + H * 0.6 && p[k.b]![1] > y0 + H * 0.6 && Math.abs(mid(k)[0] - wm) < W * 0.28 && k.deep > H * 0.04).sort((a, b) => b.deep - a.deep)[0];
    const gapY = legs ? mid(legs)[1] - y0 : 1e9, crotch: P2 = legs && gapY < Math.max(rise * 1.45, H * 0.42) ? mid(legs) : [wm, y0 + rise];
    const split = legs ? mid(legs)[0] : wm, foot = legs ? (p[legs.a]![0] + p[legs.b]![0]) / 2 : wm + (cx - wm) * 0.5;
    const leg = (s: number): [P2, P2] => {
      const mine = p.filter((q) => q[1] > y0 + H * 0.55 && (q[0] - foot) * s > -1), to = (dx: number) => mine.reduce((b, q) => (q[0] * dx + q[1] > b[0] * dx + b[1] ? q : b), mine[0] ?? [foot, y1]);
      const out = to(s * 0.9), inn = to(-s * 0.7), low = Math.max(out[1], inn[1]);
      // Legs lying together share the middle.
      return [out, legs || Math.abs(inn[0] - foot) < W * 0.12 ? inn : [foot + s * 0.5, low]];
    };
    const [oL, iL] = leg(-1), [oR, iR] = leg(1);
    return { waistL: far(-0.55, -1), waistR: far(0.55, -1), crotch, hemOutL: oL, hemInL: iL, hemInR: iR, hemOutR: oR };
  }
  if (kind === 'skirt') return { waistL: far(-0.35, -1), waistR: far(0.35, -1), hemL: far(-0.8, 1), hemR: far(0.8, 1) };
  // Middle and width of the body part, from rows below the sleeves' start where the runs hold the middle.
  const runAt = (y: number, x: number): [number, number] | null => { const xs: number[] = []; for (let i = 0; i < n; i++) { const a = p[i]!, b = p[(i + 1) % n]!; if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); } xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i]! <= x && xs[i + 1]! >= x) return [xs[i]!, xs[i + 1]!]; return null; };
  const isDress = kind === 'dress' || kind === 'strapdress', from = isDress ? 0.28 : 0.5, to = isDress ? 0.45 : 0.85, runs: [number, number][] = [];
  for (let t = from; t <= to; t += 0.05) { const r = runAt(y0 + H * t, cx); if (r) runs.push(r); }
  runs.sort((a, b) => a[1] - a[0] - (b[1] - b[0]));
  const body = runs[Math.floor(runs.length * 0.3)] ?? [cx - W * 0.3, cx + W * 0.3], bw = body[1] - body[0], bx = (body[0] + body[1]) / 2;
  const topAt = (x: number): P2 => { let y = 1e9; for (let i = 0; i < n; i++) { const a = p[i]!, b = p[(i + 1) % n]!; if (a[0] <= x !== b[0] <= x) y = Math.min(y, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])); } return [x, y]; };
  const m: Marks = {}, peak = (s: number): P2 => { let best: P2 = topAt(bx + s * bw * 0.17), v = 1e9; for (let t = 0.09; t < 0.3; t += 0.01) { const q = topAt(bx + s * bw * t), e = q[1] + Math.abs(t - 0.17) * bw * 0.28; if (e < v) { v = e; best = q; } } return best; };
  m.neckL = peak(-1); m.neckR = peak(1);
  // A hood is left out: the neck points go where it meets the shoulders.
  const hood = ([-1, 1] as const).map((s) => pk.filter((k) => { const q = mid(k), d = (q[0] - bx) * s; return d > bw * 0.06 && d < bw * 0.4 && q[1] - y0 > bw * 0.22 && q[1] < y0 + H * 0.45 && k.deep > bw * 0.04; }).sort((a, b) => b.deep - a.deep)[0]);
  if (hood[0] && hood[1]) { m.neckL = mid(hood[0]); m.neckR = mid(hood[1]); }
  const nw = m.neckR[0] - m.neckL[0], top = (m.neckL[1] + m.neckR[1]) / 2;
  // A collar or polo neck stands well above the shoulders; its front hardly dips.
  const rise = (topAt(m.neckL[0] - bw * 0.09)[1] + topAt(m.neckR[0] + bw * 0.09)[1]) / 2 - top;
  m.neckF = [(m.neckL[0] + m.neckR[0]) / 2, Math.max(top + (rise > bw * 0.075 ? 0.2 : 0.42) * nw, topAt((m.neckL[0] + m.neckR[0]) / 2)[1] + 1)];
  const sleeve = (left: boolean) => {
    const s = left ? -1 : 1, side = pk.filter((k) => (mid(k)[0] - bx) * s > bw * 0.22 && mid(k)[1] > y0 + H * 0.12 && k.deep > Math.min(W, H) * 0.03 && Math.max(p[k.a]![1], p[k.b]![1]) > y0 + H * 0.5).sort((a, b) => b.deep - a.deep)[0];
    return side;
  };
  const full = kind === 'top' || kind === 'dress';
  for (const S of ['L', 'R'] as const) {
    const left = S === 'L', s = left ? -1 : 1, k = sleeve(left);
    if (full) {
      if (k) {
        // Left side, clockwise: hem, armpit, cuff. Right side: cuff, armpit, hem.
        const hem = left ? k.a : k.b, dir = left ? 1 : -1;
        let cuff = left ? k.b : k.a, inner = cuff, bulge = 0;
        const tip = cuff;
        m['pit' + S] = mid(k);
        // A cuff's lower corner can sit inside the pocket, off the straight line from armpit to sleeve end.
        { const A = mid(k), C = p[cuff]!, L = dist(A, C) || 1; let far1 = 0, at1 = cuff; for (let i = k.at; i !== cuff; i = (i + dir + n) % n) { const d = Math.abs((C[0] - A[0]) * (p[i]![1] - A[1]) - (C[1] - A[1]) * (p[i]![0] - A[0])) / L; if (d > far1) { far1 = d; at1 = i; } } inner = at1; bulge = far1 / L; if (bulge > 0.13) cuff = at1; }
        m['cuffBot' + S] = p[cuff]!;
        let best = p[hem]!;
        for (let i = k.at; i !== hem; i = (i - dir + n) % n) if ((p[i]![0] - best[0]) * s * 0.7 + p[i]![1] - best[1] > 0) best = p[i]!;
        m['hem' + S] = best;
        // The other end of the cuff: the sharpest corner within a sleeve's width further on.
        const cb = p[cuff]!, gap = dist(p[0]!, p[1]!);
        let bestT = cuff, score = -1e9;
        for (let j = 1; j < n / 4; j++) {
          const i = (cuff + dir * j + n) % n, q = p[i]!, e = dist(q, cb), t = 5;
          if (e < Math.min(W, H) * 0.06) continue;
          if (e > Math.min(W, H) * 0.42 || (q[0] - m.neckL![0]) * s > 0 !== (cb[0] - m.neckL![0]) * s > 0) break;
          const a = p[(i - dir * t + n) % n]!, b = p[(i + dir * t + n) % n]!;
          const u = [q[0] - a[0], q[1] - a[1]] as const, v = [b[0] - q[0], b[1] - q[1]] as const;
          const bend = Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1), -1, 1));
          const val = bend - (j * gap) / Math.min(W, H) * 1.6;
          if (val > score) { score = val; bestT = i; }
        }
        m['cuffTop' + S] = p[bestT]!;
        // Both points on one tip of a short sleeve: that tip is the upper corner, and the lower one is near the armpit.
        const long = dist(mid(k), p[tip]!);
        if (cuff === tip && p[tip]![1] < mid(k)[1] && dist(p[bestT]!, cb) < bw * 0.2 && long < bw * 0.75) {
          if (bulge < 0.04) for (inner = k.at; inner !== tip && dist(p[inner]!, mid(k)) < long * 0.12;) inner = (inner + dir + n) % n;
          if (dist(p[inner]!, cb) > bw * 0.07) { m['cuffTop' + S] = p[tip]!; m['cuffBot' + S] = p[inner]!; }
        }
      } else {
        // The sleeve lies against the side: guess where it starts and let the pattern cut it free.
        const y = top + bw * 0.5, x = bx + s * bw * 0.4, lowAt = (u: number): P2 => { const r = p.filter((q) => Math.abs(q[0] - u) < W * 0.03).reduce((a, q) => Math.max(a, q[1]), 0); return [u, r]; };
        m['pit' + S] = [x, y]; m['hem' + S] = lowAt(bx + s * bw * 0.39); m['cuffBot' + S] = lowAt(bx + s * bw * 0.41); m['cuffTop' + S] = far(s, 0.6);
      }
    } else {
      // Outwards from the neck point: the strap ends where the outline turns down, the armhole where the side stops widening.
      const nk = m[left ? 'neckL' : 'neckR']!, i0 = nearest(p, nk), dir = left ? -1 : 1, deep = Math.min(bw * 0.62, H * 0.42);
      let sh = i0, pit = i0, wide = 0;
      const pts: number[] = [];
      for (let j = 0; j < n / 2; j++) { const i = (i0 + dir * j + n * 2) % n; if (p[i]![1] > y0 + deep) break; pts.push(i); }
      for (const i of pts) if (p[i]![1] - nk[1] < Math.abs(p[i]![0] - nk[0]) * 0.75 + bw * 0.015 && Math.abs(p[i]![0] - nk[0]) < bw * 0.3) sh = i;
      const low = pts.filter((i) => p[i]![1] > nk[1] + bw * 0.36);
      for (const i of low) wide = Math.max(wide, (p[i]![0] - bx) * s);
      pit = low.find((i) => (p[i]![0] - bx) * s > wide * 0.965) ?? low[low.length - 1] ?? i0;
      if (sh === i0) sh = (i0 + dir * 2 + n) % n;
      m['shoulder' + S] = p[sh]!; m['pit' + S] = p[pit]!; m['hem' + S] = far(s * 0.7, 1);
    }
  }
  // An armpit found far too low means the sleeve touches the side: move it up to where armpits are.
  if (full) for (const S of ['L', 'R']) {
    const wide = Math.min(m.hemR![0] - m.hemL![0], bw), want = top + wide * 0.6;
    if (m['pit' + S]![1] > top + wide * 0.95 && kind === 'top') m['pit' + S] = [m['pit' + S]![0] + (bx - m['pit' + S]![0]) * 0.02, want];
  }
  return m;
}

/** Why a garment can't be sewn: its points are mixed up, or they make it far too big. */
export type Fault = 'points' | 'size';
export class Misfit extends Error { constructor(readonly fault: Fault) { super(fault); } }
export interface Pattern {
  kind: Kind;
  /** Simulated points, flat, in cm: x across (wearer's left is +x), y up, z = +1 front, -1 back, 0 seam. */
  flat: Float32Array; side: Int8Array;
  /** Drawn points: which simulated point each uses, and its place in the photo (0..1, y down). */
  draw: Uint16Array; uv: Float32Array; back: Uint8Array;
  tri: Uint16Array;
  /** Distance to the nearest open edge, cm, for each simulated point. */
  edge: Float32Array;
  /** Marks in cm, in the same frame. */
  cm: Record<string, P2>;
  /** 1 for seam points on a sleeve. */
  seam: Uint8Array;
  /** Edges in cm, from the top down: outer and inner sides, shoulder lines and underarms. */
  lines: Record<string, P2[]>;
}
/** Builds the sewn pattern. `cmPerPx` gives its real size; `gap` is the mesh spacing in cm. */
export function makePattern(kind: Kind, outline: P2[], given: Marks, picW: number, picH: number, cmPerPx: number, gap = 1.6): Pattern {
  const O = resample(outline, Math.max(1, (0.35 * gap) / cmPerPx), 3);
  if (area(O) < 0) O.reverse();
  const step = (0.35 * gap) / cmPerPx, marks: Marks = { ...given };
  // Points in the wrong place can ask for a garment as big as a house, which would stop a phone.
  const wideCm = (Math.max(...O.map((q) => q[0])) - Math.min(...O.map((q) => q[0]))) * cmPerPx, highCm = (Math.max(...O.map((q) => q[1])) - Math.min(...O.map((q) => q[1]))) * cmPerPx;
  if (!(Math.max(wideCm, highCm) < 280)) throw new Misfit('size');
  /** Replaces the outline between two points (clockwise) with straight cuts through m. */
  const slit = (fromK: string, mK: string, toK: string) => {
    const from = marks[fromK]!, m = marks[mK]!, to = marks[toK]!, len = O.length, a = nearest(O, from), b0 = nearest(O, to), min = 1.5 / cmPerPx, A = O[a]!;
    let b = (b0 - a + len) % len > len / 2 ? a : b0;
    // Leave at least a finger's width between the two cut edges.
    for (let n = 0; dist(A, O[b]!) < min && n < 12; n++) b = (b + 1) % len;
    const B = O[b]!;
    marks[fromK] = A; marks[toK] = B;
    const line = [...along([A, m], step), ...along([m, B], step).slice(1)];
    for (let i = b + 1; i % len !== a && i < b + len; i++) line.push(O[i % len]!);
    O.splice(0, len, ...line);
  };
  const buried = (q: P2) => dist(O[nearest(O, q)]!, q) > 3 / cmPerPx && inside(O, q[0], q[1]);
  // Legs or sleeves lying against each other or the body in the photo are cut free.
  if (kind === 'trousers' && buried(marks.crotch!)) slit('hemInR', 'crotch', 'hemInL');
  if (kind === 'top' || kind === 'dress') { if (buried(marks.pitR!)) slit('cuffBotR', 'pitR', 'hemR'); if (buried(marks.pitL!)) slit('hemL', 'pitL', 'cuffBotL'); }
  if (marks.neckL) {
    // Anything tall above the neck points, a hood or a hanger's hook, is cut off.
    const a = nearest(O, marks.neckL), b = nearest(O, marks.neckR!), len = O.length, y = Math.min(O[a]![1], O[b]![1]);
    let up = 0;
    for (let i = a; i % len !== b; i++) up = Math.max(up, y - O[i % len]![1]);
    if (up * cmPerPx > 9) { const line = along([O[a]!, [(O[a]![0] + O[b]![0]) / 2, (O[a]![1] + O[b]![1]) / 2 + 1.5 / cmPerPx], O[b]!], step), rest: P2[] = []; for (let i = b + 1; i % len !== a; i++) rest.push(O[i % len]!); O.splice(0, len, ...line, ...rest); }
  }
  let n = O.length;
  const at: Record<string, number> = {}, order = (kind === 'top' || kind === 'dress' ? ['neckL', 'neckR', 'cuffTopR', 'cuffBotR', 'pitR', 'hemR', 'hemL', 'pitL', 'cuffBotL', 'cuffTopL'] : kind === 'trousers' ? ['waistL', 'waistR', 'hemOutR', 'hemInR', 'crotch', 'hemInL', 'hemOutL'] : kind === 'skirt' ? ['waistL', 'waistR', 'hemR', 'hemL'] : ['neckL', 'neckR', 'shoulderR', 'pitR', 'hemR', 'hemL', 'pitL', 'shoulderL']);
  const place = () => { n = O.length; for (const k of order) at[k] = nearest(O, marks[k]!); };
  // Marks must follow each other clockwise round the garment.
  const steps = () => order.map((k) => (at[k]! - at[order[0]!]! + n) % n);
  const tidyOrder = () => { const s = steps(); return s.every((v, i) => !i || v > s[i - 1]!); };
  place();
  if (kind === 'trousers' && (!tidyOrder() || dist(O[at.hemInR!]!, O[at.hemInL!]!) < 1 / cmPerPx)) {
    const a = marks.waistL!, b = marks.waistR!, w = dist(a, b), y = (a[1] + b[1]) / 2, low = Math.max(marks.hemOutL![1], marks.hemOutR![1]), x = (marks.hemOutL![0] + marks.hemOutR![0]) / 2;
    marks.crotch = [(a[0] + b[0]) / 2, Math.min(y + w * 0.72, y + (low - y) * 0.75)];
    marks.hemInR = [x + 1.2 / cmPerPx, low]; marks.hemInL = [x - 1.2 / cmPerPx, low];
    slit('hemInR', 'crotch', 'hemInL'); place();
  }
  if (!tidyOrder()) { const s = steps(); for (let i = 1; i < s.length; i++) { s[i] = Math.min(Math.max(s[i]!, s[i - 1]! + 3), n - 3 * (s.length - i)); at[order[i]!] = (at[order[0]!]! + s[i]!) % n; } }
  // An armpit or crotch belongs at the very end of its gap.
  const deepest = (k: string, a: string, b: string) => {
    const w = Math.round(9 / cmPerPx / (dist(O[0]!, O[1]!) || 1)), A = O[at[a]!]!, B = O[at[b]!]!, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, c = at[k]!;
    let best = -1, q = c;
    // It has to stay between the points before and after it, or the garment would be sewn across itself.
    const all = (at[b]! - at[a]! + n) % n;
    for (let i = c - w; i <= c + w; i++) { const j = (i + 2 * n) % n, on = (j - at[a]! + n) % n; if (on < 2 || on > all - 2) continue; const d = dist(O[j]!, [mx, my]); if (d > best && dist(O[j]!, O[c]!) < 9 / cmPerPx) { best = d; q = j; } }
    at[k] = q;
  };
  if (kind === 'trousers') deepest('crotch', 'hemInR', 'hemInL');
  else if (kind === 'top' || kind === 'dress') { const long = (S: string) => dist(marks['pit' + S]!, marks['cuffBot' + S]!) * cmPerPx > 18; if (long('R')) deepest('pitR', 'cuffBotR', 'hemR'); if (long('L')) deepest('pitL', 'hemL', 'cuffBotL'); }
  const run = (a: string, b: string): P2[] => { const r: P2[] = []; for (let i = at[a]!; ; i = (i + 1) % n) { r.push(O[i]!); if (i === at[b]!) break; } return r; };
  // Sleeves that hang down over the body are laid out to the side first.
  const laid: Sleeve[] = [];
  if (kind === 'top' || kind === 'dress') for (const S of ['R', 'L'] as const) {
    const right = S === 'R', outer = right ? run('neckR', 'cuffTopR') : run('cuffTopL', 'neckL').reverse(), under = right ? run('cuffBotR', 'pitR').reverse() : run('pitL', 'cuffBotL'), l = layOut(outer, under, right ? 1 : -1, cmPerPx, step);
    if (!l) continue;
    for (const k of order) marks[k] = O[at[k]!]!;
    const pit = marks['pit' + S]!, tip = outer[l.tip]!, rest: P2[] = [];
    // Clockwise, the right sleeve runs from shoulder to armpit and the left one back.
    const a = O.indexOf(right ? tip : pit), b = O.indexOf(right ? pit : tip); for (let i = b; ; i = (i + 1) % n) { rest.push(O[i]!); if (i === a) break; }
    O.splice(0, n, ...rest, ...(right ? l.line : [...l.line].reverse()));
    marks['cuffTop' + S] = l.top; marks['cuffBot' + S] = l.bot; laid.push(l); place();
  }
  const inPhoto = (q: P2): P2 => { for (const l of laid) { const p = l.from(q); if (p) return p; } return q; };
  // Clockwise edges on screen, each open or sewn.
  type Edge = [string, string, boolean];
  const T: Edge[] = kind === 'trousers'
    ? [['waistL', 'waistR', true], ['waistR', 'hemOutR', false], ['hemOutR', 'hemInR', true], ['hemInR', 'crotch', false], ['crotch', 'hemInL', false], ['hemInL', 'hemOutL', true], ['hemOutL', 'waistL', false]]
    : kind === 'skirt' ? [['waistL', 'waistR', true], ['waistR', 'hemR', false], ['hemR', 'hemL', true], ['hemL', 'waistL', false]]
      : kind === 'top' || kind === 'dress'
        ? [['neckL', 'neckR', true], ['neckR', 'cuffTopR', false], ['cuffTopR', 'cuffBotR', true], ['cuffBotR', 'pitR', false], ['pitR', 'hemR', false], ['hemR', 'hemL', true], ['hemL', 'pitL', false], ['pitL', 'cuffBotL', false], ['cuffBotL', 'cuffTopL', true], ['cuffTopL', 'neckL', false]]
        : [['neckL', 'neckR', true], ['neckR', 'shoulderR', false], ['shoulderR', 'pitR', true], ['pitR', 'hemR', false], ['hemR', 'hemL', true], ['hemL', 'pitL', false], ['pitL', 'shoulderL', true], ['shoulderL', 'neckL', false]];
  const mids = kind === 'trousers' || kind === 'skirt' ? ['waistL', 'waistR'] : ['neckL', 'neckR'];
  const ox = (O[at[mids[0]!]!]![0] + O[at[mids[1]!]!]![0]) / 2, oy = (O[at[mids[0]!]!]![1] + O[at[mids[1]!]!]![1]) / 2;
  // The photo's left is the wearer's right when the front faces up.
  const cm = (q: P2): P2 => [(q[0] - ox) * cmPerPx, -(q[1] - oy) * cmPerPx];
  const flat: number[] = [], side: number[] = [], open: { q: P2; s: number }[] = [];
  const seam: number[] = [], addP = (q: P2, s: number, on = 0) => { flat.push(q[0], q[1], 0); side.push(s); seam.push(on); return side.length - 1; };
  const F: { id: number; q: P2 }[] = [], B: { id: number; q: P2 }[] = [];
  const corner = new Map<string, number>();
  for (const [a, b, isOpen] of T) {
    if (a === b || at[a] === at[b]) continue;
    const line = along(run(a, b), gap / cmPerPx);
    const slv = /cuff/.test(a + b) ? 1 : 0, id0 = corner.get(a) ?? addP(cm(line[0]!), 0, /cuff/.test(a) ? 1 : 0);
    corner.set(a, id0);
    F.push({ id: id0, q: line[0]! }); B.push({ id: id0, q: line[0]! });
    if (!isOpen) for (const q of line.slice(1, -1)) { const id = addP(cm(q), 0, slv); F.push({ id, q }); B.push({ id, q }); }
    else {
      let front = line;
      if (a === 'neckL') {
        // The front neckline dips to its mark; the photo's own top edge is the back neckline.
        const l = line[0]!, r = line[line.length - 1]!, m = marks.neckF!, c: P2[] = [];
        const dip = (m[1] - (l[1] + r[1]) / 2), mx = m[0];
        for (let i = 0; i <= 24; i++) { const t = i / 24, x = t < 0.5 ? l[0] + (mx - l[0]) * 2 * t : mx + (r[0] - mx) * (2 * t - 1), u = Math.abs(2 * t - 1); c.push([x, l[1] + (r[1] - l[1]) * t + dip * (1 - u ** (marks.neckV ? 1.2 : 2.4))]); }
        front = along(c, gap / cmPerPx);
      }
      for (const q of front.slice(1, -1)) F.push({ id: addP(cm(q), 1, slv), q });
      for (const q of line.slice(1, -1)) B.push({ id: addP(cm(q), -1, slv), q });
      for (const q of front) open.push({ q: cm(q), s: 1 });
      for (const q of line) open.push({ q: cm(q), s: -1 });
    }
  }
  const draw: number[] = [], uv: number[] = [], back: number[] = [], tri: number[] = [];
  for (const [ring, s] of [[F, 1], [B, -1]] as const) {
    const poly = ring.map((r) => cm(r.q)), pts = [...poly], ids = ring.map((r) => r.id);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const rh = gap * 0.866;
    for (let j = 0, y = y1 - rh * 0.5; y > y0; y -= rh, j++) for (let x = x0 + (j % 2 ? gap / 2 : 0); x < x1; x += gap) {
      if (!inside(poly, x, y)) continue;
      let ok = true;
      for (let i = 0; i < poly.length && ok; i++) { const a = poly[i]!, b = poly[(i + 1) % poly.length]!, dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < gap * 0.55) ok = false; }
      if (!ok) continue;
      pts.push([x, y]); ids.push(addP([x, y], s));
    }
    const base = draw.length;
    // The rim takes its colour from slightly inside the cut-out, so that no floor shows along the seams.
    const m = poly.length, inset = 0.45, look = pts.map((q, i): P2 => {
      if (i >= m) return q;
      const a = poly[(i + m - 1) % m]!, b = poly[(i + 1) % m]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = ((b[1] - a[1]) / l) * inset, ny = (-(b[0] - a[0]) / l) * inset;
      return inside(poly, q[0] + nx, q[1] + ny) ? [q[0] + nx, q[1] + ny] : inside(poly, q[0] - nx, q[1] - ny) ? [q[0] - nx, q[1] - ny] : q;
    });
    pts.forEach((_, i) => { const q = look[i]!; draw.push(ids[i]!); const at = inPhoto([q[0] / cmPerPx + ox, -q[1] / cmPerPx + oy]); uv.push(at[0] / picW, at[1] / picH); back.push(s < 0 ? 1 : 0); });
    const d = Delaunator.from(pts).triangles;
    for (let i = 0; i < d.length; i += 3) {
      const a = d[i]!, b = d[i + 1]!, c = d[i + 2]!, A = pts[a]!, Bq = pts[b]!, C = pts[c]!;
      const ar = (Bq[0] - A[0]) * (C[1] - A[1]) - (Bq[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(ar) < 0.02 * gap * gap || !inside(poly, (A[0] + Bq[0] + C[0]) / 3, (A[1] + Bq[1] + C[1]) / 3)) continue;
      // Front faces +z, back faces -z.
      if (ar > 0 === s > 0) tri.push(base + a, base + b, base + c); else tri.push(base + a, base + c, base + b);
    }
  }
  // Panels that cover only a little of the cut-out would leave the person looking undressed.
  { let got = 0; for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [draw[tri[i]!]! * 3, draw[tri[i + 1]!]! * 3, draw[tri[i + 2]!]! * 3]; got += Math.abs((flat[b]! - flat[a]!) * (flat[c + 1]! - flat[a + 1]!) - (flat[b + 1]! - flat[a + 1]!) * (flat[c]! - flat[a]!)) / 2; } if (!(got > Math.abs(area(O)) * cmPerPx ** 2 * 1.2)) throw new Misfit('points'); }
  const N = side.length, edge = new Float32Array(N);
  // A panel has its own edges: a front cut in a deep V leaves the back whole.
  for (let i = 0; i < N; i++) { let d = 1e9; for (const { q, s } of open) if (s !== -side[i]!) d = Math.min(d, (q[0] - flat[i * 3]!) ** 2 + (q[1] - flat[i * 3 + 1]!) ** 2); edge[i] = Math.sqrt(d); }
  const cms: Record<string, P2> = {};
  for (const k of MARKS[kind]) cms[k] = cm(k === 'neckF' ? marks[k]! : O[at[k]!]!);
  const lines: Record<string, P2[]> = {};
  // Edges run from top to bottom.
  if (kind === 'trousers') { lines.outR = run('waistR', 'hemOutR').map(cm); lines.outL = run('hemOutL', 'waistL').map(cm).reverse(); lines.inR = run('hemInR', 'crotch').map(cm).reverse(); lines.inL = run('crotch', 'hemInL').map(cm); }
  else if (kind === 'skirt') { lines.outR = run('waistR', 'hemR').map(cm); lines.outL = run('hemL', 'waistL').map(cm).reverse(); }
  else {
    const slv = kind === 'top' || kind === 'dress';
    lines.outR = run('pitR', 'hemR').map(cm); lines.outL = run('hemL', 'pitL').map(cm).reverse();
    lines.topR = run('neckR', slv ? 'cuffTopR' : 'shoulderR').map(cm); lines.topL = run(slv ? 'cuffTopL' : 'shoulderL', 'neckL').map(cm).reverse();
    if (slv) { lines.underR = run('cuffBotR', 'pitR').map(cm).reverse(); lines.underL = run('pitL', 'cuffBotL').map(cm); }
  }
  return { kind, lines, seam: Uint8Array.from(seam), flat: Float32Array.from(flat), side: Int8Array.from(side), draw: Uint16Array.from(draw), uv: Float32Array.from(uv), back: Uint8Array.from(back), tri: Uint16Array.from(tri), edge, cm: cms };
}
