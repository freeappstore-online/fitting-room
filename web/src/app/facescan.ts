// Finds a face in a photo, checks that it is good enough, and trims the photo to it.
import type { Landmark } from '../engine/face';
import { tools } from './cutout';
import { ask } from './engine';
import { canvasOf, jpeg, openPhoto } from './pics';
import type { FaceData } from './types';

export interface FaceShot { face: FaceData; bytes: Uint8Array; url: string; advice: string[] }
/** The trimmed picture around a face, in pixels of the photo, and the face's points measured in it. */
export function trim(lm: Landmark[], W: number, H: number): { x: number; y: number; w: number; h: number; lm: Landmark[] } {
  let a = 1, b = 1, c = 0, d = 0;
  for (const p of lm) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
  const fw = (c - a) * W, fh = (d - b) * H, x = Math.max(0, Math.floor(a * W - fw * 0.5)), y = Math.max(0, Math.floor(b * H - fh * 0.55)), w = Math.min(W, Math.ceil(c * W + fw * 0.5)) - x, h = Math.min(H, Math.ceil(d * H + fh * 0.35)) - y;
  return { x, y, w, h, lm: lm.map((p) => ({ x: (p.x * W - x) / w, y: (p.y * H - y) / h, z: (p.z * W) / w })) };
}
export function advise(c: { turn: readonly number[]; mouth: number; size: number }): string[] {
  const out: string[] = [];
  if (Math.abs(c.turn[0]!) > 14) out.push('Your head is turned to one side. Look straight at the camera.');
  if (Math.abs(c.turn[1]!) > 22) out.push('The camera is too high or too low. Hold it level with your eyes.');
  if (Math.abs(c.turn[2]!) > 12) out.push('Your head is tilted. Keep it upright.');
  if (c.mouth > 0.12) out.push('Close your mouth, or your teeth will be painted on your lips.');
  if (c.size < 170) out.push('Your face is small in this photo, so it will look blurry. Come closer.');
  return out;
}
export async function scanFace(file: File, flip: boolean): Promise<FaceShot> {
  const c = await openPhoto(file, 2048, flip), { findFaces } = await tools(), all = await findFaces(c);
  const size = (l: Landmark[]) => Math.hypot(l[454]!.x - l[234]!.x, l[454]!.y - l[234]!.y), lm = [...all].sort((p, q) => size(q) - size(p))[0];
  if (!lm) throw new Error('No face was found. Face the camera in good light, with your whole face in the picture.');
  const t = trim(lm, c.width, c.height), k = Math.min(1, 1200 / Math.max(t.w, t.h)), o = canvasOf(Math.round(t.w * k), Math.round(t.h * k)), g = o.getContext('2d')!;
  g.imageSmoothingQuality = 'high'; g.drawImage(c, t.x, t.y, t.w, t.h, 0, 0, o.width, o.height);
  const face = { lm: t.lm, w: o.width, h: o.height };
  return { face, bytes: await jpeg(o, 0.92), url: o.toDataURL('image/jpeg', 0.85), advice: advise(await ask('check', face)) };
}
