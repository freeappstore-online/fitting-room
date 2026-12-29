// Clothes made from a close-up of their fabric: the app's side of it. The shape comes ready-made, the photo only gives the material.
import type { Front, Leg, Long, Neck, Shape, Sleeve } from '../engine/blank';
import type { Pic } from '../engine/pixels';
import type { Swatch } from '../engine/swatches';
import { addItem, find, get, keepPicture, picture, putItOn, takeOff, uid } from './data';
import { ask } from './engine';
import { live, mirror, start } from './mirror';
import { canvasFrom, canvasOf, jpeg, picOf, pixels } from './pics';
import { flatWidth, type Item, type Made, type Size, type TypeId, typeOf } from './types';

export const SWATCHES: { id: Swatch; label: string; name: string }[] = [
  { id: 'stripes', label: 'Stripes', name: 'Striped' }, { id: 'checks', label: 'Checks', name: 'Checked' }, { id: 'print', label: 'Flowers', name: 'Flowered' }, { id: 'denim', label: 'Denim', name: 'Denim' }, { id: 'tweed', label: 'Tweed', name: 'Tweed' },
];
type Option<T> = { id: T; label: string }[];
/** What can be chosen about the shape of each kind of garment. */
export interface Options { sleeve?: Option<Sleeve>; long: Option<Long>; neck?: Option<Neck>; front?: Option<Front>; leg?: Option<Leg>; legName?: string; ribs?: boolean }
const SLEEVES: Option<Sleeve> = [{ id: 'short', label: 'Short' }, { id: 'elbow', label: 'To the elbow' }, { id: 'three', label: 'Three-quarter' }, { id: 'long', label: 'Long' }];
const NECKS: Option<Neck> = [{ id: 'round', label: 'Round' }, { id: 'v', label: 'V-neck' }, { id: 'collar', label: 'Collar' }, { id: 'high', label: 'High' }];
const FRONTS: Option<Front> = [{ id: 'closed', label: 'Plain' }, { id: 'buttons', label: 'Buttons' }, { id: 'zip', label: 'Zip' }];
export function optionsOf(type: TypeId): Options | null {
  const t = typeOf(type);
  if (t.kind === 'shoe') return null;
  if (t.kind === 'trousers') return { long: type === 'shorts' ? [{ id: 'short', label: 'Short' }, { id: 'regular', label: 'To the knee' }] : [{ id: 'long', label: 'Cropped' }, { id: 'full', label: 'Full length' }], leg: [{ id: 'slim', label: 'Slim' }, { id: 'straight', label: 'Straight' }, { id: 'wide', label: 'Wide' }], legName: 'Legs' };
  const flare: Option<Leg> = [{ id: 'slim', label: 'Straight' }, { id: 'straight', label: 'A-line' }, { id: 'wide', label: 'Full' }];
  if (t.kind === 'skirt') return { long: [{ id: 'short', label: 'Mini' }, { id: 'regular', label: 'To the knee' }, { id: 'long', label: 'Midi' }, { id: 'full', label: 'Maxi' }], leg: flare, legName: 'Skirt' };
  const sleeve = t.kind === 'top' || t.kind === 'dress' ? { sleeve: SLEEVES } : {};
  if (t.group === 'dresses') return { ...sleeve, long: [{ id: 'short', label: 'Above the knee' }, { id: 'regular', label: 'To the knee' }, { id: 'long', label: 'Midi' }, { id: 'full', label: 'Maxi' }], leg: flare, legName: 'Skirt', neck: NECKS, front: FRONTS };
  const long: Option<Long> = t.group === 'outer' ? [{ id: 'short', label: 'To the waist' }, { id: 'regular', label: 'To the hips' }, { id: 'long', label: 'Mid-thigh' }, { id: 'full', label: 'To the knee' }] : [{ id: 'short', label: 'Cropped' }, { id: 'regular', label: 'Regular' }, { id: 'long', label: 'Long' }];
  return { ...sleeve, long, neck: NECKS, front: FRONTS, ribs: true };
}
const SHAPES: Partial<Record<TypeId, Shape>> = {
  tee: { sleeve: 'short', long: 'regular', neck: 'round' }, longsleeve: { sleeve: 'long', long: 'regular', neck: 'round' }, shirt: { sleeve: 'long', long: 'regular', neck: 'collar', front: 'buttons' }, jumper: { sleeve: 'long', long: 'regular', neck: 'round', ribs: true },
  vest: { long: 'regular', neck: 'round' }, jacket: { sleeve: 'long', long: 'regular', neck: 'collar', front: 'zip' }, coat: { sleeve: 'long', long: 'full', neck: 'collar', front: 'buttons' },
  dress: { sleeve: 'elbow', long: 'regular', neck: 'round', leg: 'straight' }, strapdress: { long: 'regular', neck: 'round', leg: 'straight' }, trousers: { long: 'full', leg: 'straight' }, shorts: { long: 'short', leg: 'straight' }, skirt: { long: 'regular', leg: 'straight' },
};
export const shapeOf = (type: TypeId): Shape => ({ ...(SHAPES[type] ?? SHAPES.tee!) });
/** The shape with only choices that this kind of garment has; anything else becomes its usual one. */
export function fitShape(type: TypeId, s: Partial<Shape>): Shape {
  const o = optionsOf(type), base = shapeOf(type), out = { ...base } as Record<string, unknown>;
  for (const k of ['sleeve', 'long', 'neck', 'front', 'leg'] as const) if (s[k] && o?.[k]?.some((x) => x.id === s[k])) out[k] = s[k];
  if (o?.ribs && s.ribs !== undefined) out.ribs = !!s.ribs;
  return out as unknown as Shape;
}
/** What a backup says about how an item was made, or nothing when that makes no sense. */
export function cleanMade(v: unknown, type: TypeId): Made | undefined {
  const m = v as Partial<Made> | undefined, num = (x: unknown, a: number, b: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(Math.max(x, a), b) : d);
  if (!m || typeof m !== 'object' || m.way !== 'fabric' || typeOf(type).kind === 'shoe') return undefined;
  return { way: 'fabric', wide: num(m.wide, WIDE[0], WIDE[1], 20), span: num(m.span, 0.01, 1, 1), turn: num(m.turn, -90, 90, 0), light: num(m.light, 0.4, 1.8, 1), shape: fitShape(type, m.shape && typeof m.shape === 'object' ? m.shape : {}) };
}
/** The real width that the square in the photo can stand for, in cm. */
export const WIDE = [3, 90] as const;

/** Sizes of the person, or likely ones when the 3D person isn't there. */
function body() {
  const { me } = get(), r = mirror().reading;
  return r ?? { height: me.height, chest: me.chest ?? 96, waist: me.waist ?? 82, hips: me.hips ?? 98, inseam: me.inseam ?? me.height * 0.455, shoulders: me.height * 0.232 };
}
type Spec = Pick<Item, 'type' | 'size'> & { made: Made };
/** Sews it: the item's shape, and its pictures at most `side` pixels tall. */
function sewn({ type, size, made }: Spec, tile: Pic, side: number) {
  const t = typeOf(type), r = body(), loose = size.how === 'measured' ? 1 : ({ snug: 0, regular: 1, loose: 2 } as const)[size.ease];
  if (t.kind === 'shoe') throw new Error('Shoes need a photo of the whole shoe.');
  return ask('make', { kind: t.kind, shape: made.shape, wide: size.how === 'measured' ? size.cm : flatWidth(t, size.ease, r), loose, sizes: { height: r.height, hips: r.hips, inseam: r.inseam, shoulders: r.shoulders }, outer: t.group === 'outer', tile, lay: { cm: made.wide * made.span, turn: made.turn, light: made.light }, side });
}
const FULL = 1400, QUICK = 640;
/** The square of a photo as the fabric, at most 768 pixels wide. */
export function square(photo: HTMLCanvasElement, x: number, y: number, size: number): HTMLCanvasElement {
  const n = Math.min(768, Math.round(size)), c = canvasOf(n, n), g = c.getContext('2d'); if (!g) throw new Error('This browser could not open the picture.');
  g.imageSmoothingQuality = 'high'; g.drawImage(photo, x, y, size, size, 0, 0, n, n); return c;
}
const kept = new Map<string, Pic>();
async function tileOf(id: string): Promise<Pic> {
  const old = kept.get(id); if (old) return old;
  const b = await picture(`${id}:fabric`); if (!b) throw new Error('The fabric photo is missing on this device. Take it again.');
  const p = await picOf(b); kept.clear(); kept.set(id, p); return p;
}
/** A close-up that becomes a new item, or the new fabric of the item `id`. Gives the item's id. */
export async function makeFrom(fabric: HTMLCanvasElement | Swatch, type: TypeId, wide: number, id?: string): Promise<string> {
  await start();
  const sample = typeof fabric === 'string', { tile, span } = await ask('fabric', { photo: sample ? await ask('swatch', { kind: fabric, n: 768 }) : pixels(fabric) });
  const old = id ? find(id) : undefined, t = typeOf(type), same = old?.made && old.type === type ? old.made : undefined;
  const made: Made = { way: 'fabric', wide, span, turn: 0, light: 1, shape: same?.shape ?? shapeOf(type) }, size: Size = old?.size ?? { how: 'fits', ease: 'regular' };
  const s = await sewn({ type, size, made }, tile, FULL), key = old?.id ?? uid();
  const n = get().items.filter((i) => i.type === type).length, word = sample ? SWATCHES.find((x) => x.id === fabric)?.name : undefined, plain = t.label.replace(/^[A-SU-Z]/, (c) => c.toLowerCase());
  const it: Item = { ...(old ?? { name: word ? `${word} ${plain}` : n ? `${t.label} ${n + 1}` : t.label, added: Date.now(), worn: [], ...(sample ? { sample: true } : {}) }), id: key, type, w: s.w, h: s.h, outline: s.outline, marks: s.marks, size, back: 'photo', made, rev: (old?.rev ?? 0) + 1 };
  delete it.toeLeft; delete it.heel;
  await keepPicture(`${key}:fabric`, await jpeg(canvasFrom(tile), 0.92)); kept.clear(); kept.set(key, tile);
  if (old) await ask('forget', { id: key });
  await addItem(it, await jpeg(canvasFrom(s.front)), await jpeg(canvasFrom(s.back)));
  if (old && old.type !== type && get().wears.some((w) => w.id === key)) takeOff(key);
  putItOn(it);
  return key;
}
/** Something worn over the item hides it, so that comes off while the fabric is being set. Gives its name. */
export function uncover(type: TypeId): string | null {
  if (typeOf(type).group === 'outer') return null;
  const over = get().wears.map((w) => find(w.id)).find((i) => i && typeOf(i.type).group === 'outer');
  if (!over) return null;
  takeOff(over.id); return over.name;
}

type Want = Spec & { id: string };
let want: Want | null = null, soon: Want | null = null, busy: Promise<void> | null = null, clock: ReturnType<typeof setTimeout> | undefined;
const keyOf = (o: unknown) => JSON.stringify(o);
async function save(q: Want) {
  const tile = await tileOf(q.id), s = await sewn(q, tile, FULL), front = await jpeg(canvasFrom(s.front)), back = await jpeg(canvasFrom(s.back)), it = find(q.id);
  if (!it) return;
  // Another look of the same shape needs new pictures only, so nothing has to be put on again.
  const shape = keyOf([it.outline, it.marks, it.w, it.h, it.size, it.type]) !== keyOf([s.outline, s.marks, s.w, s.h, q.size, q.type]);
  if (shape) await ask('forget', { id: q.id });
  await addItem({ ...it, type: q.type, size: q.size, made: q.made, outline: s.outline, marks: s.marks, w: s.w, h: s.h, back: 'photo', ...(shape ? { rev: it.rev + 1 } : { skin: (it.skin ?? 0) + 1 }) }, front, back);
  // Another kind of garment goes to its own place, and what was there comes off.
  if (q.type !== it.type && get().wears.some((w) => w.id === q.id)) { takeOff(q.id); const now = find(q.id); if (now) putItOn(now); }
}
async function work() {
  while (soon || want) {
    if (soon) { const q = soon; soon = null; const it = find(q.id); if (it) { const s = await sewn(q, await tileOf(q.id), QUICK); live(it, s); } continue; }
    const q = want!; want = null; await save(q);
  }
}
const go = (no: (e: unknown) => void) => { busy ??= work().catch(no).finally(() => { busy = null; if (soon || want) void go(no); }); return busy; };
/** Shows a change to a made item at once where that is only paint, and keeps it a moment later. The newest wish wins. */
export function remake(q: Want, no: (e: unknown) => void) {
  const it = find(q.id); if (!it?.made) return;
  clearTimeout(clock);
  if (keyOf([it.made.shape, it.size, it.type]) !== keyOf([q.made.shape, q.size, q.type])) { soon = null; want = q; void go(no); return; }
  soon = q; void go(no);
  clock = setTimeout(() => { pending = null; want = q; void go(no); }, 500);
  pending = () => { want = q; void go(no); };
}
let pending: (() => void) | null = null;
/** Keeps a change that is still waiting, for when the screen closes. */
export function settle() { clearTimeout(clock); pending?.(); pending = null; }
