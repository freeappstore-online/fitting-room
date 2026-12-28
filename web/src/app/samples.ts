// A few ready-made clothes to play with before scanning your own.
import { ask } from './engine';
import { addItem, get, removeItem, wear } from './data';
import { canvasFrom, jpeg, picOf } from './pics';
import { type Back, type Ease, type Item, typeOf, type TypeId } from './types';

type Raw = Pick<Item, 'id' | 'name' | 'w' | 'h' | 'outline' | 'marks'> & { type: TypeId; ease: Ease; back: Back; toeLeft?: boolean };
export async function addSamples() {
  const base = `${import.meta.env.BASE_URL}samples/`, r = await fetch(`${base}samples.json`);
  if (!r.ok) throw new Error('The sample clothes could not be loaded. Check your connection and try again.');
  for (const s of (await r.json() as Raw[]).reverse()) {
    const id = `sample-${s.id}`; if (get().items.some((i) => i.id === id)) continue;
    const p = await fetch(`${base}${s.id}.jpg`); if (!p.ok) throw new Error('A sample picture could not be loaded. Try again.');
    const front = new Uint8Array(await p.arrayBuffer()), kind = typeOf(s.type).kind;
    const back = kind !== 'shoe' && s.back === 'plain' ? await jpeg(canvasFrom(await ask('plain', { front: await picOf(front), outline: s.outline, kind }))) : undefined;
    const { ease, ...rest } = s;
    await addItem({ ...rest, id, size: { how: 'fits', ease }, added: Date.now(), worn: [], sample: true, rev: 1 }, front, back);
  }
  if (!get().wears.length) wear([{ id: 'sample-tee' }, { id: 'sample-trousers' }, { id: 'sample-boots' }]);
}
export async function removeSamples() { for (const i of get().items.filter((x) => x.sample)) await removeItem(i.id); }
