// Ready-made garment shapes, and dressing them in a fabric: this is how one close-up of some
// material becomes a whole jacket. The result is a front and a back picture with an outline and
// points, just like a scanned item, so everything else in the app treats it the same.
import { along, type Kind, type Marks, type P2 } from './pattern';
import { crop, fill, type Pic, pic } from './pixels';

export type Sleeve = 'short' | 'elbow' | 'three' | 'long';
export type Long = 'short' | 'regular' | 'long' | 'full';
export type Neck = 'round' | 'v' | 'collar' | 'high' | 'lapel';
/** Snug, regular, loose and oversized. */
export type Loose = 0 | 1 | 2 | 3;
export type Front = 'closed' | 'zip' | 'buttons';
export type Leg = 'slim' | 'straight' | 'wide';
/** The choices that make a shape. Only those that suit the kind of garment are used. */
export interface Shape { sleeve?: Sleeve; long: Long; neck?: Neck; front?: Front; leg?: Leg; ribs?: boolean }
export interface Sizes { height: number; hips: number; inseam: number; shoulders: number }
export interface Blank { outline: P2[]; marks: Marks; w: number; h: number; cm: number; paint: Paint }
/** Where things are, in cm from the middle of the neck or waist. */
export interface Paint { kind: Kind; shape: Shape; outer: boolean; x0: number; y0: number; lines: Line[]; ribs: P2[][]; dark: P2[][]; dots: P2[]; pit?: [P2, P2]; /** Turned-over parts, whose cloth lies at another angle. */ folds: { at: P2[]; turn: number }[]; /** Buttons that aren't in the middle, with their size in cm. */ pins: { at: P2; r: number }[]; shoulder?: [P2, P2]; axis?: [P2, P2]; /** The opening below the last button. */ gap?: P2[]; legs?: { y: number; end: number; from: number; to: number } }
/** `side` 0 shows on both sides, 1 on the front only and 2 on the back only. */
export interface Line { at: P2[]; w: number; dark: number; side: 0 | 1 | 2; stitch?: boolean; metal?: boolean }

const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const bend = (a: P2, m: P2, b: P2, n = 14): P2[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, m, t), mix(m, b, t), t); });
const other = (q: P2): P2 => [-q[0], q[1]];
/** Lines run along an edge, `d` cm inside it. */
const inset = (a: P2, b: P2, d: number): P2[] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: P2 = [(-(b[1] - a[1]) / l) * d, ((b[0] - a[0]) / l) * d]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]]; };

/** How a neckline is cut: a deep curve, or nearly straight down to a point. */
export const neckPower = (s: Pick<Shape, 'neck'>) => (s.neck === 'v' ? 1.25 : s.neck === 'lapel' ? 1.12 : 2.4);
/** Draws the shape in cm for somebody of this size. `wide` is the flat width, `loose` 0 snug, 1 regular, 2 loose. */
export function makeBlank(kind: Kind, s: Shape, wide: number, loose: Loose, z: Sizes, outer: boolean, side = 1400): Blank {
  const k = z.height / 172, half: P2[] = [], m: Record<string, P2> = {}, lines: Line[] = [], ribs: P2[][] = [], dark: P2[][] = [], dots: P2[] = [], folds: Paint['folds'] = [], pins: Paint['pins'] = [];
  const p: Omit<Paint, 'x0' | 'y0'> = { kind, shape: s, outer, lines, ribs, dark, dots, folds, pins };
  const both = (l: Line) => { lines.push(l, { ...l, at: l.at.map(other) }); };
  let top: P2[] = [];
  if (kind === 'trousers') {
    const waist = wide / 2, hip = Math.max(z.hips / 4 + [0, 0.8, 2.5, 5][loose]!, waist + 0.5), rise = 27 * k, inner = z.inseam * { short: 0.24, regular: 0.45, long: 0.72, full: 0.97 }[s.long], share = Math.min(inner / z.inseam, 1);
    const knee = { slim: 17, straight: 21, wide: 27 }[s.leg ?? 'straight'] + loose - 1, thigh = hip + 1.5, foot = { slim: 14.5, straight: 20, wide: 30 }[s.leg ?? 'straight'] + loose - 1;
    const width = share < 0.5 ? thigh + (knee + 3 - thigh) * (share / 0.5) * 0.8 : knee + 3 + (foot - knee - 3) * ((share - 0.5) / 0.5), low = rise + inner, lean = 1 + inner * 0.05;
    const inX = lean, outX = lean + width;
    half.push([waist, 0], ...bend([waist, 0], [hip + 0.4, 9 * k], [hip + 0.5, rise * 0.75], 8).slice(1), ...bend([hip + 0.5, rise * 0.75], [thigh, rise + inner * 0.3], [outX, low]).slice(1), [inX, low]);
    for (let i = 1; i < 8; i++) half.push(mix([inX, low], [0, rise], i / 8));
    m.waistR = [waist, 0]; m.waistL = [-waist, 0]; m.crotch = [0, rise]; m.hemOutR = [outX, low]; m.hemInR = [inX, low]; m.hemOutL = [-outX, low]; m.hemInL = [-inX, low];
    p.legs = { y: rise, end: low, from: thigh / 2, to: (inX + outX) / 2 };
    lines.push({ at: [[-waist, 3.8], [waist, 3.8]], w: 0.35, dark: 0.4, side: 0 }, { at: [[0, 3.8], [0, rise]], w: 0.3, dark: 0.35, side: 0 }, { at: bend([3.4, 3.8], [3.6, 17], [0.2, 19]), w: 0.2, dark: 0.35, side: 1, stitch: true });
    both({ at: bend([waist - 3.5, 3.8], [waist - 2.8, 13], [hip + 0.4, 16.5]), w: 0.35, dark: 0.45, side: 1 });
    const x = waist * 0.5; both({ at: [[x - 6, 11], [x + 6, 11], [x + 6, 22], [x, 24.5], [x - 6, 22], [x - 6, 11]], w: 0.25, dark: 0.35, side: 2 });
    both({ at: inset([outX, low], [inX, low], 2.2), w: 0.2, dark: 0.35, side: 0, stitch: true });
    dots.push([0, 1.9]);
    top = [[0, 0]];
  } else if (kind === 'skirt') {
    const waist = wide / 2, low = { short: 42, regular: 58, long: 74, full: 92 }[s.long] * k, hip = Math.max(z.hips / 4 + 0.8, waist + 1), hem = hip + { slim: -1.5, straight: 5 + low * 0.08, wide: low * 0.27 }[s.leg ?? 'straight'];
    half.push([waist, 0], ...bend([waist, 0], [hip * 0.98, 9 * k], [hip + (hem - hip) * 0.22, 20 * k], 8).slice(1), [hem, low]);
    for (let i = 1; i <= 8; i++) half.push([hem * (1 - i / 8), low + 1.6 * (1 - (1 - i / 8) ** 2) * (s.leg === 'wide' ? 2 : 1)]);
    m.waistR = [waist, 0]; m.waistL = [-waist, 0]; m.hemR = [hem, low]; m.hemL = [-hem, low];
    lines.push({ at: [[-waist, 3.2], [waist, 3.2]], w: 0.35, dark: 0.4, side: 0 }, { at: [[0, 3.2], [0, 20]], w: 0.25, dark: 0.35, side: 2 });
    lines.push({ at: Array.from({ length: 17 }, (_, i) => { const x = i / 8 - 1; return [x * hem, low - 2.2 + 1.6 * (1 - x * x) * (s.leg === 'wide' ? 2 : 1)] as P2; }), w: 0.2, dark: 0.3, side: 0, stitch: true });
    top = [[0, 0]];
  } else {
    const dress = kind === 'dress' || kind === 'strapdress', sleeves = kind === 'top' || kind === 'dress', w2 = wide / 2, neck = s.neck ?? 'round', lapel = neck === 'lapel';
    const nw = { round: 8.6, v: 8.4, collar: 7.8, high: 7.4, lapel: 8.2 }[neck] + (sleeves ? 0 : 1.2), drop = lapel ? 3.7 : 4.4, sh = Math.min(z.shoulders / 2 + [0, 0.8, 3, 6.5][loose]! + (outer ? 1 : 0) + (lapel ? 0.6 : 0), w2 + (sleeves ? 1 : -1.5)), pitY = 23 + (w2 - 25) * 0.55 + (outer ? 1.5 : 0) - (sleeves ? 0 : 2.5);
    const low = dress ? { short: 88, regular: 102, long: 122, full: 140 }[s.long] * k : outer && s.long === 'full' ? 112 * k : { short: lapel ? 56 : 50, regular: lapel ? 75 : outer ? 67 : 69, long: outer ? 90 : 80, full: 96 }[s.long] * k;
    const deep = { round: sleeves ? 8.2 : 12, v: 17, collar: 7, high: 2.2, lapel: Math.min(41 * k, low - 18) }[neck], rise = { round: 0, v: 0, collar: 3.4, high: 5, lapel: 2.6 }[neck];
    const N: P2 = [nw, 0], P: P2 = [w2, pitY], hipW = Math.max(z.hips / 4 + 2.5, w2 - 1);
    top = rise ? [[nw - 0.8, -rise], [0, -rise - 0.3]] : [[nw - 1.5, 1], [0, 1.8]];
    const hem = dress ? hipW + { slim: 1, straight: 7, wide: 20 }[s.leg ?? 'straight'] : lapel ? Math.max(w2 - 1, hipW + 0.5) : low > 78 * k ? Math.max(w2 + 1, hipW + 1.5) : w2 - (s.ribs ? 2 : 0.6);
    half.push(N);
    if (sleeves) {
      const S: P2 = [sh, drop], len = { short: 22, elbow: 32, three: 45, long: 60 }[s.sleeve ?? 'long'] * k + (outer ? 2 : 0) - Math.max(sh - z.shoulders / 2, 0) * 0.6;
      const cuff = ({ short: 15.5, elbow: 14, three: 12, long: 10.5 }[s.sleeve ?? 'long'] + (loose - 1) * 1.5 + (outer ? 2.5 : 0)) * (s.ribs && s.sleeve === 'long' ? 0.86 : 1), a = { short: 26, elbow: 33, three: 38, long: 40 }[s.sleeve ?? 'long'] * (Math.PI / 180), d: P2 = [Math.cos(a), Math.sin(a)], e: P2 = [-d[1], d[0]];
      const T: P2 = [S[0] + d[0] * len, S[1] + d[1] * len], B: P2 = [T[0] + e[0] * cuff, T[1] + e[1] * cuff];
      const reach = (P[0] - S[0]) * d[0] + (P[1] - S[1]) * d[1] + len * 0.2, full = 16.5 + loose * 1.6 + (outer ? 2 : 0), M: P2 = [S[0] + d[0] * reach + e[0] * full, S[1] + d[1] * reach + e[1] * full];
      half.push(...bend(N, [sh * 0.86, drop * 0.72], mix(S, T, 0.12), 8).slice(1), mix(S, T, 0.5), T, B, ...bend(B, len < 36 * k ? mix(B, P, 0.6) : M, P, 12).slice(1));
      m.cuffTopR = T; m.cuffBotR = B; m.cuffTopL = other(T); m.cuffBotL = other(B);
      p.shoulder = [S, P]; p.axis = [d, e];
      both({ at: bend(S, [S[0] - 3.2, pitY * 0.62], P), w: 0.4, dark: 0.4, side: 0 });
      const c = (g: number): P2[] => [[T[0] - d[0] * g, T[1] - d[1] * g], [B[0] - d[0] * g, B[1] - d[1] * g]];
      if (s.ribs) { const q: P2[] = [T, B, c(6)[1]!, c(6)[0]!].map((v, i) => [v[0] + d[0] * (i < 2 ? 3 : 0), v[1] + d[1] * (i < 2 ? 3 : 0)]); q[0] = [q[0]![0] - e[0] * 3, q[0]![1] - e[1] * 3]; q[3] = [q[3]![0] - e[0] * 3, q[3]![1] - e[1] * 3]; q[1] = [q[1]![0] + e[0] * 3, q[1]![1] + e[1] * 3]; q[2] = [q[2]![0] + e[0] * 3, q[2]![1] + e[1] * 3]; ribs.push(q, q.map(other)); both({ at: c(6), w: 0.4, dark: 0.4, side: 0 }); }
      else if (neck === 'collar' && s.sleeve === 'long' && !outer) both({ at: c(6.5), w: 0.35, dark: 0.4, side: 0 });
      else both({ at: c(outer ? 3 : 2), w: 0.2, dark: 0.3, side: 0, stitch: true });
    } else {
      const S: P2 = [Math.min(sh - 2, nw + 8), 3];
      half.push(S, ...bend(S, [S[0] - 0.8, pitY * 0.82], P).slice(1));
      m.shoulderR = S; m.shoulderL = other(S);
      both({ at: bend([S[0] - 1.2, 3], [S[0] - 2, pitY * 0.84], [w2 - 0.6, pitY + 1.2]), w: 0.2, dark: 0.3, side: 0, stitch: true });
    }
    if (dress) { const waistY = 41 * k, waist = w2 - [3.5, 3, 1, 0][loose]!; half.push(...bend(P, [waist, pitY + 6], [waist, waistY], 8).slice(1), ...bend([waist, waistY], [hipW + 0.5, waistY + 12], [hem, low], 10).slice(1)); lines.push({ at: [[-waist, waistY], [waist, waistY]], w: 0.35, dark: 0.35, side: 0 }); }
    else if (lapel) { const y = Math.min(43 * k, low - 10), waist = w2 - [4, 3, 1.6, 0.4][loose]!; half.push(...bend(P, [waist, pitY + 7], [waist, y], 8).slice(1), ...bend([waist, y], [waist + 0.4, y + 9], [hem, low], 8).slice(1)); }
    else half.push([hem + (w2 - hem) * 0.4, (pitY + low) / 2], [hem, low]);
    for (let i = 1; i <= 6; i++) half.push([hem * (1 - i / 6), low + (dress ? 1.2 : 0.6) * (1 - (1 - i / 6) ** 2)]);
    m.neckR = N; m.neckL = other(N); m.neckF = [0, deep]; if (neckPower(s) < 2) m.neckV = [0, deep]; m.pitR = P; m.pitL = other(P); m.hemR = [hem, low]; m.hemL = [-hem, low];
    if (s.ribs) { const g = low - 6; ribs.push([[-hem - 4, g], [hem + 4, g], [hem + 4, low + 4], [-hem - 4, low + 4]]); lines.push({ at: [[-w2, g], [w2, g]], w: 0.4, dark: 0.4, side: 0 }); }
    else lines.push({ at: [[-hem, low - 2.2], [0, low - 1.6], [hem, low - 2.2]], w: 0.2, dark: 0.3, side: 0, stitch: true });
    // The neckline, as the front is cut: a band, a collar or a high neck.
    const edge = (g: number): P2[] => Array.from({ length: 25 }, (_, i): P2 => { const u = i / 12 - 1; return [u * (nw + g), (deep + g) * (1 - Math.abs(u) ** neckPower(s)) + (g ? -0.2 : 0)]; });
    if (neck === 'round' || neck === 'v') { if (!outer || neck === 'round') { const g = outer ? 3 : 1.9; dark.push([...edge(0), ...edge(g).reverse()]); lines.push({ at: edge(g), w: 0.3, dark: 0.4, side: 1 }); lines.push({ at: [[-nw - 1.5, 1.6], [0, 4], [nw + 1.5, 1.6]], w: 0.3, dark: 0.35, side: 2 }); } }
    if (neck === 'high') { lines.push({ at: Array.from({ length: 13 }, (_, i): P2 => { const u = i / 6 - 1; return [u * (nw + 0.4), 4.6 * (1 - u * u) + 1.6]; }), w: 0.35, dark: 0.4, side: 1 }, { at: [[-nw - 0.5, 1], [0, 1.8], [nw + 0.5, 1]], w: 0.35, dark: 0.35, side: 2 }); }
    if (neck === 'collar') {
      const tip: P2 = [nw + (outer ? 2.5 : 0.6), deep + (outer ? 8 : 6)], leaf: P2[] = [[nw + 0.6, -1], tip, [1.2, deep + 1]];
      // The leaves lie on top: a little lighter, with a soft shadow under their edge and a row of stitches inside it.
      const rim: P2[] = [[nw + 1.6, 0.6], tip, [0.9, deep + 0.8]], q = (d: number) => rim.map(([x, y]): P2 => [x + d * 0.5, y + d]);
      for (const [d, w, dk] of [[1, 2.2, 0.08], [0.5, 1.2, 0.13], [0, 0.35, 0.42]] as const) both({ at: q(d), w, dark: dk, side: 1 });
      both({ at: [[nw + 0.9, 0.8], [tip[0] - 0.75, tip[1] - 1.1], [1.3, deep + 0.1]], w: 0.18, dark: 0.35, side: 1, stitch: true }); folds.push({ at: leaf, turn: 12 }, { at: leaf.map(other), turn: -12 });
      lines.push({ at: [[-nw - 1, 2.2], [0, 3.6], [nw + 1, 2.2]], w: 0.45, dark: 0.45, side: 2 });
    }
    if (lapel) {
      // The front edge folds over from the collar down to the top button.
      const edge = (y: number) => nw * (1 - y / deep) ** (1 / neckPower(s)), wide = { 0: 7.4, 1: 8, 2: 8.8, 3: 9.6 }[loose], notch: P2 = [edge(9.5) + wide * 0.62, 10.2], peak: P2 = [edge(11) + wide, 11.6];
      const roll: P2[] = Array.from({ length: 12 }, (_, i): P2 => { const y = 10.2 + ((deep - 10.2) * i) / 11; return [edge(y) - 0.4, y]; }), belly = bend(peak, [edge(deep * 0.62) + wide * 0.98, deep * 0.66], [0.9, deep + 0.6], 16);
      const leaf: P2[] = [...roll, ...[...belly].reverse(), notch], collar: P2[] = [[nw - 1, -2.4], [nw + 3.6, 0.4], [notch[0] + 1.7, notch[1] - 1.9], notch, [edge(10.2) - 0.4, 10.2], [edge(5) - 0.4, 5]];
      folds.push({ at: leaf, turn: 15 }, { at: leaf.map(other), turn: -15 }, { at: collar, turn: 38 }, { at: collar.map(other), turn: -38 });
      const out = (l: P2[], d: number) => l.map((q): P2 => [q[0] + d, q[1] + d * 0.5]);
      for (const [d, w, dk] of [[1.1, 2.4, 0.12], [0.6, 1.3, 0.2], [0, 0.4, 0.55]] as const) both({ at: out([notch, peak, ...belly.slice(1)], d), w, dark: dk, side: 1 });
      both({ at: [[nw + 3.6, 0.4], [notch[0] + 1.7, notch[1] - 1.9], notch, [edge(10.2) - 0.4, 10.2]], w: 0.4, dark: 0.55, side: 1 });
      lines.push({ at: [[-nw - 3.4, 0.6], [0, 4.2], [nw + 3.4, 0.6]], w: 0.45, dark: 0.45, side: 2 }, { at: [[0, 4.2], [0, low + 2]], w: 0.3, dark: 0.35, side: 2 });
      both({ at: [[hem * 0.55, low - 20], [hem * 0.57, low + 2]], w: 0.45, dark: 0.5, side: 2 });
      // Closed at the button, and cut away below it.
      const y1 = deep + 1.4, y2 = Math.min(deep + 12.5, low - 9), gap: P2[] = [[0, y2 + 2], ...bend([0.3, y2 + 2], [0.9, low - 5], [4.6, low + 1.5], 10), ...bend([-0.1, y2 + 2], [-0.5, low - 5], [-3.4, low + 1.5], 10).reverse()];
      p.gap = gap; lines.push({ at: [[1.7, deep + 0.5], [1.6, y2 + 2]], w: 0.4, dark: 0.55, side: 1 }, { at: bend([1.6, y2 + 2], [2, low - 5], [4.8, low + 1.5], 10), w: 0.5, dark: 0.5, side: 1 }, { at: bend([-0.3, y2 + 2], [-0.7, low - 5], [-3.6, low + 1.5], 10), w: 0.5, dark: 0.5, side: 1 });
      pins.push({ at: [0.2, y1 + 0.8], r: 1.05 }, { at: [0.2, y2], r: 1.05 });
      // Pockets with flaps, a breast pocket and the darts.
      const py = Math.min(deep + 13, low - 17), px = w2 * 0.56;
      for (const sd of [1, -1]) { const flap: P2[] = [[px - 7, py + 0.5], [px + 7, py - 0.5], [px + 7.1, py + 4.3], [px - 6.9, py + 5.4]].map(([x, y]): P2 => [x! * sd, y!]); lines.push({ at: [...flap, flap[0]!], w: 0.4, dark: 0.45, side: 1 }, { at: [flap[3]!, flap[2]!].map((q): P2 => [q[0], q[1] + 0.6]), w: 1.1, dark: 0.18, side: 1 }); }
      const bx = Math.max(peak[0] - 1.5, w2 * 0.42), by = 23.5; lines.push({ at: [[bx, by + 1], [bx + 9.5, by - 0.4], [bx + 9.5, by + 1.9], [bx, by + 3.3], [bx, by + 1]], w: 0.35, dark: 0.45, side: 1 });
      both({ at: [[px - 2.5, by + 8], [px - 1.5, py]], w: 0.25, dark: 0.3, side: 1 });
      if (m.cuffTopR && p.axis) { const [d, e] = p.axis; for (let i = 0; i < 3; i++) { const q: P2 = [m.cuffTopR[0] - d[0] * (3 + i * 1.8) + e[0] * 1.6, m.cuffTopR[1] - d[1] * (3 + i * 1.8) + e[1] * 1.6]; pins.push({ at: q, r: 0.65 }, { at: other(q), r: 0.65 }); } }
    }
    const f = lapel ? 'closed' : s.front ?? 'closed';
    if (f === 'zip') lines.push({ at: [[0, neck === 'high' ? 1 : deep], [0, low + 2]], w: 1.5, dark: 0.55, side: 1, metal: true });
    if (f === 'buttons') {
      const x = outer ? 3.2 : 1.6; lines.push({ at: [[x, deep], [x, low + 2]], w: 0.28, dark: 0.45, side: 1 }, { at: [[-x, deep], [-x, low + 2]], w: 0.18, dark: 0.25, side: 1, stitch: true });
      const n = Math.max(3, Math.round((Math.min(low, 95 * k) - deep) / (outer ? 13 : 9.5))); for (let i = 0; i < n; i++) dots.push([0, deep + 2.5 + ((Math.min(low, 95 * k) - deep - (outer ? 14 : 11)) * i) / (n - 1)]);
    }
    if (outer && !lapel) both({ at: [[w2 * 0.42, Math.min(low - 17, 47 * k)], [w2 * 0.74, Math.min(low - 17, 47 * k) + 11]], w: 0.7, dark: 0.5, side: 1 });
  }
  const line: P2[] = [...[...top.slice(1).reverse(), top[0]!].flatMap((q): P2[] => [q]), ...half];
  // Right half clockwise from the middle top, then the left half back up.
  const right = line.filter((q, i) => !i || Math.hypot(q[0] - line[i - 1]![0], q[1] - line[i - 1]![1]) > 1e-3), left = right.filter((q) => q[0] > 1e-3).map(other).reverse(), all = [...right, ...left];
  let x1 = 0, y0 = 1e9, y1 = -1e9; for (const q of all) { x1 = Math.max(x1, Math.abs(q[0])); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const cm = Math.max(2 * x1 + 4, y1 - y0 + 4) / side, X0 = -x1 - 2, Y0 = y0 - 2, px = (q: P2): P2 => [Math.round(((q[0] - X0) / cm) * 10) / 10, Math.round(((q[1] - Y0) / cm) * 10) / 10];
  // Points close together keep the corners sharp when the outline is smoothed later.
  const close = all.flatMap((q, i) => along([q, all[(i + 1) % all.length]!], 1.2).slice(0, -1));
  return { outline: close.map(px), marks: Object.fromEntries(Object.entries(m).map(([a, q]) => [a, px(q)])), w: Math.round((2 * x1 + 4) / cm), h: Math.round((y1 - y0 + 4) / cm), cm, paint: { ...p, x0: X0, y0: Y0 } };
}

/** Where a point of the shape lies on its piece of cloth, in cm: the body with straight legs, or a sleeve lying down along the body. */
export function place(p: Paint, x: number, y: number): { u: number; v: number; arm: boolean } {
  const S = p.shoulder, ax = p.axis, L = p.legs;
  if (S && ax) {
    // Beyond the pit, the space between sleeve and body is split down the middle.
    const X = Math.abs(x), [A, P] = S, [d, e] = ax, t = Math.min(Math.max((y - A[1]) / (P[1] - A[1]), 0), 1);
    const arm = y < P[1] ? X > A[0] + (P[0] - A[0]) * t ** 1.6 - 2.2 * Math.sin(Math.PI * t) : X > P[0] + (y - P[1]) * (d[0] / d[1]) * 0.3;
    if (arm) { const a = X - P[0], c = y - P[1]; return { v: P[1] + a * d[0] + c * d[1], u: (P[0] - a * e[0] - c * e[1]) * Math.sign(x), arm }; }
  } else if (L) return { u: x - Math.sign(x) * (L.to - L.from) * Math.max(y - L.y, 0) / Math.max(L.end - L.y, 1), v: y, arm: false };
  return { u: x, v: y, arm: false };
}
/** How the fabric lies on the garment: its real width in cm, its turn in degrees and how light it is. */
export interface Lay { cm: number; turn: number; light: number }
/** Paints the front and the back of a shape in a fabric. `sleeve` is a second fabric for the sleeves. `print` may
 *  change each dot of the cloth, before the seams, ribs and buttons go on. */
export function sew(b: Blank, tile: Pic, lay: Lay, sleeve?: { tile: Pic; lay: Lay }, print?: (o: Uint8ClampedArray, i: number, z: { u: number; v: number; arm: boolean }, back: boolean) => void): { front: Pic; back: Pic } {
  const { paint: p, cm, w, h } = b;
  // The tile is first brought to the size it will have on the garment, so fine patterns don't shimmer.
  const ready = (t: Pic, l: Lay) => { const W = Math.max(2, Math.min(Math.round(l.cm / cm), t.width * 2)), H = Math.max(2, Math.round((W * t.height) / t.width)), a = (l.turn * Math.PI) / 180; return { t: W < t.width ? crop(t, 0, 0, t.width, t.height, W, H) : t, k: l.cm, r: (l.cm * t.height) / t.width, c: Math.cos(a), s: Math.sin(a), g: l.light }; };
  const main = ready(tile, lay), arm = sleeve ? ready(sleeve.tile, sleeve.lay) : main;
  const paintSide = (back: boolean): Pic => {
    const o = pic(w, h), flip = back ? -1 : 1, at = (v: P2): P2 => [(v[0] - p.x0) / cm, (v[1] - p.y0) / cm], over = back ? [] : p.folds.map((f) => ({ m: fill(f.at.map(at), w, h), c: Math.cos((f.turn * Math.PI) / 180), s: Math.sin((f.turn * Math.PI) / 180) }));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = p.x0 + (i + 0.5) * cm, y = p.y0 + (j + 0.5) * cm, q = (j * w + i) * 4, z = place(p, x, y), f = z.arm ? arm : main, t = over.find((g) => g.m[j * w + i]); let u = z.u * flip, v = z.v;
      if (t) [u, v] = [u * t.c + v * t.s, -u * t.s + v * t.c];
      const T = f.t, tx = (((u * f.c + v * f.s) / f.k) % 1 + 1) % 1 * T.width, ty = (((-u * f.s + v * f.c) / f.r) % 1 + 1) % 1 * T.height;
      const a = Math.floor(tx - 0.5), c = Math.floor(ty - 0.5), fx = tx - 0.5 - a, fy = ty - 0.5 - c, a0 = (a + T.width) % T.width, a1 = (a + 1) % T.width, c0 = ((c + T.height) % T.height) * T.width, c1 = ((c + 1) % T.height) * T.width, D = T.data;
      for (let n = 0; n < 3; n++) o.data[q + n] = ((D[(c0 + a0) * 4 + n]! * (1 - fx) + D[(c0 + a1) * 4 + n]! * fx) * (1 - fy) + (D[(c1 + a0) * 4 + n]! * (1 - fx) + D[(c1 + a1) * 4 + n]! * fx) * fy) * f.g;
      o.data[q + 3] = 255; print?.(o.data, q, z, back);
    }
    const shade = (i: number, k: number) => { for (let n = 0; n < 3; n++) o.data[i + n] = o.data[i + n]! * k; };
    for (const r of p.ribs) { const m = fill(r.map(at), w, h), a = r[0]!, z = r[1]!, l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, d: P2 = [(z[0] - a[0]) / l, (z[1] - a[1]) / l]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m[j * w + i]) shade((j * w + i) * 4, 0.86 + 0.1 * Math.sin((((p.x0 + i * cm) * d[0] + (p.y0 + j * cm) * d[1]) * Math.PI * 2) / 0.9)); }
    if (!back) for (const r of p.dark) { const m = fill(r.map(at), w, h); for (let i = 0; i < w * h; i++) if (m[i]) shade(i * 4, 0.93); }
    if (!back) for (const g of over) for (let i = 0; i < w * h; i++) if (g.m[i]) shade(i * 4, 1.04);
    if (!back && p.gap) { const m = fill(p.gap.map(at), w, h); for (let i = 0; i < w * h; i++) if (m[i]) shade(i * 4, 0.42); }
    for (const l of p.lines) if (!l.side || (l.side === 2) === back) stroke(o, l.at.map(at), l, cm);
    if (!back) for (const q of p.dots) button(o, at(q), (p.outer || p.kind === 'trousers' ? 1.05 : 0.6) / cm);
    if (!back) for (const q of p.pins) button(o, at(q.at), q.r / cm, true);
    return o;
  };
  return { front: paintSide(false), back: paintSide(true) };
}
/** A seam, a row of stitches or a zip along a line. */
export function stroke(o: Pic, at: P2[], l: Line, cm: number) {
  const r = Math.max(l.w / cm / 2, 0.7); let run = 0;
  for (let n = 0; n + 1 < at.length; n++) {
    const A = at[n]!, B = at[n + 1]!, X = B[0] - A[0], Y = B[1] - A[1], L = Math.hypot(X, Y); if (L < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1]) - r - 1)); y < Math.min(o.height, Math.max(A[1], B[1]) + r + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0]) - r - 1)); x < Math.min(o.width, Math.max(A[0], B[0]) + r + 1); x++) {
      const t = ((x + 0.5 - A[0]) * X + (y + 0.5 - A[1]) * Y) / (L * L); if (t < 0 || t >= 1) continue;
      const d = Math.abs((x + 0.5 - A[0]) * Y - (y + 0.5 - A[1]) * X) / L, k = Math.min(Math.max(r + 0.5 - d, 0), 1); if (!k) continue;
      const s = (run + t * L) * cm, i = (y * o.width + x) * 4;
      if (l.stitch && s % 0.55 > 0.36) continue;
      if (l.metal) { const c = d * cm < 0.42 ? (s % 0.36 < 0.2 ? 196 : 96) : -1; for (let q = 0; q < 3; q++) o.data[i + q] = c < 0 ? o.data[i + q]! * (1 - k * 0.5) : c; continue; }
      // On nearly black cloth a line shows lighter, on any other darker.
      const lift = Math.max(o.data[i]!, o.data[i + 1]!, o.data[i + 2]!) < 40 ? k * l.dark * 34 : 0;
      for (let q = 0; q < 3; q++) o.data[i + q] = o.data[i + q]! * (1 - k * l.dark) + lift;
    }
    run += L;
  }
}
/** `horn` buttons are dark brown on any cloth but a nearly black one. */
function button(o: Pic, c: P2, r: number, horn = false) {
  const i0 = ((Math.min(Math.round(c[1]), o.height - 1) * o.width + Math.round(c[0])) * 4), pale = 0.3 * o.data[i0]! + 0.59 * o.data[i0 + 1]! + 0.11 * o.data[i0 + 2]! > 150, dim = 0.3 * o.data[i0]! + 0.59 * o.data[i0 + 1]! + 0.11 * o.data[i0 + 2]! < 48;
  for (let y = Math.max(0, Math.floor(c[1] - r - 2)); y < Math.min(o.height, c[1] + r + 3); y++) for (let x = Math.max(0, Math.floor(c[0] - r - 2)); x < Math.min(o.width, c[0] + r + 3); x++) {
    const X = x + 0.5 - c[0], Y = y + 0.5 - c[1], d = Math.hypot(X, Y), i = (y * o.width + x) * 4;
    if (d > r) { if (d < r + 2) for (let q = 0; q < 3; q++) o.data[i + q] = o.data[i + q]! * 0.7; continue; }
    const hole = [-0.24, 0.24].some((a) => [-0.24, 0.24].some((b) => Math.hypot(X - a * r, Y - b * r) < r * 0.13)), v = (horn ? (dim ? 96 : 44) : pale ? 92 : 222) * (d > r * 0.78 ? 1.08 : 0.96) * (hole ? 0.45 : 1);
    o.data[i] = v; o.data[i + 1] = v * (horn ? 0.8 : 0.97); o.data[i + 2] = v * (horn ? 0.66 : 0.92);
  }
}
