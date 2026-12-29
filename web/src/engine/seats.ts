// A first guess at the four corners of a photographed part, for the person to put right.
import { clamp } from './math';
import { ratio, sound } from './parts';
import { guessMarks, type Kind, type P2, tidy, trace } from './pattern';
import type { Body } from './worn';

type Mask = { data: Float32Array; w: number; h: number };
/** Where the corners of a cut-out garment probably are, 0..1 across and down. `sleeve` is the one on the right of the picture. */
export function seat(m: Mask, kind: Kind): { body: P2[]; sleeve: P2[] | null } | null {
  const line = trace(tidy(m.data, m.w, m.h), m.w, m.h); if (line.length < 20) return null;
  const k = guessMarks(kind, line), share = (q: P2[]) => q.map(([x, y]): P2 => [clamp(x / m.w, 0, 1), clamp(y / m.h, 0, 1)]);
  const roof = (x: number) => { let y = Infinity; line.forEach((a, i) => { const b = line[(i + 1) % line.length]!; if ((a[0] <= x) !== (b[0] <= x)) y = Math.min(y, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])); }); return y; };
  let body: P2[], arm: P2[] | null = null;
  if (kind === 'trousers') body = [[...k.waistL!], [...k.waistR!], k.hemOutR!, k.hemOutL!];
  else if (kind === 'skirt') body = [[...k.waistL!], [...k.waistR!], k.hemR!, k.hemL!];
  else if (k.shoulderL) body = [[...k.shoulderL], [...k.shoulderR!], k.hemR!, k.hemL!];
  else {
    const inch = (k.pitR![0] - k.pitL![0]) * 0.07, l = k.pitL![0] + inch, r = k.pitR![0] - inch; body = [[l, roof(l)], [r, roof(r)], k.hemR!, k.hemL!];
    arm = [body[1]!, k.pitR!, k.cuffBotR!, k.cuffTopR!];
  }
  if ([...body, ...(arm ?? [])].some((q) => !q || !Number.isFinite(q[0] + q[1])) || !sound(body)) return null;
  const long = ratio(body), [l, r] = body as [P2, P2], tilt = Math.abs(l[1] - r[1]) / (Math.abs(r[0] - l[0]) || 1); if (long < 0.45 || long > 5 || tilt > 0.4) return null;
  // One side much lower than the other: that outline was wrong there, so the better side counts for both.
  if (tilt > 0.15) l[1] = r[1] = Math.min(l[1], r[1]);
  return { body: share(body), sleeve: arm && sound(arm) ? share(arm) : null };
}
/** The same for one sleeve on its own: a long shape, wider where it was sewn in. */
export function seatSleeve(m: Mask): P2[] | null {
  let n = 0, x = 0, y = 0; for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.data[j * m.w + i]! > 0.5) { n++; x += i; y += j; }
  if (n < m.w * m.h * 0.03) return null;
  x /= n; y /= n; let xx = 0, xy = 0, yy = 0; for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.data[j * m.w + i]! > 0.5) { xx += (i - x) ** 2; xy += (i - x) * (j - y); yy += (j - y) ** 2; }
  const turn = Math.atan2(2 * xy, xx - yy) / 2, c = Math.cos(turn), s = Math.sin(turn), along: number[] = [], all: [number, number][] = [];
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.data[j * m.w + i]! > 0.5) { const t = (i - x) * c + (j - y) * s; along.push(t); all.push([t, (j - y) * c - (i - x) * s]); }
  along.sort((a, b) => a - b); const lo = along[Math.floor(n * 0.005)]!, hi = along[Math.floor(n * 0.995)]!, gap = (hi - lo) * 0.12;
  const end = (a: number, b: number) => { const v = all.filter((q) => q[0] >= a && q[0] <= b).map((q) => q[1]).sort((p, q) => p - q); return [v[Math.floor(v.length * 0.03)] ?? 0, v[Math.floor(v.length * 0.97)] ?? 0] as const; };
  const A = end(lo, lo + gap), B = end(hi - gap, hi), big = A[1] - A[0] >= B[1] - B[0], at = (t: number, w: number): P2 => [clamp((x + t * c - w * s) / m.w, 0, 1), clamp((y + t * s + w * c) / m.h, 0, 1)];
  const [from, to, p, q] = big ? [lo, hi, A, B] : [hi, lo, B, A], out = [at(from, p[0]), at(from, p[1]), at(to, q[1]), at(to, q[0])];
  return sound(out.map(([u, v]): P2 => [u * m.w, v * m.h])) ? out : null;
}
/** The corners of what somebody wears, from where their joints are (0..1) and the cut-out of the item. */
export function seatWorn(b: Body, m: Mask, kind: Kind): { body: P2[]; sleeve: P2[] | null } | null {
  if (kind === 'trousers' || kind === 'skirt') return seat(m, kind);
  const on = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); return i >= 0 && j >= 0 && i < m.w && j < m.h && m.data[j * m.w + i]! > 0.5; };
  // Left and right as the picture shows them.
  const [s, h] = [b.sh, b.hip].map((q) => [...q].sort((p, r) => p[0] - r[0]) as [P2, P2]) as [[P2, P2], [P2, P2]], wide = s[1][0] - s[0][0]; if (wide < m.w * 0.08) return null;
  const far = b.sh.findIndex((q) => q === s[1]), el = b.el[far]!, wr = b.wr[far]!;
  let end = -1; const ends: number[] = []; for (const t of [0.2, 0.35, 0.65, 0.8]) { let y = -1; for (let j = Math.floor(s[0][1] + wide * 0.3); j < m.h; j++) if (on(h[0][0] + (h[1][0] - h[0][0]) * t, j)) y = j; if (y > 0) ends.push(y); }
  if (ends.length) end = ends.sort((p, q) => p - q)[ends.length >> 1]!;
  if (end < s[0][1] + wide * 0.6) return null;
  const out = wide * 0.09, up = wide * 0.1, body: P2[] = [[s[0][0] - out, s[0][1] - up], [s[1][0] + out, s[1][1] - up], [s[1][0] + out, end], [s[0][0] - out, end]];
  let last = wr; for (let t = 1; t > 0.1; t -= 0.05) { const q: P2 = [el[0] + (wr[0] - el[0]) * t, el[1] + (wr[1] - el[1]) * t]; if (on(q[0], q[1])) { last = q; break; } if (t < 0.12) last = el; }
  const dx = last[0] - el[0], dy = last[1] - el[1], d = Math.hypot(dx, dy) || 1, half = wide * 0.12, nx = (dy / d) * half, ny = (-dx / d) * half, side = nx >= 0 ? 1 : -1;
  const arm: P2[] = [body[1]!, [s[1][0] - out * 0.3, s[1][1] + wide * 0.36], [last[0] - nx * side, last[1] - ny * side], [last[0] + nx * side, last[1] + ny * side]];
  const share = (q: P2[]) => q.map(([x, y]): P2 => [clamp(x / m.w, 0, 1), clamp(y / m.h, 0, 1)]);
  return sound(body) ? { body: share(body), sleeve: sound(arm) ? share(arm) : null } : null;
}
