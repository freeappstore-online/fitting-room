import { describe, expect, it } from 'vitest';
import { join } from '../app/look';
import { readCut, readWhole, summary } from '../app/recognise';
import { freeSleeves, markWith, snapMarks } from '../engine/hints';
import { makePattern, type Marks, type P2, trace } from '../engine/pattern';
import { fill } from '../engine/pixels';

const POINTS = { neckL: [400, 100], neckR: [600, 100], neckF: [500, 400], cuffTopL: [100, 500], cuffBotL: [150, 560], pitL: [300, 350], hemL: [300, 900], hemR: [700, 900], pitR: [700, 350], cuffBotR: [850, 560], cuffTopR: [900, 500] };
const ANSWER = { item: 'shirt', up: 'top', shown: 'flat', good: true, name: 'Navy <b>shirt', sleeve: 'long', neck: 'v', front: 'buttons', long: 'regular', leg: null, ribs: false, hood: false, box: [100, 80, 900, 920], inside: [[500, 500], [20, 20], ['x', 3]], points: POINTS, fabric: [400, 500, 600, 700], trouble: null };

describe('reading an answer about a photo', () => {
  it('keeps what fits and drops the rest', () => {
    const s = readWhole(ANSWER)!;
    expect(s.type).toBe('shirt'); expect(s.name).toBe('Navy b shirt'); expect(s.inside).toEqual([[0.5, 0.5]]); expect(s.shape).toEqual({ sleeve: 'long', neck: 'v', front: 'buttons', long: 'regular', ribs: false });
    expect(s.marks!.neckF).toEqual([0.5, 0.4]);
    expect(summary(s)).toBe('Navy b shirt. Long sleeves, a V-neck and buttons');
  });
  it('makes nothing of an odd answer', () => {
    for (const v of [null, 'hello', [], {}, { item: 'rocket' }]) expect(readWhole(v)).toBeNull();
    expect(readWhole({ item: null })!.type).toBeUndefined();
    expect(readWhole({ ...ANSWER, points: { ...POINTS, pitL: [9000, 1] } })!.marks).toBeUndefined();
    expect(readCut({ points: {} }, 'shirt')).toBeNull();
  });
  it('turns the points with a photo that lies on its side', () => {
    const s = readWhole({ ...ANSWER, up: 'left' })!;
    expect(s.turns).toBe(1); expect(s.inside[0]![0]).toBeCloseTo(0.5);
    // Left of the photo becomes the top.
    expect(readWhole({ ...ANSWER, up: 'left', inside: [[200, 300]] })!.inside[0]).toEqual([0.7, 0.2]);
  });
  it('puts swapped sides straight', () => {
    const swapped = Object.fromEntries(Object.entries(POINTS).map(([k, p]) => [k.replace(/[LR]$/, (c) => (c === 'L' ? 'R' : 'L')), p]));
    expect(readWhole({ ...ANSWER, points: swapped })!.marks!.neckL![0]).toBeCloseTo(0.4);
  });
  it('never cuts a collar off', () => { expect(readWhole({ ...ANSWER, neck: 'collar' })!.marks!.neckF![1]).toBeLessThan(0.16); });
});

/** A long-sleeved top whose sleeves hang straight down, touching the body. */
const hanging: P2[] = [[160, 40], [240, 40], [320, 70], [345, 360], [305, 362], [300, 340], [295, 380], [105, 380], [100, 340], [95, 362], [55, 360], [80, 70]];
const hints: Marks = { neckL: [160, 40], neckR: [240, 40], neckF: [200, 60], cuffTopL: [56, 358], cuffBotL: [94, 360], pitL: [112, 150], hemL: [106, 378], hemR: [294, 378], pitR: [288, 150], cuffBotR: [306, 360], cuffTopR: [344, 358] };
describe('named points on an outline', () => {
  it('cuts hanging sleeves free of the body', () => {
    const w = 400, h = 420, m = fill(hanging, w, h);
    expect(freeSleeves(m, w, h, hanging, hints)).toBe(2);
    expect(trace(m, w, h).some((p) => Math.hypot(p[0] - 112, p[1] - 150) < 8)).toBe(true);
  });
  it('lays them out to the side, with colours still from the photo', () => {
    const w = 400, h = 420, r = markWith('top', trace(fill(hanging, w, h), w, h), hints, w, h, () => true);
    expect(r.used).toBe(true);
    const p = makePattern('top', r.outline, r.marks, w, h, 0.28), x = (k: string) => p.cm[k]![0];
    expect(Math.abs(x('cuffTopR') - x('cuffTopL'))).toBeGreaterThan(130);
    for (let i = 0; i < p.uv.length; i += 2) { expect(p.uv[i]! * w).toBeGreaterThan(50); expect(p.uv[i]! * w).toBeLessThan(350); expect(p.uv[i + 1]! * h).toBeLessThan(385); }
  });
  it('falls back to its own guess', () => {
    const w = 400, h = 420, far = Object.fromEntries(Object.keys(hints).map((k) => [k, [5, 5]])) as Marks;
    expect(snapMarks('top', hanging, far)).toBeNull();
    expect(markWith('top', trace(fill(hanging, w, h), w, h), far, w, h, () => true).used).toBe(false);
  });
});
it('leaves out a part that lies outside the item', () => {
  const all = new Uint8Array(100), at = (i: number) => Float32Array.from({ length: 100 }, (_, k) => (k === i ? 255 : 0));
  expect(join(all, at(55), 10, 10, [0.3, 0.3, 0.8, 0.8])).toBe(true); expect(join(all, at(0), 10, 10, [0.3, 0.3, 0.8, 0.8])).toBe(false); expect(all[55]).toBe(255);
});
