import { expect, it } from 'vitest';
import { readShot, sane } from '../app/bodyscan';
import { isBackup, slot } from '../app/data';
import { advise, trim } from '../app/facescan';
import { cmPerPx, flatWidth, type Item, putOn, type TypeId, typeOf } from '../app/types';
import { guessBack } from '../engine/cloths';
import { colourCut } from '../engine/colourcut';
import { guessMarks } from '../engine/pattern';
import { studioCut } from '../engine/studio';
import { shuffled } from '../ui/MirrorScreen';

const it0 = (id: string, type: TypeId): Item => ({ id, name: id, type, w: 100, h: 100, outline: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.5], [0, 0.2]], marks: { pitL: [20, 40], pitR: [70, 40] }, size: { how: 'measured', cm: 50 }, back: 'same', added: 0, worn: [], rev: 1 });
const all = [it0('tee', 'tee'), it0('jacket', 'jacket'), it0('dress', 'dress'), it0('jeans', 'trousers'), it0('boots', 'boots'), it0('shirt', 'shirt')], find = (id: string) => all.find((i) => i.id === id);
const wear = (...ids: string[]) => ids.reduce((w, id) => putOn(w, find(id)!, find), [] as { id: string }[]).map((w) => w.id);

it('swaps clothes that cannot be worn together', () => {
  expect(wear('tee', 'jeans', 'boots', 'jacket')).toEqual(['tee', 'jeans', 'boots', 'jacket']);
  expect(wear('tee', 'jeans', 'jacket', 'dress')).toEqual(['jacket', 'dress']);
  expect(wear('dress', 'jeans')).toEqual(['jeans']); expect(wear('tee', 'shirt')).toEqual(['shirt']); expect(wear('tee', 'tee')).toEqual([]);
});
it('sizes a measured item by its own width and the rest by the body', () => {
  const r = { chest: 100, waist: 84, hips: 100 };
  expect(cmPerPx(it0('a', 'tee'), r)).toBeCloseTo(1);
  const w = (['snug', 'regular', 'loose'] as const).map((e) => flatWidth(typeOf('tee'), e, r)); expect(w[0]).toBeLessThan(w[1]!); expect(w[1]).toBeLessThan(w[2]!); expect(flatWidth(typeOf('coat'), 'regular', r)).toBeGreaterThan(w[1]!);
});
it('makes outfits that can be worn', () => {
  for (let n = 0; n < 200; n++) { const g = shuffled(all).map((w) => typeOf(find(w.id)!.type).group); expect(new Set(g).size).toBe(g.length); expect(g.includes('dresses') && (g.includes('tops') || g.includes('bottoms'))).toBe(false); }
});
it('reads widths off an outline and says what is wrong with a poor one', () => {
  const w = 300, h = 640, data = new Float32Array(w * h), box = (x: number, y: number, bw: number, bh: number) => { for (let j = y; j < y + bh; j++) for (let i = x; i < x + bw; i++) data[j * w + i] = 1; };
  box(135, 20, 30, 60); box(110, 80, 80, 260); box(80, 100, 18, 230); box(202, 100, 18, 230); box(112, 340, 34, 280); box(154, 340, 34, 280);
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 })), put = (i: number, x: number, y: number) => { points[i] = { x: x / w, y: y / h }; };
  put(0, 150, 45); put(11, 206, 100); put(12, 94, 100); put(23, 170, 330); put(24, 130, 330); put(27, 130, 600); put(28, 170, 600);
  const s = { points, mask: { data, w, h } }, a = readShot(s, 178, false);
  expect(a.ok && a.found.waistW).toBeCloseTo((80 * 180) / 599, 0); expect(readShot(s, 178, true)).toEqual({ ok: false, why: 'side' });
  put(27, 130, 639); expect(readShot(s, 178, false)).toEqual({ ok: false, why: 'feet' });
  expect(sane({ waistW: 30, hipsW: 120 }, 178)).toEqual({ waistW: 30 });
});
it('trims a photo to the face without moving its points', () => {
  const lm = [{ x: 0.4, y: 0.4, z: -0.05 }, { x: 0.6, y: 0.4, z: 0 }, { x: 0.5, y: 0.7, z: 0 }], t = trim(lm, 1000, 800);
  lm.forEach((p, i) => { expect(t.x + t.lm[i]!.x * t.w).toBeCloseTo(p.x * 1000); expect(t.y + t.lm[i]!.y * t.h).toBeCloseTo(p.y * 800); expect(t.lm[i]!.z * t.w).toBeCloseTo(p.z * 1000); });
  expect(advise({ turn: [0, 0, 0], mouth: 0, size: 400 })).toEqual([]); expect(advise({ turn: [30, 0, 0], mouth: 0.3, size: 90 })).toHaveLength(3);
});
it('knows its own backups', () => {
  const good = { me: { height: 170 }, items: all, outfits: [], pictures: { a: 'AA==' } };
  expect(isBackup(good)).toBe(true); expect(isBackup(JSON.parse(JSON.stringify(good)))).toBe(true);
  for (const bad of [null, 3, {}, { ...good, items: [{ id: 'x' }] }, { ...good, me: {} }, { ...good, pictures: { a: 1 } }, { ...good, items: [null] }]) expect(isBackup(bad)).toBe(false);
});
it('gives every saved thing a name the store accepts', () => {
  // The store refuses other characters, and a refused picture is lost when the app closes.
  for (const k of ['me', 'items', 'wearing', 'pic:face', 'pic:sample-tee:front', 'pic:m1x2y3abcde:back', 'pic:outfit:m1x2y3abcde']) expect(slot(k)).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
});
it('cuts a white item off the near-white backdrop of a shop picture', () => {
  const w = 200, h = 200, make = (rough: number) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const x = i % w, y = Math.floor(i / w), on = x > 40 && x < 160 && y > 60 && y < 140, v = on ? 252 - ((i * 7) % 3) : 238 + ((i * 37) % 5 - 2) * rough; data.set([v, v, v, 255], i * 4); } return { data, width: w, height: h }; };
  const c = studioCut(make(0.3), 0.5, 0.5)!, at = (x: number, y: number) => c.data[Math.floor(y * c.h) * c.w + Math.floor(x * c.w)]! > 0.5;
  expect([at(0.5, 0.5), at(0.23, 0.33), at(0.77, 0.67), at(0.17, 0.5), at(0.5, 0.25), at(0.5, 0.75)]).toEqual([true, true, true, false, false, false]);
  expect(studioCut(make(9), 0.5, 0.5)).toBeNull();
});
it('finds both corners of a short sleeve on a flat T-shirt', () => {
  const c: [number, number][] = [[135, 16], [199, 16], [250, 40], [321, 118], [280, 158], [272, 175], [272, 335], [65, 335], [65, 175], [58, 158], [16, 118], [84, 40]];
  // Traced outlines are dense, so this one is too.
  const m = guessMarks('top', c.flatMap((a, i) => { const b = c[(i + 1) % c.length]!; return Array.from({ length: 40 }, (_, k): [number, number] => [a[0] + (b[0] - a[0]) * k / 40, a[1] + (b[1] - a[1]) * k / 40]); }));
  expect(m.cuffTopL![1]).toBeLessThan(m.cuffBotL![1] - 20); expect(m.cuffTopR![1]).toBeLessThan(m.cuffBotR![1] - 20);
  expect(m.cuffBotR![0]).toBeLessThan(m.cuffTopR![0] - 20); expect(m.cuffBotL![0]).toBeGreaterThan(m.cuffTopL![0] + 20);
});
it('gives a chest print a plain back, and an all-over check the same back', () => {
  const make = (ink: (x: number, y: number) => boolean) => { const w = 200, h = 240, data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const v = ink(i % w, Math.floor(i / w)) ? 40 : 230; data.set([v, v, v, 255], i * 4); } return guessBack({ data, width: w, height: h }, new Float32Array(w * h).fill(1)); };
  expect(make((x, y) => x > 70 && x < 130 && y > 90 && y < 130 && x % 6 < 3)).toBe('plain');
  expect(make((x, y) => x % 12 < 4 || y % 12 < 4)).toBe('same');
});
it('cuts an item out by its colours', () => {
  const w = 120, h = 160, data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i++) { const x = i % w, y = Math.floor(i / w), on = x > 30 && x < 90 && y > 40 && y < 120, n = (i * 37) % 9; data.set(on ? (y % 12 < 3 ? [140 + n, 20, 40, 255] : [225 + n, 222, 220, 255]) : [150 + n, 120 + n, 95, 255], i * 4); }
  const c = colourCut({ data, width: w, height: h }, 0.5, 0.5), at = (x: number, y: number) => c.data[Math.floor(y * c.h) * c.w + Math.floor(x * c.w)]! > 0.5;
  expect([at(0.5, 0.5), at(0.3, 0.3), at(0.7, 0.7), at(0.1, 0.5), at(0.5, 0.9), at(0.85, 0.3)]).toEqual([true, true, true, false, false, false]);
});
