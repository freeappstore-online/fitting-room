// "As in the photo" on a ready-made shape. The collar, the front, the buttons and all edges are the shape's own.
// From the photo come only the cloth, the colours of its bands, and prints or a logo at their place. Folds, shade,
// an open front and what shows in it are left behind.
import { type Blank, type Lay, neckPower, sew } from './blank';
import { clamp } from './math';
import { lin, type Pic, toByte } from './pixels';

/** A straightened piece of cloth: a picture whose dots are `cm` wide, from (x0, y0). `on` says which of them the garment uses. */
export interface Piece { p: Pic; x0: number; y0: number; cm: number; on: Uint8Array }
type RGB = [number, number, number];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const labOf = (c: RGB): RGB => { const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), X = f((0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.9505), Y = f(lum(c)), Z = f((0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
const at = (p: Pic, i: number): RGB => [lin(p.data[i * 4]!), lin(p.data[i * 4 + 1]!), lin(p.data[i * 4 + 2]!)];
/** How different a colour is from a cloth that may be in the shade or in the light there. */
function unlike(c: RGB, cloth: RGB): number {
  const s = (lum(c) + 0.008) / (lum(cloth) + 0.008), k = clamp(s, 0.4, 1.7), a = labOf(c), b = labOf([cloth[0] * k, cloth[1] * k, cloth[2] * k]), l = labOf(cloth)[0] - a[0];
  return Math.hypot((a[0] - b[0]) * 0.8, a[1] - b[1], a[2] - b[2]) + Math.max(0, Math.abs(l) - 24) * 0.6;
}
/** Deep shade takes the colour out of dark cloth, so a nearly black dot says little about what the cloth is. */
const dim = (c: RGB, cloth: RGB) => (lum(c) < lum(cloth) && lum(cloth) < 0.09 ? 0.45 : 1);
/** The one that is most like all the others: a mean of two colours would be a third one. */
function middle(all: RGB[]): RGB { let best = all[0]!, least = Infinity; for (const a of all) { let t = 0; for (const b of all) t += Math.hypot(Math.cbrt(a[0]) - Math.cbrt(b[0]), Math.cbrt(a[1]) - Math.cbrt(b[1]), Math.cbrt(a[2]) - Math.cbrt(b[2])); if (t < least) { least = t; best = a; } } return best; }

/** The cloth's colour in each row of a piece, as few clear colours. `from`..`to`: where to look, 0 in the middle and 1 at the side. */
function bands(c: Piece, from: number, to: number, known: RGB[], sides: boolean): { tones: RGB[]; row: Int16Array } | null {
  const { p, on, cm } = c, W = p.width, H = p.height, got: { y: number; l: RGB; r: RGB }[] = [];
  for (let y = 0; y < H; y++) {
    let a = W, b = -1; for (let x = 0; x < W; x++) if (on[y * W + x]) { a = Math.min(a, x); b = x; } if ((b - a) * cm < 6) continue;
    const m = sides ? clamp(-c.x0 / cm, a, b) : (a + b) / 2, take = (s: 1 | -1) => { const v: RGB[] = [], half = s > 0 ? b - m : m - a; for (let k = 0; k < 11; k++) { const x = Math.round(m + s * half * (from + ((to - from) * k) / 10)), i = y * W + x; if (on[i]) v.push(at(p, i)); } return v; };
    const l = take(-1), r = take(1); if (l.length < 6 || r.length < 6) continue; got.push({ y, l: middle(l), r: middle(r) });
  }
  if (got.length < 8) return null;
  // Rows of one colour in different light are one cloth. The clearest rows of each make its colour.
  const tones: { c: RGB; all: RGB[]; known: boolean }[] = known.map((k) => ({ c: k, all: [], known: true })), near = (q: RGB) => { let k = -1, d = known.length ? 21 : 15; tones.forEach((t, i) => { const v = unlike(q, t.c) * (t.known ? dim(q, t.c) : 1); if (v < d) { d = v; k = i; } }); return k; };
  const add = (q: RGB) => { const k = near(q); if (k < 0) tones.push({ c: q, all: [q], known: false }); else { const t = tones[k]!; t.all.push(q); if (!t.known && t.all.length % 8 === 0) t.c = middle(t.all.slice(-41)); } };
  for (const g of got) { add(g.l); add(g.r); }
  const few = got.length * 2 * 0.045, keep = tones.filter((t) => t.all.length >= few); if (!keep.length) return null;
  for (const t of keep) if (!t.known) { const s = [...t.all].sort((a, b) => lum(a) - lum(b)); t.c = middle(s.slice(Math.floor(s.length * 0.35), Math.floor(s.length * 0.85) + 1).filter((_, i, v) => i % Math.max(1, v.length >> 5) === 0)); }
  const pick = (q: RGB) => { let k = 0, d = 1e9; keep.forEach((t, i) => { const v = unlike(q, t.c) * dim(q, t.c); if (v < d) { d = v; k = i; } }); return { k, d }; };
  // Both sides should say the same; where they don't, the one that is more like a known colour counts.
  const row = new Int16Array(H).fill(-1); let same = 0; for (const g of got) { const a = pick(g.l), b = pick(g.r); if (a.k === b.k) same++; row[g.y] = a.d < b.d ? a.k : b.k; }
  if (keep.length > 1 && same < got.length * 0.72) { const most = keep.reduce((a, b) => (b.all.length > a.all.length ? b : a)); return { tones: [most.c], row: new Int16Array(H) }; }
  // A band goes all the way to the sides. A picture on each side of the front doesn't.
  if (sides) { const most = keep.reduce((b, t, i) => (t.all.length > keep[b]!.all.length ? i : b), 0); keep.forEach((t, k) => {
    if (k === most) return; let yes = 0, no = 0;
    for (const g of got) if (row[g.y] === k) { let l = W, r = -1; for (let x = 0; x < W; x++) if (on[g.y * W + x]) { l = Math.min(l, x); r = x; } const m = clamp(-c.x0 / cm, l, r); for (const f of [0.9, 0.94]) for (const x of [m + (r - m) * f, m - (m - l) * f]) { const i = g.y * W + Math.round(x); if (!on[i]) continue; const q = at(p, i); if (unlike(q, t.c) <= unlike(q, keep[most]!.c)) yes++; else no++; } }
    if (no > yes) for (const g of got) if (row[g.y] === k) row[g.y] = most;
  }); }
  let last = row[got[0]!.y]!; for (let y = 0; y < H; y++) if (row[y]! < 0) row[y] = last; else last = row[y]!;
  // A crease or a seam makes no band: each row goes with most of those around it.
  const r = Math.max(1, Math.round(0.55 / cm)), was = row.slice(); for (let y = 0; y < H; y++) { const n = new Int32Array(keep.length); for (let v = Math.max(0, y - r); v <= Math.min(H - 1, y + r); v++) n[was[v]!]!++; let b = was[y]!; n.forEach((v, i) => { if (v > n[b]!) b = i; }); row[y] = b; }
  return { tones: keep.map((t) => t.c), row };
}

/** Prints and logos: patches that are unlike the cloth of their row. 0..1 for each dot, or null when most of the piece is like that. */
function prints(c: Piece, g: { tones: RGB[]; row: Int16Array }, edge: (u: number, v: number) => number, open: boolean): Float32Array | null {
  const { p, on, cm } = c, W = p.width, H = p.height, n = W * H, odd = new Uint8Array(n), out = new Float32Array(n), r = Math.max(1, Math.round(1.3 / cm)); let area = 0, count = 0;
  for (let y = 0; y < H; y++) {
    const here = new Set<number>(); for (let v = Math.max(0, y - r); v <= Math.min(H - 1, y + r); v++) here.add(g.row[v]!); const cl = [...here].map((k) => g.tones[k]!);
    for (let x = 0; x < W; x++) { const i = y * W + x; if (!on[i]) continue; area++; const q = at(p, i); if (cl.every((t) => unlike(q, t) > 15)) { odd[i] = 1; count++; } }
  }
  if (count > area * 0.5) return null;
  // Letters of one word belong together.
  const grow = (m: Uint8Array, k: number, v: 0 | 1) => { for (const [d, len, step] of [[1, W, W], [W, H, 1]] as const) { const o = m.slice(), lines = d === 1 ? H : W; for (let l = 0; l < lines; l++) { let left = 0; for (const back of [false, true]) { left = 0; for (let j = 0; j < len; j++) { const i = l * step + (back ? len - 1 - j : j) * d; if (o[i] === v) left = k + 1; else if (left > 1) { left--; m[i] = v; } else left = 0; } } } } };
  const near = Math.max(1, Math.round(0.6 / cm)), big = odd.slice(); grow(big, near, 1); grow(big, near, 0);
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) if (big[s] && !seen[s]) {
    const todo = [s], all: number[] = []; seen[s] = 1; let x0 = W, x1 = 0, y0 = H, y1 = 0, rim = 0, real = 0, mid = 0, front = 0; const ink: RGB = [0, 0, 0];
    while (todo.length) { const i = todo.pop()!, x = i % W, y = (i / W) | 0; all.push(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); real += odd[i]!; if (odd[i]) { const q = at(p, i); for (let k = 0; k < 3; k++) ink[k]! += q[k]!; } const u = c.x0 + x * cm; if (edge(u, c.y0 + y * cm) < 1.6 || !on[i]) rim++; if (Math.abs(u) < 5.5) mid++; if (Math.abs(u) < 9) front++; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && big[j] && !seen[j]) { seen[j] = 1; todo.push(j); } }
    const size = real * cm * cm, w = (x1 - x0 + 1) * cm, h = (y1 - y0 + 1) * cm;
    const t = g.tones[g.row[(y0 + y1) >> 1]!]!, c0 = ink.map((v) => v / Math.max(real, 1)) as RGB, dark = lum(t) < 0.09 && lum(c0) < lum(t) && unlike(c0, t) * 0.45 < 15;
    // Too small to be more than a snag, too thin to be more than a crease, shade on dark cloth, at an edge, or in the front of a jacket: buttons.
    if (dark || size / Math.max(w, h) < 0.8 || (open && front > all.length * 0.5 && size < 6) || size < 1.6 || Math.min(w, h) < 0.9 || (rim > all.length * 0.12 && all.length < area * 0.2) || (open && mid > all.length * 0.3) || all.length < ((x1 - x0 + 1) * (y1 - y0 + 1)) * 0.16) continue;
    for (const i of all) out[i] = 1;
  }
  // A soft edge, a little outside the print.
  const wide = new Uint8Array(n); for (let i = 0; i < n; i++) wide[i] = out[i] ? 1 : 0; grow(wide, Math.max(1, Math.round(0.25 / cm)), 1);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; let s = 0; for (const j of [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1]) s += wide[i + j]!; out[i] = s / 9; }
  return out;
}

/** The shape in the photo's cloth. `body` and `arm` are the photo, straightened. */
export function onShape(b: Blank, tile: Pic, lay: Lay, body: Piece, arm: Piece | null): { front: Pic; back: Pic } {
  const { paint: p, cm } = b, outer = p.outer, low = p.kind === 'trousers' || p.kind === 'skirt', deep = low ? 0 : b.marks.neckF![1] * cm + p.y0, nw = low ? 0 : b.marks.neckR![0] * cm + p.x0, pw = neckPower(p.shape);
  const g = bands(body, outer ? 0.4 : 0.55, 0.86, [], true); if (!g) return sew(b, tile, lay);
  const a = arm && bands(arm, 0, 0.55, g.tones, false);
  // How far inside the piece a dot is, in cm: from the neckline, the sides and the ends.
  const W = body.p.width, H = body.p.height, ends = Array.from({ length: H }, (_, y): [number, number] => { let l = W, r = -1; for (let x = 0; x < W; x++) if (body.on[y * W + x]) { l = Math.min(l, x); r = x; } return [l, r]; });
  const edge = (u: number, v: number) => { const y = clamp(Math.floor((v - body.y0) / cm), 0, H - 1), [l, r] = ends[y]!, x = (u - body.x0) / cm, side = Math.min(x - l, r - x) * cm, t = Math.abs(u) / Math.max(nw, 1), neck = deep && t < 1.15 ? v - deep * (1 - Math.min(t, 1) ** pw) - 1.2 : 9; return Math.min(side, neck, body.y0 + H * cm - 2 - v); };
  const art = prints(body, g, edge, outer || (p.shape.front ?? 'closed') !== 'closed');
  let sum: RGB = [0, 0, 0]; const N = tile.width * tile.height; for (let i = 0; i < N; i += 7) { const c = at(tile, i); sum = [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]]; } sum = sum.map((v) => (v * 7) / N) as RGB;
  const own = lum(sum), light = lin(clamp(255 * lay.light, 0, 255)) || 1;
  // The cloth keeps its weave in every colour. What already is the tile's own colour stays as it is.
  const dye = (o: Uint8ClampedArray, i: number, t: RGB) => { const k = clamp((lum([lin(o[i]!), lin(o[i + 1]!), lin(o[i + 2]!)]) + 0.02) / (own * light + 0.02), 0.6, 1.5) * light; for (let c = 0; c < 3; c++) o[i + c] = toByte(clamp(t[c]! * k, 0, 1)); };
  const kin = (t: RGB[]) => t.map((c) => unlike(sum, c) < 9), gk = kin(g.tones), ak = a ? kin(a.tones) : [];
  return sew(b, tile, lay, undefined, (o, i, z, back) => {
    const side = z.arm && a ? a : g, q = z.arm && arm && a ? arm : body, y = clamp(Math.floor((z.v - q.y0) / cm), 0, side.row.length - 1), k = side.row[y]!;
    if (!(side === a ? ak : gk)[k]) dye(o, i, side.tones[k]!);
    if (back || z.arm) return;
    const x = Math.floor((z.u - body.x0) / cm), v = Math.floor((z.v - body.y0) / cm); if (x < 0 || v < 0 || x >= W || v >= H) return;
    const j = v * W + x, s = art ? art[j]! : clamp(edge(z.u, z.v) / 1.5, 0, 1); if (!s) return;
    for (let c = 0; c < 3; c++) o[i + c] = o[i + c]! * (1 - s) + clamp(body.p.data[j * 4 + c]! * lay.light, 0, 255) * s;
  });
}
