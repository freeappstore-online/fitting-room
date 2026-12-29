// Lets an AI look at a photo of clothes, where the host has one and the person presses the button for it.
import type { P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { cutAt, overlay, tools } from './cutout';
import { host } from './host';
import { canvasFrom, canvasOf, jpeg, turned } from './pics';
import { cutOut, type Placed, readCut, readWhole, type Seen, WHOLE } from './recognise';
import type { TypeId } from './types';

/** Hair, face or skin on more than this share of a photo counts as somebody being in it. */
const SOMEONE = 0.004;
/** Whether somebody shows in the photo. Found on the device, before anything is sent. */
export const someoneIn = async (photo: HTMLCanvasElement) => (await (await tools()).clothesIn(photo)).people > SOMEONE;

const SIDE = 1080;
async function send(c: HTMLCanvasElement, question: string, stop: AbortSignal, onWords?: () => void): Promise<unknown> {
  if (!host.reader) throw new Error('There is no AI here to ask.');
  const k = Math.min(1, SIDE / Math.max(c.width, c.height)), o = canvasOf(Math.round(c.width * k), Math.round(c.height * k)), g = o.getContext('2d');
  if (!g) throw new Error('This browser could not open the picture.');
  g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height);
  return host.reader(new Blob([(await jpeg(o, 0.88)).slice().buffer as ArrayBuffer], { type: 'image/jpeg' }), question, stop, onWords);
}
const ODD = 'Claude’s answer didn’t make sense for this photo. Try once more, or go on by yourself.';
/** What is in a whole photo, and that photo turned upright. */
export async function lookAt(photo: HTMLCanvasElement, stop: AbortSignal, onWords?: () => void): Promise<{ seen: Seen; photo: HTMLCanvasElement }> {
  const seen = readWhole(await send(photo, WHOLE, stop, onWords));
  if (!seen) throw new Error(ODD);
  let p = photo; for (let i = 0; i < seen.turns; i++) p = turned(p);
  return { seen, photo: p };
}
/** The details and points of an item that is cut out already. Only the item itself is sent, on white. */
export async function lookAtCut(front: Pic, outline: P2[], type: TypeId, stop: AbortSignal, onWords?: () => void): Promise<Placed> {
  const c = canvasOf(front.width, front.height), g = c.getContext('2d'); if (!g) throw new Error('This browser could not open the picture.');
  g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height);
  g.beginPath(); outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
  g.drawImage(canvasFrom(front), 0, 0);
  const r = readCut(await send(c, cutOut(type), stop, onWords), type);
  if (!r) throw new Error(ODD);
  return r;
}
/** Adds a found part to the shape so far, unless most of it lies outside the item's own box. Gives whether it was added. */
export function join(all: Uint8Array, part: Float32Array, w: number, h: number, box: Seen['box'], share = 0.8): boolean {
  const pad = 0.04, x0 = (box[0] - pad) * w, y0 = (box[1] - pad) * h, x1 = (box[2] + pad) * w, y1 = (box[3] + pad) * h; let n = 0, inn = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (part[i]! > 127) { n++; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) inn++; }
  if (!n || inn / n < share) return false;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (x >= x0 && x <= x1 && y >= y0 && y <= y1) all[i] = Math.max(all[i]!, part[i]!);
  return true;
}
/** The item's outline, from the spots that were named on it. Null when none of them led to it. */
export async function cutSeen(photo: HTMLCanvasElement, s: Seen): Promise<Uint8Array | null> {
  const { width: w, height: h } = photo, all = new Uint8Array(w * h), mid: P2 = [(s.box[0] + s.box[2]) / 2, (s.box[1] + s.box[3]) / 2]; let some = false;
  for (const [x, y] of s.inside.length ? s.inside : [mid]) {
    // A spot that is on the shape already has nothing to add.
    if (all[Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(x * w))]! > 127) continue;
    if (join(all, overlay(await cutAt(photo, x, y), w, h, 255), w, h, s.box)) some = true;
  }
  return some ? all : null;
}
