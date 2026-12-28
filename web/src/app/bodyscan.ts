// Reads widths and depths of the body off a front and a side photo, using the person's height as the ruler.
import type { Me } from './types';

type P = { x: number; y: number };
interface Mask { data: Float32Array; w: number; h: number }
export interface Shot { points: P[]; mask: Mask }
export type Trouble = 'feet' | 'arms' | 'side' | 'front' | 'small';
export const TROUBLE: Record<Trouble, string> = {
  feet: 'Your whole body needs to be in the picture, from your hair to your feet.',
  arms: 'Your arms are touching your sides. Hold them a little away from your body.',
  side: 'For this one, turn sideways to the camera.',
  front: 'For this one, face the camera straight on.',
  small: 'You are very small in this picture. Move closer, or crop it.',
};
const on = (m: Mask, x: number, y: number) => (m.data[y * m.w + x] ?? 0) > 0.5;
/** Width in pixels of the stretch of body that holds x in a row, averaged over a few rows. */
function across(m: Mask, x: number, y0: number, y1: number): { w: number; left: boolean; right: boolean } {
  const all: number[] = []; let left = 0, right = 0;
  for (let y = Math.round(y0); y <= Math.round(y1); y++) {
    let c = Math.round(x);
    if (!on(m, c, y)) { let d = 1; while (d < m.w / 10 && !on(m, c - d, y) && !on(m, c + d, y)) d++; c = on(m, c - d, y) ? c - d : c + d; if (!on(m, c, y)) continue; }
    let a = c, b = c; while (a > 0 && on(m, a - 1, y)) a--; while (b < m.w - 1 && on(m, b + 1, y)) b++;
    all.push(b - a + 1);
    // Is there open space and then an arm on each side?
    for (let i = a - 2; i > 0; i--) if (on(m, i, y)) { left++; break; }
    for (let i = b + 2; i < m.w; i++) if (on(m, i, y)) { right++; break; }
  }
  all.sort((p, q) => p - q);
  return { w: all[all.length >> 1] ?? 0, left: left > all.length / 2, right: right > all.length / 2 };
}
export function readShot(s: Shot, height: number, side: boolean): { ok: true; found: NonNullable<Me['photo']> } | { ok: false; why: Trouble } {
  const { mask: m, points: p } = s, at = (i: number) => ({ x: p[i]!.x * m.w, y: p[i]!.y * m.h }), mid = (a: number, b: number) => ({ x: (at(a).x + at(b).x) / 2, y: (at(a).y + at(b).y) / 2 });
  let top = -1, end = -1;
  for (let y = 0; y < m.h; y++) { let n = 0; for (let x = 0; x < m.w; x++) if (on(m, x, y)) n++; if (n > m.w * 0.012) { if (top < 0) top = y; end = y; } }
  const nose = at(0), foot = Math.max(at(27).y, at(28).y), tall = end - top;
  if (top < 0 || top < 2 || end > m.h - 3 || foot > m.h * 0.985 || nose.y < 0) return { ok: false, why: 'feet' };
  if (tall < 220) return { ok: false, why: 'small' };
  const sh = mid(11, 12), hip = mid(23, 24), L = (hip.y - sh.y) / 0.9, wide = Math.abs(at(11).x - at(12).x);
  if (L < tall * 0.15) return { ok: false, why: 'feet' };
  if (side && wide > L * 0.42) return { ok: false, why: 'side' };
  if (!side && wide < L * 0.42) return { ok: false, why: 'front' };
  // Hair and heels add a little to what the camera sees.
  const cm = (height + 2) / tall, row = (t: number, spread: number) => { const y = sh.y + L * t, x = sh.x + (hip.x - sh.x) * Math.min(t / 0.9, 1); return across(m, x, y - L * spread, y + L * spread); };
  const chest = row(0.3, 0.02), waist = row(0.54, 0.02), hips = row(0.86, 0.03), r = (v: number) => Math.round(v * cm * 10) / 10;
  if (side) return { ok: true, found: { chestD: r(chest.w), waistD: r(waist.w), hipsD: r(hips.w) } };
  if (waist.w > wide * 1.45) return { ok: false, why: 'arms' };
  const found: NonNullable<Me['photo']> = { waistW: r(waist.w), hipsW: r(hips.w) };
  if (chest.w < wide * 1.22) found.chestW = r(chest.w);
  return { ok: true, found };
}
/** Leaves out numbers no body has, so one bad outline can't bend the shape. */
export function sane(p: NonNullable<Me['photo']>, height: number): NonNullable<Me['photo']> {
  const lim: Record<string, [number, number]> = { chestW: [0.13, 0.32], waistW: [0.11, 0.34], hipsW: [0.14, 0.36], chestD: [0.09, 0.26], waistD: [0.08, 0.3], hipsD: [0.09, 0.28] };
  return Object.fromEntries(Object.entries(p).filter(([k, v]) => { const l = lim[k]; return !!l && v > l[0] * height && v < l[1] * height; }));
}
