// The heavy sums run here, away from the screen, so the app never freezes while clothes go on.
import { type BodyData, fit, type Fitted, type Measures, readBody } from './body';
import { bleed, guessBack, plainBack, trim } from './cloths';
import { colourCut } from './colourcut';
import { studioCut } from './studio';
import { type FaceFit, type FaceMap, fitFace, headTurn, type Landmark, mouthGap } from './face';
import { prepareFace } from './facephoto';
import { growHair, type HairStyle } from './hair';
import type { V3 } from './math';
import { Dresser, type ShoeShape, type Wearing } from './outfit';
import { type Fault, guessMarks, type Kind, makePattern, type Marks, Misfit, type P2, tidy, trace } from './pattern';
import { type Lay, makeBlank, sew, type Shape, type Sizes } from './blank';
import { makeTile } from './fabric';
import { crop, fill, type Pic, pic } from './pixels';
import { type Swatch, swatch } from './swatches';
import { guessToeLeft } from './shoes';
import { unfold } from './unfold';
import { type Classes, isWorn, wornCut } from './worn';

export interface PersonSpec { gender: number; muscle: number; want: Measures; face?: { lm: Landmark[]; w: number; h: number }; hair: HairStyle }
let D: BodyData, map: FaceMap, dr: Dresser, fitted: Fitted | undefined, fitKey = '';

/** Keeps an outline light enough to store and draw, without losing its corners. */
function thin(o: P2[], off = 0.6): P2[] {
  const keep = new Uint8Array(o.length), go = (a: number, b: number) => {
    let m = 0, at = -1; const A = o[a]!, B = o[b % o.length]!, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    for (let i = a + 1; i < b; i++) { const q = o[i]!, d = L < 1e-6 ? Math.hypot(q[0] - A[0], q[1] - A[1]) : Math.abs((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0])) / L; if (d > m) { m = d; at = i; } }
    if (m > off && at > 0) { keep[at] = 1; go(a, at); go(at, b); }
  };
  const half = o.length >> 1; keep[0] = keep[half] = 1; go(0, half); go(half, o.length);
  return o.filter((_, i) => keep[i]).map((q): P2 => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
}
const jobs = {
  async boot({ base }: { base: string }) {
    const [b, m] = await Promise.all([fetch(`${base}data/body.bin`), fetch(`${base}data/face.json`)]);
    if (!b.ok || !m.ok) throw new Error('The 3D body could not be loaded.');
    const raw = await b.arrayBuffer();
    D = readBody(raw.slice(0)); map = await m.json() as FaceMap; dr = new Dresser(D);
    return { raw };
  },
  person(s: PersonSpec) {
    const key = JSON.stringify([s.gender, s.muscle, s.want]);
    if (!fitted || key !== fitKey) { fitted = fit(D, dr.tape, s.gender, s.want, s.muscle); fitKey = key; }
    let P = dr.person(fitted);
    const J = D.nBody + D.nTights + 2 * D.bones.length;
    let eyes: [V3, V3] = [dr.tape.at(P, J), dr.tape.at(P, J + 1)], face: FaceFit | undefined;
    if (s.face) { face = fitFace(D, map, P, eyes, s.face.lm, s.face.w, s.face.h); P = dr.person(fitted, face.move); eyes = face.eyes; }
    const hair = growHair(D, map, P, eyes, s.hair), r = fitted.read;
    return {
      P, basics: dr.basics(), uv: face?.uv, show: face?.show, hair, eyeSize: 1.3 * fitted.scale,
      read: { height: s.want.height, weight: r.weight, chest: r.chest, waist: r.waist, hips: r.hips, inseam: r.inseam, shoulders: r.shoulders, shoe: dr.footLength() },
    };
  },
  dress({ clothes, shoes, pose }: { clothes: Wearing[]; shoes?: ShoeShape; pose: string }, tick: (a: number, b: number) => void) { return dr.dress(clothes, shoes, pose, tick); },
  forget({ id }: { id: string }) { dr.forget(id); return true; },
  /** Cuts an item out of its photo: trims it, cleans the outline and guesses its points. */
  cut({ photo, mask, kind }: { photo: Pic; mask: Float32Array; kind: Kind | 'shoe' }) {
    const t = trim(photo, mask, 1024);
    if (!t) return null;
    const { width: w, height: h } = t.pic, line = trace(tidy(t.mask, w, h), w, h);
    if (line.length < 20) return null;
    const outline = thin(line);
    const clean = fill(outline, w, h), front = bleed(t.pic, clean);
    return { front, outline, marks: kind === 'shoe' ? {} : guessMarks(kind, outline), back: kind === 'shoe' ? 'plain' as const : guessBack(t.pic, clean), toeLeft: kind === 'shoe' ? guessToeLeft(outline) : false };
  },
  /** Is a person wearing the clothes in this photo, and which part of it is the one item asked for? */
  worn({ photo, classes, points, kind }: { photo: Pic; classes: Classes; points: P2[]; kind: Kind }) { return { worn: isWorn(classes, points), cut: wornCut(photo, classes, points, kind) }; },
  /** Lays an item that somebody wears in the photo out flat. `points` are 0..1 across and down. */
  flat({ photo, mask, points, kind }: { photo: Pic; mask: Float32Array; points: P2[]; kind: Kind }) {
    const f = unfold(photo, mask, points.map(([x, y]): P2 => [x * photo.width, y * photo.height]), kind);
    if (!f) return null;
    const { width: w, height: h } = f.front, line = trace(fill(f.outline, w, h), w, h);
    if (line.length < 20) return null;
    const outline = thin(line);
    return { front: f.front, outline, marks: f.marks, back: guessBack(f.front, fill(outline, w, h)), toeLeft: false, hidden: f.hidden };
  },
  /** Finds an item by its colours, for browsers that can't run the recognition tool. */
  colour({ photo, x, y }: { photo: Pic; x: number; y: number }) { return colourCut(photo, x, y); },
  /** The item in a shop picture with an even backdrop, or null when it isn't one. */
  studio({ photo }: { photo: Pic }) { return studioCut(photo, 0.5, 0.5); },
  /** Can a garment with these points be sewn at all? Gives what is wrong, or null. */
  sews({ kind, outline, marks, w, h, cmPerPx }: { kind: Kind; outline: P2[]; marks: Marks; w: number; h: number; cmPerPx: number }): Fault | null {
    try { makePattern(kind, outline, marks, w, h, cmPerPx); return null; } catch (e) { return e instanceof Misfit ? e.fault : 'points'; }
  },
  marks({ kind, outline }: { kind: Kind; outline: P2[] }) { return guessMarks(kind, outline); },
  /** A likely back for an item that was only photographed from the front. */
  plain({ front, outline, kind }: { front: Pic; outline: P2[]; kind: Kind }) { return plainBack(front, fill(outline, front.width, front.height), kind === 'trousers'); },
  /** Lays a photo of the back over the front's outline, turned the way it is seen through the front. */
  lay({ back, outline, w, h, front }: { back: Pic; outline: P2[]; w: number; h: number; front: P2[] }) {
    const box = (o: P2[]) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of o) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } return [a, b, c - a, d - b] as const; };
    const [x, y, bw, bh] = box(outline), [X, Y, W, H] = box(front), kx = bw / W, ky = bh / H;
    const c = crop(back, x - X * kx, y - Y * ky, w * kx, h * ky, w, h), o = pic(w, h);
    // Mirrored about the middle of the garment.
    const mid = 2 * X + W;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = Math.min(Math.max(Math.round(mid - i - 1), 0), w - 1), p = (j * w + i) * 4, q = (j * w + u) * 4; for (let k = 0; k < 4; k++) o.data[p + k] = c.data[q + k]!; }
    return o;
  },
  /** Turns a close-up of some fabric into a piece that repeats without seams. */
  fabric({ photo }: { photo: Pic }) { return makeTile(photo); },
  /** One of the sample fabrics, as if photographed. */
  swatch({ kind, n }: { kind: Swatch; n: number }) { return swatch(kind, n); },
  /** Sews a whole garment from a fabric: a ready shape, with a front and a back picture. */
  make({ kind, shape, wide, loose, sizes, outer, tile, lay, side }: { kind: Kind; shape: Shape; wide: number; loose: 0 | 1 | 2; sizes: Sizes; outer: boolean; tile: Pic; lay: Lay; side: number }) {
    const b = makeBlank(kind, shape, wide, loose, sizes, outer, side), { front, back } = sew(b, tile, lay);
    return { front, back, outline: b.outline, marks: b.marks, w: b.w, h: b.h };
  },
  face({ photo, lm }: { photo: Pic; lm: Landmark[] }) { return prepareFace(photo, lm); },
  /** Is a face photo good enough to use? */
  check({ lm, w, h }: { lm: Landmark[]; w: number; h: number }) {
    return { turn: headTurn(lm, w, h), mouth: mouthGap(lm, w, h), size: Math.hypot((lm[454]!.x - lm[234]!.x) * w, (lm[454]!.y - lm[234]!.y) * h) };
  },
};
export type Jobs = typeof jobs;
export type JobName = keyof Jobs;
type Ask = { id: number; job: JobName; arg: unknown };

const buffers = (v: unknown, out = new Set<ArrayBuffer>(), deep = 0): Set<ArrayBuffer> => {
  if (ArrayBuffer.isView(v)) { if (v.buffer instanceof ArrayBuffer && v.byteLength === v.buffer.byteLength) out.add(v.buffer); } else if (v && typeof v === 'object' && deep < 4 && !Array.isArray(v)) for (const x of Object.values(v)) buffers(x, out, deep + 1);
  else if (Array.isArray(v) && deep < 4 && typeof v[0] === 'object' && v.length < 50) for (const x of v) buffers(x, out, deep + 1);
  return out;
};
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
let line: Promise<unknown> = Promise.resolve();
scope.onmessage = (e) => {
  const { id, job, arg } = e.data;
  line = line.then(async () => {
    try {
      const run = jobs[job] as (a: unknown, tick: (a: number, b: number) => void) => unknown;
      const value = await run(arg, (a, b) => scope.postMessage({ id, tick: [a, b] }));
      // Arrays that the dresser keeps for next time are copied, not handed over.
      const own = job === 'dress' || job === 'person' ? [] : [...buffers(value)];
      scope.postMessage({ id, ok: true, value }, own);
    } catch (err) { scope.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) }); }
  });
};
