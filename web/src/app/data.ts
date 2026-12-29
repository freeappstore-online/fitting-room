// The app's memory: one small store that the screens read, saved in the browser's own storage on this device.
import { useSyncExternalStore } from 'react';
import { deleteRecord, getRecord, type LocalStore, openStore, putRecord } from '@freeappstore/sdk/persist';
import { blobOf } from './pics';
import { type Item, type Me, type Outfit, putOn, START, STUFF, type Stuff, today, type Wear } from './types';

export interface State { ready: boolean; trouble: string | null; me: Me; items: Item[]; outfits: Outfit[]; wears: Wear[]; pose: string }
let state: State = { ready: false, trouble: null, me: START, items: [], outfits: [], wears: [], pose: 'stand' };
const subs = new Set<() => void>();
export const get = () => state;
const set = (p: Partial<State>) => { state = { ...state, ...p }; for (const f of subs) f(); };
export const listen = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useData = () => useSyncExternalStore(listen, get, get);

let store: LocalStore | undefined;
const memory = new Map<string, unknown>(), urls = new Map<string, string>();
const WHY: Record<string, string> = { quota: 'This device is out of space, so the last change was not saved. Free some space or delete a few items.', unavailable: 'This browser is not letting the app save. Changes last until you close it.' };
/** The store takes letters, digits, dots, dashes and underscores in a name, and nothing else. */
export const slot = (key: string) => key.replace(/:/g, '.');
const failed = new Set<string>();
async function save(key: string, value: unknown): Promise<boolean> {
  memory.set(key, value);
  if (!store) return false;
  const r = await putRecord(store, slot(key), value);
  // The warning stays until the very thing that failed is saved, so that a later save can't hide it.
  if (!r.ok) { failed.add(key); set({ trouble: WHY[r.reason] ?? 'The last change could not be saved on this device.' }); return false; }
  failed.delete(key);
  if (state.trouble && !failed.size) set({ trouble: null });
  return true;
}
async function load<T>(key: string): Promise<T | undefined> {
  if (memory.has(key)) return memory.get(key) as T;
  if (!store) return undefined;
  const r = await getRecord<T>(store, slot(key));
  return r.ok ? r.value : undefined;
}
async function drop(key: string) { memory.delete(key); failed.delete(key); if (store) await deleteRecord(store, slot(key)); }

let opening: Promise<void> | undefined;
export const open = () => (opening ??= (async () => {
  const r = await openStore({ namespace: 'fitting-room', version: 1 });
  if (r.ok) store = r.value;
  const [me, items, outfits, wearing] = await Promise.all([load<Me>('me'), load<Item[]>('items'), load<Outfit[]>('outfits'), load<{ wears: Wear[]; pose: string }>('wearing')]);
  const list = items ?? [];
  set({ ready: true, trouble: r.ok ? null : WHY.unavailable!, me: { ...START, ...me }, items: list, outfits: outfits ?? [], wears: (wearing?.wears ?? []).filter((w) => list.some((i) => i.id === w.id)), pose: wearing?.pose ?? 'stand' });
  // Ask the browser to keep the wardrobe when space runs low.
  void navigator.storage?.persist?.().catch(() => false);
})());

/** Pictures are kept beside the list, as JPEG bytes. */
export const picture = (key: string) => load<Uint8Array>(`pic:${key}`);
export async function keepPicture(key: string, bytes: Uint8Array) {
  const u = urls.get(key); if (u) { URL.revokeObjectURL(u); urls.delete(key); }
  const ok = await save(`pic:${key}`, bytes);
  // Bytes are read back from storage when needed, so a big wardrobe doesn't fill the phone's memory.
  if (ok) memory.delete(`pic:${key}`);
  return ok;
}
export async function pictureUrl(key: string): Promise<string | undefined> {
  const old = urls.get(key); if (old) return old;
  const b = await picture(key); if (!b) return undefined;
  const again = urls.get(key); if (again) return again;
  const u = URL.createObjectURL(blobOf(b)); urls.set(key, u); return u;
}
/** Items whose picture is missing from this device. */
export async function pictureless() { const l: Item[] = []; for (const i of state.items) if (!await picture(`${i.id}:front`)) l.push(i); return l; }
/** Says that these items lost their photo, until they are deleted or scanned again. */
export const warnLost = (ids: string[], trouble: string) => { for (const id of ids) failed.add(`pic:${id}:front`); set({ trouble }); };
const forgetPicture = async (key: string) => { const u = urls.get(key); if (u) { URL.revokeObjectURL(u); urls.delete(key); } await drop(`pic:${key}`); };
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const find = (id: string) => state.items.find((i) => i.id === id);

export async function setMe(p: Partial<Me>) { const me = { ...state.me, ...p }; set({ me }); return save('me', me); }
export async function setFace(face: Me['face'], bytes?: Uint8Array) {
  if (bytes) await keepPicture('face', bytes); else await forgetPicture('face');
  const me = { ...state.me, face, faceRev: state.me.faceRev + 1 };
  set({ me }); return save('me', me);
}
const keepItems = (items: Item[]) => { set({ items }); return save('items', items); };
export async function addItem(it: Item, front: Uint8Array, back?: Uint8Array) {
  const a = await keepPicture(`${it.id}:front`, front), b = back ? await keepPicture(`${it.id}:back`, back) : true;
  const old = state.items.some((i) => i.id === it.id);
  const c = await keepItems(old ? state.items.map((i) => (i.id === it.id ? it : i)) : [it, ...state.items]);
  return a && b && c;
}
/** Changes an item. A new name changes nothing in the mirror, so it doesn't count as a new version. */
export const editItem = (id: string, p: Partial<Item>) => keepItems(state.items.map((i) => (i.id === id ? { ...i, ...p, rev: Object.keys(p).every((k) => k === 'name') ? i.rev : i.rev + 1 } : i)));
const picturesOf = (id: string) => ['front', 'back', ...STUFF].map((k) => `${id}:${k}`);
/** Lets go of the photos that a made item no longer uses. */
export const dropStuff = async (id: string, used: readonly Stuff[]) => { for (const k of STUFF) if (!used.includes(k) && await picture(`${id}:${k}`)) await forgetPicture(`${id}:${k}`); };
export async function removeItem(id: string) {
  wear(state.wears.filter((w) => w.id !== id));
  await keepItems(state.items.filter((i) => i.id !== id));
  const outfits = state.outfits.map((o) => ({ ...o, wears: o.wears.filter((w) => w.id !== id) })).filter((o) => o.wears.length);
  for (const o of state.outfits) if (!outfits.some((q) => q.id === o.id)) await forgetPicture(`outfit:${o.id}`);
  set({ outfits }); await save('outfits', outfits);
  for (const k of picturesOf(id)) await forgetPicture(k);
}
export function wear(wears: Wear[], pose = state.pose) { set({ wears, pose }); void save('wearing', { wears, pose }); }
let latest: string | undefined;
/** The item put on last, which the Mirror opens at. */
export const lastOn = () => (latest ? find(latest) : undefined);
/** Puts an item on, and leaves it on if it already is. */
export function putItOn(it: Item) { latest = it.id; if (!state.wears.some((w) => w.id === it.id)) wear(putOn(state.wears, it, find)); }
export const takeOff = (id: string) => wear(state.wears.filter((w) => w.id !== id));
export const tuck = (id: string) => wear(state.wears.map((w) => (w.id === id ? { ...w, tucked: !w.tucked } : w)));
export async function keepOutfit(o: Outfit, pic?: Uint8Array) {
  if (pic) await keepPicture(`outfit:${o.id}`, pic);
  const outfits = state.outfits.some((q) => q.id === o.id) ? state.outfits.map((q) => (q.id === o.id ? o : q)) : [o, ...state.outfits];
  set({ outfits }); return save('outfits', outfits);
}
export async function removeOutfit(id: string) { const outfits = state.outfits.filter((o) => o.id !== id); set({ outfits }); await save('outfits', outfits); await forgetPicture(`outfit:${id}`); }
/** Notes that these clothes were really worn today; a second press takes it back. */
export async function woreToday(wears: Wear[], outfit?: string) {
  const d = today(), o = state.outfits.find((q) => q.id === outfit), on = o ? !o.worn.includes(d) : true;
  const mark = (l: string[]) => (on ? [...l.filter((x) => x !== d), d] : l.filter((x) => x !== d));
  await keepItems(state.items.map((i) => (wears.some((w) => w.id === i.id) ? { ...i, worn: mark(i.worn) } : i)));
  if (o) await keepOutfit({ ...o, worn: mark(o.worn) });
  return on;
}

export interface Backup { me: Me; items: Item[]; outfits: Outfit[]; pictures: Record<string, string> }
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function backup(): Promise<Backup> {
  const { me, items, outfits } = state, keys = [...items.flatMap((i) => picturesOf(i.id)), ...outfits.map((o) => `outfit:${o.id}`), 'face'], pictures: Record<string, string> = {};
  for (const k of keys) { const b = await picture(k); if (b) pictures[k] = b64(b); }
  return { me, items, outfits, pictures };
}
export const isBackup = (v: unknown): v is Backup => {
  const b = v as Partial<Backup> | null, num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  return !!b && typeof b === 'object' && !!b.me && num(b.me.height) && Array.isArray(b.items) && Array.isArray(b.outfits) && !!b.pictures && typeof b.pictures === 'object'
    && b.items.every((i) => !!i && typeof i.id === 'string' && /^[\w-]{1,40}$/.test(i.id) && Array.isArray(i.outline) && i.outline.length > 5 && num(i.w) && num(i.h) && !!i.marks && typeof i.marks === 'object' && !!i.size && typeof i.size === 'object' && Array.isArray(i.worn) && typeof i.type === 'string')
    && b.outfits.every((o) => !!o && typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) && Array.isArray(o.wears) && o.wears.every((w) => !!w && typeof w.id === 'string') && Array.isArray(o.worn)) && Object.values(b.pictures).every((p) => typeof p === 'string');
};
/** Brings a backup back beside what is already here; the same item is replaced. */
export async function restore(b: Backup, person: boolean) {
  let ok = true;
  // Only pictures that belong to something in the backup.
  const own = new Set([...b.items.flatMap((i) => picturesOf(i.id)), ...b.outfits.map((o) => `outfit:${o.id}`), ...(person ? ['face'] : [])]);
  for (const [k, v] of Object.entries(b.pictures)) if (own.has(k)) ok = await keepPicture(k, un64(v)) && ok;
  const bump = b.items.map((i) => ({ ...i, rev: (find(i.id)?.rev ?? i.rev) + 1 })), ids = new Set(b.items.map((i) => i.id)), looks = new Set(b.outfits.map((o) => o.id));
  ok = await keepItems([...bump, ...state.items.filter((i) => !ids.has(i.id))]) && ok;
  const outfits = [...b.outfits, ...state.outfits.filter((o) => !looks.has(o.id))]; set({ outfits }); ok = await save('outfits', outfits) && ok;
  if (person) { const me = { ...START, ...b.me, faceRev: state.me.faceRev + 1 }; set({ me }); ok = await save('me', me) && ok; }
  return ok;
}
