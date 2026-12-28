import { expect, it } from 'vitest';
import { collar } from '../engine/outfit';
import type { Field } from '../engine/sdf';

it('tucks a narrow hem into a high shoe and leaves cloth above it alone', () => {
  // Two round openings, 4 cm wide each way and 14 cm up, under a leg 3 cm thick.
  const pos: number[] = [], sole: number[] = [];
  for (const x of [10, -10]) for (let a = 0; a < 24; a++) { pos.push(x + 4 * Math.cos(a * 0.2618), 14, 4 * Math.sin(a * 0.2618)); sole.push(2); }
  const c = collar({ id: 's', pos: Float32Array.from(pos), nor: new Float32Array(pos.length), uv: new Float32Array(96), tri: new Uint16Array(0), sole: Float32Array.from(sole) });
  const leg = { at: (x: number, _y: number, z: number) => Math.hypot(x - 10, z) - 3 } as unknown as Field;
  const X = Float32Array.from([15.5, 10, 0, 15.5, 25, 0]), down = [c.tuck(X, 0, leg), c.tuck(X, 3, leg)];
  expect(c.girth).toBeGreaterThan(23); expect(c.girth).toBeLessThan(26);
  expect(down).toEqual([true, false]); expect(X[0]! - 10).toBeLessThan(4); expect(X[3]).toBe(15.5);
});
