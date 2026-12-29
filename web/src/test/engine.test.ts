// Runs the real 3D engine: a body to order, a garment cut from a painted picture, and that garment worn.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import type { JobName, Jobs } from '../engine/worker';
import { MARKS } from '../engine/pattern';

type Msg = { id: number; ok?: boolean; value?: unknown; error?: string; tick?: unknown };
const scope = globalThis as unknown as { self: unknown; onmessage: (e: { data: unknown }) => void; postMessage: (m: Msg) => void };
let n = 0;
const ask = <J extends JobName>(job: J, arg: Parameters<Jobs[J]>[0]) => new Promise<Awaited<ReturnType<Jobs[J]>>>((ok, no) => { const id = ++n; scope.postMessage = (m) => { if (m.id === id && !m.tick) { if (m.ok) ok(m.value as never); else no(new Error(m.error)); } }; scope.onmessage({ data: { id, job, arg } }); });
beforeAll(async () => {
  scope.self = globalThis;
  vi.stubGlobal('fetch', async (u: string) => new Response(readFileSync(`public/${u.replace('http://x/', '')}`)));
  await import('../engine/worker'); await ask('boot', { base: 'http://x/' });
});
it('builds a body to the sizes asked for', async () => {
  const p = await ask('person', { gender: 0.8, muscle: 0.5, hair: 'short', want: { height: 181, chest: 104, waist: 90, hips: 102 } });
  expect(p.read.height).toBeCloseTo(181, 0); for (const [k, v] of [['chest', 104], ['waist', 90], ['hips', 102]] as const) expect(Math.abs(p.read[k] - v)).toBeLessThan(2.5);
}, 30000);
it('cuts out a T-shirt and dresses the body in it', async () => {
  const W = 400, H = 420, mask = new Float32Array(W * H), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs(x - 200), body = u < 92 && y > 50 && y < 380 && !(u < 34 && y < 62), sleeve = u >= 80 && u < 165 && y > 50 + (u - 92) * 0.55 && y < 135 + (u - 92) * 0.2, on = body || sleeve; if (on) mask[y * W + x] = 1;
    data.set(on ? [30, 90, 170, 255] : [225, 220, 210, 255], (y * W + x) * 4);
  }
  const c = await ask('cut', { photo: { data, width: W, height: H }, mask, kind: 'top' });
  expect(c).not.toBeNull(); for (const k of MARKS.top) expect(c!.marks[k], k).toBeDefined();
  const m = c!.marks, wide = Math.hypot(m.pitL![0] - m.pitR![0], m.pitL![1] - m.pitR![1]);
  const L = await ask('dress', { pose: 'stand', clothes: [{ shape: { id: 't', kind: 'top', outline: c!.outline, marks: m, w: c!.front.width, h: c!.front.height, cmPerPx: 56 / wide }, tucked: false, outer: false }] });
  expect(L.clothes).toHaveLength(1); const chest = L.clothes[0]!.report.find((r) => r.part === 'Chest')!; expect(Math.abs(chest.garment - 112)).toBeLessThan(3);
  const waist = L.clothes[0]!.report.find((r) => r.part === 'Waist')!; expect(Math.abs(waist.garment - 110)).toBeLessThan(5);
}, 60000);
it('says no to an empty outline', async () => { expect(await ask('cut', { photo: { data: new Uint8ClampedArray(40000), width: 100, height: 100 }, mask: new Float32Array(10000), kind: 'top' })).toBeNull(); });
/** A plain long-sleeved jacket on a picture, turned `q` quarter turns. */
function jacket(q: number) {
  const W = 420, H = 420, mask = new Float32Array(W * H), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let u = x, v = y; for (let i = 0; i < q; i++) [u, v] = [v, W - 1 - u];
    const s = Math.abs(u - 210), on = (s < 78 && v > 50 && v < 370 && !(s < 26 && v < 62)) || (s >= 70 && s < 120 + v * 0.18 && s > 46 + v * 0.2 && v > 52 + (s - 78) * 0.9 && v < 345);
    if (on) mask[y * W + x] = 1; data.set(on ? [40, 44, 52, 255] : [225, 220, 210, 255], (y * W + x) * 4);
  }
  return { photo: { data, width: W, height: H }, mask };
}
it('never sews a jacket into a scrap of cloth, whichever way up its photo was', async () => {
  await ask('person', { gender: 1, muscle: 0.5, hair: 'short', want: { height: 178 } });
  for (const q of [0, 1, 2, 3]) {
    const c = (await ask('cut', { ...jacket(q), kind: 'top' }))!, a = { kind: 'top' as const, outline: c.outline, marks: c.marks, w: c.front.width, h: c.front.height, cmPerPx: 0.32 };
    const L = await ask('dress', { pose: 'stand', clothes: [{ shape: { id: `j${q}`, ...a }, outer: true }] }), no = await ask('sews', a);
    if (no) expect(L.left).toEqual([{ id: `j${q}`, why: no }]);
    else { expect(L.left).toEqual([]); expect(L.clothes[0]!.tri.length / 3, `turned ${q}`).toBeGreaterThan(1500); expect(L.clothes[0]!.pos.every(Number.isFinite)).toBe(true); }
    if (!q) expect(no).toBeNull();
  }
}, 90000);
it('leaves off what cannot be worn and still puts on the rest', async () => {
  const c = (await ask('cut', { ...jacket(0), kind: 'top' }))!, shape = { kind: 'top' as const, outline: c.outline, marks: c.marks, w: c.front.width, h: c.front.height, cmPerPx: 0.32 };
  const L = await ask('dress', { pose: 'stand', clothes: [{ shape: { id: 'huge', ...shape, cmPerPx: 9 }, outer: true }, { shape: { id: 'good', ...shape } }] });
  expect(L.clothes.map((x) => x.id)).toEqual(['good']); expect(L.left).toEqual([{ id: 'huge', why: 'size' }]);
}, 60000);
