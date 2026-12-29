// Sleeves that hang straight down in the photo lie half over the body and can't be sewn onto an arm that way.
// This lays them out to the side, as on a table, and remembers where in the photo each bit of their cloth is.
import { clamp } from './math';
import type { P2 } from './pattern';

const d = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]), mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Sleeves closer to straight down than this are laid out; the rest are fine as they are. */
const STEEP = Math.cos((34 * Math.PI) / 180);
/** How far below level a sleeve is laid. */
const DOWN = (46 * Math.PI) / 180;
/** Along a line, 0..1 by length. */
function walk(line: P2[]) {
  const s = [0]; for (let i = 1; i < line.length; i++) s.push(s[i - 1]! + d(line[i - 1]!, line[i]!));
  const all = s[s.length - 1]! || 1;
  return { all, at: (t: number): P2 => { const x = clamp(t, 0, 1) * all; let i = 1; while (i < line.length - 1 && s[i]! < x) i++; return mix(line[i - 1]!, line[i]!, clamp((x - s[i - 1]!) / (s[i]! - s[i - 1]! || 1), 0, 1)); } };
}
export interface Sleeve { /** The sleeve's points on the new outline, from the shoulder's end round to the armpit, both left out. */ line: P2[]; tip: number; top: P2; bot: P2; from: (q: P2) => P2 | null }
/**
 * Lays one sleeve out, or gives null when it needs no help. `outer` runs from the neck over the shoulder to the cuff,
 * `under` from the armpit to the cuff; `side` is -1 for the photo's left, `cm` the size of a pixel.
 */
export function layOut(outer: P2[], under: P2[], side: 1 | -1, cm: number, step: number): Sleeve | null {
  const neck = outer[0]!, end = outer[outer.length - 1]!, pit = under[0]!, low = under[under.length - 1]!, L = d(neck, end) || 1;
  if (d(pit, low) * cm < 18) return null;
  // The shoulder ends where the outer edge starts to fall more than it runs out, well above the armpit.
  let far = 0, tip = 0; for (const q of outer) far = Math.max(far, ((q[0] - neck[0]) * (end[1] - neck[1]) - (q[1] - neck[1]) * (end[0] - neck[0])) / L * side);
  const w = Math.max(2, Math.round(2.5 / cm / (d(outer[0]!, outer[1]!) || 1)));
  for (let i = w; i < outer.length - w; i++) { const p = outer[i - w]!, q = outer[i + w]!; if (outer[i]![1] > pit[1] - 7 / cm) break; tip = i; if (d(outer[i]!, neck) * cm > 6 && q[1] - p[1] > (q[0] - p[0]) * side * 1.15) break; }
  const T = outer[tip]!, a = mix(T, pit, 0.5), b = mix(end, low, 0.5), D = d(a, b) || 1;
  if (far * cm < 2 || !tip || (b[1] - a[1]) / D < STEEP || pit[1] <= T[1]) return null;
  const A = walk(outer.slice(tip)), B = walk(under), wide = Math.max(d(end, low), 7 / cm), dir: P2 = [side * Math.cos(DOWN), Math.sin(DOWN)];
  const top: P2 = [T[0] + dir[0] * A.all, T[1] + dir[1] * A.all], bot: P2 = [top[0] - side * dir[1] * wide, top[1] + side * dir[0] * wide];
  const line: P2[] = [], put = (p: P2, q: P2, last: boolean) => { const n = Math.max(2, Math.round(d(p, q) / step)); for (let i = 1; i < n + (last ? 1 : 0); i++) line.push(mix(p, q, i / n)); };
  put(T, top, true); put(top, bot, true); put(bot, pit, false);
  /** Where a point of the laid out sleeve is in the photo; null outside the sleeve. */
  const from = (q: P2): P2 | null => {
    // Between the armhole (0) and the cuff (1), then between the outer edge (0) and the underarm (1).
    const across = (t: number) => { const p = mix(T, top, t), r = mix(pit, bot, t); return ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) * side; };
    if (across(0) > 0 === across(1) > 0) return null;
    let lo = 0, hi = 1; const s0 = across(0) > 0; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (across(m) > 0 === s0) lo = m; else hi = m; }
    const t = (lo + hi) / 2, p = mix(T, top, t), r = mix(pit, bot, t), v = ((q[0] - p[0]) * (r[0] - p[0]) + (q[1] - p[1]) * (r[1] - p[1])) / (d(p, r) ** 2 || 1);
    return v < -0.02 || v > 1.02 ? null : mix(A.at(t), B.at(t), clamp(v, 0, 1));
  };
  return { line, tip, top, bot, from };
}
