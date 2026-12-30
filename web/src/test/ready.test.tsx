// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { drawing, fitsOf, LOOSE, usualFit } from '../app/fits';
import { cleanMade, fitShape, shapeOf, swapped } from '../app/make';
import { within } from '../app/ready';
import { flatWidth, type Made, TYPES, typeOf } from '../app/types';
import { makeBlank, sew } from '../engine/blank';
import { tileOf } from '../engine/fabric';
import { bestSwath, findItem, likeness, lopsided, placed, SPOTS } from '../engine/find';
import { lab } from '../engine/colourcut';
import { assemble } from '../engine/parts';
import { makePattern, type Kind, type P2 } from '../engine/pattern';
import { fill, type Pic } from '../engine/pixels';
import { ReadyMade } from '../ui/Ready';

vi.mock('@freeappstore/sdk/ui', () => import('../../claude/ui'));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const body = { height: 175, chest: 98, waist: 84, hips: 99, inseam: 80, shoulders: 41 };
type C = [number, number, number];
const paint = (w: number, h: number, f: (x: number, y: number) => C): Pic => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
/** A garment lying on a floor, on top of something else. */
function scene(kind: Kind, cloth: (x: number, y: number) => C, under?: P2[]) {
  const b = makeBlank(kind, shapeOf(kind === 'trousers' ? 'trousers' : 'tee'), kind === 'trousers' ? 42 : 53, 1, body, false, 240), w = b.w + 80, h = b.h + 80, m = fill(b.outline.map(([x, y]): P2 => [x + 40, y + 40]), w, h), u = under && fill(under.map(([x, y]): P2 => [x * w, y * h]), w, h);
  return { photo: paint(w, h, (x, y) => (m[y * w + x] ? cloth(x, y) : u?.[y * w + x] ? [60, 110, 70] : [205 + ((x * 7 + y * 3) % 5), 196, 180])), truth: m, both: Float32Array.from(m, (v, i) => (v || u?.[i] ? 1 : 0)), w, h };
}
const overlap = (a: ArrayLike<number>, w: number, h: number, t: Float32Array, W: number, H: number) => { let x = 0, y = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const p = a[Math.floor((j * h) / H) * w + Math.floor((i * w) / W)]! > 0.5, q = t[j * W + i]! > 0.5; x += +(p && q); y += +(p || q); } return x / y; };

it('has sewable shapes in several fits for every kind but shoes', () => {
  for (const t of TYPES) {
    const l = fitsOf(t.id); if (t.kind === 'shoe') { expect(l.length).toBe(0); continue; }
    expect(l.length, t.id).toBeGreaterThan(3); expect(new Set(l.map((f) => f.id)).size).toBe(l.length); expect(usualFit(t.id)).toBeTruthy();
    const seen = new Set<string>();
    for (const f of l) { const d = drawing(t.id, f)!; seen.add(`${Math.round(d.w * d.cm)}x${Math.round(d.h * d.cm)}/${JSON.stringify(d.paint.shape)}`); const b = makeBlank(t.kind, fitShape(t.id, f.shape), flatWidth(t, f.ease, body), LOOSE[f.ease], body, t.group === 'outer', 600); expect(() => makePattern(t.kind as Kind, b.outline, b.marks, b.w, b.h, b.cm), `${t.id} ${f.id}`).not.toThrow(); }
    expect(seen.size, t.id).toBe(l.length);
  }
}, 60000);
it('gives a blazer lapels, dark buttons and a deep neckline, on the front only', () => {
  const b = makeBlank('top', fitShape('blazer', {}), 57, 1, body, true, 700), plain = paint(32, 32, () => [120, 124, 140]), { front, back } = sew(b, plain, { cm: 10, turn: 0, light: 1 });
  expect(b.paint.folds.length).toBe(4); expect(b.marks.neckF![1] * b.cm).toBeGreaterThan(38);
  const dark = (p: Pic) => { let n = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i]! < 60) n++; return n; }; expect(dark(front)).toBeGreaterThan(dark(back) * 2);
});
it('finds the kind that was asked for, and leaves out what lies under it', () => {
  const under: P2[] = [[0.02, 0.3], [0.3, 0.3], [0.3, 0.98], [0.02, 0.98]], s = scene('top', () => [150, 40, 60], under), wrong = { data: s.both, w: s.w, h: s.h }, f = findItem(s.photo, [wrong, wrong], 'top')!;
  expect(overlap(s.both, s.w, s.h, s.truth, s.w, s.h)).toBeLessThan(0.86); expect(overlap(f.data, f.w, f.h, s.truth, s.w, s.h)).toBeGreaterThan(0.93); expect(f.sure).toBeGreaterThan(0.7);
  const on = Uint8Array.from(s.truth); expect(likeness(on, s.w, s.h, 'trousers')).toBeLessThan(likeness(on, s.w, s.h, 'top') - 0.1);
  expect(findItem(s.photo, [{ data: new Float32Array(s.w * s.h), w: s.w, h: s.h }], 'top')).toBeNull();
  for (const l of Object.values(SPOTS)) expect(l.length).toBeGreaterThan(3);
});
it('takes clean cloth at about its real size, and sees a print', () => {
  const s = scene('top', (x, y) => (Math.abs(x - 160) < 26 && Math.abs(y - 110) < 22 ? [240, 220, 40] : [40, 60, 130])), f = findItem(s.photo, [{ data: s.truth, w: s.w, h: s.h }], 'top')!, q = bestSwath(s.photo, f, 'top', 53, false)!;
  expect(placed(s.photo, f)).toBe(true); expect(q.cm).toBeGreaterThan(8); expect(q.cm).toBeLessThan(34);
  for (const [u, v] of [[0.05, 0.05], [0.95, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.95]] as const) { const i = (Math.floor(q.y + q.size * v) * s.w + Math.floor(q.x + q.size * u)) * 4; expect([...s.photo.data.slice(i, i + 3)]).toEqual([40, 60, 130]); }
  const plain = scene('top', () => [40, 60, 130]); expect(placed(plain.photo, findItem(plain.photo, [{ data: plain.truth, w: plain.w, h: plain.h }], 'top')!)).toBe(false);
});
it('takes creases out of plain cloth, and keeps stripes', () => {
  const spread = (p: Pic) => { const v: number[] = []; for (let i = 0; i < p.data.length; i += 4) v.push(p.data[i + 1]!); const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  const creased = paint(256, 256, (x, y) => { const k = 1 + 0.3 * Math.exp(-(((x - 70 - y * 0.3) / 14) ** 2)) - 0.25 * Math.exp(-(((x - 200 + y * 0.1) / 22) ** 2)) + 0.2 * Math.exp(-(((y - 150 + x * 0.2) / 12) ** 2)); return [110 * k, 100 * k, 90 * k]; }), stripes = paint(256, 256, (_, y) => (y % 32 < 16 ? [230, 230, 225] : [40, 50, 90]));
  expect(tileOf(creased).plain).toBe(true); expect(tileOf(stripes).plain).toBe(false); expect(spread(tileOf(creased).tile)).toBeLessThan(spread(creased) * 0.12); expect(spread(tileOf(creased, false).tile)).toBeGreaterThan(spread(creased) * 0.35); expect(spread(tileOf(stripes).tile)).toBeGreaterThan(spread(stripes) * 0.8);
});
it('keeps a print that does not repeat evenly', () => {
  const at = [[40, 50], [150, 30], [220, 120], [90, 140], [180, 210], [40, 220]] as const, dots = paint(256, 256, (x, y) => (at.some(([u, v]) => Math.hypot(x - u, y - v) < 24) ? [245, 245, 240] : [30, 60, 110])), t = tileOf(dots);
  let light = 0; for (let i = 0; i < t.tile.data.length; i += 4) light += +(t.tile.data[i]! > 200); expect(t.plain).toBe(false); expect(light / (t.tile.data.length / 4)).toBeGreaterThan(0.08);
});
it('sees a second garment on one side by its colour', () => {
  const s = scene('top', () => [150, 40, 60], [[0.02, 0.3], [0.3, 0.3], [0.3, 0.98], [0.02, 0.98]]), { L, w, h } = lab(s.photo, 200), on = (m: Float32Array) => Uint8Array.from({ length: w * h }, (_, i) => m[Math.floor(((i / w) | 0) * s.h / h) * s.w + Math.floor((i % w) * s.w / w)]!);
  expect(lopsided(on(s.truth), L, w, h)).toBeLessThan(0.05); expect(lopsided(on(s.both), L, w, h)).toBeGreaterThan(0.1);
});
it('takes the cloth, a band and a logo from the photo, and leaves its open front, its folds and its collar', () => {
  const b = makeBlank('top', fitShape('jacket', { sleeve: 'long', long: 'regular', neck: 'collar', front: 'buttons' }), 57, 1, body, true, 700), navy: C = [30, 40, 80], red: C = [190, 30, 40], W = 300, H = 360;
  // An open jacket with a red band and a small white logo, a pale top in the opening, and a dark fold down one side.
  const photo = paint(W, H, (x, y) => (Math.abs(x - 150) < 22 ? [225, 220, 210] : Math.hypot(x - 215, y - 95) < 12 ? [250, 250, 250] : y > 170 && y < 225 ? red : Math.abs(x - 70) < 5 ? [14, 18, 38] : navy)), at: [P2, P2, P2, P2] = [[0, 0], [W, 0], [W, H], [0, H]];
  const o = assemble(b, { body: { photo, at }, sleeve: null, rear: null, match: true, light: 1, cloth: { tile: paint(64, 64, () => navy), lay: { cm: 10, turn: 0, light: 1 } } }), count = (p: Pic, f: (r: number, g: number, z: number) => boolean) => { const m = fill(b.outline, b.w, b.h); let n = 0; for (let i = 0; i < m.length; i++) if (m[i] && f(p.data[i * 4]!, p.data[i * 4 + 1]!, p.data[i * 4 + 2]!)) n++; return n / m.reduce((x, y) => x + y, 0); };
  const isRed = (r: number, g: number) => r > 120 && g < 80, pale = (r: number, g: number, z: number) => r > 200 && g > 190 && z > 180;
  expect(count(o.front, isRed)).toBeGreaterThan(0.05); expect(count(o.back, isRed)).toBeGreaterThan(0.05); expect(count(o.front, pale)).toBeGreaterThan(0.0008); expect(count(o.front, pale)).toBeLessThan(0.02); expect(count(o.back, pale)).toBe(0);
});
it('keeps both ways of putting a photo on the shape, and swaps them', () => {
  const q: P2[] = [[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]], raw = { way: 'fabric', wide: 20, span: 0.5, turn: 0, light: 1.2, shape: {}, other: { way: 'parts', body: q, sleeve: null, rear: null, match: true, light: 1, shape: {} } };
  const m = cleanMade(raw, 'tee') as Made; expect(m.other?.way).toBe('parts'); const s = swapped(m); expect(s).toMatchObject({ way: 'parts', light: 1.2, other: { way: 'fabric', wide: 20 } }); expect(swapped(s)).toMatchObject({ way: 'fabric', wide: 20, span: 0.5, light: 1.2, other: { way: 'parts', body: q } });
  expect(cleanMade({ ...raw, other: { way: 'parts', body: 'x' } }, 'tee')!.other).toBeUndefined(); expect(cleanMade({ ...raw, other: raw }, 'tee')!.other).toBeUndefined();
});
it('gives up on a step that hangs', async () => { expect(await within(new Promise(() => undefined), 20)).toBeNull(); expect(await within(Promise.resolve(3), 1000)).toBe(3); });
it('asks what it is, shows the shapes, then asks for one photo and never for points', async () => {
  window.scrollTo = () => undefined; const box = document.body.appendChild(document.createElement('div')), root = createRoot(box), text = () => box.textContent ?? '', press = (n: string) => act(async () => { [...box.querySelectorAll('button')].find((b) => b.textContent === n)!.click(); });
  await act(async () => { root.render(<ReadyMade go={vi.fn()} onFabric={vi.fn()} where={<p>ways</p>} />); }); expect(text()).not.toContain('Which shape');
  await press('Blazer'); expect(text()).toContain('Which shape is closest?'); expect(text()).toContain('Take a photo'); expect([...box.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.textContent)).toEqual(['Blazer', 'Regular']);
  await press('Oversized'); await press('T-shirt'); await press('Blazer'); expect(box.querySelector('[aria-label="Shape"] [aria-pressed="true"]')!.textContent).toBe('Oversized'); expect(text()).not.toMatch(/corner|point|dot/i);
  expect(typeOf('blazer').group).toBe('outer'); await act(async () => { root.unmount(); });
});
