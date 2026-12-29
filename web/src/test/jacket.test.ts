// An open jacket with panels in the colour of the jeans under it, over a striped top.
import { expect, it } from 'vitest';
import type { P2 } from '../engine/pattern';
import { unfold } from '../engine/unfold';
import { wornCut } from '../engine/worn';

it('keeps every panel of an open jacket, leaves out what is under it and draws the front shut', () => {
  const W = 300, H = 600, photo = { data: new Uint8ClampedArray(W * H * 4).fill(235), width: W, height: H }, clothes = new Float32Array(W * H), skin = new Float32Array(W * H);
  const paint = (x0: number, y0: number, w: number, h: number, c: [number, number, number], m: Float32Array) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = y * W + x; photo.data.set([...c, 255], i * 4); m[i] = 1; } };
  const navy: [number, number, number] = [26, 38, 66], red: [number, number, number] = [205, 30, 38], jeans: [number, number, number] = [44, 60, 92];
  for (const [y, h, c] of [[110, 50, navy], [160, 70, red], [230, 70, navy]] as const) { paint(110, y, 80, h, c, clothes); for (const x of [80, 194]) paint(x, Math.max(y, 112), 26, Math.min(h, 282 - y), c, clothes); }
  paint(106, 112, 4, 48, navy, clothes); paint(190, 112, 4, 48, navy, clothes);
  for (let y = 110; y < 300; y++) paint(142, y, 18, 1, y % 12 < 3 ? [230, 60, 90] : [70, 60, 90], clothes);
  paint(112, 300, 76, 30, jeans, clothes); paint(112, 300, 34, 240, jeans, clothes); paint(154, 300, 34, 240, jeans, clothes); paint(82, 283, 22, 30, [220, 170, 140], skin); paint(196, 283, 22, 30, [220, 170, 140], skin); paint(135, 80, 30, 30, [220, 170, 140], skin);
  const pts: P2[] = Array.from({ length: 33 }, () => [0.5, 0.1]), put = (i: number, x: number, y: number) => { pts[i] = [x / W, y / H]; };
  put(11, 200, 122); put(12, 100, 122); put(13, 207, 200); put(14, 93, 200); put(15, 207, 284); put(16, 93, 284); put(23, 172, 305); put(24, 128, 305); put(25, 171, 420); put(26, 129, 420); put(27, 171, 535); put(28, 129, 535);
  const m = wornCut(photo, { w: W, h: H, clothes, skin }, pts, 'top')!, on = (x: number, y: number) => m.data[Math.floor((y * m.h) / H) * m.w + Math.floor((x * m.w) / W)]! > 0.5;
  for (const [x, y] of [[122, 130], [122, 195], [122, 265], [178, 265], [92, 260], [208, 260], [178, 285]] as const) expect(on(x, y), `${x},${y}`).toBe(true);
  for (const [x, y] of [[151, 150], [151, 200], [151, 270], [130, 325], [170, 420], [92, 300]] as const) expect(on(x, y), `${x},${y}`).toBe(false);
  const mask = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = on(x, y) ? 1 : 0;
  const f = unfold(photo, mask, pts.map(([x, y]): P2 => [x * W, y * H]), 'top')!, k = f.marks, middle = (k.pitL![0] + k.pitR![0]) / 2;
  // Straight across the closed front the band is red all the way, and the panel under it navy.
  const row = (y: number) => { const l: number[][] = []; for (let x = middle - 40; x <= middle + 40; x += 8) { const i = (Math.round(y) * f.front.width + Math.round(x)) * 4; l.push([f.front.data[i]!, f.front.data[i + 2]!]); } return l; }, d = (y: number) => k.pitL![1] + ((k.hemL![1] - k.pitL![1]) * y);
  for (const [r, b] of row(d(0.08))) expect(r! - b!).toBeGreaterThan(100);
  for (const [r, b] of row(d(0.8))) expect(r! - b!).toBeLessThan(0);
});
