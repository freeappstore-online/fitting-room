// Finding clothes and people in a photo: with the recognition tool, or by colour where a browser can't run it.
import { ask } from './engine';
import { pixels } from './pics';

let blind = false;
const byColour = (img: HTMLCanvasElement, x: number, y: number) => ask('colour', { photo: pixels(img), x, y });
/** The thing under a point of the picture (0..1 across and down). */
export async function cutAt(img: HTMLCanvasElement, x: number, y: number) {
  if (!blind) try { const { cutAt: cut } = await import('../../vision/vision'); return await cut(img, x, y); } catch (e) { blind = true; console.warn('Cutting by colour instead.', e); }
  return byColour(img, x, y);
}
/** The person in a photo: the points of their body and their outline. */
export async function findPerson(img: HTMLCanvasElement) {
  const { findPerson: find } = await import('../../vision/vision'), p = await find(img);
  if (!p) return null;
  if (p.mask) return { points: p.points, mask: p.mask };
  const at = (k: 'x' | 'y') => (p.points[11]![k] + p.points[12]![k] + p.points[23]![k] + p.points[24]![k]) / 4;
  return { points: p.points, mask: await byColour(img, at('x'), at('y')) };
}
