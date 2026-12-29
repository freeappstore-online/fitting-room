// Finding clothes and people in a photo: with the recognition tool, or by colour where a browser can't run it.
import { useEffect } from 'react';
import type { P2 } from '../engine/pattern';
import type { Classes } from '../engine/worn';
import { ask } from './engine';
import { pixels } from './pics';

let loaded: Promise<typeof import('../../vision/vision')> | undefined;
/** The photo tools, fetched when first needed. */
export const tools = () => (loaded ??= import('../../vision/vision').catch((e: unknown) => { loaded = undefined; throw e; }));
/** For screens that read photos: the tools take a lot of a phone's memory, which the 3D person needs next. */
export const useFreeTools = () => useEffect(() => () => { void loaded?.then((v) => v.dropTools()).catch(() => undefined); }, []);
let blind = false;
const byColour = (img: HTMLCanvasElement, x: number, y: number) => ask('colour', { photo: pixels(img), x, y });
/** The whole item in a picture. An even backdrop, as in most shop pictures, gives the cleanest outline. */
export const cutItem = async (img: HTMLCanvasElement) => (await ask('studio', { photo: pixels(img) })) ?? cutAt(img, 0.5, 0.5);
/** The thing under a point of the picture (0..1 across and down). */
export async function cutAt(img: HTMLCanvasElement, x: number, y: number) {
  if (!blind) try { const { cutAt: cut } = await tools(); return await cut(img, x, y); } catch (e) { blind = true; console.warn('Cutting by colour instead.', e); }
  return byColour(img, x, y);
}
/** The person in a photo: the points of their body and their outline. */
export async function findPerson(img: HTMLCanvasElement) {
  const { findPerson: find } = await tools(), p = await find(img);
  if (!p) return null;
  if (p.mask) return { points: p.points, mask: p.mask };
  const at = (k: 'x' | 'y') => (p.points[11]![k] + p.points[12]![k] + p.points[23]![k] + p.points[24]![k]) / 4;
  return { points: p.points, mask: await byColour(img, at('x'), at('y')) };
}
export interface Wearer { points: P2[]; classes: Classes }
/** Somebody wearing the clothes in a photo: where their body is, and what is cloth and what is skin. */
export async function findWearer(img: HTMLCanvasElement): Promise<Wearer | null> {
  const v = await tools(), p = await v.findPerson(img);
  return p && { points: p.points.map((q): P2 => [q.x, q.y]), classes: await v.clothesIn(img) };
}
/** Any mask laid over a photo of W by H, 0..1. */
export function overlay(m: { data: Float32Array | Uint8Array; w: number; h: number }, W: number, H: number, scale = 1): Float32Array {
  const o = new Float32Array(W * H);
  for (let y = 0, i = 0; y < H; y++) { const r = Math.min(m.h - 1, Math.floor(((y + 0.5) * m.h) / H)) * m.w; for (let x = 0; x < W; x++, i++) o[i] = m.data[r + Math.min(m.w - 1, Math.floor(((x + 0.5) * m.w) / W))]! * scale; }
  return o;
}
