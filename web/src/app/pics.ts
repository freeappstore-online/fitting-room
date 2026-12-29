// Photos in and out: files to pixels and back. Nothing here leaves the device.
import type { Pic } from '../engine/pixels';

export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx = (c: HTMLCanvasElement) => { const g = c.getContext('2d', { willReadFrequently: true }); if (!g) throw new Error('This browser could not open the picture.'); return g; };

/** Opens a photo the right way up, at most `max` pixels on its long side. */
export async function openPhoto(file: Blob, max: number, flip = false): Promise<HTMLCanvasElement> {
  let img: ImageBitmap | HTMLImageElement;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    const url = URL.createObjectURL(file);
    try { const i = new Image(); i.src = url; await i.decode(); img = i; } catch { throw new Error('That file is not a photo this browser can open. Try a JPEG or PNG.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  const W = 'naturalWidth' in img ? img.naturalWidth : img.width, H = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (Math.min(W, H) < 160) throw new Error('That picture is too small. Use one at least 160 pixels wide.');
  const k = Math.min(1, max / Math.max(W, H)), c = canvasOf(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))), g = ctx(c);
  // A picture with a see-through background gets a white one.
  g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  if (flip) { g.translate(c.width, 0); g.scale(-1, 1); }
  g.drawImage(img, 0, 0, c.width, c.height);
  if ('close' in img) img.close();
  return c;
}
export function pixels(c: HTMLCanvasElement): Pic { const d = ctx(c).getImageData(0, 0, c.width, c.height); return { data: d.data, width: c.width, height: c.height }; }
export function canvasFrom(p: Pic): HTMLCanvasElement { const c = canvasOf(p.width, p.height), g = ctx(c), d = g.createImageData(p.width, p.height); d.data.set(p.data); g.putImageData(d, 0, 0); return c; }
export const jpeg = (c: HTMLCanvasElement, q = 0.9): Promise<Uint8Array> => new Promise((ok, no) => c.toBlob((b) => { if (b) b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no); else no(new Error('The picture could not be saved.')); }, 'image/jpeg', q));
export const blobOf = (u: Uint8Array) => new Blob([u.slice().buffer as ArrayBuffer], { type: 'image/jpeg' });
export const picOf = async (u: Uint8Array): Promise<Pic> => pixels(await openPhoto(blobOf(u), 4096));
/** The same picture a quarter turn to the right. */
export function turned(c: HTMLCanvasElement): HTMLCanvasElement { const o = canvasOf(c.height, c.width), g = ctx(o); g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return o; }
/** The same picture `k` times as wide: clothes standing in their own shape are rounder than clothes lying flat. */
export function widen(c: HTMLCanvasElement, k: number): HTMLCanvasElement { const o = canvasOf(Math.round(c.width * k), c.height), g = ctx(o); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; }
