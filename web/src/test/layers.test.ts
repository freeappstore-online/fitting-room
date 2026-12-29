// A loose sleeve over an arm, with a fold of the shirt under it that has worked its way outside.
import { expect, it } from 'vitest';
import { buried, inside, pressed, under } from '../engine/layers';

/** Rings of points round an upright tube, with the way they face. */
function tube(r: number, top: number, low: number, cx = 0) {
  const p: number[] = [], n: number[] = [];
  for (let y = low; y <= top; y++) for (let a = 0; a < 24; a++) { const t = (a / 24) * 2 * Math.PI; p.push(cx + r * Math.cos(t), y, r * Math.sin(t)); n.push(Math.cos(t), 0, Math.sin(t)); }
  return { p: new Float32Array(p), n: new Float32Array(n), count: p.length / 3 };
}
const arm = tube(4, 60, 0), edgeOf = (t: ReturnType<typeof tube>, top: number, low: number) => Float32Array.from({ length: t.count }, (_, i) => Math.min(top - t.p[i * 3 + 1]!, t.p[i * 3 + 1]! - low));
/** Points with the way they face: straight out from the arm. */
const outward = (at: [number, number, number][]) => new Float32Array(at.flatMap(([x, , z]) => { const l = Math.hypot(x, z); return [x / l, 0, z / l]; }));
const shown = (at: [number, number, number][], marks: Uint8Array, top: ReturnType<typeof tube>, edge: Float32Array) => { const hide = new Uint8Array(at.length); buried(new Float32Array(at.flat()), outward(at), hide, arm.p, arm.n, marks, top.p, top.n, edge); return [...hide]; };

it('hides a fold that pokes out of a loose sleeve, and leaves what shows below the cuff', () => {
  const sleeve = tube(10, 60, 20), edge = edgeOf(sleeve, 60, 20), marks = under(arm.p, arm.n, arm.count, sleeve.p, sleeve.n, edge);
  expect(shown([[13, 40, 0], [0, 35, 12], [5, 12, 0], [6, 19, 0]], marks, sleeve, edge)).toEqual([1, 1, 0, 0]);
});
it('leaves a sleeve alone when the layer on top has none', () => {
  const vest = tube(9, 60, 10, -16), edge = edgeOf(vest, 60, 10), marks = under(arm.p, arm.n, arm.count, vest.p, vest.n, edge);
  expect(shown([[5, 40, 0], [-5, 40, 0], [0, 40, 5]], marks, vest, edge)).toEqual([0, 0, 0]);
});
it('lays a stiff short sleeve flat for the layer on top, down to nothing at its hem', () => {
  const tee = tube(9, 60, 30), flat = pressed(tee.p, tee.n, edgeOf(tee, 90, 30), arm.p, arm.n, arm.count).pos, out = (y: number) => { const i = tee.p.findIndex((v, k) => k % 3 === 1 && v === y) - 1; return Math.hypot(flat[i]!, flat[i + 2]!) - 4; };
  expect(out(50)).toBeCloseTo(1.2, 1); expect(out(30)).toBeLessThan(0.2);
});
it('draws a shirt back inside the hem over it, but not into the body', () => {
  const coat = tube(8, 60, 20), X = new Float32Array([9, 21, 0, 9, 5, 0]), N = new Float32Array([1, 0, 0, 1, 0, 0]);
  const body = { at: (x: number, _y: number, z: number, g: Float64Array) => { const r = Math.hypot(x, z); g[0] = x / r; g[1] = 0; g[2] = z / r; return r - 4; } };
  inside(X, N, coat.p, coat.n, edgeOf(coat, 60, 20), body, new Uint16Array());
  expect(X[0]).toBeLessThan(7.6); expect(X[0]).toBeGreaterThan(4.3); expect(X[3]).toBe(9);
});
