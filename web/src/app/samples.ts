// A few ready-made clothes to play with before scanning your own.
import { ask } from './engine';
import { addItem, get, pictureless, removeItem, warnLost, wear } from './data';
import { canvasFrom, canvasOf, jpeg, openPhoto, picOf } from './pics';
import { type Back, type Ease, type Item, typeOf, type TypeId } from './types';

type Raw = Pick<Item, 'id' | 'name' | 'w' | 'h' | 'outline' | 'marks'> & { type: TypeId; ease: Ease; back: Back; toeLeft?: boolean };
const fetchList = async () => {
  const r = await fetch(`${import.meta.env.BASE_URL}samples/samples.json`);
  if (!r.ok) throw new Error('The sample clothes could not be loaded. Check your connection and try again.');
  return await r.json() as Raw[];
};
/** Kinds of clothes there is a practice photo for. */
export const canPractise = (type: TypeId) => ['top', 'trousers', 'skirt', 'shoe'].includes(typeOf(type).kind);
/** The sample that looks most like a kind that has none of its own. */
const LIKE: Partial<Record<TypeId, TypeId>> = { blazer: 'jacket', coat: 'jacket', jumper: 'jacket', longsleeve: 'jacket' };
/** A sample laid on a plain floor, like a photo from above, to try the scan with. */
export async function practicePhoto(type: TypeId): Promise<HTMLCanvasElement> {
  const l = await fetchList(), s = l.find((x) => x.type === type) ?? l.find((x) => x.type === LIKE[type]) ?? l.find((x) => typeOf(x.type).kind === typeOf(type).kind);
  if (!s) throw new Error('There is no sample of that kind to practise with.');
  const r = await fetch(`${import.meta.env.BASE_URL}samples/${s.id}.jpg`); if (!r.ok) throw new Error('A sample picture could not be loaded. Try again.');
  const pic = await openPhoto(await r.blob(), 1280), k = 720 / Math.max(s.w, s.h), w = Math.round(s.w * k), h = Math.round(s.h * k), c = canvasOf(w + 240, h + 240), g = c.getContext('2d');
  if (!g) throw new Error('This browser could not open the picture.');
  // Floor with uneven light, then a soft shadow under the item, then the item itself.
  const f = g.createLinearGradient(0, 0, c.width, c.height); f.addColorStop(0, 'rgb(203 190 172)'); f.addColorStop(1, 'rgb(172 158 141)');
  g.fillStyle = f; g.fillRect(0, 0, c.width, c.height);
  const shape = new Path2D(); s.outline.forEach(([x, y], i) => (i ? shape.lineTo(x * k, y * k) : shape.moveTo(x * k, y * k))); shape.closePath();
  g.translate(120, 120); g.save(); g.shadowColor = 'rgb(60 45 35 / 0.45)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fill(shape); g.restore();
  g.clip(shape); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, w, h);
  return c;
}
export async function addSamples(again: string[] = []) {
  const base = `${import.meta.env.BASE_URL}samples/`;
  for (const s of (await fetchList()).reverse()) {
    const id = `sample-${s.id}`; const old = get().items.find((i) => i.id === id); if (old && !again.includes(id)) continue; if (!old && again.length) continue;
    const p = await fetch(`${base}${s.id}.jpg`); if (!p.ok) throw new Error('A sample picture could not be loaded. Try again.');
    const front = new Uint8Array(await p.arrayBuffer()), kind = typeOf(s.type).kind;
    const back = kind !== 'shoe' && s.back === 'plain' ? await jpeg(canvasFrom(await ask('plain', { front: await picOf(front), outline: s.outline, kind }))) : undefined;
    const { ease, ...rest } = s;
    await addItem({ ...rest, id, size: { how: 'fits', ease }, added: Date.now(), worn: [], sample: true, rev: (old?.rev ?? 0) + 1, ...(old ? { worn: old.worn, added: old.added } : {}) }, front, back);
  }
  if (!again.length && !get().wears.length) wear([{ id: 'sample-tee' }, { id: 'sample-trousers' }, { id: 'sample-boots' }]);
}
/** Puts back sample pictures that are missing, and says so when a scanned item has lost its photo. */
export async function mend() {
  const l = await pictureless(), mine = l.filter((i) => !i.sample);
  if (mine.length) warnLost(mine.map((i) => i.id), `The photo of ${mine.length === 1 ? mine[0]!.name : `${mine.length} items`} is missing on this device. Delete ${mine.length === 1 ? 'it' : 'them'} in Wardrobe and scan again.`);
  if (l.length > mine.length) await addSamples(l.filter((i) => i.sample).map((i) => i.id)).catch(() => undefined);
}
export async function removeSamples() { for (const i of get().items.filter((x) => x.sample)) await removeItem(i.id); }
