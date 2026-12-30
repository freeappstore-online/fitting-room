// A fold in the cloth under the neck: it has to go, and cloth that lies well must stay.
import { expect, it } from 'vitest';
import { flat } from '../engine/layers';

const S = 21, at = (i: number, j: number) => j * S + i;
function sheet(fold: number) {
  const X = new Float32Array(S * S * 3), edge = new Float32Array(S * S), e: number[] = [], r: number[] = [], tri: number[] = [];
  // The mesh is uneven on purpose.
  const off = (i: number, n: number) => (i > 0 && i < n - 1 ? 0.3 * Math.sin(i * 7.3) : 0), U = (i: number) => i + off(i, S), V = (j: number) => j + off(j + 3, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { X.set([U(i) - 10, -V(j) + (j === 8 ? fold : 0), j === 8 ? fold : 0], at(i, j) * 3); edge[at(i, j)] = Math.min(i, j, S - 1 - i, S - 1 - j); }
  const link = (a: [number, number], b: [number, number]) => { e.push(at(...a), at(...b)); r.push(Math.hypot(U(a[0]) - U(b[0]), V(a[1]) - V(b[1]))); };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { if (i < S - 1) link([i, j], [i + 1, j]); if (j < S - 1) link([i, j], [i, j + 1]); if (i < S - 1 && j < S - 1) { link([i, j], [i + 1, j + 1]); tri.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1)); } }
  return { X, edge, m: { e: Uint16Array.from(e), r: Float32Array.from(r), tri: Uint16Array.from(tri) } };
}
const away = { at: () => 9 }, neck = [0, -8, 0];
it('lays a fold near the neck flat, and leaves flat cloth where it is', () => {
  const good = sheet(0), was = good.X.slice(); flat(good.X, good.edge, good.m, neck, away, 7);
  expect(Math.max(...good.X.map((x, i) => Math.abs(x - was[i]!)))).toBeLessThan(0.02);
  const bad = sheet(1.4); flat(bad.X, bad.edge, bad.m, neck, away, 7);
  expect(Math.abs(bad.X[at(10, 8) * 3 + 2]!)).toBeLessThan(0.35); expect(bad.X[at(10, 8) * 3 + 1]!).toBeLessThan(bad.X[at(10, 7) * 3 + 1]!);
});
it('leaves cloth far from the neck alone', () => { const s = sheet(1.4), was = s.X.slice(); flat(s.X, s.edge, s.m, [0, 60, 0], away); expect([...s.X]).toEqual([...was]); });
