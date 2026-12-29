// Points that somebody named roughly, put on the garment's own outline: corners go to corners, armpits to the hollows.
import { guessMarks, type Kind, type Marks, MARKS, type P2, resample, trace } from './pattern';
import { fill } from './pixels';

const HOLLOW = new Set(['pitL', 'pitR', 'crotch']);
/** These lie on the garment, not on its edge, so they stay where they were named. */
const LOOSE = new Set(['neckF', 'crotch']);
const d = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The marks for this outline from rough `hints`, or null when they don't make sense for it. */
export function snapMarks(kind: Kind, outline: P2[], hints: Marks): Marks | null {
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (!(size > 8)) return null;
  const p = resample(outline, size / 160), n = p.length, reach = size * 0.09, arm = Math.max(3, Math.round((size * 0.035) / Math.max(d(p[0]!, p[1]!), 1e-6)));
  let turn = 0; for (let i = 0; i < n; i++) { const a = p[i]!, b = p[(i + 1) % n]!; turn += a[0] * b[1] - b[0] * a[1]; }
  /** How sharply the edge turns at a point: above 0 it sticks out, below 0 it is a hollow. */
  const bend = p.map((q, i) => { const a = p[(i - arm + n) % n]!, b = p[(i + arm) % n]!, u: P2 = [q[0] - a[0], q[1] - a[1]], v: P2 = [b[0] - q[0], b[1] - q[1]]; return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * Math.sign(turn); });
  const out: Marks = {};
  for (const k of MARKS[kind]) {
    const h = hints[k]; if (!h) return null;
    const want = HOLLOW.has(k) ? -1 : 1;
    let best = -1, score = -1e9, near = 1e9, close = 0;
    for (let i = 0; i < n; i++) {
      const r = d(p[i]!, h); if (r < near) { near = r; close = i; }
      if (r > reach) continue;
      const s = Math.min(Math.max(bend[i]! * want, 0), 1.6) - 1.3 * (r / reach);
      if (s > score) { score = s; best = i; }
    }
    if (LOOSE.has(k)) { out[k] = k === 'crotch' && best >= 0 && bend[best]! < -0.6 ? p[best]! : [h[0], h[1]]; continue; }
    if (near > size * 0.18) return null;
    out[k] = p[best >= 0 ? best : close]!;
  }
  // Cuffs and hem can touch: each has to be on its own stretch of the edge, on its own side of the armpit.
  if (out.pitL && out.hemL) {
    const at = (k: string) => p.findIndex((q) => q === out[k]), go = turn > 0 ? 1 : -1, span = (a: string, b: string, k: string) => {
      const i = at(a), j = at(b), all = ((j - i) * go + n) % n, on = ((at(k) - i) * go + n) % n, edge = Math.max(2, Math.round(n * 0.012));
      if (on >= edge && on <= all - edge) return;
      let to = -1, r = 1e9; for (let u = edge; u <= all - edge; u++) { const q = p[(i + go * u + n) % n]!, e = d(q, hints[k]!); if (e < r) { r = e; to = (i + go * u + n) % n; } }
      if (to >= 0 && r < size * 0.18) out[k] = p[to]!;
    };
    if (out.cuffTopL) { span('cuffTopR', 'pitR', 'cuffBotR'); span('pitL', 'cuffTopL', 'cuffBotL'); }
    span('pitR', 'hemL', 'hemR'); span('hemR', 'pitL', 'hemL');
  }
  const x = (k: string) => out[k]![0], y = (k: string) => out[k]![1];
  // Left stays left of right, by a fair bit, and the bottom stays below the top.
  const pairs: [string, string, number][] = kind === 'trousers' ? [['waistL', 'waistR', 0.15], ['hemOutL', 'hemInL', 0.02], ['hemInR', 'hemOutR', 0.02]] : kind === 'skirt' ? [['waistL', 'waistR', 0.1], ['hemL', 'hemR', 0.15]] : [['neckL', 'neckR', 0.04], ['pitL', 'pitR', 0.12], ['hemL', 'hemR', 0.12]];
  if (out.shoulderL && out.shoulderR) pairs.push(['shoulderL', 'neckL', 0.015], ['neckR', 'shoulderR', 0.015]);
  if (pairs.some(([a, b, gap]) => x(b) - x(a) < size * gap)) return null;
  const falls: [string, string][] = kind === 'trousers' ? [['waistL', 'crotch'], ['crotch', 'hemInL'], ['crotch', 'hemInR']] : kind === 'skirt' ? [['waistL', 'hemL'], ['waistR', 'hemR']] : [['neckL', 'pitL'], ['neckR', 'pitR'], ['pitL', 'hemL'], ['pitR', 'hemR']];
  if (falls.some(([a, b]) => y(b) <= y(a))) return null;
  if (out.neckF) { const lo = x('neckL'), hi = x('neckR'), w = hi - lo; out.neckF = [Math.min(Math.max(x('neckF'), lo + w * 0.25), hi - w * 0.25), Math.max(y('neckF'), Math.min(y('neckL'), y('neckR')) + 1)]; }
  return out;
}
const inside = (p: P2, o: P2[]) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const a = o[i]!, b = o[j]!; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/** Where a sleeve lies against the body, the outline runs past the armpit. This cuts the shape open along the sleeve, from a named armpit down to the gap between cuff and hem. Gives how many sleeves were cut free. */
export function freeSleeves(mask: Float32Array, w: number, h: number, outline: P2[], hints: Marks): number {
  const size = Math.max(w, h), n = outline.length; let cut = 0;
  const near = (q: P2) => { let b = 0, r = 1e9; outline.forEach((p, i) => { const e = d(p, q); if (e < r) { r = e; b = i; } }); return { i: b, r }; };
  for (const s of ['L', 'R']) {
    const pit = hints[`pit${s}`], cuff = hints[`cuffBot${s}`], hem = hints[`hem${s}`];
    if (!pit || !cuff || !hem || !inside(pit, outline) || near(pit).r < size * 0.055) continue;
    const a = near(cuff).i, b = near(hem).i, one = (b - a + n) % n, way = one <= n - one ? 1 : -1, len = Math.min(one, n - one);
    // The gap is where the short way round from the cuff to the hem comes closest to the armpit.
    let to: P2 | undefined, score = 1e9;
    for (let k = 0; k <= len; k++) { const p = outline[(a + way * k + n * 2) % n]!, m: P2 = [(cuff[0] + hem[0]) / 2, (cuff[1] + hem[1]) / 2], c = d(p, pit) + 0.35 * d(p, m); if (c < score) { score = c; to = p; } }
    if (!to || to[1] < pit[1] + size * 0.02) continue;
    const L = d(to, pit), wide = Math.max(1.6, size / 320);
    for (let t = 0; t <= L + wide * 2; t += 0.5) {
      const cx = pit[0] + ((to[0] - pit[0]) * t) / L, cy = pit[1] + ((to[1] - pit[1]) * t) / L;
      for (let y = Math.floor(cy - wide); y <= cy + wide; y++) for (let x = Math.floor(cx - wide); x <= cx + wide; x++) if (x >= 0 && y >= 0 && x < w && y < h && (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= wide * wide) mask[y * w + x] = 0;
    }
    cut++;
  }
  return cut;
}
/** Hints where they fit the outline, with sleeves that lie on the body cut free, and the app's own guess where they don't. */
export function markWith(kind: Kind, outline: P2[], hints: Marks | undefined, w: number, h: number, sewable: (o: P2[], m: Marks) => boolean): { outline: P2[]; marks: Marks; used: boolean } {
  if (hints) {
    const shape = fill(outline, w, h), free = freeSleeves(shape, w, h, outline, hints) ? trace(shape, w, h) : [];
    for (const o of free.length > 20 ? [free, outline] : [outline]) { const m = snapMarks(kind, o, hints); if (m && sewable(o, m)) return { outline: o, marks: m, used: true }; }
  }
  return { outline, marks: guessMarks(kind, outline), used: false };
}
