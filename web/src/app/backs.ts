// Works out the picture for an item's back.
import type { P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { ask } from './engine';
import { canvasFrom, jpeg, openPhoto, pixels } from './pics';
import { type TypeId, typeOf } from './types';

/** Cuts a photo of the back and lays it over the front's shape. */
export async function backFromPhoto(file: File, type: TypeId, front: { outline: P2[]; w: number; h: number }): Promise<Uint8Array> {
  const c = await openPhoto(file, 1280), { cutAt } = await import('../../vision/vision'), m = await cutAt(c, 0.5, 0.5), p = pixels(c), mask = new Float32Array(p.width * p.height);
  for (let y = 0, i = 0; y < p.height; y++) for (let x = 0; x < p.width; x++, i++) mask[i] = m.data[Math.min(Math.floor((y * m.h) / p.height), m.h - 1) * m.w + Math.min(Math.floor((x * m.w) / p.width), m.w - 1)]!;
  const b = await ask('cut', { photo: p, mask, kind: typeOf(type).kind });
  if (!b) throw new Error('The back could not be found in that photo. Put the item in the middle, on a plain floor.');
  return jpeg(canvasFrom(await ask('lay', { back: b.front, outline: b.outline, w: front.w, h: front.h, front: front.outline })));
}
export async function plainBackOf(front: Pic, outline: P2[], type: TypeId): Promise<Uint8Array | undefined> {
  const { kind } = typeOf(type);
  return kind === 'shoe' ? undefined : jpeg(canvasFrom(await ask('plain', { front, outline, kind })));
}
