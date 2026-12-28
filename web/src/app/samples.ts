// A few ready-made clothes to play with before scanning your own.
import { ask } from './engine';
import { addItem, get, pictureless, removeItem, warnLost, wear } from './data';
import { canvasFrom, jpeg, picOf } from './pics';
import { type Back, type Ease, type Item, typeOf, type TypeId } from './types';

type Raw = Pick<Item, 'id' | 'name' | 'w' | 'h' | 'outline' | 'marks'> & { type: TypeId; ease: Ease; back: Back; toeLeft?: boolean };
export async function addSamples(again: string[] = []) {
  const base = `${import.meta.env.BASE_URL}samples/`, r = await fetch(`${base}samples.json`);
  if (!r.ok) throw new Error('The sample clothes could not be loaded. Check your connection and try again.');
  for (const s of (await r.json() as Raw[]).reverse()) {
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
