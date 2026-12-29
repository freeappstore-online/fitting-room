// A loose sleeve over an arm, with a fold of the shirt under it that has worked its way outside.
import { expect, it } from 'vitest';
import { buried, under } from '../engine/layers';

/** Rings of points round an upright tube, with the way they face. */
function tube(r: number, top: number, low: number, cx = 0) {
  const p: number[] = [], n: number[] = [];
  for (let y = low; y <= top; y++) for (let a = 0; a < 24; a++) { const t = (a / 24) * 2 * Math.PI; p.push(cx + r * Math.cos(t), y, r * Math.sin(t)); n.push(Math.cos(t), 0, Math.sin(t)); }
  return { p: new Float32Array(p), n: new Float32Array(n), count: p.length / 3 };
}
const arm = tube(4, 60, 0), edgeOf = (t: ReturnType<typeof tube>, top: number, low: number) => Float32Array.from({ length: t.count }, (_, i) => Math.min(top - t.p[i * 3 + 1]!, t.p[i * 3 + 1]! - low));
const shown = (at: [number, number, number][], marks: Uint8Array) => { const hide = new Uint8Array(at.length); buried(new Float32Array(at.flat()), hide, arm.p, marks); return [...hide]; };

it('hides a fold that pokes out of a loose sleeve, and leaves what shows below the cuff', () => {
  const sleeve = tube(10, 60, 20), marks = under(arm.p, arm.n, arm.count, sleeve.p, sleeve.n, edgeOf(sleeve, 60, 20));
  expect(shown([[13, 40, 0], [0, 35, 12], [5, 12, 0], [6, 19, 0]], marks)).toEqual([1, 1, 0, 0]);
});
it('leaves a sleeve alone when the layer on top has none', () => {
  const vest = tube(9, 60, 10, -16), marks = under(arm.p, arm.n, arm.count, vest.p, vest.n, edgeOf(vest, 60, 10));
  expect(shown([[5, 40, 0], [-5, 40, 0], [0, 40, 5]], marks)).toEqual([0, 0, 0]);
});
