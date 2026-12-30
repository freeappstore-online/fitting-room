import { expect, it } from 'vitest';
import { cleanMade, fitShape, optionsOf, shapeOf } from '../app/make';
import { flatWidth, TYPES } from '../app/types';
import { makeBlank, sew } from '../engine/blank';
import { makeTile } from '../engine/fabric';
import { makePattern } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { swatch } from '../engine/swatches';

const people = [{ height: 152, chest: 78, waist: 60, hips: 84, inseam: 69, shoulders: 34 }, { height: 175, chest: 98, waist: 84, hips: 99, inseam: 80, shoulders: 41 }, { height: 188, chest: 128, waist: 124, hips: 124, inseam: 86, shoulders: 48 }];
it('sews every shape that can be chosen, on small, middle and big bodies', () => {
  let n = 0; const bad: string[] = [];
  for (const t of TYPES) {
    const o = optionsOf(t.id); if (!o || t.kind === 'shoe') { expect(t.kind).toBe('shoe'); continue; }
    for (const [who, ease] of [[0, 'snug'], [0, 'loose'], [1, 'regular'], [2, 'snug'], [2, 'loose'], [1, 'oversized']] as const) for (const s of [...o.long.map((x) => fitShape(t.id, { long: x.id })), ...(o.sleeve ?? []).map((x) => fitShape(t.id, { sleeve: x.id })), ...(o.leg ?? []).map((x) => fitShape(t.id, { leg: x.id })), ...(o.neck ?? []).map((x) => fitShape(t.id, { neck: x.id }))]) {
      const r = people[who]!, wide = flatWidth(t, ease, r);
      const b = makeBlank(t.kind, s, wide, ({ snug: 0, regular: 1, loose: 2, oversized: 3 } as const)[ease], r, t.group === 'outer', 700); n++;
      try { makePattern(t.kind, b.outline, b.marks, b.w, b.h, b.cm); } catch (e) { bad.push(`${t.id} ${JSON.stringify(s)} ${ease} ${r.height}: ${String(e)}`); }
    }
  }
  expect(n).toBeGreaterThan(400); expect(bad.length, bad.slice(0, 12).join('\n')).toBe(0);
}, 120000);

/** How much a picture jumps between two neighbouring columns or rows. */
const jump = (p: Pic, x0: number, x1: number) => { let s = 0; for (let j = 0; j < p.height; j++) for (let k = 0; k < 3; k++) s += Math.abs(p.data[(j * p.width + x0) * 4 + k]! - p.data[(j * p.width + x1) * 4 + k]!); return s / p.height / 3; };
it.each(['stripes', 'checks', 'print', 'denim', 'tweed'] as const)('makes %s repeat with no seam', (kind) => {
  const { tile, span } = makeTile(swatch(kind, 384)), w = tile.width, inner: number[] = [];
  expect(span).toBeGreaterThan(0.05); expect(span).toBeLessThanOrEqual(1);
  for (let x = 1; x < w; x++) inner.push(jump(tile, x - 1, x));
  inner.sort((a, b) => a - b); expect(jump(tile, w - 1, 0)).toBeLessThan(inner[Math.floor(inner.length * 0.97)]! * 1.6 + 2);
});
it('fills the whole garment with fabric, front and back', () => {
  const { tile } = makeTile(swatch('checks', 256)), b = makeBlank('top', shapeOf('shirt'), 54, 1, people[1]!, false, 400), { front, back } = sew(b, tile, { cm: 12, turn: 0, light: 1 });
  for (const p of [front, back]) { expect([p.width, p.height]).toEqual([b.w, b.h]); let clear = 0; for (let i = 3; i < p.data.length; i += 4) if (p.data[i] !== 255) clear++; expect(clear).toBe(0); }
});
it('reads how an item was made from a backup, and leaves out what makes no sense', () => {
  expect(cleanMade({ way: 'fabric', wide: 9999, span: -2, turn: 'x', light: 1, shape: { long: 'nonsense', neck: 'v' } }, 'tee')).toEqual({ way: 'fabric', wide: 90, span: 0.01, turn: 0, light: 1, shape: { ...shapeOf('tee'), neck: 'v' } });
  expect(cleanMade({ way: 'other' }, 'tee')).toBeUndefined(); expect(cleanMade({ way: 'fabric' }, 'boots')).toBeUndefined(); expect(cleanMade(undefined, 'tee')).toBeUndefined();
});
