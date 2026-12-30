// An arm hanging down in a sleeve, beside a coat: what the sleeve covers must not show, and the hand must.
import { expect, it } from 'vitest';
import { limbOf, limbs, spread, tucked } from '../engine/poke';

/** Rings of points round an upright tube, with the way they face. */
function tube(r: number, top: number, low: number, cx = 0) {
  const p: number[] = [], n: number[] = [];
  for (let y = low; y <= top; y++) for (let a = 0; a < 24; a++) { const t = (a / 24) * 2 * Math.PI; p.push(cx + r * Math.cos(t), y, r * Math.sin(t)); n.push(Math.cos(t), 0, Math.sin(t)); }
  return { p: new Float32Array(p), n: new Float32Array(n), count: p.length / 3 };
}
const X = 24, arm = tube(4, 60, 0, X), joints: Record<string, number[]> = { 'upperarm01.L': [X, 60, 0], 'lowerarm01.L': [X, 35, 0], 'wrist.L': [X, 12, 0], 'upperarm01.R': [-X, 60, 0], 'lowerarm01.R': [-X, 35, 0], 'wrist.R': [-X, 12, 0] };
const skin = { count: arm.count, Q: arm.p, N: arm.n, limb: new Uint8Array(arm.count).fill(1), joint: (b: string) => joints[b]! };
const cloth = (r: number, top: number, low: number, cx: number, limb: number) => { const t = tube(r, top, low, cx); return { X: t.p, N: t.n, edge: Float32Array.from({ length: t.count }, (_, i) => t.p[i * 3 + 1]! - low), limb: new Uint8Array(t.count).fill(limb), sleeves: limb === 1 }; };
const shows = (hide: Uint8Array, y: number) => hide.filter((h, i) => arm.p[i * 3 + 1] === y && !h).length;

it('sorts bones into limbs', () => {
  const of = limbs(['spine01', 'clavicle.L', 'upperarm01.L', 'finger2-1.R', 'foot.L']);
  expect(of).toEqual([0, 0, 1, 2, 3]);
  expect([...limbOf(1, 2, [2, 0], [0.7, 0.3], of)]).toEqual([1]);
});
it('hides the arm where it comes out through its own sleeve, and shows the hand past the cuff', () => {
  const hide = new Uint8Array(arm.count); tucked(skin, cloth(3.2, 60, 14, X, 1), hide);
  expect(shows(hide, 40)).toBe(0); expect(shows(hide, 16)).toBe(0); expect(shows(hide, 8)).toBe(24);
});
it('sinks the skin just inside an edge instead of leaving a gap there', () => {
  const X2 = 0, trunk = tube(12, 60, 0, X2), body = { ...skin, count: trunk.count, Q: trunk.p, N: trunk.n, limb: new Uint8Array(trunk.count) }, hide = new Uint8Array(trunk.count), sink = new Float32Array(trunk.count); tucked(body, cloth(11.6, 60, 20, X2, 0), hide, sink);
  const at = (y: number) => [...hide.keys()].filter((i) => trunk.p[i * 3 + 1] === y);
  expect(at(22).every((i) => !hide[i] && sink[i]! > 0.3)).toBe(true); expect(at(40).every((i) => hide[i])).toBe(true); expect(at(10).every((i) => !hide[i] && !sink[i])).toBe(true);
});
it('leaves a hand that rests on a coat', () => {
  const hide = new Uint8Array(arm.count); tucked(skin, cloth(21.5, 60, 0, 0, 0), hide);
  expect(shows(hide, 8)).toBe(24);
});
it('hangs the arms further out beside a wide coat only', () => {
  expect(spread(skin, [cloth(12, 60, 0, 0, 0)])).toBe(0);
  expect(spread(skin, [cloth(27, 60, 0, 0, 0)])).toBeGreaterThan(5);
});
