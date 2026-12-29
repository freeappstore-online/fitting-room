// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { besideBody, cleanMade, fits, fitShape, optionsOf, shapeOf, usualCorners } from '../app/make';
import { flatWidth, TYPES } from '../app/types';
import { makeBlank, type Shape } from '../engine/blank';
import { assemble, carry, corners, likeliest, matching, type Quad, ratio, sound } from '../engine/parts';
import type { Kind, P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { seat, seatSleeve } from '../engine/seats';
import { cornersOf, Parts } from '../ui/Parts';

vi.mock('@freeappstore/sdk/ui', () => import('../../claude/ui'));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const body = { height: 175, chest: 98, waist: 84, hips: 99, inseam: 80, shoulders: 41 };
const paint = (w: number, h: number, f: (x: number, y: number) => [number, number, number]): Pic => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
const at = (p: Pic, x: number, y: number) => [...p.data.slice((Math.round(y) * p.width + Math.round(x)) * 4, (Math.round(y) * p.width + Math.round(x)) * 4 + 3)] as [number, number, number];
const box: Quad = [[100, 60], [300, 60], [300, 340], [100, 340]];

it('tells corners in order from crossed ones', () => {
  expect(sound(box)).toBe(true); expect(sound([box[1], box[0], box[3], box[2]])).toBe(true);
  expect(sound([box[0], box[2], box[1], box[3]])).toBe(false); expect(sound([box[0], box[0], box[0], box[0]])).toBe(false);
});
it('carries four points onto four others, and the middle with them', () => {
  const to: Quad = [[0, 0], [10, 2], [14, 30], [-4, 28]], f = carry(box, to);
  box.forEach((p, i) => { const q = f(p[0], p[1]); expect(q[0]).toBeCloseTo(to[i]![0], 3); expect(q[1]).toBeCloseTo(to[i]![1], 3); });
  expect(f(200, 200)[1]).toBeCloseTo(15, 3);
});
it('puts a body with a band and a red sleeve in their places, front and back', () => {
  const o = optionsOf('jacket')!, shape = fitShape('jacket', { front: 'closed', ribs: false }), b = makeBlank('top', shape, 58, 1, body, true, 500), c = corners(b); expect(o.sleeve).toBeTruthy();
  const photo = paint(400, 400, (x, y) => (x < 95 || x > 305 || y < 40 || y > 345 ? [225, 225, 220] : y > 180 && y < 240 ? [200, 30, 40] : [30, 40, 90]));
  const arm = paint(200, 400, (x, y) => (x < 50 || x > 150 || y < 20 || y > 380 ? [225, 225, 220] : [30, 120, 60]));
  const r = assemble(b, { body: { photo, at: box }, sleeve: { photo: arm, at: [[145, 30], [55, 60], [60, 370], [140, 370]] }, rear: null, match: false, light: 1 });
  // The corners are in cm on the shape, the pictures in dots.
  const dot = (p: P2): P2 => [(p[0] - b.paint.x0) / b.cm, (p[1] - b.paint.y0) / b.cm], [tl, tr, , bl] = c.body.map(dot) as Quad, mid = (tl[0] + tr[0]) / 2, down = (t: number) => tl[1] + (bl[1] - tl[1]) * t;
  for (const side of [r.front, r.back]) {
    const band = at(side, mid + 8, down(0.54)), low = at(side, mid + 8, down(0.85)); expect(band[0]).toBeGreaterThan(band[2] + 60); expect(low[2]).toBeGreaterThan(low[0] + 20);
    const x = (b.marks.pitL![0] + b.marks.cuffTopL![0]) / 2, y = (b.marks.pitL![1] + b.marks.cuffTopL![1]) / 2; for (const u of [x, b.w - x]) { const g = at(side, u, y); expect(g[1]).toBeGreaterThan(g[0] + 30); }
  }
  // Nothing of the light background is left on the garment's middle.
  expect(at(r.front, mid, down(0.98))[0]).toBeLessThan(150);
});
it('makes every kind of item from the body alone', () => {
  const photo = paint(400, 400, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [120, 60, 60] : [130, 70, 66]);
  for (const t of TYPES) { if (t.kind === 'shoe') continue; const b = makeBlank(t.kind, shapeOf(t.id), flatWidth(t, 'regular', body), 1, body, t.group === 'outer', 260), r = assemble(b, { body: { photo, at: box }, sleeve: null, rear: { photo, at: box }, match: true, light: 1 }); expect(r.front.width, t.id).toBe(b.w); expect(r.back.height, t.id).toBe(b.h); }
}, 60000);
it('finds the length and the sleeves from how long the parts are', () => {
  const o = optionsOf('tee')!, blank = (s: Shape) => makeBlank('top', s, 52, 1, body, false, 200), offer = { long: o.long.map((x) => x.id), sleeve: o.sleeve!.map((x) => x.id) };
  for (const long of offer.long) for (const sleeve of offer.sleeve) { const s = fitShape('tee', { long, sleeve }), c = corners(blank(s)); expect(likeliest(shapeOf('tee'), offer, c.body, c.sleeve, blank)).toMatchObject({ long, sleeve }); }
});
it('guesses the corners on a cut-out it can trust, and none on a blob', () => {
  const m = (f: (x: number, y: number) => boolean, w = 200, h = 200) => ({ data: Float32Array.from({ length: w * h }, (_, i) => +f(i % w, Math.floor(i / w))), w, h });
  const tee = m((x, y) => (x > 60 && x < 140 && y > 30 && y < 170) || (y > 30 && y < 70 && x > 25 && x < 175)), g = seat(tee, 'top')!;
  expect(g.body[0]![0]).toBeLessThan(0.4); expect(g.body[2]![1]).toBeGreaterThan(0.8); expect(fits(g.body)).toBe(true); expect(ratio(g.body)).toBeGreaterThan(1);
  expect(seat(m(() => false), 'top')).toBeNull(); expect(seatSleeve(m(() => false))).toBeNull();
  const s = seatSleeve(m((x, y) => y > 20 && y < 180 && Math.abs(x - 100) < 45 - y * 0.12))!; expect(fits(s)).toBe(true); expect(Math.max(s[0]![1], s[1]![1])).toBeLessThan(0.3); expect(Math.min(s[2]![1], s[3]![1])).toBeGreaterThan(0.7);
});
it('keeps only parts that make sense from a backup', () => {
  const q: P2[] = [[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]], cross = [q[0], q[2], q[1], q[3]];
  expect(cleanMade({ way: 'parts', body: q, sleeve: { from: 'body', at: q }, rear: cross, light: 9, shape: {} }, 'jacket')).toMatchObject({ way: 'parts', body: q, sleeve: { from: 'body', at: q }, rear: null, match: true, light: 1.8 });
  for (const bad of [{ way: 'parts' }, { way: 'parts', body: cross }, { way: 'parts', body: [[2, 0], ...q.slice(1)] }, { way: 'parts', body: 'x' }]) expect(cleanMade(bad, 'jacket')).toBeUndefined();
  expect(cleanMade({ way: 'parts', body: q }, 'boots')).toBeUndefined();
});
it('starts with corners that can be used', () => {
  for (const t of TYPES) if (t.kind !== 'shoe') for (const s of ['body', 'sleeve', 'rear'] as const) { expect(fits(usualCorners(t.id, s))).toBe(true); expect(new Set(cornersOf(s, t.kind as Kind)).size).toBe(4); }
  expect(fits(besideBody(usualCorners('jacket', 'body')))).toBe(true); expect(fits(besideBody([[0.05, 0.05], [0.9, 0.05], [0.95, 0.95], [0.05, 0.95]]))).toBe(true);
});
it('brings the colours of a darker photo to those of the body, and leaves another cloth alone', () => {
  const a = [{ c: [0.2, 0.05, 0.05] as [number, number, number], share: 0.6 }, { c: [0.03, 0.04, 0.12] as [number, number, number], share: 0.4 }], dark = a.map((t) => ({ ...t, c: t.c.map((v) => v * 0.7) as [number, number, number] }));
  matching(a, dark)!.forEach((g) => expect(g).toBeCloseTo(1 / 0.7, 1)); expect(matching(a, [{ c: [0.05, 0.5, 0.05], share: 1 }])).toBeNull();
});
it('asks what it is first, then for the body', async () => {
  window.scrollTo = () => undefined; const box = document.body.appendChild(document.createElement('div')), root = createRoot(box), text = () => box.textContent ?? '';
  await act(async () => { root.render(<Parts go={vi.fn()} where={<p>ways</p>} />); }); expect(text()).toContain('ways'); expect(text()).not.toContain('Photograph it');
  await act(async () => { [...box.querySelectorAll('button')].find((b) => b.textContent === 'Jacket')!.click(); });
  expect(text()).toContain('Photograph it'); expect(text()).not.toContain('Sleeves'); await act(async () => { root.unmount(); });
});
