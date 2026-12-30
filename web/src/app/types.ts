// What the app remembers: the person, their clothes and their outfits. Everything stays on the device.
import type { Landmark } from '../engine/face';
import type { HairStyle } from '../engine/hair';
import type { Fitting } from '../engine/cloth';
import type { Kind, Marks, P2 } from '../engine/pattern';
import type { Shape } from '../engine/blank';

export type Group = 'tops' | 'outer' | 'dresses' | 'bottoms' | 'shoes';
export type TypeId = 'tee' | 'longsleeve' | 'shirt' | 'jumper' | 'vest' | 'blazer' | 'jacket' | 'coat' | 'dress' | 'strapdress' | 'trousers' | 'shorts' | 'skirt' | 'shoes' | 'boots' | 'sandals';
export interface TypeInfo { id: TypeId; label: string; group: Group; kind: Kind | 'shoe' }
export const TYPES: TypeInfo[] = [
  { id: 'tee', label: 'T-shirt', group: 'tops', kind: 'top' },
  { id: 'longsleeve', label: 'Long sleeve top', group: 'tops', kind: 'top' },
  { id: 'shirt', label: 'Shirt', group: 'tops', kind: 'top' },
  { id: 'jumper', label: 'Jumper', group: 'tops', kind: 'top' },
  { id: 'vest', label: 'Sleeveless top', group: 'tops', kind: 'sleeveless' },
  { id: 'blazer', label: 'Blazer', group: 'outer', kind: 'top' },
  { id: 'jacket', label: 'Jacket', group: 'outer', kind: 'top' },
  { id: 'coat', label: 'Coat', group: 'outer', kind: 'top' },
  { id: 'dress', label: 'Dress with sleeves', group: 'dresses', kind: 'dress' },
  { id: 'strapdress', label: 'Sleeveless dress', group: 'dresses', kind: 'strapdress' },
  { id: 'trousers', label: 'Trousers', group: 'bottoms', kind: 'trousers' },
  { id: 'shorts', label: 'Shorts', group: 'bottoms', kind: 'trousers' },
  { id: 'skirt', label: 'Skirt', group: 'bottoms', kind: 'skirt' },
  { id: 'shoes', label: 'Shoes', group: 'shoes', kind: 'shoe' },
  { id: 'boots', label: 'Boots', group: 'shoes', kind: 'shoe' },
  { id: 'sandals', label: 'Sandals', group: 'shoes', kind: 'shoe' },
];
export const typeOf = (id: TypeId): TypeInfo => TYPES.find((t) => t.id === id) ?? TYPES[0]!;
export const GROUPS: { id: Group; label: string }[] = [{ id: 'tops', label: 'Tops' }, { id: 'outer', label: 'Jackets' }, { id: 'dresses', label: 'Dresses' }, { id: 'bottoms', label: 'Bottoms' }, { id: 'shoes', label: 'Shoes' }];

export type Ease = 'snug' | 'regular' | 'loose' | 'oversized';
/** How big an item is: how it fits its owner, or one flat width measured in cm. */
export type Size = { how: 'fits'; ease: Ease } | { how: 'measured'; cm: number };
export type Back = 'plain' | 'same' | 'photo';
/** One line of a shop's size table: the body it is made for, or the item's own flat width, in cm from and to. */
export interface SizeRow { size: string; chest?: [number, number]; waist?: [number, number]; hips?: [number, number]; width?: [number, number] }
/** Where an item found online came from. */
export interface From { link?: string | undefined; shop?: string | undefined }
/** `other` is the second way that the same photo can go onto the shape: the cloth all over, or everything where the photo shows it. */
/** How an item was made from a close-up: the square of the photo is `wide` cm on the real fabric, and one repeat covers `span` of it. */
export interface MadeFabric { way: 'fabric'; wide: number; span: number; turn: number; light: number; shape: Shape; other?: MadeParts }
/** Or from photos of its parts, with four corners each, 0..1 across and down. A sleeve is in its own photo or in the one of the body; without one it gets the body's fabric. */
export interface MadeParts { way: 'parts'; body: P2[]; sleeve: { from: 'own' | 'body'; at: P2[] } | null; rear: P2[] | null; match: boolean; light: number; shape: Shape; other?: MadeFabric }
export type Made = MadeFabric | MadeParts;
/** The photos a made item keeps beside its front and back. */
export const STUFF = ['fabric', 'body', 'sleeve', 'rear'] as const;
export type Stuff = (typeof STUFF)[number];
export interface Item {
  id: string; name: string; type: TypeId; w: number; h: number; outline: P2[]; marks: Marks; size: Size; back: Back;
  toeLeft?: boolean; heel?: number;
  added: number; worn: string[]; sample?: boolean; rev: number;
  from?: From; sizes?: SizeRow[];
  made?: Made; /** Goes up when only the pictures change, and the shape stays. */ skin?: number;
}
export interface FaceData { lm: Landmark[]; w: number; h: number }
export interface Me {
  gender: number; muscle: number; height: number; weight?: number; chest?: number; waist?: number; hips?: number; inseam?: number;
  photo?: { chestW?: number; waistW?: number; hipsW?: number; chestD?: number; waistD?: number; hipsD?: number; shoulders?: number };
  face?: FaceData; faceRev: number; hair: HairStyle; hairColour?: string; skin?: string; eyes?: string; set: boolean;
}
export interface Wear { id: string; tucked?: boolean }
export interface Outfit { id: string; name: string; wears: Wear[]; at: number; worn: string[]; rev: number }
export const START: Me = { gender: 0.5, muscle: 0.5, height: 172, hair: 'short', faceRev: 0, set: false };

/** Changes whenever an item has other pictures to show. */
export const looks = (i: Item) => i.rev * 1000 + ((i.skin ?? 0) % 1000);
/** Body sizes the engine worked out, cm and kg. */
export interface Reading { height: number; weight: number; chest: number; waist: number; hips: number; inseam: number; shoulders: number; shoe: number }
export interface FitNote { id: string; parts: Fitting[]; measured: boolean }

/** Flat width in cm of an item that its owner says is snug, regular or loose on them. */
export function flatWidth(t: TypeInfo, ease: Ease, r: Pick<Reading, 'chest' | 'waist' | 'hips'>): number {
  const step = { snug: 0, regular: 1, loose: 2, oversized: 3 }[ease];
  if (t.kind === 'trousers') return (r.waist * 0.55 + r.hips * 0.45) / 2 + [-1.5, 0, 3, 6][step]!;
  if (t.kind === 'skirt') return (r.waist * 0.8 + r.hips * 0.2) / 2 + [-1, 0.5, 3, 5][step]!;
  const more = t.group === 'outer' ? 3 : 0;
  return r.chest / 2 + [-0.5, 4.5, 11, 17][step]! + more;
}
/** The two marks whose distance is an item's flat width. */
export const widthMarks = (k: Kind): [string, string] => (k === 'trousers' || k === 'skirt' ? ['waistL', 'waistR'] : ['pitL', 'pitR']);
export function cmPerPx(it: Item, r: Pick<Reading, 'chest' | 'waist' | 'hips'>): number {
  const t = typeOf(it.type);
  if (t.kind === 'shoe') return 1;
  const [a, b] = widthMarks(t.kind), p = it.marks[a], q = it.marks[b];
  const px = p && q ? Math.max(Math.hypot(p[0] - q[0], p[1] - q[1]), 8) : it.w * 0.6;
  return (it.size.how === 'measured' ? it.size.cm : flatWidth(t, it.size.ease, r)) / px;
}
/** What goes on together: one of each group, and a dress takes the place of a top and bottoms. */
export function putOn(now: Wear[], it: Item, find: (id: string) => Item | undefined): Wear[] {
  if (now.some((w) => w.id === it.id)) return now.filter((w) => w.id !== it.id);
  const g = typeOf(it.type).group;
  const clash = (o: Group) => o === g || (g === 'dresses' && (o === 'tops' || o === 'bottoms')) || (o === 'dresses' && (g === 'tops' || g === 'bottoms'));
  return [...now.filter((w) => { const x = find(w.id); return x && !clash(typeOf(x.type).group); }), { id: it.id }];
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
