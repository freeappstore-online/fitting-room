// The ready-made shapes to pick from: how shops name the fits of each kind of garment, and what that means here.
import { type Blank, type Loose, makeBlank, type Shape } from '../engine/blank';
import { fitShape } from './make';
import { type Ease, flatWidth, type TypeId, typeOf } from './types';

export interface Fit { id: string; label: string; ease: Ease; shape: Partial<Shape> }
const f = (label: string, ease: Ease, shape: Partial<Shape> = {}): Fit => ({ id: label.toLowerCase().replace(/ /g, '-'), label, ease, shape });
const SLIM = f('Slim', 'snug'), REGULAR = f('Regular', 'regular'), RELAXED = f('Relaxed', 'loose'), OVER = f('Oversized', 'oversized'), CROPPED = f('Cropped', 'regular', { long: 'short' });
const DRESS = [f('Fitted', 'snug', { leg: 'slim' }), f('A-line', 'regular', { leg: 'straight' }), f('Full skirt', 'regular', { leg: 'wide' }), f('Relaxed', 'loose', { leg: 'straight' }), f('Mini', 'regular', { long: 'short' }), f('Maxi', 'regular', { long: 'full' })];
const FITS: Partial<Record<TypeId, Fit[]>> = {
  tee: [SLIM, REGULAR, RELAXED, f('Oversized', 'oversized', { sleeve: 'elbow' }), f('Cropped', 'loose', { long: 'short' }), f('Long', 'regular', { long: 'long' })],
  longsleeve: [SLIM, REGULAR, RELAXED, OVER, CROPPED], shirt: [SLIM, REGULAR, RELAXED, OVER, f('Short sleeves', 'regular', { sleeve: 'short' }), CROPPED], jumper: [SLIM, REGULAR, RELAXED, OVER, CROPPED],
  vest: [SLIM, REGULAR, RELAXED, CROPPED, f('Long', 'regular', { long: 'long' })],
  blazer: [SLIM, REGULAR, RELAXED, OVER, CROPPED, f('Long', 'regular', { long: 'long' })], jacket: [SLIM, REGULAR, RELAXED, OVER, CROPPED, f('Long', 'regular', { long: 'long' })], coat: [SLIM, REGULAR, RELAXED, OVER, f('Short', 'regular', { long: 'long' })],
  dress: DRESS, strapdress: DRESS,
  trousers: [f('Skinny', 'snug', { leg: 'slim' }), f('Slim', 'regular', { leg: 'slim' }), f('Straight', 'regular', { leg: 'straight' }), f('Relaxed', 'loose', { leg: 'straight' }), f('Wide', 'regular', { leg: 'wide' }), f('Cropped', 'regular', { leg: 'straight', long: 'long' })],
  shorts: [f('Slim', 'regular', { leg: 'slim' }), REGULAR, f('Wide', 'loose', { leg: 'wide' }), f('Long', 'regular', { long: 'regular' })],
  skirt: [f('Pencil', 'snug', { leg: 'slim' }), f('A-line', 'regular', { leg: 'straight' }), f('Full', 'regular', { leg: 'wide' }), f('Mini', 'regular', { long: 'short' }), f('Maxi', 'regular', { long: 'full' })],
};
export const fitsOf = (type: TypeId): Fit[] => FITS[type] ?? [];
export const usualFit = (type: TypeId): Fit | undefined => fitsOf(type).find((x) => x.id === 'regular' || x.id === 'straight' || x.id === 'a-line') ?? fitsOf(type)[0];
export const LOOSE: Record<Ease, Loose> = { snug: 0, regular: 1, loose: 2, oversized: 3 };
/** The shape itself, for somebody of an average size, to draw it from. */
export function drawing(type: TypeId, x: Fit): Blank | null {
  const t = typeOf(type); if (t.kind === 'shoe') return null;
  return makeBlank(t.kind, fitShape(type, x.shape), flatWidth(t, x.ease, { chest: 96, waist: 80, hips: 98 }), LOOSE[x.ease], { height: 174, hips: 98, inseam: 79, shoulders: 40 }, t.group === 'outer', 400);
}
