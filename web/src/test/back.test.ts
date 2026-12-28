import { describe, expect, it } from 'vitest';
import { plainBack } from '../engine/cloths';

describe('the plain back of a top', () => {
  it('has no band where the sleeve ends are in shade', () => {
    const w = 200, h = 240, front = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }, mask = new Float32Array(w * h);
    for (let y = 10; y < 230; y++) for (let x = 0; x < w; x++) {
      const sleeve = y > 20 && y < 90, on = x >= (sleeve ? 5 : 50) && x < (sleeve ? 195 : 150);
      if (!on) continue;
      const i = y * w + x, shade = y > 70 && (x < 50 || x >= 150);
      mask[i] = 1;
      for (let k = 0; k < 3; k++) front.data[i * 4 + k] = shade ? 120 : 225;
      front.data[i * 4 + 3] = 255;
    }
    const back = plainBack(front, mask, false);
    const row = (y: number) => { let t = 0; for (let x = 60; x < 140; x++) t += back.data[(y * w + x) * 4]!; return t / 80; };
    for (const y of [40, 75, 85, 100, 180]) expect(Math.abs(row(y) - 225)).toBeLessThan(8);
  });
  it('still carries stripes round', () => {
    const w = 200, h = 240, front = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }, mask = new Float32Array(w * h);
    for (let y = 10; y < 230; y++) for (let x = 50; x < 150; x++) { const i = y * w + x; mask[i] = 1; for (let k = 0; k < 3; k++) front.data[i * 4 + k] = y % 40 < 20 ? 40 : 220; front.data[i * 4 + 3] = 255; }
    const back = plainBack(front, mask, false);
    expect(back.data[(130 * w + 100) * 4]!).toBeLessThan(70);
    expect(back.data[(150 * w + 100) * 4]!).toBeGreaterThan(180);
  });
});
