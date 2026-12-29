// Clothes on a person in a photo, such as a shop's model: which part of the picture is the one garment asked for,
// cut out and ready to be laid flat (see unfold.ts).
import { joined, lab } from './colourcut';
import { hemLine, openFront } from './layered';
import { clamp } from './math';
import type { Kind, P2 } from './pattern';
import { blur, type Pic } from './pixels';

/** What each part of a photo is, 0..1, on one grid: clothes, bare skin (not the face), and shoes, bags and the like. */
export interface Classes { w: number; h: number; clothes: Float32Array; skin: Float32Array }
export interface Worn { data: Float32Array; w: number; h: number }
/** Points of the body in the photo's own left and right. */
export interface Body { sh: [P2, P2]; el: [P2, P2]; wr: [P2, P2]; hip: [P2, P2]; kn: [P2, P2]; an: [P2, P2]; top: P2; mid: P2; long: number; wide: number }
/** `pts` are the 33 points of the pose finder, in any units. */
export function readPose(pts: P2[]): Body {
  const two = (a: number, b: number): [P2, P2] => [pts[a]!, pts[b]!], turned = pts[11]![0] + pts[23]![0] < pts[12]![0] + pts[24]![0];
  const pick = (l: number): [P2, P2] => (turned ? two(l, l + 1) : two(l + 1, l)), sh = pick(11), hip = pick(23);
  const top: P2 = [(sh[0][0] + sh[1][0]) / 2, (sh[0][1] + sh[1][1]) / 2], mid: P2 = [(hip[0][0] + hip[1][0]) / 2, (hip[0][1] + hip[1][1]) / 2];
  return { sh, el: pick(13), wr: pick(15), hip, kn: pick(25), an: pick(27), top, mid, long: Math.hypot(mid[0] - top[0], mid[1] - top[1]) || 1, wide: Math.hypot(sh[0][0] - sh[1][0], sh[0][1] - sh[1][1]) || 1 };
}
export const toLine = (x: number, y: number, a: P2, b: P2) => { const u = b[0] - a[0], v = b[1] - a[1], t = clamp(((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1), 0, 1); return Math.hypot(x - a[0] - u * t, y - a[1] - v * t); };
export const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Is somebody wearing the clothes in this photo? Needs the shoulders, hips and a fair patch of skin. */
export function isWorn(c: Classes, pts: P2[] | null): boolean {
  if (!pts) return false;
  let skin = 0, cloth = 0;
  for (let i = 0; i < c.w * c.h; i++) { if (c.skin[i]! > 0.5) skin++; if (c.clothes[i]! > 0.5) cloth++; }
  return skin > c.w * c.h * 0.002 && skin > cloth * 0.03;
}
/** Cuts one garment off the person wearing it. `pts` are 0..1 across and down the photo. */
export function wornCut(photo: Pic, c: Classes, pts: P2[], kind: Kind, size = 420): Worn | null {
  const { L, w, h } = lab(photo, size), n = w * h, B = readPose(pts.map(([x, y]): P2 => [x * w, y * h]));
  const get = (m: Float32Array, i: number) => { const x = i % w, y = (i - x) / w; return m[Math.min(c.h - 1, Math.floor(((y + 0.5) * c.h) / h)) * c.w + Math.min(c.w - 1, Math.floor(((x + 0.5) * c.w) / w))]!; };
  const cloth = Uint8Array.from({ length: n }, (_, i) => (get(c.clothes, i) > 0.5 ? 1 : 0)), skin = Uint8Array.from({ length: n }, (_, i) => (get(c.skin, i) > 0.5 ? 1 : 0));
  const T = B.long, ax = (B.mid[0] - B.top[0]) / T, ay = (B.mid[1] - B.top[1]) / T;
  // How far down the body a point is: 0 at the shoulders, 1 at the hips.
  const down = (i: number) => { const x = i % w, y = (i - x) / w; return ((x - B.top[0]) * ax + (y - B.top[1]) * ay) / T; };
  const arm = (i: number) => { const x = i % w, y = (i - x) / w; return Math.min(...[0, 1].flatMap((s) => [toLine(x, y, B.sh[s]!, B.el[s]!), toLine(x, y, B.el[s]!, B.wr[s]!)])); };
  const leg = (i: number) => { const x = i % w, y = (i - x) / w; return Math.min(...[0, 1].flatMap((s) => [toLine(x, y, B.hip[s]!, B.kn[s]!), toLine(x, y, B.kn[s]!, B.an[s]!)])); };
  const trunk = (i: number) => toLine(i % w, Math.floor(i / w), B.top, B.mid);
  const lower = kind === 'trousers' || kind === 'skirt', all = kind === 'dress' || kind === 'strapdress';
  let on = cloth;
  if (!all) {
    const upSeed = (i: number) => !!cloth[i] && down(i) > 0.18 && down(i) < 0.72 && trunk(i) < B.wide * 0.36, lowSeed = (i: number) => !!cloth[i] && down(i) > 1.22 && leg(i) < T * 0.13;
    const hem = hemLine({ L, w, h, cloth, skin }, B, arm, upSeed, lowSeed), r = Math.max(1, Math.round(T * 0.012));
    const like = hem.like && blur(hem.like, w, h, r, 2), here = like && blur(Float32Array.from(cloth), w, h, r, 2);
    const up = (i: number) => {
      const x = i % w, y = (i - x) / w, past = down(i) - hem.at((x - B.top[0]) * ay - (y - B.top[1]) * ax); if (past <= 0) return true;
      // A sleeve that hangs lower than the hem: close to an arm that is covered, and not clearly the other colour.
      for (const s of [0, 1]) if (hem.sleeve[s]) { const a = Math.min(toLine(x, y, B.sh[s]!, B.el[s]!), toLine(x, y, B.el[s]!, B.wr[s]!)); if ((0.075 - a / T) * 70 + (like ? clamp(like[i]! / Math.max(here![i]!, 0.2), -4, 4) : 0) > 0) return true; }
      return false;
    };
    on = Uint8Array.from(cloth, (v, i) => (v && up(i) !== lower ? 1 : 0));
    // An open jacket: what shows between its two sides is another garment.
    if (kind === 'top') { const gap = openFront({ L, w, h, cloth }, B, hem.at); if (gap) on = Uint8Array.from(on, (v, i) => (v && !gap[i] ? 1 : 0)); }
  }
  // Floor and shadow between and under the feet are not trouser legs.
  if (kind === 'trousers') { const knee = (B.kn[0][1] + B.kn[1][1]) / 2, foot = Math.max(B.an[0][1], B.an[1][1]) + T * 0.07; on = Uint8Array.from(on, (v, i) => { const y = Math.floor(i / w); return v && y < foot && (y < knee || leg(i) < T * 0.26) ? 1 : 0; }); }
  // The one piece that covers the middle of the body part.
  const heart: P2[] = lower ? [...[0, 1].flatMap((s) => [0.25, 0.5].map((t) => lerp2(B.hip[s]!, B.kn[s]!, t)))] : [0.35, 0.5, 0.65].flatMap((t) => [-0.2, 0, 0.2].map((s): P2 => [B.top[0] + ax * T * t + s * B.wide, B.top[1] + ay * T * t])), from = heart.map(([x, y]) => clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1));
  const one = joined(w, h, from, (i) => !!on[i]);
  let count = 0; for (const v of one) count += v;
  if (count < n * 0.006) return null;
  // Small gaps close, larger ones stay for the person to see.
  const done = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!one[i] && !done[i]) {
    const hole = [i]; let edge = false; done[i] = 1;
    for (let k = 0; k < hole.length; k++) { const j = hole[k]!, x = j % w; if (!x || x === w - 1 || j < w || j >= n - w) { edge = true; continue; } for (const q of [j - 1, j + 1, j - w, j + w]) if (!one[q] && !done[q]) { done[q] = 1; hole.push(q); } }
    if (!edge && hole.length < T * T * 0.014) for (const j of hole) one[j] = 1;
  }
  const soft = blur(Float32Array.from(one), w, h, 1, 2);
  return { data: Float32Array.from(soft, (v) => clamp((v - 0.5) * 2.4 + 0.5, 0, 1)), w, h };
}
