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
import { type Lay, type Long, type Loose, makeBlank, sew, type Shape, type Sizes, type Sleeve } from './blank';
import { makeTile, tileOf } from './fabric';
import { bestSwath, type Found, findItem, type Mask, placed } from './find';
import { assemble, likeliest, type Part, type Parts, type Quad } from './parts';
import { seat, seatSleeve, seatWorn } from './seats';
import { crop, fill, type Pic, pic } from './pixels';
import { type Swatch, swatch } from './swatches';
import { markWith } from './hints';
import { guessToeLeft } from './shoes';
import { unfold } from './unfold';
import { type Classes, isWorn, readPose, wornCut } from './worn';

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
/** Whether an item with these points can be sewn at a usual size. */
const sewable = (kind: Kind, w: number, h: number) => (outline: P2[], m: Marks) => {
  const [a, b] = kind === 'trousers' || kind === 'skirt' ? [m.waistL, m.waistR] : [m.pitL, m.pitR];
  try { makePattern(kind, outline, m, w, h, (kind === 'trousers' || kind === 'skirt' ? 40 : 52) / Math.max(a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0, 8)); return true; } catch { return false; }
};
interface Sewing { kind: Kind; shape: Shape; wide: number; loose: Loose; sizes: Sizes; outer: boolean }
const blankOf = (o: Sewing, side: number) => makeBlank(o.kind, o.shape, o.wide, o.loose, o.sizes, o.outer, side);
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
  cut({ photo, mask, kind, hints }: { photo: Pic; mask: Float32Array; kind: Kind | 'shoe'; /** Rough points in the photo, in pixels. */ hints?: Marks | undefined }) {
    const t = trim(photo, mask, 1024);
    if (!t) return null;
    const { width: w, height: h } = t.pic, line = trace(tidy(t.mask, w, h), w, h);
    if (line.length < 20) return null;
    const at = kind === 'shoe' ? { outline: line, marks: {}, used: false } : markWith(kind, line, hints && Object.fromEntries(Object.entries(hints).map(([k, p]) => [k, t.map(p)])), w, h, sewable(kind, w, h)), outline = thin(at.outline);
    const clean = fill(outline, w, h), front = bleed(t.pic, clean);
    return { front, outline, marks: at.used || kind === 'shoe' ? at.marks : guessMarks(kind, outline), used: at.used, back: kind === 'shoe' ? 'plain' as const : guessBack(t.pic, clean), toeLeft: kind === 'shoe' ? guessToeLeft(outline) : false };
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
  /** Puts roughly named points on an item that was cut out before; `used` says whether they made sense. */
  place({ kind, outline, hints, w, h }: { kind: Kind; outline: P2[]; hints: Marks; w: number; h: number }) { const r = markWith(kind, outline, hints, w, h, sewable(kind, w, h)); const line = thin(r.outline); return { outline: line, marks: r.used ? r.marks : guessMarks(kind, line), used: r.used }; },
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
  fabric({ photo, creased, plain }: { photo: Pic; /** From a whole garment, not a close-up. */ creased?: boolean | undefined; /** Of one colour, or with a pattern of its own. */ plain?: boolean | undefined }) { return creased ? tileOf(photo, plain) : makeTile(photo); },
  /** One of the sample fabrics, as if photographed. */
  swatch({ kind, n }: { kind: Swatch; n: number }) { return swatch(kind, n); },
  /** Sews a whole garment from a fabric: a ready shape, with a front and a back picture. */
  make({ tile, lay, side, ...o }: Sewing & { tile: Pic; lay: Lay; side: number }) {
    const b = blankOf(o, side), { front, back } = sew(b, tile, lay);
    return { front, back, outline: b.outline, marks: b.marks, w: b.w, h: b.h };
  },
  /** The same from photos of the parts. The corners are 0..1 across and down their photo. */
  join({ body, sleeve, rear, match, light, cloth, side, ...o }: Sewing & Parts & { side: number }) {
    const b = blankOf(o, side), full = (p: Part | null) => p && { photo: p.photo, at: p.at.map(([x, y]): P2 => [x * p.photo.width, y * p.photo.height]) as Quad };
    const { front, back } = assemble(b, { body: full(body)!, sleeve: full(sleeve), rear: full(rear), match, light, cloth: cloth ?? null });
    return { front, back, outline: b.outline, marks: b.marks, w: b.w, h: b.h };
  },
  /** Which length and sleeves the photographed parts probably have. The corners are in pixels. */
  likely({ offer, body, sleeve, ...o }: Sewing & { offer: { long: Long[]; sleeve?: Sleeve[] | undefined }; body: P2[]; sleeve: P2[] | null }) { return likeliest(o.shape, offer, body, sleeve, (shape) => blankOf({ ...o, shape }, 160)); },
  /** Where the corners of a part probably are, 0..1 across and down. */
  seats({ mask, kind }: { mask: { data: Float32Array; w: number; h: number }; kind: Kind | 'sleeve' }) { return kind === 'sleeve' ? { body: seatSleeve(mask), sleeve: null } : seat(mask, kind); },
  /** The same on somebody who wears the item. */
  seatsWorn({ photo, classes, points, kind }: { photo: Pic; classes: Classes; points: P2[]; kind: Kind }) {
    const m = isWorn(classes, points) ? wornCut(photo, classes, points, kind) : null;
    return m && seatWorn(readPose(points.map(([x, y]): P2 => [x * m.w, y * m.h])), m, kind);
  },
  /** Finds the item of this kind for a ready-made shape: its outline, a clean square of its cloth and, where they show, where its parts are. `wide` is how wide it is, in cm. */
  find({ photo, firsts, kind, wide, open, wearer }: { photo: Pic; firsts: Mask[]; kind: Kind; wide: number; open: boolean; wearer?: { points: P2[]; classes: Classes } | undefined }) {
    const cut = wearer && isWorn(wearer.classes, wearer.points) ? wornCut(photo, wearer.classes, wearer.points, kind) : null;
    let f: Found | null = findItem(photo, cut ? [cut] : firsts, kind), q: { body: P2[]; sleeve: P2[] | null } | null = null;
    if (cut && f) {
      // On somebody, the outline comes from where their body is; hanging arms make it unlike any laid-out shape.
      const d = new Float32Array(f.w * f.h); let n = 0; for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (cut.data[Math.min(cut.h - 1, Math.floor(((y + 0.5) * cut.h) / f.h)) * cut.w + Math.min(cut.w - 1, Math.floor(((x + 0.5) * cut.w) / f.w))]! > 0.5) { d[y * f.w + x] = 1; n++; }
      f = { ...f, data: d, sure: n > f.w * f.h * 0.03 ? 0.75 : 0 }; q = seatWorn(readPose(wearer!.points.map(([x, y]): P2 => [x * cut.w, y * cut.h])), cut, kind);
    } else if (f) q = seat(f, kind);
    if (!f) return null;
    const cloth = bestSwath(photo, f, kind, wide, open);
    const n = cloth ? Math.min(768, Math.round(cloth.size)) : 0, fabric = cloth && crop(photo, cloth.x, cloth.y, cloth.size, cloth.size, n, n), plain = !fabric || tileOf(fabric).plain;
    // Cloth with a pattern goes all over at first: what is in one place on it is mostly the pattern.
    return { mask: f, sure: f.sure, cloth, fabric, plain, print: plain && placed(photo, f), parts: q };
  },
  /** A photo in which the item's own colours run on past its edge, so that nothing around it gets onto the shape. */
  spill({ photo, mask }: { photo: Pic; mask: Mask }) { const w = photo.width, h = photo.height, m = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = mask.data[Math.min(mask.h - 1, Math.floor(((y + 0.5) * mask.h) / h)) * mask.w + Math.min(mask.w - 1, Math.floor(((x + 0.5) * mask.w) / w))]!; return bleed(photo, m); },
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
