// One photo for a ready-made shape: finds the item of the kind that was picked, and takes its cloth. All of it on the device.
import { SPOTS } from '../engine/find';
import type { P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { cutAt, findWearer, type Wearer } from './cutout';
import { ask } from './engine';
import { mirror } from './mirror';
import { canvasOf, pixels } from './pics';
import { flatWidth, type TypeId, typeOf } from './types';

export interface Ready {
  /** The square of cloth, and how wide it really is. */ fabric: Pic; cm: number;
  /** The whole item with its colours run on past the edge, and where its body and a sleeve are, 0..1. */ photo: Pic | null; parts: { body: P2[]; sleeve: P2[] | null } | null;
  /** Something sits in one place on it, like a print or a band. */ print: boolean; /** The cloth is of one colour, so what shows on it is creases. */ plain: boolean;
}
export interface Look { mask: { data: Float32Array; w: number; h: number }; /** Whether it looks like that kind of item. */ sure: boolean; /** Null when no clean piece of cloth was big enough. */ ready: Ready | null }
/** A step that may hang, for example on a slow download, is given up after a while. */
export const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((ok) => { setTimeout(() => ok(null), ms); })]);
/** Less like its kind than this, and the app asks instead of guessing. */
export const SURE = 0.6;
/** Finds the item. `spot` is where somebody tapped on it, 0..1; `known` is an outline that is right already. */
export async function lookFor(photo: HTMLCanvasElement, type: TypeId, spot?: P2, known?: { data: Float32Array; w: number; h: number }): Promise<Look | null> {
  const t = typeOf(type), { kind } = t; if (kind === 'shoe') return null;
  const p = pixels(photo), wide = flatWidth(t, 'regular', mirror().reading ?? { chest: 96, waist: 82, hips: 98 }), firsts = known ? [known] : []; let wearer: Wearer | null = null;
  if (!known && !spot) wearer = await within(findWearer(photo).catch((e: unknown) => { console.warn(e); return null; }), 20000);
  if (!known) for (const [x, y] of spot ? [spot] : SPOTS[kind]) firsts.push(await cutAt(photo, x, y));
  const f = await ask('find', { photo: p, firsts, kind, wide, open: t.group === 'outer' || type === 'shirt', wearer: wearer ?? undefined }); if (!f) return null;
  const { mask, cloth, fabric, parts, plain } = f, sure = !!spot || !!known || f.sure >= SURE;
  // A blazer's lapels are part of the shape, so its cloth goes all over.
  const whole = parts && type !== 'blazer' ? await ask('spill', { photo: p, mask }) : null;
  return { mask, sure, ready: fabric && cloth ? { fabric, cm: cloth.cm, photo: whole, parts: whole && parts, print: f.print, plain } : null };
}
/** The photo's surroundings as a dark layer, so that only the found item is lit. */
export function shade(m: Look['mask']): string {
  const c = canvasOf(m.w, m.h), g = c.getContext('2d'); if (!g) return ''; const d = g.createImageData(m.w, m.h);
  for (let i = 0; i < m.w * m.h; i++) d.data[i * 4 + 3] = m.data[i]! > 0.5 ? 0 : 170;
  g.putImageData(d, 0, 0); return c.toDataURL('image/png');
}
