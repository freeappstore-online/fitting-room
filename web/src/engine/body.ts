// The body: a CC0 parametric human (MakeHuman base mesh and targets), shaped to a
// person's measurements. Everything is in centimetres, y up, z towards the viewer.
import { add, apply, clamp, hull, identity, lerp, len, type M34, mix, multiply, norm, normals, perimeter, rotation, solve, sub, turn, type V3 } from './math';

interface Morph { name: string; scale: number; i?: Uint16Array; d: Int16Array }
export interface BodyData {
  nBody: number; nTights: number; bones: string[]; parents: number[];
  base: Float32Array; src: Uint16Array; uv: Uint16Array; tri: Uint16Array; ttri: Uint16Array;
  bi: Uint8Array; bw: Uint8Array; morphs: Map<string, Morph>;
}

/** Parses body.bin (made by tools/build_body.py). */
export function readBody(buf: ArrayBuffer): BodyData {
  const n = new DataView(buf).getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const at = 8 + n;
  const T: Record<string, any> = { float32: Float32Array, uint16: Uint16Array, int16: Int16Array, uint8: Uint8Array };
  const view = (v: [number, number, string]) => new T[v[2]](buf, at + v[0], v[1]);
  const morphs = new Map<string, Morph>();
  for (const m of h.morphs) morphs.set(m.name, { name: m.name, scale: m.scale, i: m.i && view(m.i), d: view(m.d) });
  const v = h.views;
  return {
    nBody: h.nBody, nTights: h.nTights, bones: h.bones, parents: h.parents, morphs,
    base: view(v.base), src: view(v.src), uv: view(v.uv), tri: view(v.tri), ttri: view(v.ttri), bi: view(v.bi), bw: view(v.bw),
  };
}

/** Shape controls. gender, muscle and weight run 0..1; the rest are signed amounts around 0. */
export type Shape = Record<string, number> & { gender: number; muscle: number; weight: number };
export const SIGNED = ['bust', 'underbust', 'waist', 'hips', 'thigh', 'knee', 'calf', 'ankle', 'neck', 'upperarm', 'wrist', 'shoulder',
  'upperarmL', 'lowerarmL', 'upperlegL', 'lowerlegL', 'torsoL', 'hipL', 'torsoD', 'torsoW', 'vshape', 'hipD', 'hipW', 'belly', 'butt', 'headW', 'headD', 'headH'] as const;

/** What a person can tell or show about their body. Lengths in cm, weight in kg. */
export interface Measures {
  height: number; weight?: number; chest?: number; waist?: number; hips?: number; inseam?: number; shoulders?: number; arm?: number;
  thigh?: number; neck?: number;
  /** Widths (seen from the front) and depths (from the side), read from photos. */
  chestW?: number; waistW?: number; hipsW?: number; chestD?: number; waistD?: number; hipsD?: number;
}

export function neutral(gender = 0.5): Shape {
  const s = { gender, muscle: 0.5, weight: 0.5, height: 0, cup: 0 } as unknown as Shape;
  for (const k of SIGNED) s[k] = 0;
  return s;
}

/** Applies the shape to the base mesh. The result holds body, fitted-layer and joint points. */
export function morph(D: BodyData, s: Shape, out = new Float32Array(D.base.length)): Float32Array {
  out.set(D.base);
  const put = (name: string, k: number) => {
    if (Math.abs(k) < 1e-5) return;
    const m = D.morphs.get(name);
    if (!m) return;
    const f = m.scale * k, d = m.d;
    if (m.i) for (let j = 0; j < m.i.length; j++) {
      const o = m.i[j]! * 3, q = j * 3;
      out[o] = out[o]! + d[q]! * f; out[o + 1] = out[o + 1]! + d[q + 1]! * f; out[o + 2] = out[o + 2]! + d[q + 2]! * f;
    } else for (let j = 0; j < d.length; j++) out[j] = out[j]! + d[j]! * f;
  };
  const tri = (x: number): [string, number][] => (x < 0.5 ? [['min', 1 - 2 * x], ['ave', 2 * x]] : [['ave', 2 - 2 * x], ['max', 2 * x - 1]]);
  const W = clamp(s.weight, 0, 1.25), Mu = clamp(s.muscle, 0, 1);
  for (const [g, gk] of [['f', 1 - s.gender], ['m', s.gender]] as const) {
    for (const [m, mk] of tri(Mu)) for (const [w, wk] of tri(W)) put(`m:${g}:${m}:${w}`, gk * mk * wk);
    const h = s.height ?? 0;
    put(`h:${g}:${h < 0 ? 'min' : 'max'}`, gk * Math.abs(h));
  }
  const cup = s.cup ?? 0;
  put(cup < 0 ? 'cup:min' : 'cup:max', Math.abs(cup) * (1 - s.gender));
  for (const k of SIGNED) { const x = s[k] ?? 0; put(k + (x < 0 ? '-' : '+'), Math.abs(x)); }
  return out;
}

const ARM = /clavicle|shoulder|arm|wrist|finger/, LEG = /leg|foot|toe/;

/** Mesh regions used to measure girths, found once from the skin weights. */
export class Tape {
  torso: number[] = []; legL: number[] = []; armL: number[] = []; neckT: number[] = []; joint: (name: string, end?: 0 | 1) => number;
  constructor(readonly D: BodyData) {
    const kind = new Uint8Array(D.nBody);
    for (let i = 0; i < D.nBody; i++) {
      let arm = 0, leg = 0, left = 0, head = 0;
      for (let k = 0; k < 4; k++) {
        const b = D.bones[D.bi[i * 4 + k]!]!, w = D.bw[i * 4 + k]!;
        if (/upperarm|lowerarm|wrist|finger/.test(b)) arm += w;
        if (LEG.test(b)) leg += w;
        if (/neck|head/.test(b)) head += w;
        if (b.endsWith('.L')) left += w;
      }
      kind[i] = arm > 150 ? (left > 127 ? 1 : 2) : leg > 160 ? (left > 127 ? 3 : 4) : head > 200 ? 5 : 0;
    }
    for (let t = 0; t < D.tri.length; t += 3) {
      const k = [0, 1, 2].map((c) => kind[D.src[D.tri[t + c]!]!]!);
      if (k.every((x) => x !== 1 && x !== 2)) this.torso.push(t);
      if (k.some((x) => x === 3)) this.legL.push(t);
      if (k.some((x) => x === 1)) this.armL.push(t);
      if (k.some((x) => x === 5)) this.neckT.push(t);
    }
    const J = D.nBody + D.nTights, n = D.bones.length;
    this.joint = (name, end = 0) => J + end * n + D.bones.indexOf(name);
  }
  at(P: Float32Array, i: number): V3 { return [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!]; }
  bone(P: Float32Array, name: string, end: 0 | 1 = 0) { return this.at(P, this.joint(name, end)); }
  /** Points where the plane through c with normal n cuts the given triangles, in plane coordinates (u, v). */
  cut(P: Float32Array, tris: number[], c: V3, n: V3, u: V3, v: V3): [number, number][] {
    const D = this.D, o: [number, number][] = [];
    const nc = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
    for (const t of tris) {
      for (let e = 0; e < 3; e++) {
        const a = D.src[D.tri[t + e]!]! * 3, b = D.src[D.tri[t + ((e + 1) % 3)]!]! * 3;
        const da = P[a]! * n[0] + P[a + 1]! * n[1] + P[a + 2]! * n[2] - nc, db = P[b]! * n[0] + P[b + 1]! * n[1] + P[b + 2]! * n[2] - nc;
        if (da < 0 === db < 0) continue;
        const k = da / (da - db);
        const x = lerp(P[a]!, P[b]!, k) - c[0], y = lerp(P[a + 1]!, P[b + 1]!, k) - c[1], z = lerp(P[a + 2]!, P[b + 2]!, k) - c[2];
        o.push([x * u[0] + y * u[1] + z * u[2], x * v[0] + y * v[1] + z * v[2]]);
      }
    }
    return o;
  }
  ring(P: Float32Array, y: number) {
    const p = this.cut(P, this.torso, [0, y, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
    let x = 0, a = 1e9, b = -1e9;
    for (const q of p) { x = Math.max(x, Math.abs(q[0])); a = Math.min(a, q[1]); b = Math.max(b, q[1]); }
    return { girth: perimeter(hull(p)), w: 2 * x, d: b - a };
  }
  limb(P: Float32Array, tris: number[], a: V3, b: V3, t: number, near = 1e9) {
    const n = norm(sub(b, a)), c = mix(a, b, t);
    const u = norm([n[1], -n[0], 0]), v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    return perimeter(hull(this.cut(P, tris, c, n, u, v).filter((q) => Math.hypot(q[0], q[1]) < near)));
  }
  /** Tape-measure readings of a shaped, unposed body, before scaling. */
  read(P: Float32Array) {
    const D = this.D;
    let lo = 1e9, hi = -1e9;
    for (let i = 1; i < D.nBody * 3; i += 3) { lo = Math.min(lo, P[i]!); hi = Math.max(hi, P[i]!); }
    const hip = this.bone(P, 'upperleg01.L'), sh = this.bone(P, 'upperarm01.L'), knee = this.bone(P, 'lowerleg01.L'), el = this.bone(P, 'lowerarm01.L'), wr = this.bone(P, 'wrist.L');
    // Crotch: the lowest torso point near the middle.
    let crotch = 1e9;
    for (const t of this.torso) { const i = D.src[D.tri[t]!]! * 3; if (Math.abs(P[i]!) < 0.8 && P[i + 1]! > knee[1] + 8) crotch = Math.min(crotch, P[i + 1]!); }
    const L = sh[1] - crotch; // torso length
    const waistY = crotch + L * 0.46, waist = this.ring(P, waistY);
    let chest = { girth: 0, w: 0, d: 0 }, chestY = 0;
    for (const k of [0.66, 0.7, 0.74, 0.78]) { const r = this.ring(P, crotch + L * k); if (r.girth > chest.girth) { chest = r; chestY = crotch + L * k; } }
    let hips = { girth: 0, w: 0, d: 0 }, hipsY = 0;
    for (const k of [0.06, 0.1, 0.14, 0.18]) { const r = this.ring(P, crotch + L * k); if (r.girth > hips.girth) { hips = r; hipsY = crotch + L * k; } }
    const n0 = this.bone(P, 'neck01'), n1 = this.bone(P, 'head');
    let vol = 0;
    for (let t = 0; t < D.tri.length; t += 3) {
      const a = D.src[D.tri[t]!]! * 3, b = D.src[D.tri[t + 1]!]! * 3, c = D.src[D.tri[t + 2]!]! * 3;
      vol += P[a]! * (P[b + 1]! * P[c + 2]! - P[b + 2]! * P[c + 1]!) - P[a + 1]! * (P[b]! * P[c + 2]! - P[b + 2]! * P[c]!) + P[a + 2]! * (P[b]! * P[c + 1]! - P[b + 1]! * P[c]!);
    }
    return {
      height: hi - lo, floor: lo, crotchY: crotch, chestY, waistY, hipsY, shoulderY: sh[1],
      chest: chest.girth, chestW: chest.w, chestD: chest.d, waist: waist.girth, waistW: waist.w, waistD: waist.d, hips: hips.girth, hipsW: hips.w, hipsD: hips.d,
      inseam: crotch - lo, shoulders: 2 * sh[0] * 1.1, arm: len(sub(el, sh)) + len(sub(wr, el)) + 2,
      thigh: this.limb(P, this.legL, [hip[0], crotch - 3, hip[2]], knee, 0.05, 20), neck: this.limb(P, this.neckT, n0, n1, 0.5, 14), volume: Math.abs(vol) / 6,
    };
  }
}
export type Reading = ReturnType<Tape['read']>;
/** kg per cm³ of the outer surface volume, lungs included. */
const DENSITY = 0.00099;

export interface Fitted { shape: Shape; scale: number; read: Reading & { weight: number } }

/** Finds the shape whose tape measurements match what the person gave. */
export function fit(D: BodyData, tape: Tape, gender: number, want: Measures, muscle = 0.5): Fitted {
  const avg = lerp(163, 177, gender);
  const base = neutral(gender);
  base.muscle = muscle;
  base.height = clamp((want.height - avg) / 30, -0.8, 0.8);
  // name, how far it may wander (one standard deviation), limits
  const P: [string, number, number, number][] = [['weight', 0.25, 0, 1.25], ['bust', 0.35, -1.2, 1.5], ['waist', 0.35, -1.2, 1.6], ['hips', 0.35, -1.2, 1.6], ['belly', 0.2, -0.6, 1], ['upperlegL', 0.3, -1.2, 1.2], ['lowerlegL', 0.3, -1.2, 1.2],
    ['shoulder', 0.4, -1.2, 1.2], ['upperarmL', 0.4, -1.2, 1.2], ['lowerarmL', 0.4, -1.2, 1.2], ['torsoL', 0.3, -1.2, 1.2], ['thigh', 0.35, -1.2, 1.4], ['neck', 0.35, -1.2, 1.2],
    ['torsoD', 0.25, -1, 1], ['torsoW', 0.25, -1, 1], ['hipD', 0.25, -1, 1], ['hipW', 0.25, -1, 1]];
  if (gender < 0.5) P.push(['cup', 0.4, -1, 1]);
  const goals: [keyof Measures, number][] = ([['chest', 1], ['waist', 1], ['hips', 1], ['inseam', 1], ['shoulders', 1.2], ['arm', 1.2], ['thigh', 1], ['neck', 0.7], ['chestW', 1], ['waistW', 1], ['hipsW', 1], ['chestD', 1.2], ['waistD', 1.2], ['hipsD', 1.2], ['weight', 1.2]] as [keyof Measures, number][])
    .filter(([k]) => want[k] !== undefined && Number.isFinite(want[k]!));
  const n = P.length, buf = new Float32Array(D.base.length);
  const x = P.map(([k]) => base[k] ?? 0);
  const x0 = [...x];
  const look = (v: number[]) => {
    const s = { ...base };
    P.forEach(([k], i) => { s[k] = v[i]!; });
    const r = tape.read(morph(D, s, buf)), k = want.height / r.height;
    const o: Record<string, number> = {};
    for (const [key, val] of Object.entries(r)) o[key] = key === 'volume' ? val * k * k * k : val * k;
    o.weight = o.volume! * DENSITY;
    return { s, k, o };
  };
  const err = (o: Record<string, number>, v: number[]) => [...goals.map(([k, sd]) => (o[k]! - want[k]!) / sd), ...v.map((q, i) => (q - x0[i]!) / P[i]![1] * 0.25)];
  let cur = look(x), e = err(cur.o, x), cost = e.reduce((a, q) => a + q * q, 0), damp = 0.02;
  for (let it = 0; it < 9; it++) {
    const m = e.length, J = new Float64Array(m * n);
    for (let j = 0; j < n; j++) {
      const v = [...x], h = 0.04 * (v[j]! > P[j]![3] - 0.05 ? -1 : 1);
      v[j] = v[j]! + h;
      const q = err(look(v).o, v);
      for (let i = 0; i < m; i++) J[i * n + j] = (q[i]! - e[i]!) / h;
    }
    let better = false;
    for (let tries = 0; tries < 4 && !better; tries++) {
      const A = new Float64Array(n * n), b = new Float64Array(n);
      for (let i = 0; i < m; i++) for (let a = 0; a < n; a++) {
        b[a] = b[a]! - J[i * n + a]! * e[i]!;
        for (let c = 0; c <= a; c++) A[a * n + c] = A[a * n + c]! + J[i * n + a]! * J[i * n + c]!;
      }
      for (let a = 0; a < n; a++) { A[a * n + a] = A[a * n + a]! * (1 + damp) + 1e-6; for (let c = 0; c < a; c++) A[c * n + a] = A[a * n + c]!; }
      solve(A, b, n);
      const v = x.map((q, i) => clamp(q + b[i]!, P[i]![2], P[i]![3]));
      const c = look(v), f = err(c.o, v), k = f.reduce((a, q) => a + q * q, 0);
      if (k < cost) { better = true; const gain = cost - k; v.forEach((q, i) => { x[i] = q; }); cur = c; e = f; cost = k; damp *= 0.3; if (gain < 1e-3) it = 99; } else damp *= 6;
    }
    if (!better) break;
  }
  return { shape: cur.s, scale: cur.k, read: cur.o as unknown as Fitted['read'] };
}

interface Soft { i: number; near: number[]; k: number; from?: [number, number][] }
const chests = new WeakMap<BodyData, Soft[]>();
/** Rounds off the chest, as fitted clothing does; it is always covered. */
function soften(D: BodyData, P: Float32Array) {
  let list = chests.get(D);
  if (!list) {
    const near = new Map<number, Set<number>>(), join = (a: number, b: number) => { let s = near.get(a); if (!s) near.set(a, (s = new Set())); s.add(b); };
    const each = (t: Uint16Array, of: (i: number) => number) => { for (let q = 0; q < t.length; q += 3) for (let c = 0; c < 3; c++) { const a = of(t[q + c]!), b = of(t[q + ((c + 1) % 3)]!); if (a !== b) { join(a, b); join(b, a); } } };
    each(D.tri, (i) => D.src[i]!); each(D.ttri, (i) => i + D.nBody);
    const J = D.nBody + D.nTights, y = (b: string) => D.base[(J + D.bones.indexOf(b)) * 3 + 1]!, hi = y('upperarm01.L'), lo = hi - 32;
    list = [];
    for (const s of [1, -1]) {
      let z = -1e9, at = 0;
      for (let i = 0; i < D.nBody; i++) { const X = D.base[i * 3]! * s, Y = D.base[i * 3 + 1]!; if (X > 5 && X < 14 && Y < hi - 4 && Y > lo && D.base[i * 3 + 2]! > z) { z = D.base[i * 3 + 2]!; at = i; } }
      for (let i = 0; i < J; i++) { const d = Math.hypot(D.base[i * 3]! - D.base[at * 3]!, D.base[i * 3 + 1]! - D.base[at * 3 + 1]!, D.base[i * 3 + 2]! - D.base[at * 3 + 2]!); if (d > 7.5) continue;
        const k = d < 5 ? 1 : 1 - (d - 5) / 2.5;
        if (i >= D.nBody) { list.push({ i, near: [...(near.get(i) ?? [])], k: k * 0.75 }); continue; }
        // Skin follows the few nearest points of the fitted layer.
        const from: [number, number][] = [];
        for (let j = D.nBody; j < J; j++) { const e = Math.hypot(D.base[j * 3]! - D.base[i * 3]!, D.base[j * 3 + 1]! - D.base[i * 3 + 1]!, D.base[j * 3 + 2]! - D.base[i * 3 + 2]!); if (e < 5) from.push([j, Math.exp(-((e / 1.4) ** 2)) + 1e-6]); }
        const t = from.reduce((a, q) => a + q[1], 0) || 1;
        list.push({ i, near: [], k, from: from.map(([j, w]) => [j, w / t]) });
      }
    }
    chests.set(D, list);
  }
  const cloth = list.filter((v) => !v.from), t = new Float32Array(cloth.length * 3);
  for (let r = 0; r < 14; r++) {
    cloth.forEach((v, q) => { for (let c = 0; c < 3; c++) { let m = 0; for (const j of v.near) m += P[j * 3 + c]!; t[q * 3 + c] = lerp(P[v.i * 3 + c]!, m / (v.near.length || 1), v.near.length ? v.k : 0); } });
    cloth.forEach((v, q) => { for (let c = 0; c < 3; c++) P[v.i * 3 + c] = t[q * 3 + c]!; });
  }
  for (const v of list) if (v.from?.length) for (let c = 0; c < 3; c++) { let m = 0; for (const [j, w] of v.from) m += P[j * 3 + c]! * w; P[v.i * 3 + c] = lerp(P[v.i * 3 + c]!, m - (c === 2 ? 0.25 : 0), v.k); }
}
/** Rest-pose points in real centimetres, standing on y = 0. */
export function build(D: BodyData, f: { shape: Shape; scale: number }): Float32Array {
  const P = morph(D, f.shape);
  soften(D, P);
  let lo = 1e9;
  for (let i = 1; i < D.nBody * 3; i += 3) lo = Math.min(lo, P[i]!);
  for (let i = 0; i < P.length; i += 3) { P[i] = P[i]! * f.scale; P[i + 1] = (P[i + 1]! - lo) * f.scale; P[i + 2] = P[i + 2]! * f.scale; }
  return P;
}

/** Where the limbs go. Angles in degrees; `arm` is measured from straight down, `fwd` swings the arm forward. */
export interface Pose { arm: number; fwd?: number; elbow?: number; twist?: number; leg?: number; heel?: number; curl?: number; step?: number; head?: number; toe?: number }
export const POSES: Record<string, Pose> = {
  stand: { arm: 12, fwd: 2, elbow: 12, twist: 78, leg: 3, curl: 22 },
  step: { arm: 12, fwd: 4, elbow: 16, twist: 78, leg: 2.5, curl: 24, step: 9, head: 8 },
  open: { arm: 34, fwd: 2, elbow: 10, twist: 25, leg: 8, curl: 14 },
};
const RAD = Math.PI / 180;

/** Bone transforms for a pose, from the rest joints. */
export function rig(D: BodyData, tape: Tape, P: Float32Array, pose: Pose): M34[] {
  const J = (b: string, e: 0 | 1 = 0) => tape.bone(P, b, e);
  const local = new Map<string, M34>();
  for (const [s, sg] of [['L', 1], ['R', -1]] as const) {
    const a = J('upperarm01.' + s), e = J('lowerarm01.' + s), w = J('wrist.' + s);
    const down = pose.arm * RAD, f = ((pose.fwd ?? 0) + (pose.step ? sg * -pose.step * 0.9 : 0)) * RAD;
    const want: V3 = [sg * Math.sin(down), -Math.cos(down) * Math.cos(f), Math.cos(down) * Math.sin(f)];
    const c = J('clavicle.' + s);
    local.set('clavicle.' + s, turn(sub(e, a), want, c, 0.1));
    const lift = turn(sub(e, a), want, a, 0.9);
    local.set('upperarm01.' + s, lift);
    // Bend the elbow forward: in rest space, about the axis that is world x once the arm is lowered.
    const dir = norm(sub(w, e)), arm = norm(sub(e, a));
    const straight = turn(dir, arm, e, 0.75);
    const side = norm([arm[2] * 0 - arm[1] * 1, arm[0] * 1 - arm[2] * 0, 0]); // arm × z
    const flex = rotation(side, (pose.elbow ?? 0) * RAD, e);
    const el = multiply(flex, straight);
    local.set('lowerarm01.' + s, multiply(el, rotation(dir, sg * (pose.twist ?? 0) * 0.45 * RAD, e)));
    local.set('lowerarm02.' + s, rotation(dir, sg * (pose.twist ?? 0) * 0.35 * RAD, J('lowerarm02.' + s)));
    local.set('wrist.' + s, rotation(dir, sg * (pose.twist ?? 0) * 0.2 * RAD, w));
    // Fingers curl about the knuckle line.
    const k2 = J('finger2-1.' + s), k5 = J('finger5-1.' + s), knuckles = norm(sub(k5, k2));
    for (let i = 2; i <= 5; i++) for (const j of [1, 2]) {
      const b = `finger${i}-${j}.${s}`;
      local.set(b, rotation(knuckles, sg * (pose.curl ?? 0) * (0.7 + i * 0.12) * (j === 1 ? 0.7 : 1.2) * RAD, J(b)));
    }
    const h = J('upperleg01.' + s), k = J('lowerleg01.' + s), an = J('foot.' + s);
    const out = (pose.leg ?? 0) * RAD, sw = pose.step ? sg * pose.step * RAD : 0;
    const legWant: V3 = [sg * Math.sin(out), -Math.cos(out) * Math.cos(sw), Math.cos(out) * Math.sin(sw)];
    const turnIn = -sg * (pose.toe ?? 9) * RAD, hipM = multiply(rotation(legWant, -turnIn, h), turn(sub(an, h), legWant, h));
    local.set('upperleg01.' + s, hipM);
    if (pose.step) local.set('lowerleg01.' + s, rotation([1, 0, 0], (sg < 0 ? 10 : 2) * RAD, k));
    // Keep the foot level, then tip it for a heel.
    const undo = turn(legWant, sub(an, h), an);
    local.set('foot.' + s, multiply(rotation([1, 0, 0], (pose.heel ?? 0) * RAD, an), undo));
    local.set('toe1-1.' + s, rotation([1, 0, 0], -(pose.heel ?? 0) * RAD, J('toe1-1.' + s)));
  }
  if (pose.head) local.set('neck02', rotation([0, 1, 0], pose.head * RAD, J('neck02')));
  const M: M34[] = [];
  D.bones.forEach((b, i) => { const l = local.get(b) ?? identity(), p = D.parents[i]!; M[i] = p < 0 ? l : multiply(M[p]!, l); });
  return M;
}

/** Skins every body and fitted-layer point, and moves the joints along. Feet end on the floor. */
export function skin(D: BodyData, P: Float32Array, M: M34[], out = new Float32Array(P.length)): Float32Array {
  const n = D.nBody + D.nTights;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < 4; k++) {
      const w = D.bw[i * 4 + k]! / 255;
      if (!w) continue;
      const m = M[D.bi[i * 4 + k]!]!;
      a += w * (m[0]! * x + m[1]! * y + m[2]! * z + m[3]!); b += w * (m[4]! * x + m[5]! * y + m[6]! * z + m[7]!); c += w * (m[8]! * x + m[9]! * y + m[10]! * z + m[11]!);
    }
    out[i * 3] = a; out[i * 3 + 1] = b; out[i * 3 + 2] = c;
  }
  const B = D.bones.length;
  for (let j = 0; n + j < P.length / 3; j++) {
    const b = j < 2 * B ? (j < B ? (D.parents[j]! < 0 ? j : D.parents[j]!) : j - B) : D.bones.indexOf('head');
    const o = (n + j) * 3, q = apply(M[b]!, [P[o]!, P[o + 1]!, P[o + 2]!]);
    out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2];
  }
  return out;
}
/** Drops the posed body so its lowest point stands on the floor; returns the shift. */
export function ground(D: BodyData, P: Float32Array): number {
  let lo = 1e9;
  for (let i = 1; i < D.nBody * 3; i += 3) lo = Math.min(lo, P[i]!);
  for (let i = 1; i < P.length; i += 3) P[i] = P[i]! - lo;
  return -lo;
}
export { add, normals };
void ARM;
