// Keeps the 3D person in step with the app's data: body and face first, then clothes. The newest wish always wins.
import { useSyncExternalStore } from 'react';
import type { FacePhoto } from '../engine/facephoto';
import type { Left, ShoeShape } from '../engine/outfit';
import type { Pic, RGB } from '../engine/pixels';
import type { Stage } from '../engine/stage';
import { ask, boot, life } from './engine';
import { find, get, listen, open, picture } from './data';
import { picOf } from './pics';
import { mend } from './samples';
import { cmPerPx, type FitNote, type Item, type Me, type Reading, typeOf } from './types';

export interface Missed { id: string; why: Left['why'] | 'photo' }
export interface Mirror { stage: Stage | null; busy: string | null; share: number; trouble: string | null; reading: Reading | null; notes: FitNote[]; /** Items the 3D person has on now, and the ones that could not go on. */ on: string[]; left: Missed[]; faceColours: { skin: string; hair: string; eyes: string } | null }
let m: Mirror = { stage: null, busy: 'Getting the fitting room ready', share: 0, trouble: null, reading: null, notes: [], on: [], left: [], faceColours: null };
const subs = new Set<() => void>();
const set = (p: Partial<Mirror>) => { m = { ...m, ...p }; for (const f of subs) f(); };
export const useMirror = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => m, () => m);
export const mirror = () => m;

/** Colours are kept as "r,g,b" (0..255). */
const toLin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const toSrgb = (x: number) => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.max(x, 0) ** (1 / 2.4) - 0.055));
export const linOf = (s: string): RGB => { const p = s.split(',').map(Number); return [toLin(p[0] ?? 0), toLin(p[1] ?? 0), toLin(p[2] ?? 0)]; };
const nameOf = (c: RGB) => c.map(toSrgb).join(',');
export const SKINS = ['244,214,196', '232,190,166', '216,166,136', '190,136,104', '156,104,74', '120,76,54', '88,56,42', '62,40,32'];
export const HAIRS = ['24,20,20', '52,36,28', '84,56,38', '122,82,50', '168,124,76', '214,178,122', '146,62,34', '150,150,152', '226,222,214', '92,44,110', '196,70,110', '40,92,120'];
export const EYES = ['58,38,26', '96,64,36', '110,104,58', '74,104,74', '86,124,156', '110,120,130'];

let faceKey = '', facePhoto: FacePhoto | undefined, personKey = '', running = false, again = false, started = false;
const key = (i: Item) => `${i.id}@${i.rev}`;
/** Which pictures of an item the 3D view has, by item. */
const skins = new Map<string, number>();
/** Shows other pictures of an item right away, without keeping them. */
export function live(it: Item, c: { front: Pic; back: Pic }) { const s = m.stage; if (s?.hasCloth(key(it))) { s.setCloth(key(it), c); skins.set(key(it), -1); } }

async function person(stage: Stage, me: Me) {
  const pk = JSON.stringify([life(), me.gender, me.muscle, me.height, me.weight, me.chest, me.waist, me.hips, me.inseam, me.photo, me.faceRev, me.hair, me.hairColour, me.skin, me.eyes]);
  if (pk === personKey) return false;
  set({ busy: m.reading ? 'Updating your shape' : 'Shaping your 3D body', share: 0 });
  const fk = me.face ? String(me.faceRev) : '';
  if (fk !== faceKey) {
    facePhoto = undefined;
    const b = me.face && await picture('face');
    if (me.face && b) { facePhoto = await ask('face', { photo: await picOf(b), lm: me.face.lm }); set({ faceColours: { skin: nameOf(facePhoto.skin), hair: nameOf(facePhoto.hair), eyes: nameOf(facePhoto.iris) } }); } else set({ faceColours: null });
    faceKey = fk;
  }
  const p = await ask('person', {
    gender: me.gender, muscle: me.muscle, hair: me.hair, ...(me.face && facePhoto ? { face: me.face } : {}),
    want: Object.fromEntries(Object.entries({ height: me.height, weight: me.weight, chest: me.chest, waist: me.waist, hips: me.hips, inseam: me.inseam, ...me.photo }).filter(([k, v]) => v !== undefined && !(k.startsWith('chest') && k !== 'chest' && me.chest) && !(k.startsWith('waist') && k !== 'waist' && me.waist) && !(k.startsWith('hips') && k !== 'hips' && me.hips))) as { height: number },
  });
  stage.setPerson({ ...p, height: me.height }, {
    skin: me.skin ? linOf(me.skin) : facePhoto?.skin ?? linOf(SKINS[2]!), hair: me.hairColour ? linOf(me.hairColour) : facePhoto?.hair ?? linOf(HAIRS[1]!), iris: me.eyes ? linOf(me.eyes) : facePhoto?.iris ?? linOf(EYES[1]!),
    face: facePhoto, scalp: me.hair === 'none' ? 0 : me.hair === 'buzz' ? 0.75 : 0.92,
  });
  personKey = pk; set({ reading: p.read });
  return true;
}
let lookKey = '';
async function fetchCloth(stage: Stage, it: Item): Promise<boolean> {
  const [f, b] = await Promise.all([picture(`${it.id}:front`), picture(`${it.id}:back`)]);
  if (!f) return false;
  stage.setCloth(key(it), { front: await picOf(f), back: b && it.back !== 'same' ? await picOf(b) : undefined }); skins.set(key(it), it.skin ?? 0);
  return true;
}
async function clothes(stage: Stage, force: boolean) {
  const { wears, pose } = get(), r = m.reading; if (!r) return;
  let on = wears.flatMap((w) => { const it = find(w.id); return it ? [{ w, it, t: typeOf(it.type) }] : []; });
  const lk = JSON.stringify([pose, on.map(({ w, it }) => [key(it), w.tucked])]);
  if (!force && lk === lookKey) {
    // The shape is the same; only pictures that changed are drawn again.
    for (const { it } of on) if (stage.hasCloth(key(it)) && skins.get(key(it)) !== (it.skin ?? 0)) await fetchCloth(stage, it);
    return;
  }
  const names = on.length ? `Putting on ${on.length === 1 ? on[0]!.it.name : `${on.length} items`}` : 'Standing up';
  set({ busy: names, share: 0.05 });
  const left: Missed[] = [], pics = new Map(on.map(({ it }) => [it.id, key(it)]));
  for (const { it } of on) if (!stage.hasCloth(key(it)) || skins.get(key(it)) !== (it.skin ?? 0)) {
    // An item without its photo stays off, instead of showing as a black shape.
    if (!await fetchCloth(stage, it)) { left.push({ id: it.id, why: 'photo' }); on = on.filter((x) => x.it.id !== it.id); }
  }
  const shoe = on.find((x) => x.t.kind === 'shoe')?.it;
  const garments = on.flatMap(({ w, it, t }) => (t.kind === 'shoe' ? [] : [{ shape: { id: it.id, kind: t.kind, outline: it.outline, marks: it.marks, w: it.w, h: it.h, cmPerPx: cmPerPx(it, r) }, tucked: !!w.tucked, outer: t.group === 'outer' }]));
  const shoes: ShoeShape | undefined = shoe && { id: shoe.id, outline: shoe.outline, w: shoe.w, h: shoe.h, toeLeft: !!shoe.toeLeft, length: r.shoe + 1.4, ...(shoe.heel !== undefined ? { heel: shoe.heel } : {}), ...(shoe.type === 'sandals' ? { open: true } : {}) };
  const L = await ask('dress', { clothes: garments, ...(shoes ? { shoes } : {}), pose }, (a, b) => set({ share: Math.max(0.05, a / b) }));
  stage.setLook(L, (id) => pics.get(id) ?? id, on.some((x) => x.t.group === 'bottoms' || x.t.group === 'dresses'));
  lookKey = lk; left.push(...L.left); stage.keepCloths(new Set(on.map(({ it }) => key(it))));
  set({ left, on: on.flatMap(({ it }) => (left.some((x) => x.id === it.id) ? [] : [it.id])), notes: L.clothes.map((c) => ({ id: c.id, parts: c.report, measured: find(c.id)?.size.how === 'measured' })) });
}
async function run(twice = false) {
  if (running) { again = true; return; }
  running = true;
  const from = life();
  try {
    do {
      again = false;
      const stage = m.stage; if (!stage) break;
      const moved = () => { if (m.stage === stage) return false; personKey = ''; lookKey = ''; again = !!m.stage; return true; };
      const changed = await person(stage, get().me);
      if (moved()) continue;
      if (again && changed && lookKey) { lookKey = ''; continue; }
      await clothes(stage, changed || !lookKey);
      if (moved()) continue;
    } while (again);
    set({ busy: null, share: 1, trouble: null });
  } catch (e) {
    personKey = ''; lookKey = '';
    // The engine stopped on the way: once more from the start, before saying so.
    if (life() !== from && !twice) { running = false; await run(true); return; }
    set({ busy: null, trouble: e instanceof Error ? e.message : 'The 3D view stopped. Try again.' });
  }
  running = false;
}
/** A phone can take the 3D drawing away, for example while its camera is open. Then the view is built again. */
let falls: number[] = [];
function stand(s: Stage): Stage {
  s.onLost = () => {
    const now = Date.now(); falls = [...falls.filter((t) => now - t < 60000), now];
    s.dispose(); personKey = ''; lookKey = '';
    if (falls.length > 3) { fallen = true; set({ stage: null, busy: null, trouble: 'This phone keeps stopping the 3D view. Close other apps, then try again.' }); return; }
    void rebuild();
  };
  return s;
}
let fallen = false;
async function rebuild() {
  set({ stage: null, trouble: null, busy: 'Setting up the 3D view again' });
  try { const [raw, S] = await Promise.all([boot(), import('../engine/stage')]); personKey = ''; lookKey = ''; fallen = false; set({ stage: stand(new S.Stage(raw)) }); await run(); } catch (e) { fallen = true; set({ busy: null, trouble: e instanceof Error ? e.message : 'The 3D view could not start.' }); }
}
/** Starts the 3D view the first time a screen needs it. */
export async function start() {
  if (started) return;
  started = true;
  try {
    set({ trouble: null, busy: 'Getting the fitting room ready' });
    const [raw, S] = await Promise.all([boot(), import('../engine/stage'), open().then(mend)]);
    set({ stage: stand(new S.Stage(raw)) });
    listen(() => void run());
    await run();
  } catch (e) { started = false; set({ busy: null, trouble: e instanceof Error ? e.message : 'The 3D view could not start.' }); }
}
/** Can this item be worn with its points where they are? Says what is wrong, or null. */
export async function wearable(it: Item): Promise<string | null> {
  const t = typeOf(it.type); if (t.kind === 'shoe') return null;
  const f = await ask('sews', { kind: t.kind, outline: it.outline, marks: it.marks, w: it.w, h: it.h, cmPerPx: cmPerPx(it, m.reading ?? { chest: 96, waist: 80, hips: 98 }) });
  return f && WHY[f];
}
export const WHY: Record<Missed['why'], string> = {
  points: 'The points don’t match the shape of the item. Drag each one to the place it is named after, with the collar or waistband at the top.',
  size: 'With these points it comes out far too big. Check the two blue points, or the width you measured.',
  photo: 'Its photo is missing on this device. Delete it and scan it again.',
  other: 'Something is wrong with its shape. Check its points, or scan it again lying flat.',
};
export const retry = () => { if (m.stage) void run(); else if (fallen) void rebuild(); else void start(); };
