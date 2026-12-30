import { expect, it } from 'vitest';
import { shapeOf } from '../app/make';
import { makeBlank } from '../engine/blank';
import { makePattern } from '../engine/pattern';

it('counts a blazer as whole across the back, however deep its front opens', () => {
  const body = { height: 175, chest: 98, waist: 84, hips: 99, inseam: 80, shoulders: 41 };
  const b = makeBlank('top', shapeOf('blazer'), 55, 1, body, true, 400), p = makePattern('top', b.outline, b.marks, b.w, b.h, b.cm);
  const top = Math.max(...p.flat.filter((_, i) => i % 3 === 1));
  const near = (side: number) => [...p.side].flatMap((v, i) => { const down = top - p.flat[i * 3 + 1]!; return v === side && Math.abs(p.flat[i * 3]!) < 4 && down > 25 && down < 32 ? [p.edge[i]!] : []; });
  expect(near(-1).length).toBeGreaterThan(5);
  expect(Math.min(...near(-1))).toBeGreaterThan(15);
  expect(Math.min(...near(1))).toBeLessThan(6);
});
