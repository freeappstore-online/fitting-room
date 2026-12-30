// A garment put together from photos of its parts: one of the body, one of a sleeve and, if there is one,
// one of the back. Four points on each photo say where the part is. The rest is a ready shape, so nothing
// has to lie flat or be cut out, and what is behind the garment at its edges is painted over with cloth.
import { type Blank, type Lay, type Long, neckPower, type Paint, place, type Shape, type Sleeve, stroke } from './blank';
import { cost, lab, mix, type Mix } from './colourcut';
import { tileOf } from './fabric';
import { clamp } from './math';
import { fill, lin, crop, type Pic, pic, toByte } from './pixels';
import type { P2 } from './pattern';
import { onShape, type Piece } from './placing';

/** Four points on a photo. Body: both shoulders, then both ends of the hem. Sleeve: shoulder, armpit, then the cuff's far and near edge. */
export type Quad = [P2, P2, P2, P2];
export interface Part { photo: Pic; at: Quad }
/** `sleeve` null: the sleeves get the body's fabric. */
export interface Parts { body: Part; sleeve: Part | null; rear: Part | null; match: boolean; light: number; /** The item's cloth, for a photo that was put on a ready-made shape: see placing.ts. */ cloth?: { tile: Pic; lay: Lay } | null }

/** Do the four points go round once, without crossing? A corner may be pushed in a little. */
export function sound(q: P2[]): boolean {
  const turn = q.map((a, i) => { const b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); }), area = Math.abs(q.reduce((t, a, i) => { const b = q[(i + 1) % 4]!; return t + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;
  const way = Math.sign(turn.reduce((t, v) => t + v, 0));
  return area > 200 && turn.every((t) => t * way > -area * 0.4);
}
type Map2 = (u: number, v: number) => P2;
/** Carries the inside of four points into that of four others, in even steps from side to side. Clothes are
 *  not boards: a hem wider than the shoulders is the cut of the garment, not a camera held at an angle. */
export function carry(from: P2[], to: P2[]): Map2 {
  const [a, b, c, d] = from as Quad, ex = b[0] - a[0], ey = b[1] - a[1], fx = d[0] - a[0], fy = d[1] - a[1], gx = a[0] - b[0] + c[0] - d[0], gy = a[1] - b[1] + c[1] - d[1], x2 = gx * fy - gy * fx, x1 = ex * fy - ey * fx, [A, B, C, D] = to as Quad;
  return (u, v) => {
    const hx = u - a[0], hy = v - a[1], k1 = x1 + hx * gy - hy * gx, k0 = hx * ey - hy * ex; let t: number;
    if (Math.abs(x2) < 1e-6 * Math.abs(x1)) t = -k0 / k1;
    else { const w = Math.sqrt(Math.max(k1 * k1 - 4 * k0 * x2, 0)), p = (-k1 - w) / (2 * x2), q = (-k1 + w) / (2 * x2); t = Math.abs(p - 0.5) < Math.abs(q - 0.5) ? p : q; }
    const mx = ex + gx * t, my = ey + gy * t, s = Math.abs(mx) > Math.abs(my) ? (hx - fx * t) / mx : (hy - fy * t) / my, i = (1 - s) * (1 - t), j = s * (1 - t), k = s * t, l = (1 - s) * t;
    return [A[0] * i + B[0] * j + C[0] * k + D[0] * l, A[1] * i + B[1] * j + C[1] * k + D[1] * l];
  };
}

/** Where a part's four points sit on the ready shape, in cm on the straightened piece. */
export function corners(b: Blank): { body: Quad; sleeve: Quad | null } {
  const { paint: p, marks: m, cm } = b, at = (k: string): P2 => [m[k]![0] * cm + p.x0, m[k]![1] * cm + p.y0], flat = (q: P2): P2 => { const z = place(p, q[0], q[1]); return [z.u, z.v]; };
  if (p.kind === 'trousers') return { body: [at('waistL'), at('waistR'), flat(at('hemOutR')), flat(at('hemOutL'))], sleeve: null };
  if (p.kind === 'skirt') return { body: [at('waistL'), at('waistR'), at('hemR'), at('hemL')], sleeve: null };
  const S = p.shoulder, R = S ? S[0] : at('shoulderR'), body: Quad = [[-R[0], R[1]], R, at('hemR'), at('hemL')];
  if (!S) return { body, sleeve: null };
  return { body, sleeve: [S[0], S[1], at('cuffBotR'), at('cuffTopR')].map((q) => lie(p, q)) as Quad };
}
const lie = (p: Paint, q: P2): P2 => { const [d, e] = p.axis!, P = p.shoulder![1], a = q[0] - P[0], c = q[1] - P[1]; return [P[0] - a * e[0] - c * e[1], P[1] + a * d[0] + c * d[1]]; };
/** Length over width of a part, as its photo or the shape has it. */
export const ratio = (q: P2[]) => { const d = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return d(mid(q[0]!, q[1]!), mid(q[2]!, q[3]!)) / Math.max((d(q[0]!, q[1]!) + d(q[2]!, q[3]!)) / 2, 1e-6); };

type Tone = { c: [number, number, number]; share: number };
const dots = (n: number) => new Float32Array(n);

/** Straightens a part. `on` says which dots of the piece the garment uses, `core` which of them surely show cloth. */
function straighten({ photo, at }: Part, to: Quad, box: [number, number, number, number], cm: number, on: (u: number, v: number) => boolean, core: (u: number, v: number) => boolean): Piece {
  const W = Math.ceil((box[2] - box[0]) / cm), H = Math.ceil((box[3] - box[1]) / cm), o = pic(W, H), use = new Uint8Array(W * H), bad = new Uint8Array(W * H);
  // The photo is first brought to about the size it is needed at, so fine patterns don't shimmer.
  const px = Math.hypot(at[1][0] - at[0][0], at[1][1] - at[0][1]) / Math.hypot(to[1][0] - to[0][0], to[1][1] - to[0][1]), py = Math.hypot(at[3][0] - at[0][0], at[3][1] - at[0][1]) / Math.hypot(to[3][0] - to[0][0], to[3][1] - to[0][1]), k = Math.min(1, 1.15 / (Math.min(px, py) * cm));
  const f = k < 0.8 ? crop(photo, 0, 0, photo.width, photo.height, Math.round(photo.width * k), Math.round(photo.height * k)) : photo, sx = f.width / photo.width, sy = f.height / photo.height, go = carry(to, at);
  const small = lab(photo, 340), S = small.w * small.h, kx = small.w / photo.width, ky = small.h / photo.height, seed = new Uint8Array(S);
  const spot = (q: P2) => { const x = Math.floor(q[0] * kx), y = Math.floor(q[1] * ky); return x < 0 || y < 0 || x >= small.w || y >= small.h ? -1 : y * small.w + x; };
  const where = new Int32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = box[0] + (i + 0.5) * cm, v = box[1] + (j + 0.5) * cm, n = j * W + i, q = go(u, v), s = spot(q); where[n] = s; use[n] = on(u, v) ? 1 : 0;
    if (s >= 0 && core(u, v)) seed[s] = 1;
    const x = clamp(q[0] * sx - 0.5, 0, f.width - 1), y = clamp(q[1] * sy - 0.5, 0, f.height - 1), a = x | 0, c = y | 0, fx = x - a, fy = y - c, r = a + 1 < f.width ? 4 : 0, d = c + 1 < f.height ? f.width * 4 : 0, z = (c * f.width + a) * 4;
    for (let t = 0; t < 3; t++) o.data[n * 4 + t] = (f.data[z + t]! * (1 - fx) + f.data[z + r + t]! * fx) * (1 - fy) + (f.data[z + d + t]! * (1 - fx) + f.data[z + d + r + t]! * fx) * fy;
    o.data[n * 4 + 3] = 255;
  }
  // What is not cloth: unlike the middle of the part, or more like the edges of the photo.
  const cloth: Mix = mix(small.L, (i) => !!seed[i], S), seen: number[] = [];
  for (let i = 0; i < S; i++) if (seed[i]) seen.push(cost(cloth, small.L, i));
  const high = (seen.sort((a, b) => a - b)[Math.floor(seen.length * 0.985)] ?? 30) + 3, rim = Math.max(2, Math.round(Math.min(small.w, small.h) * 0.04));
  const out = (i: number) => { const x = i % small.w, y = (i / small.w) | 0; return x < rim || y < rim || x >= small.w - rim || y >= small.h - rim; };
  const some = seen[Math.floor(seen.length * 0.9)] ?? 20; let rims = 0, odd = 0; for (let i = 0; i < S; i++) if (out(i)) { rims++; if (cost(cloth, small.L, i) > some) odd++; }
  const far = (i: number) => out(i) && cost(cloth, small.L, i) > some, room = odd > rims * 0.05 ? mix(small.L, far, S) : null, not = new Uint8Array(S), near: number[] = [];
  if (room) for (let i = 0; i < S; i++) if (far(i)) near.push(cost(room, small.L, i));
  const like = (near.sort((a, b) => a - b)[Math.floor(near.length * 0.98)] ?? 0) + 8;
  // A collar in another colour stays, unless it looks like the room or like skin.
  for (let i = 0; i < S; i++) { const c = cost(cloth, small.L, i), r = room ? cost(room, small.L, i) : 1e9; not[i] = (r < like && c > r + 0.5 && c > some) || (c > high && skin(small.L, i)) ? 1 : 0; }
  for (let n = 0; n < W * H; n++) bad[n] = where[n]! < 0 || not[where[n]!] ? 1 : 0;
  // Only what comes in from outside is painted over, and not far: a print in the middle stays.
  const deep = dots(W * H).fill(1e9), todo: number[] = [], most = 7 / cm;
  for (let n = 0; n < W * H; n++) if (!use[n]) { deep[n] = 0; todo.push(n); }
  for (let q = 0; q < todo.length; q++) { const n = todo[q]!, x = n % W, d = deep[n]! + 1; if (d > most) continue; for (const m of [x ? n - 1 : -1, x < W - 1 ? n + 1 : -1, n - W, n + W]) if (m >= 0 && m < W * H && bad[m] && deep[m]! > d) { deep[m] = d; todo.push(m); } }
  const gone = new Uint8Array(W * H), wide = Math.max(1, Math.round(0.35 / cm));
  for (let n = 0; n < W * H; n++) if (bad[n] && deep[n]! < 1e9) { const x = n % W, y = (n / W) | 0; for (let j = Math.max(0, y - wide); j <= Math.min(H - 1, y + wide); j++) for (let i = Math.max(0, x - wide); i <= Math.min(W - 1, x + wide); i++) gone[j * W + i] = 1; }
  patch(o, gone);
  return { p: o, x0: box[0], y0: box[1], cm, on: use };
}
/** Could this be somebody's skin? Any shade of it lies between red and yellow, and is never strongly coloured. */
const skin = (L: Float32Array, i: number) => { const l = L[i * 3]! / 0.75, a = L[i * 3 + 1]! / 1.3, b = L[i * 3 + 2]! / 1.3, c = Math.hypot(a, b); return l > 18 && l < 92 && c > 9 && c < 48 && a > 3 && b > 4 && b / a > 0.45 && b / a < 3.2; };
/** Paints over the dots in `gone` with a mirror image of the cloth next to them. */
export function patch(o: Pic, gone: Uint8Array) {
  const W = o.width, H = o.height, near = new Int32Array(W * H).fill(-1), D = dots(W * H).fill(1e9);
  let any = false; for (let n = 0; n < W * H; n++) if (!gone[n]) { near[n] = n; D[n] = 0; any = true; }
  if (!any) return;
  const look = (n: number, m: number) => { const g = near[m]!; if (g < 0) return; const d = Math.hypot((g % W) - (n % W), ((g / W) | 0) - ((n / W) | 0)); if (d < D[n]!) { D[n] = d; near[n] = g; } };
  for (let t = 0; t < 2; t++) {
    for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) { const n = y * W + x; if (x) look(n, n - 1); if (y) { look(n, n - W); if (x) look(n, n - W - 1); if (x < W - 1) look(n, n - W + 1); } } for (let x = W - 2; x >= 0; x--) look(y * W + x, y * W + x + 1); }
    for (let y = H - 1; y >= 0; y--) { for (let x = W - 1; x >= 0; x--) { const n = y * W + x; if (x < W - 1) look(n, n + 1); if (y < H - 1) { look(n, n + W); if (x) look(n, n + W - 1); if (x < W - 1) look(n, n + W + 1); } } for (let x = 1; x < W; x++) look(y * W + x, y * W + x - 1); }
  }
  const from = o.data.slice();
  for (let n = 0; n < W * H; n++) if (gone[n]) {
    const g = near[n]!, gx = g % W, gy = (g / W) | 0, x = 2 * gx - (n % W), y = 2 * gy - ((n / W) | 0), m = x >= 0 && y >= 0 && x < W && y < H && !gone[y * W + x] ? y * W + x : g;
    for (let c = 0; c < 3; c++) o.data[n * 4 + c] = from[m * 4 + c]!;
  }
}
/** Closes a jacket that was photographed open: what shows between its two sides is painted over with them. */
function shut(c: Piece) {
  const { p, x0, cm } = c, W = p.width, H = p.height, D = p.data, col = (u: number) => clamp(Math.round((u - x0) / cm), 0, W - 1), gone = new Uint8Array(W * H), k = Math.max(1, Math.round(0.4 / cm)); let rows = 0, seen = 0;
  const mean = (y: number, a: number, b: number) => { const s = [0, 0, 0]; let n = 0; for (let v = Math.max(0, y - k); v <= Math.min(H - 1, y + k); v++) for (let x = a; x < b; x += 2) { n++; for (let t = 0; t < 3; t++) s[t]! += D[(v * W + x) * 4 + t]!; } return s.map((v) => v / Math.max(n, 1)); }, off = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  for (let y = 0; y < H; y += k) {
    if (!c.on[y * W + col(0)]) continue; seen++;
    const l = mean(y, col(-15), col(-10)), r = mean(y, col(10), col(15)); if (off(l, r) > 60) continue;
    // Only what is unlike both sides counts, and a zip or a row of buttons is too narrow.
    const odd: number[] = []; for (let x = col(-9); x < col(9); x += k) { const q = mean(y, x, Math.min(x + k, W)); if (off(q, l) > 32 && off(q, r) > 32) odd.push(x); }
    if (odd.length * k * cm < 1.8) continue; rows++;
    for (const x of odd) for (let v = Math.max(0, y - k); v < Math.min(H, y + 2 * k); v++) for (let u = Math.max(0, x - 2 * k); u < Math.min(W, x + 3 * k); u++) gone[v * W + u] = 1;
  }
  if (rows > seen * 0.12) patch(p, gone);
}
/** Main colours of a piece, and how the light falls off across it: brightness that rises steadily is light, not dye. */
function read(c: Piece): { tones: Tone[]; slope: P2; mid: P2 } {
  const { p, on } = c, W = p.width, ids: number[] = []; for (let n = 0; n < on.length; n += 1) if (on[n]) ids.push(n);
  const step = Math.max(1, Math.floor(ids.length / 5000)), s = ids.filter((_, i) => i % step === 0), N = s.length, q = pic(N, 1); if (!N) return { tones: [], slope: [0, 0], mid: [0, 0] };
  s.forEach((n, i) => { for (let t = 0; t < 4; t++) q.data[i * 4 + t] = p.data[n * 4 + t]!; });
  const L = labOf(q), g = mix(L, () => true, N), K = g.p.length, of = Array.from({ length: K }, (_, i) => i), root = (i: number): number => (of[i] === i ? i : root(of[i]!));
  for (let a = 0; a < K; a++) for (let b = 0; b < a; b++) if (g.p[a]! > 0.02 && g.p[b]! > 0.02 && Math.hypot(g.m[a * 3]! - g.m[b * 3]!, g.m[a * 3 + 1]! - g.m[b * 3 + 1]!, g.m[a * 3 + 2]! - g.m[b * 3 + 2]!) < 15) of[root(a)] = root(b);
  const who = s.map((_, i) => { let k = 0, best = 1e9; for (let t = 0; t < K; t++) { const d = (L[i * 3]! - g.m[t * 3]!) ** 2 + (L[i * 3 + 1]! - g.m[t * 3 + 1]!) ** 2 + (L[i * 3 + 2]! - g.m[t * 3 + 2]!) ** 2; if (d < best) { best = d; k = t; } } return root(k); });
  const X = s.map((n) => (n % W) / W - 0.5), Y = s.map((n) => ((n / W) | 0) / p.height - 0.5), l = s.map((n) => Math.log(0.02 + 0.2126 * lin(p.data[n * 4]!) + 0.7152 * lin(p.data[n * 4 + 1]!) + 0.0722 * lin(p.data[n * 4 + 2]!)));
  let ax = 0, ay = 0; const base = dots(K);
  for (let t = 0; t < 14; t++) {
    const sum = dots(K), num = dots(K); who.forEach((k, i) => { sum[k]! += l[i]! - ax * X[i]! - ay * Y[i]!; num[k]! += 1; }); for (let k = 0; k < K; k++) base[k] = num[k] ? sum[k]! / num[k]! : 0;
    let xx = 1e-6, xy = 0, yy = 1e-6, xl = 0, yl = 0;
    who.forEach((k, i) => { const r = l[i]! - base[k]!, e = r - ax * X[i]! - ay * Y[i]!; if (Math.abs(e) > 0.5) return; xx += X[i]! ** 2; xy += X[i]! * Y[i]!; yy += Y[i]! ** 2; xl += X[i]! * r; yl += Y[i]! * r; });
    const det = xx * yy - xy * xy || 1; ax = clamp((xl * yy - yl * xy) / det, -1.1, 1.1); ay = clamp((yl * xx - xl * xy) / det, -1.1, 1.1);
  }
  const tones = [...new Set(who)].map((k): Tone => { const c: Tone['c'] = [0, 0, 0]; let n = 0; who.forEach((w, i) => { if (w !== k) return; n++; for (let t = 0; t < 3; t++) c[t]! += lin(q.data[i * 4 + t]!) / Math.exp(ax * X[i]! + ay * Y[i]!); }); return { c: c.map((v) => v / n) as Tone['c'], share: n / N }; }).sort((a, b) => b.share - a.share);
  return { tones, slope: [ax, ay], mid: [0, 0] };
}
/** The same colours as `lab` gives, for a row of dots. */
function labOf(p: Pic): Float32Array {
  const n = p.width, L = new Float32Array(n * 3), f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < n; i++) { const r = lin(p.data[i * 4]!), g = lin(p.data[i * 4 + 1]!), b = lin(p.data[i * 4 + 2]!), X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); L[i * 3] = (116 * Y - 16) * 0.75; L[i * 3 + 1] = 650 * (X - Y); L[i * 3 + 2] = 260 * (Y - Z); }
  return L;
}
/** What to multiply `b` by so that the cloths both share have the same colours. Nothing when they are different cloths. */
export function matching(a: Tone[], b: Tone[]): [number, number, number] | null {
  const hue = (c: Tone['c']) => { const s = c[0] + c[1] + c[2] + 0.1; return [c[0] / s, c[1] / s, c[2] / s]; }, sum = (c: Tone['c']) => c[0] + c[1] + c[2] + 0.03;
  const top = [0, 0, 0], low = [0, 0, 0]; let share = 0, A3 = 0, B3 = 0;
  for (const B of b) if (B.share > 0.1) {
    let best: { d: number; A: Tone } | null = null;
    for (const A of a) if (A.share > 0.1) { const x = hue(A.c), y = hue(B.c), d = Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!) * 6 + Math.abs(Math.log(sum(A.c) / sum(B.c))); if (d < 1 && (!best || d < best.d)) best = { d, A }; }
    if (!best) continue;
    share += B.share; A3 += sum(best.A.c) * B.share; B3 += sum(B.c) * B.share;
    for (let t = 0; t < 3; t++) { top[t]! += B.share * best.A.c[t]! * B.c[t]!; low[t]! += B.share * B.c[t]! ** 2; }
  }
  if (share < 0.3) return null;
  // A dark cloth says little about each colour on its own, so those stay close to the overall change.
  const all = clamp(A3 / B3, 0.5, 2);
  return top.map((v, t) => all * clamp((v / all + 4e-4) / (low[t]! + 4e-4), 0.75, 1.33)) as [number, number, number];
}
function relight(c: Piece, r: ReturnType<typeof read>, k: [number, number, number]) {
  const W = c.p.width, H = c.p.height, D = c.p.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = Math.exp(-r.slope[0] * (x / W - 0.5) - r.slope[1] * (y / H - 0.5)), n = (y * W + x) * 4; for (let t = 0; t < 3; t++) D[n + t] = toByte(clamp(lin(D[n + t]!) * g * k[t]!, 0, 1)); }
}
/** A plain square of the body's main cloth, for the parts nobody photographed. */
function cleanest(c: Piece, tone: Tone | undefined): { pic: Pic; cm: number } | null {
  const n = Math.round(13 / c.cm), W = c.p.width, H = c.p.height; let best: { x: number; y: number; s: number } | null = null;
  const mid = -c.x0 / c.cm, gap = Math.max(4, Math.round(n / 4));
  for (let y = 0; y + n < H; y += gap) for (let x = 0; x + n < W; x += gap) {
    let sum = 0, sq = 0, off = 0, m = 0, r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j += 5) for (let i = 0; i < n; i += 5) { const q = (y + j) * W + x + i; m++; if (!c.on[q]) off++; const R = lin(c.p.data[q * 4]!), G = lin(c.p.data[q * 4 + 1]!), B = lin(c.p.data[q * 4 + 2]!), l = R + G + B; r += R; g += G; b += B; sum += l; sq += l * l; }
    if (off) continue;
    const s = Math.sqrt(Math.max(sq / m - (sum / m) ** 2, 0)) + (tone ? Math.hypot(r / m - tone.c[0], g / m - tone.c[1], b / m - tone.c[2]) * 1.5 : 0) + (x < mid + 1.5 / c.cm && x + n > mid - 1.5 / c.cm ? 0.25 : 0);
    if (!best || s < best.s) best = { x, y, s };
  }
  return best && { pic: crop(c.p, best.x, best.y, n, n, 320, 320), cm: 13 };
}

/** Makes the garment's front from its parts, and its back when there is a photo of it. */
export function assemble(b: Blank, q: Parts): { front: Pic; back: Pic; matched: boolean } {
  const { paint: p, cm, w, h } = b, to = corners(b), shape = fill(b.outline, w, h), deep = p.kind === 'trousers' || p.kind === 'skirt' ? 0 : b.marks.neckF![1] * cm + p.y0, neck = deep ? b.marks.neckR![0] * cm + p.x0 : 0;
  // Which dots of the straightened pieces the garment uses, and how big those are.
  const box = [1e9, 1e9, -1e9, -1e9] as [number, number, number, number], armBox = [...box] as typeof box, spots: { u: number; v: number; arm: boolean }[] = new Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const z = place(p, p.x0 + (i + 0.5) * cm, p.y0 + (j + 0.5) * cm), n = j * w + i; spots[n] = z; if (!shape[n]) continue; const B = z.arm ? armBox : box, u = z.arm ? Math.abs(z.u) : z.u; B[0] = Math.min(B[0], u - 1); B[1] = Math.min(B[1], z.v - 1); B[2] = Math.max(B[2], u + 1); B[3] = Math.max(B[3], z.v + 1); }
  const mark = (B: typeof box, arm: boolean, side: 0 | 1) => { const W = Math.ceil((B[2] - B[0]) / cm), H = Math.ceil((B[3] - B[1]) / cm), m = new Uint8Array(W * H); for (let n = 0; n < w * h; n++) { const z = spots[n]!; if (!shape[n] || z.arm !== arm) continue; const u = arm ? Math.abs(z.u) : z.u; if (side && deep && !arm && z.v < deep * (1 - (Math.abs(u) / Math.max(neck, 1)) ** neckPower(p.shape))) continue; const i = Math.floor((u - B[0]) / cm), j = Math.floor((z.v - B[1]) / cm); if (i >= 0 && j >= 0 && i < W && j < H) m[j * W + i] = 1; } for (let j = 0; j < H; j++) for (let i = 1; i < W - 1; i++) { const n = j * W + i; if (!m[n] && m[n - 1] && m[n + 1]) m[n] = 1; } return (u: number, v: number) => { const i = Math.floor((u - B[0]) / cm), j = Math.floor((v - B[1]) / cm); return i >= 0 && j >= 0 && i < W && j < H && !!m[j * W + i]; }; };
  const [tl, tr, br, bl] = to.body, legs = p.legs, inner = (u: number, v: number) => { if (legs && v > legs.y - 4 && Math.abs(Math.abs(u) - legs.from) > 4.5) return false; const t = (v - tl[1]) / (bl[1] - tl[1]), l = tl[0] + (bl[0] - tl[0]) * t, r = tr[0] + (br[0] - tr[0]) * t, m = (l + r) / 2; return v > Math.max(deep + 5, tl[1] + 3) && t < 0.88 && Math.abs(u - m) < ((r - l) / 2) * 0.84; };
  const body = straighten(q.body, to.body, box, cm, mark(box, false, 1), inner), light = read(body); relight(body, light, [1, 1, 1]); if (p.outer && !q.cloth) shut(body);
  const rear = q.rear && straighten(q.rear, to.body, [-box[2], box[1], -box[0], box[3]], cm, mark([-box[2], box[1], -box[0], box[3]], false, 0), inner);
  let matched = false;
  const same = (c: Piece) => { const r = read(c), k = q.match ? matching(light.tones, r.tones) : null; if (k) matched = true; relight(c, r, k ?? [1, 1, 1]); };
  if (rear) same(rear);
  let arm: Piece | null = null, lay: { tile: Pic; k: number } | null = null;
  if (to.sleeve) {
    const [s, a, near, far] = to.sleeve, hold = (u: number, v: number) => { const t = (v - (s[1] + a[1]) / 2) / ((near[1] + far[1]) / 2 - (s[1] + a[1]) / 2), l = a[0] + (near[0] - a[0]) * t, r = s[0] + (far[0] - s[0]) * t; return t > 0.12 && t < 0.92 && u > l + (r - l) * 0.16 && u < r - (r - l) * 0.16; };
    if (q.sleeve) { arm = straighten(q.sleeve, to.sleeve, armBox, cm, mark(armBox, true, 0), hold); same(arm); }
  }
  if (q.cloth) return { ...onShape(b, q.cloth.tile, q.cloth.lay, body, arm), matched };
  if (!rear || (to.sleeve && !arm)) { const c = cleanest(body, light.tones[0]); if (c) { const t = tileOf(c.pic), W = Math.max(2, Math.round((c.cm * t.span) / cm)); lay = { tile: crop(t.tile, 0, 0, t.tile.width, t.tile.height, W, Math.max(2, Math.round((W * t.tile.height) / t.tile.width))), k: cm }; } }
  const paint = (main: Piece | null, back: boolean): Pic => {
    const o = pic(w, h), flip = back ? -1 : 1;
    for (let n = 0; n < w * h; n++) {
      const z = spots[n]!, t = n * 4; o.data[t + 3] = 255;
      if (lay && (z.arm ? !arm : !main)) { const T = lay.tile, x = ((Math.floor((z.u * flip) / lay.k) % T.width) + T.width) % T.width, y = ((Math.floor(z.v / lay.k) % T.height) + T.height) % T.height, i = (y * T.width + x) * 4; for (let c = 0; c < 3; c++) o.data[t + c] = T.data[i + c]! * q.light; continue; }
      const c = z.arm && arm ? arm : (main ?? body), u = z.arm && arm ? Math.abs(z.u) : z.u * flip, P = c.p, x = clamp((u - c.x0) / cm - 0.5, 0, P.width - 1), y = clamp((z.v - c.y0) / cm - 0.5, 0, P.height - 1), i = x | 0, j = y | 0, fx = x - i, fy = y - j, r = i + 1 < P.width ? 4 : 0, d = j + 1 < P.height ? P.width * 4 : 0, a = (j * P.width + i) * 4;
      for (let e = 0; e < 3; e++) o.data[t + e] = ((P.data[a + e]! * (1 - fx) + P.data[a + r + e]! * fx) * (1 - fy) + (P.data[a + d + e]! * (1 - fx) + P.data[a + d + r + e]! * fx) * fy) * q.light;
    }
    // The seams the photos don't show: where the sleeve is sewn in, and the cuff of a sleeve without a photo.
    if (p.shoulder) for (const l of p.lines) { if (l.side && (l.side === 2) !== back) continue; const seam = Math.abs(l.at[0]![0] - p.shoulder[0][0] * Math.sign(l.at[0]![0])) < 0.01 && Math.abs(l.at.at(-1)![1] - p.shoulder[1][1]) < 0.01, cuff = !arm && l.at.every((v) => place(p, v[0], v[1]).arm && Math.abs(v[0]) > p.shoulder![0][0] + 6); if (seam || cuff) stroke(o, l.at.map((v): P2 => [(v[0] - p.x0) / cm, (v[1] - p.y0) / cm]), l, cm); }
    return o;
  };
  const front = paint(body, false), back = paint(rear || (lay ? null : body), true);
  // No photo of the back: colours that run right across, like bands and stripes, carry on round. Anything else is the same fabric.
  const rows = rear ? null : across(body, inner);
  if (rows) for (let n = 0; n < w * h; n++) if (!spots[n]!.arm) { const y = clamp(Math.floor((spots[n]!.v - body.y0) / cm), 0, body.p.height - 1); for (let c = 0; c < 3; c++) back.data[n * 4 + c] = rows[y * 3 + c]! * q.light; }
  return { front, back, matched };
}
/** The colour of each row, when a piece changes from top to bottom much more than from side to side. */
function across(c: Piece, inner: (u: number, v: number) => boolean): Float32Array | null {
  const W = c.p.width, H = c.p.height, D = c.p.data, all = [0, 0, 0], sq = [0, 0, 0], within = [0, 0]; let n = 0;
  for (let y = 0; y < H; y += 3) for (const side of [0, 1] as const) {
    const s = [0, 0, 0], q = [0, 0, 0]; let m = 0;
    for (let x = side ? W >> 1 : 0; x < (side ? W : W >> 1); x += 3) { const u = c.x0 + x * c.cm, i = (y * W + x) * 4; if (Math.abs(u) < 11 || Math.abs(u) > 19 || !inner(u, c.y0 + y * c.cm)) continue; m++; for (let k = 0; k < 3; k++) { const v = D[i + k]!; s[k]! += v; q[k]! += v * v; } }
    if (m < 4) continue;
    n += m; for (let k = 0; k < 3; k++) { within[side]! += q[k]! - (s[k]! * s[k]!) / m; all[k]! += s[k]!; sq[k]! += q[k]!; }
  }
  const total = sq.reduce((t, v, k) => t + v - (all[k]! * all[k]!) / Math.max(n, 1), 0);
  if (n < 100 || within[0]! + within[1]! > total * 0.5 || total / n < 25 ** 2) return null;
  // One side only, the calmer one: stripes that hang a little askew are at another height on the other.
  const side = within[0]! < within[1]! ? -1 : 1, out = new Float32Array(H * 3), has: number[] = [];
  for (let y = 0; y < H; y++) {
    const at: number[] = []; for (let u = 11; u < 19; u += 0.4) { const x = Math.floor((u * side - c.x0) / c.cm), i = y * W + x; if (x >= 0 && x < W && c.on[i]) at.push(i * 4); }
    if (at.length < 5) continue;
    // The dot most like all the others: a mean of two colours would be a third one.
    let best = at[0]!, least = Infinity; for (const i of at) { let t = 0; for (const j of at) t += Math.hypot(D[i]! - D[j]!, D[i + 1]! - D[j + 1]!, D[i + 2]! - D[j + 2]!); if (t < least) { least = t; best = i; } }
    for (let k = 0; k < 3; k++) out[y * 3 + k] = D[best + k]!; has.push(y);
  }
  if (has.length < H * 0.5) return null;
  for (let y = 0, h = 0; y < H; y++) { while (h + 1 < has.length && Math.abs(has[h + 1]! - y) <= Math.abs(has[h]! - y)) h++; const f = has[h]!; if (f !== y) for (let k = 0; k < 3; k++) out[y * 3 + k] = out[f * 3 + k]!; }
  return out;
}

/** The length and the sleeves, of those on offer, that come closest to the shape of the photographed parts. */
export function likeliest(shape: Shape, offer: { long: Long[]; sleeve?: Sleeve[] | undefined }, body: P2[], sleeve: P2[] | null, blank: (s: Shape) => Blank): Shape {
  const pick = <T,>(all: T[], want: number, of: (v: T) => number, usual: T) => all.reduce((a, b) => (Math.abs(Math.log(of(b) / want)) < Math.abs(Math.log(of(a) / want)) - 0.02 ? b : a), usual);
  const long = pick(offer.long, ratio(body), (v) => ratio(corners(blank({ ...shape, long: v })).body), shape.long), out = { ...shape, long };
  return sleeve && offer.sleeve && shape.sleeve ? { ...out, sleeve: pick(offer.sleeve, ratio(sleeve), (v) => ratio(corners(blank({ ...out, sleeve: v })).sleeve!), shape.sleeve) } : out;
}
