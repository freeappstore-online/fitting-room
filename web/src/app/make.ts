// Clothes made from a close-up of their fabric, or from photos of their parts: the app's side of it. The shape comes ready-made, the photos give the material.
import type { Front, Leg, Long, Neck, Shape, Sleeve } from '../engine/blank';
import { type Quad, sound } from '../engine/parts';
import type { P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import type { Swatch } from '../engine/swatches';
import { addItem, find, get, keepPicture, picture, putItOn, takeOff, uid, dropStuff } from './data';
import { ask } from './engine';
import { live, mirror, start } from './mirror';
import { canvasFrom, canvasOf, jpeg, picOf, pixels } from './pics';
import { type Ease, flatWidth, type Item, type Made, type MadeFabric, type MadeParts, type Size, type Stuff, type TypeId, typeOf } from './types';
import { cutItem, findWearer } from './cutout';
import type { Ready } from './ready';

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
  if (type === 'blazer') return { ...sleeve, long };
  return { ...sleeve, long, neck: NECKS, front: FRONTS, ribs: true };
}
const SHAPES: Partial<Record<TypeId, Shape>> = {
  tee: { sleeve: 'short', long: 'regular', neck: 'round' }, longsleeve: { sleeve: 'long', long: 'regular', neck: 'round' }, shirt: { sleeve: 'long', long: 'regular', neck: 'collar', front: 'buttons' }, jumper: { sleeve: 'long', long: 'regular', neck: 'round', ribs: true },
  vest: { long: 'regular', neck: 'round' }, blazer: { sleeve: 'long', long: 'regular', neck: 'lapel' }, jacket: { sleeve: 'long', long: 'regular', neck: 'collar', front: 'zip' }, coat: { sleeve: 'long', long: 'full', neck: 'collar', front: 'buttons' },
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
  if (!m || typeof m !== 'object' || typeOf(type).kind === 'shoe') return undefined;
  const shape = fitShape(type, m.shape && typeof m.shape === 'object' ? m.shape : {}), light = num(m.light, 0.4, 1.8, 1);
  const o = m.other && typeof m.other === 'object' && m.other.way !== m.way ? cleanMade({ ...m.other, other: undefined }, type) : undefined;
  if (m.way === 'parts') {
    const quad = (q: unknown): P2[] | null => (Array.isArray(q) && q.length === 4 && q.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'number' && x >= 0 && x <= 1)) && fits(q as P2[]) ? (q as P2[]) : null), part = quad(m.body), arm = m.sleeve && typeof m.sleeve === 'object' ? quad(m.sleeve.at) : null;
    return part ? { way: 'parts', body: part, sleeve: arm ? { from: m.sleeve!.from === 'body' ? 'body' : 'own', at: arm } : null, rear: quad(m.rear), match: m.match !== false, light, shape, ...(o?.way === 'fabric' ? { other: o } : {}) } : undefined;
  }
  if (m.way !== 'fabric') return undefined;
  return { way: 'fabric', wide: num(m.wide, WIDE[0], WIDE[1], 20), span: num(m.span, 0.01, 1, 1), turn: num(m.turn, -90, 90, 0), light, shape, ...(o?.way === 'parts' ? { other: o } : {}) };
}
/** Can these four corners, 0..1 across and down, be the corners of a part? */
export const fits = (q: P2[]) => sound(q.map(([x, y]): P2 => [x * 1000, y * 1000]));
/** The real width that the square in the photo can stand for, in cm. */
export const WIDE = [3, 90] as const;

/** Sizes of the person, or likely ones when the 3D person isn't there. */
function body() {
  const { me } = get(), r = mirror().reading;
  return r ?? { height: me.height, chest: me.chest ?? 96, waist: me.waist ?? 82, hips: me.hips ?? 98, inseam: me.inseam ?? me.height * 0.455, shoulders: me.height * 0.232 };
}
type Spec = Pick<Item, 'type' | 'size'> & { made: Made };
type Photos = Partial<Record<Stuff, Pic>>;
function sewing({ type, size, made }: Spec) {
  const t = typeOf(type), r = body(), loose = size.how === 'measured' ? 1 : ({ snug: 0, regular: 1, loose: 2, oversized: 3 } as const)[size.ease];
  if (t.kind === 'shoe') throw new Error('Shoes need a photo of the whole shoe.');
  return { kind: t.kind, shape: made.shape, wide: size.how === 'measured' ? size.cm : flatWidth(t, size.ease, r), loose, sizes: { height: r.height, hips: r.hips, inseam: r.inseam, shoulders: r.shoulders }, outer: t.group === 'outer' };
}
/** Sews it: the item's shape, and its pictures at most `side` pixels tall. */
function sewn(q: Spec, p: Photos, side: number) {
  const { made: m } = q, o = sewing(q);
  if (m.way === 'fabric') return ask('make', { ...o, tile: p.fabric!, lay: { cm: m.wide * m.span, turn: m.turn, light: m.light }, side });
  const arm = m.sleeve && (m.sleeve.from === 'body' ? p.body : p.sleeve);
  return ask('join', { ...o, body: { photo: p.body!, at: m.body as Quad }, sleeve: arm ? { photo: arm, at: m.sleeve!.at as Quad } : null, rear: m.rear && p.rear ? { photo: p.rear, at: m.rear as Quad } : null, match: m.match, light: m.light, side,
    // Found in a photo, for a ready-made shape: the shape is sewn from the item's cloth, and only bands, prints and logos come from the photo.
    cloth: m.other?.way === 'fabric' && p.fabric ? { tile: p.fabric, lay: { cm: m.other.wide * m.other.span, turn: m.other.turn, light: m.light } } : null });
}
const FULL = 1400, QUICK = 640;
/** The square of a photo as the fabric, at most 768 pixels wide. */
export function square(photo: HTMLCanvasElement, x: number, y: number, size: number): HTMLCanvasElement {
  const n = Math.min(768, Math.round(size)), c = canvasOf(n, n), g = c.getContext('2d'); if (!g) throw new Error('This browser could not open the picture.');
  g.imageSmoothingQuality = 'high'; g.drawImage(photo, x, y, size, size, 0, 0, n, n); return c;
}
const uses = (m: Made): Stuff[] => (m.way === 'fabric' ? ['fabric'] : ['body', ...(m.sleeve?.from === 'own' ? ['sleeve' as const] : []), ...(m.rear ? ['rear' as const] : [])]);
/** The photos that belong to an item, for both ways it can be made. */
const needs = (m: Made): Stuff[] => [...new Set([...uses(m), ...(m.other ? uses(m.other) : [])])];
/** The same item with its photo put on the other way. */
export function swapped(m: Made): Made { if (!m.other) return m; const { other, ...me } = m; return { ...other, shape: m.shape, light: m.light, other: me } as Made; }
/** The photos of the item that was changed last, so that a slider doesn't open them each time. */
let kept: { id: string; p: Photos } | null = null;
async function photosOf(id: string, m: Made): Promise<Photos> {
  if (kept?.id !== id) kept = { id, p: {} };
  const { p } = kept;
  for (const k of needs(m)) if (!p[k]) { const b = await picture(`${id}:${k}`); if (!b) throw new Error(k === 'fabric' ? 'The fabric photo is missing on this device. Take it again.' : 'A photo of this item is missing on this device. Take it again.'); p[k] = await picOf(b); }
  return p;
}
const small = (s: string) => s.replace(/^[A-SU-Z]/, (c) => c.toLowerCase());
/** Makes a new item, or the item `old` again, keeps its photos and puts it on. Gives its id. */
async function finish(old: Item | undefined, type: TypeId, made: Made, p: Photos, name: string, sample: boolean, fit?: Size): Promise<string> {
  const size: Size = fit ?? old?.size ?? { how: 'fits', ease: 'regular' }, s = await sewn({ type, size, made }, p, FULL), key = old?.id ?? uid();
  const it: Item = { ...(old ?? { name, added: Date.now(), worn: [], ...(sample ? { sample: true } : {}) }), id: key, type, w: s.w, h: s.h, outline: s.outline, marks: s.marks, size, back: 'photo', made, rev: (old?.rev ?? 0) + 1 };
  delete it.toeLeft; delete it.heel;
  for (const k of needs(made)) await keepPicture(`${key}:${k}`, await jpeg(canvasFrom(p[k]!), 0.92));
  kept = { id: key, p };
  if (old) await ask('forget', { id: key });
  await addItem(it, await jpeg(canvasFrom(s.front)), await jpeg(canvasFrom(s.back)));
  if (old) await dropStuff(key, needs(made));
  if (old && old.type !== type && get().wears.some((w) => w.id === key)) takeOff(key);
  putItOn(it);
  return key;
}
const fresh = (type: TypeId) => { const n = get().items.filter((i) => i.type === type).length, { label } = typeOf(type); return n ? `${label} ${n + 1}` : label; };
/** A close-up that becomes a new item, or the new fabric of the item `id`. Gives the item's id. */
export async function makeFrom(fabric: HTMLCanvasElement | Swatch, type: TypeId, wide: number, id?: string, like?: { name: string; shape: Partial<Shape> }): Promise<string> {
  await start();
  const sample = typeof fabric === 'string', { tile, span } = await ask('fabric', { photo: sample ? await ask('swatch', { kind: fabric, n: 768 }) : pixels(fabric) });
  const old = id ? find(id) : undefined, same = old?.made && old.type === type ? old.made : undefined;
  const made: MadeFabric = { way: 'fabric', wide, span, turn: 0, light: 1, shape: same?.shape ?? (like ? fitShape(type, like.shape) : shapeOf(type)) };
  const word = sample ? SWATCHES.find((x) => x.id === fabric)?.name : undefined;
  return finish(old, type, made, { fabric: tile }, like?.name || (word ? `${word} ${small(typeOf(type).label)}` : fresh(type)), sample);
}
/** What was found in a photo, on the ready-made shape that was picked. Gives the item's id. */
export async function makeReady(r: Ready, type: TypeId, ease: Ease, shape: Partial<Shape>, id?: string, practice = false): Promise<string> {
  await start();
  const old = id ? find(id) : undefined, { tile, span } = await ask('fabric', { photo: r.fabric, creased: true, plain: r.plain }), whole = fitShape(type, shape), p: Photos = { fabric: tile };
  const cloth: MadeFabric = { way: 'fabric', wide: Math.min(Math.max(Math.round(r.cm * 10) / 10, WIDE[0]), WIDE[1]), span, turn: 0, light: 1, shape: whole }; let made: Made = cloth;
  if (r.parts && r.photo) {
    p.body = r.photo; const o = optionsOf(type), arm = o?.sleeve ? r.parts.sleeve : null, spot: MadeParts = { way: 'parts', body: r.parts.body, sleeve: arm && { from: 'body', at: arm }, rear: null, match: true, light: 1, shape: whole };
    made = r.print ? { ...spot, other: cloth } : { ...cloth, other: spot };
  }
  return finish(old, type, made, p, practice ? `Practice ${small(typeOf(type).label)}` : fresh(type), practice, { how: 'fits', ease });
}
/** A photo of a part, with its four corners 0..1 across and down. */
export interface Shot { photo: HTMLCanvasElement; at: P2[] }
export interface Shots { body: Shot; sleeve: ({ from: 'own' } & Shot) | { from: 'body'; at: P2[] } | null; rear: Shot | null }
/** Photos of the parts that become a new item, or the item `id` again. Gives the item's id. */
export async function makeParts({ body: front, sleeve, rear }: Shots, type: TypeId, id?: string, practice = false): Promise<string> {
  await start();
  const old = id ? find(id) : undefined, o = optionsOf(type), same = old?.made?.way === 'parts' && old.type === type ? old.made : undefined, arm = o?.sleeve ? sleeve : null;
  const p: Photos = { body: pixels(front.photo), ...(arm?.from === 'own' ? { sleeve: pixels(arm.photo) } : {}), ...(rear ? { rear: pixels(rear.photo) } : {}) };
  const made: MadeParts = { way: 'parts', body: front.at, sleeve: arm && { from: arm.from, at: arm.at }, rear: rear?.at ?? null, match: same?.match ?? true, light: same?.light ?? 1, shape: same?.shape ?? fitShape(type, { front: 'closed', ribs: false }) };
  // The length and the sleeves come from how long the parts are for their width. After that they are for the person to change.
  if (!same && o) {
    const full = (at: P2[], c: Pic) => at.map(([x, y]): P2 => [x * c.width, y * c.height]);
    made.shape = await ask('likely', { ...sewing({ type, size: old?.size ?? { how: 'fits', ease: 'regular' }, made }), offer: { long: o.long.map((x) => x.id), sleeve: o.sleeve?.map((x) => x.id) }, body: full(front.at, p.body!), sleeve: arm ? full(arm.at, arm.from === 'own' ? p.sleeve! : p.body!) : null });
  }
  return finish(old, type, made, p, practice ? `Practice ${small(typeOf(type).label)}` : fresh(type), practice);
}
/** Likely corners for a photo of a part, for the person to put right. */
export async function guessCorners(photo: HTMLCanvasElement, type: TypeId, part: 'body' | 'sleeve' | 'rear'): Promise<{ body: P2[] | null; sleeve: P2[] | null }> {
  const { kind } = typeOf(type), none = { body: null, sleeve: null }; if (kind === 'shoe') return none;
  try {
    if (part === 'body') { const f = await Promise.race([findWearer(photo).catch(() => null), new Promise<null>((ok) => { setTimeout(() => ok(null), 20000); })]), s = f && await ask('seatsWorn', { photo: pixels(photo), ...f, kind }); if (s) return s; }
    return (await ask('seats', { mask: await cutItem(photo), kind: part === 'sleeve' ? 'sleeve' : kind })) ?? none;
  } catch (e) { console.warn(e); return none; }
}
/** Where the corners start when nothing better is known. */
export function usualCorners(type: TypeId, part: 'body' | 'sleeve' | 'rear'): P2[] {
  if (part === 'sleeve') return [[0.7, 0.14], [0.3, 0.24], [0.38, 0.86], [0.62, 0.86]];
  const g = typeOf(type).kind; return g === 'trousers' ? [[0.32, 0.12], [0.68, 0.12], [0.74, 0.9], [0.26, 0.9]] : g === 'skirt' ? [[0.34, 0.15], [0.66, 0.15], [0.78, 0.85], [0.22, 0.85]] : [[0.26, 0.16], [0.74, 0.16], [0.76, 0.86], [0.24, 0.86]];
}
/** The sleeve on the right of the picture, next to a body with these corners. */
export function besideBody(b: P2[]): P2[] {
  const [l, r, , end] = b as Quad, w = r[0] - l[0], h = end[1] - l[1], in1 = (v: number) => Math.min(Math.max(v, 0), 1);
  return [[r[0], r[1]], [in1(r[0] - w * 0.02), in1(r[1] + h * 0.3)], [in1(r[0] + w * 0.08), in1(r[1] + h * 0.85)], [in1(r[0] + w * 0.3), in1(r[1] + h * 0.85)]].map(([x, y]) => [x!, y!]);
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
  const s = await sewn(q, await photosOf(q.id, q.made), FULL), front = await jpeg(canvasFrom(s.front)), back = await jpeg(canvasFrom(s.back)), it = find(q.id);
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
    if (soon) { const q = soon; soon = null; const it = find(q.id); if (it) { const s = await sewn(q, await photosOf(q.id, q.made), QUICK); live(it, s); } continue; }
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
