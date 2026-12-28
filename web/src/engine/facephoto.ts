// Gets a face photo ready to wrap round the head: evens out the light, finds the skin,
// hair and eye colours, and fades the edges so the photo melts into plain skin.
import { blur, crop, fill, lin, median, type Pic, pic, type RGB, toByte } from './pixels';
import { type Landmark, OVAL } from './face';
import { clamp, lerp, smooth } from './math';

export interface FacePhoto {
  /** Square picture; alpha says how much of the photo to show. */
  pic: Pic;
  /** Turns photo positions (0..1) into positions in `pic`: u = x * sx + ox. */
  map: [number, number, number, number];
  skin: RGB; hair: RGB; iris: RGB; lips: RGB;
}
// More of the cheeks, jaw and forehead, to tell which way the light falls.
const LIGHT_POINTS = [50, 280, 101, 330, 151, 9, 108, 337, 117, 346, 205, 425, 123, 352, 69, 299, 187, 411, 207, 427, 147, 376, 213, 433, 104, 333, 199, 36, 266];
const SKIN_POINTS = [50, 280, 101, 330, 151, 9, 108, 337, 117, 346, 205, 425, 123, 352, 69, 299];

/** Takes out light that falls from one side: a smooth curve of brightness is fitted to spots of skin and divided away. */
function flatten(p: Pic, spots: { x: number; y: number; v: RGB }[], skin: RGB) {
  const S = p.width, basis = (x: number, y: number) => [1, x, y, x * x], n = 4;
  const fits = [0, 1, 2].map((m) => {
    const want = spots.map((s) => Math.log((s.v[m]! + 0.004) / (skin[m]! + 0.004))); let w = spots.map(() => 1), f = [0, 0, 0, 0];
    for (let round = 0; round < 6; round++) { // spots under hair or in a hard shadow count for less each round
      const A = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === j ? 0.03 * (i === 3 ? 4 : 1) : 0)));
      spots.forEach((s, q) => { const b = basis(s.x, s.y); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i]![j]! += w[q]! * b[i]! * b[j]!; A[i]![n]! += w[q]! * b[i]! * want[q]!; } });
      for (let i = 0; i < n; i++) { const d = A[i]![i]!; for (let j = i; j <= n; j++) A[i]![j]! /= d; for (let k = 0; k < n; k++) if (k !== i) { const e = A[k]![i]!; for (let j = i; j <= n; j++) A[k]![j]! -= e * A[i]![j]!; } }
      f = A.map((q) => q[n]!); w = spots.map((s, q) => 1 / (1 + ((basis(s.x, s.y).reduce((t, b, i) => t + b * f[i]!, 0) - want[q]!) / 0.35) ** 2));
    }
    return f;
  });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const b = basis(x / S - 0.5, y / S - 0.5), o = (y * S + x) * 4;
    for (let m = 0; m < 3; m++) p.data[o + m] = toByte(clamp(lin(p.data[o + m]!) * Math.exp(-0.9 * clamp(fits[m]!.reduce((t, q, i) => t + q * b[i]!, 0), -1.6, 1.2)), 0, 1));
  }
}

export function prepareFace(src: Pic, lm: Landmark[], size = 1024): FacePhoto {
  const W = src.width, H = src.height;
  const P = lm.map((q) => [q.x * W, q.y * H] as [number, number]);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const i of OVAL) { const q = P[i]!; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, side = Math.max(x1 - x0, y1 - y0) * 1.3, bx = cx - side / 2, by = cy - side / 2;
  const S = Math.min(size, Math.max(256, Math.round(side)));
  const c = crop(src, bx, by, side, side, S, S);
  const k = S / side, L = P.map((q) => [(q[0] - bx) * k, (q[1] - by) * k] as [number, number]);
  const px = (p: Pic, x: number, y: number, r: number): RGB => {
    const a: number[][] = [[], [], []];
    for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
      const q = (clamp(Math.round(y + v), 0, p.height - 1) * p.width + clamp(Math.round(x + u), 0, p.width - 1)) * 4;
      for (let n = 0; n < 3; n++) a[n]!.push(lin(p.data[q + n]!));
    }
    return a.map(median) as RGB;
  };
  const r = Math.max(2, Math.round(S * 0.012));
  const spots = SKIN_POINTS.map((i) => px(c, L[i]![0], L[i]![1], r));
  const skin = [0, 1, 2].map((n) => median(spots.map((s) => s[n]!))) as RGB;
  const lum = (q: RGB) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2];
  const sl = lum(skin);
  flatten(c, LIGHT_POINTS.map((i) => { const [x, y] = L[i]!; return { x: x / S - 0.5, y: y / S - 0.5, v: px(c, x, y, r) }; }), skin);
  const n = S * S, R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), w = new Float32Array(n);
  const oval = fill(OVAL.map((i) => L[i]!), S, S);
  const browY = Math.min(L[105]![1], L[334]![1]);
  const inside = blur(Float32Array.from(oval), S, S, Math.round(S * 0.03));
  const hairy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p: RGB = [lin(c.data[i * 4]!), lin(c.data[i * 4 + 1]!), lin(c.data[i * 4 + 2]!)], l = lum(p) + 1e-4;
    // Skin-like: near the skin's hue, and not much darker or brighter.
    const hue = Math.abs(p[0] / l - skin[0] / sl) + Math.abs(p[2] / l - skin[2] / sl);
    const like = oval[i]! * smooth(0.55, 0.2, hue) * smooth(0.25, 0.5, l / sl) * smooth(3.2, 2, l / sl);
    R[i] = p[0] * like; G[i] = p[1] * like; B[i] = p[2] * like; w[i] = like;
    const y = Math.floor(i / S);
    hairy[i] = y < browY - S * 0.02 && l / sl < 0.42 ? 1 : 0;
  }
  const rad = Math.round(S * 0.06);
  const bR = blur(R, S, S, rad), bG = blur(G, S, S, rad), bB = blur(B, S, S, rad), bw = blur(w, S, S, rad);
  const hb = blur(hairy, S, S, Math.max(1, Math.round(S * 0.008)));
  const out = pic(S, S);
  for (let i = 0; i < n; i++) {
    const e = smooth(0.42, 0.97, inside[i]!), t = bw[i]! + 0.02;
    const light: RGB = [(bR[i]! + 0.02 * skin[0]) / t, (bG[i]! + 0.02 * skin[1]) / t, (bB[i]! + 0.02 * skin[2]) / t];
    const even = lerp(1, 0.72, smooth(0.6, 1, inside[i]!)), rim = 1 - smooth(0.75, 1, inside[i]!);
    const v = [0, 1, 2].map((m) => lin(c.data[i * 4 + m]!) * clamp(skin[m]! / light[m]!, 0.35, 3) ** even) as RGB, lift = Math.max((sl * 0.72) / (lum(v) + 1e-4), 1);
    for (let m = 0; m < 3; m++) out.data[i * 4 + m] = toByte(clamp(lerp(v[m]!, lift > 1 ? lerp(v[m]! * lift, skin[m]! * 0.72, 0.6) : v[m]!, rim), 0, 1));
    out.data[i * 4 + 3] = 255 * e * (1 - smooth(0.08, 0.5, hb[i]!));
  }
  // Iris: midway between pupil and rim, below the lid. Hair: just above the forehead.
  const irisOf = (m: number, a: number) => px(c, lerp(L[m]![0], L[a]![0], 0.62), lerp(L[m]![1], L[a]![1], 0.62) + 0, 1);
  const ir = lm.length >= 478 ? [irisOf(468, 469), irisOf(468, 471), irisOf(473, 474), irisOf(473, 476)] : [[0.1, 0.05, 0.03] as RGB];
  const iris = [0, 1, 2].map((q) => median(ir.map((s) => s[q]!))) as RGB;
  const fh = Math.hypot(P[10]![0] - P[152]![0], P[10]![1] - P[152]![1]), up = [(P[10]![0] - P[152]![0]) / fh, (P[10]![1] - P[152]![1]) / fh] as const;
  const hs: RGB[] = [];
  for (const i of [10, 109, 338, 67, 297]) for (const d of [0.08, 0.13, 0.18]) {
    const x = P[i]![0] + up[0] * fh * d, y = P[i]![1] + up[1] * fh * d;
    if (y > 2 && x > 2 && x < W - 2) hs.push(px(src, x, y, 3));
  }
  const dark = hs.filter((q) => lum(q) < sl * 0.6);
  // Hair out of the picture or tied back: the eyebrows are the next best clue.
  const brows = [70, 63, 105, 66, 300, 293, 334, 296].map((i) => px(c, L[i]![0], L[i]![1] + S * 0.008, 2)).sort((p, q) => lum(p) - lum(q)).slice(0, 4);
  const pool = dark.length > 2 ? dark : brows;
  const hair = [0, 1, 2].map((q) => median(pool.map((s) => s[q]!))) as RGB;
  const lips = px(c, L[17]![0], (L[14]![1] + L[17]![1]) / 2, r >> 1);
  return { pic: out, map: [W / side, H / side, -bx / side, -by / side], skin, hair, iris, lips };
}
