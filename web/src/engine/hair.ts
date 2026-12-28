// Hair as a few hundred ribbons grown over the head in a chosen style, in the resting pose.
import type { HairStyle } from '../app/hairstyles';
export type { HairStyle };
import * as THREE from 'three';
import { hairPainter } from './plain';
import type { BodyData } from './body';
import type { FaceMap } from './face';
import { clamp, lerp, norm, normals, smooth, type V3 } from './math';
import type { RGB } from './pixels';
import { Field } from './sdf';

export interface HairMesh { pos: Float32Array; nor: Float32Array; uv: Float32Array; tint: Float32Array; tri: Uint32Array; scalp: Float32Array }
interface Recipe {
  /** Length in cm on top, at the sides and at the back. */
  len: V3; lift: number; wide: number; count: number; curl?: number; turns?: number; gather?: V3; part?: number; way: 'crown' | 'back' | 'part' | 'out'; heavy: number; loose?: number;
}
const RECIPES: Record<Exclude<HairStyle, 'none' | 'buzz'>, Recipe> = {
  short: { len: [4.2, 1.8, 2], lift: 0.5, wide: 1.5, count: 1100, way: 'crown', heavy: 0.35 },
  swept: { len: [7.5, 1.8, 2.2], lift: 0.85, wide: 1.5, count: 1100, way: 'back', heavy: 0.1 },
  side: { len: [8, 2.4, 2.6], lift: 0.5, wide: 1.6, count: 1100, way: 'part', part: 3.2, heavy: 0.25 },
  curls: { len: [7, 4, 5], lift: 0.8, wide: 0.9, count: 1500, curl: 1.0, turns: 2.4, way: 'crown', heavy: 0.3 },
  afro: { len: [7, 6, 6], lift: 3, wide: 1.1, count: 2300, curl: 0.8, turns: 3, way: 'out', heavy: 0 },
  bob: { len: [23, 19, 16], lift: 0.4, wide: 1.9, count: 900, way: 'part', part: 0.6, heavy: 1, loose: 0.3 },
  long: { len: [46, 42, 40], lift: 0.35, wide: 1.9, count: 900, way: 'part', part: 0.4, heavy: 1, loose: 0.5 },
  waves: { len: [40, 36, 34], lift: 0.6, wide: 1.8, count: 950, curl: 0.9, turns: 0.12, way: 'part', part: 2.2, heavy: 1, loose: 1 },
  ponytail: { len: [30, 30, 30], lift: 0.15, wide: 1.7, count: 900, way: 'back', gather: [0, 3.5, -10.5], heavy: 1 },
  bun: { len: [20, 20, 20], lift: 0.15, wide: 1.7, count: 900, way: 'back', gather: [0, 5, -10], heavy: 1 },
};

export function growHair(D: BodyData, map: FaceMap, P: Float32Array, eyes: [V3, V3], style: HairStyle): HairMesh {
  const scalp = new Float32Array(D.nBody), none: HairMesh = { pos: new Float32Array(0), nor: new Float32Array(0), uv: new Float32Array(0), tint: new Float32Array(0), tri: new Uint32Array(0), scalp };
  if (style === 'none') return none;
  const on = (i: number): V3 => { const e = map[i]!; return [0, 1, 2].map((c) => P[e[0] * 3 + c]! * e[3] + P[e[1] * 3 + c]! * e[4] + P[e[2] * 3 + c]! * e[5]) as V3; };
  const eyeY = (eyes[0][1] + eyes[1][1]) / 2, brow = on(10), ear = on(454), cz = ear[2] - 1.5, chin = on(152)[1];
  let top = -1e9; for (let i = 0; i < D.nBody; i++) top = Math.max(top, P[i * 3 + 1]!);
  const headH = top - chin, u = headH / 22;
  // Hairline height all the way round: forehead, temples, sideburns, over the ears, nape.
  const line: [number, number][] = [[0, brow[1] + 0.9 * u], [0.45, brow[1] + 0.8 * u], [0.72, brow[1] - 0.9 * u], [0.95, eyeY + 1.6 * u], [1.2, eyeY - 0.4 * u], [1.42, eyeY + 0.2 * u], [1.6, eyeY + 2.6 * u], [2.05, eyeY + 1.6 * u], [2.35, eyeY - 4.2 * u], [2.8, eyeY - 7 * u], [3.2, eyeY - 7.2 * u]];
  const edge = (a: number) => { for (let k = 1; k < line.length; k++) if (a <= line[k]![0]) { const p = line[k - 1]!, q = line[k]!; return lerp(p[1], q[1], smooth(p[0], q[0], a)); } return line[line.length - 1]![1]; };
  const angle = (x: number, z: number) => Math.atan2(Math.abs(x), z - cz);
  const src = new Uint32Array(D.tri.length); for (let k = 0; k < src.length; k++) src[k] = D.src[D.tri[k]!]!;
  const N = normals(P.subarray(0, D.nBody * 3) as Float32Array, src);
  let halfW = 0;
  const near: number[] = [];
  for (let i = 0; i < D.nBody; i++) {
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    if (y > chin - 34 && Math.abs(x) < 30) near.push(i);
    if (y < chin - 2 || Math.abs(x) > 14) continue;
    if (y > eyeY + 4 * u) halfW = Math.max(halfW, Math.abs(x));
    scalp[i] = clamp((y - edge(angle(x, z))) / 1.6 + 0.5, 0, 1);
  }
  if (style === 'buzz') return { ...none, scalp };
  const r = RECIPES[style];
  const f = new Field([-26, chin - 36, cz - 24], [26, top + 14, cz + 26], 0.8);
  const np = new Float32Array(near.length * 3), nn = new Float32Array(near.length * 3);
  near.forEach((i, k) => { for (let c = 0; c < 3; c++) { np[k * 3 + c] = P[i * 3 + c]!; nn[k * 3 + c] = N[i * 3 + c]!; } });
  f.addSurface(np, nn, 0, near.length, 3, 1.3); f.close();
  // Roots spread evenly over the scalp's area.
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tris: number[] = [], area: number[] = []; let sum = 0;
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t]!, b = src[t + 1]!, c = src[t + 2]!;
    if (scalp[a]! + scalp[b]! + scalp[c]! < 1.6) continue;
    const e = [0, 1, 2].map((q) => P[b * 3 + q]! - P[a * 3 + q]!), g = [0, 1, 2].map((q) => P[c * 3 + q]! - P[a * 3 + q]!);
    sum += Math.hypot(e[1]! * g[2]! - e[2]! * g[1]!, e[2]! * g[0]! - e[0]! * g[2]!, e[0]! * g[1]! - e[1]! * g[0]!); tris.push(t); area.push(sum);
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], tint: number[] = [], tri: number[] = [], g = new Float64Array(3);
  const ribbon = (pts: V3[], width: number, shade: number, out: V3[]) => {
    const n = pts.length, o = pos.length / 3, seg = rnd();
    for (let i = 0; i < n; i++) {
      const p = pts[i]!, a = pts[Math.max(i - 1, 0)]!, b = pts[Math.min(i + 1, n - 1)]!, t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), m = out[i]!;
      const s = norm([t[1] * m[2] - t[2] * m[1], t[2] * m[0] - t[0] * m[2], t[0] * m[1] - t[1] * m[0]]), w = width * 0.5 * (1 - 0.55 * smooth(0.6, 1, i / (n - 1)));
      for (const k of [-1, 1]) {
        pos.push(p[0] + s[0] * w * k, p[1] + s[1] * w * k, p[2] + s[2] * w * k);
        const q = norm([m[0] + s[0] * k * 0.45, m[1] + s[1] * k * 0.45, m[2] + s[2] * k * 0.45]);
        nor.push(...q); uv.push(seg * 8 + (k + 1) * 0.5, i / (n - 1)); tint.push(shade);
      }
      if (i) { const c = o + i * 2; tri.push(c - 2, c - 1, c, c - 1, c + 1, c); }
    }
  };
  const centre: V3 = [0, eyeY + 2 * u, cz - 1.5 * u], crown: V3 = [1, top, cz - 6 * u], G: V3 | undefined = r.gather && [r.gather[0], eyeY + r.gather[1] * u, cz + r.gather[2] * u];
  const faceEdge = Math.abs(on(454)[0]) - 0.6;
  for (let s = 0; s < r.count; s++) {
    const pick = rnd() * sum; let lo = 0, hi = area.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (area[m]! < pick) lo = m + 1; else hi = m; }
    let b1 = rnd(), b2 = rnd(); if (b1 + b2 > 1) { b1 = 1 - b1; b2 = 1 - b2; }
    const t = tris[lo]!, A = src[t]! * 3, B = src[t + 1]! * 3, C = src[t + 2]! * 3;
    const root = [0, 1, 2].map((q) => P[A + q]! * (1 - b1 - b2) + P[B + q]! * b1 + P[C + q]! * b2) as V3, n0 = norm([0, 1, 2].map((q) => N[A + q]! + N[B + q]! + N[C + q]!) as V3);
    const inside = (root[1] - edge(angle(root[0], root[2]))) / u, up = smooth(eyeY + 4.5 * u, eyeY + 9 * u, root[1]), rear = smooth(cz - 1, cz - 6 * u, root[2]);
    if (inside < 0) continue;
    // Which way it is combed.
    const from = (q: V3): V3 => norm([root[0] - q[0], root[1] - q[1], root[2] - q[2]]);
    let d: V3;
    const part = (r.part ?? 0) * u, sideOf = root[0] > part ? 1 : -1;
    if (r.way === 'out') d = from(centre);
    else if (G) d = norm([G[0] - root[0], G[1] - root[1], G[2] - root[2]]);
    else if (r.way === 'back') d = norm([root[0] * 0.03, -0.15 - 0.9 * (1 - up), -1 * up - 0.3]);
    else if (r.way === 'part') d = norm([sideOf * (0.35 + up), -0.9 * (1 - up) - 0.1, r.heavy > 0.5 ? -0.35 : 0.1 * up - 0.45 * (1 - up)]);
    else d = from(crown);
    const jitter = 0.16 * (r.loose ? 0.6 : 1);
    d = norm([d[0] + (rnd() - 0.5) * jitter * 2, d[1] + (rnd() - 0.5) * jitter * 2, d[2] + (rnd() - 0.5) * jitter * 2]);
    const soft = clamp(0.35 + inside / 3, 0.35, 1);
    const L = (lerp(lerp(r.len[1], r.len[2], rear), r.len[0], up) * (0.86 + rnd() * 0.24) * (r.len[0] < 12 ? soft : 1)) * u;
    const steps = L > 12 ? 16 : 7, h = L / (steps - 1), layer = 0.12 + rnd() * (r.len[0] > 12 && !G ? 1.3 : 0.45), phase = rnd() * 6.28, spin = rnd() < 0.5 ? -1 : 1;
    const pts: V3[] = [], out: V3[] = []; let p: V3 = [root[0] + n0[0] * 0.05, root[1] + n0[1] * 0.05, root[2] + n0[2] * 0.05], v = norm([d[0] + n0[0] * r.lift, d[1] + n0[1] * r.lift, d[2] + n0[2] * r.lift]), done = false;
    for (let i = 0; i < steps; i++) {
      f.at(p[0], p[1], p[2], g); const gl = norm([g[0]!, g[1]!, g[2]!]);
      let q: V3 = p;
      if (r.curl) { const a = phase + (i * h) * (r.turns ?? 1) * spin * 1.0, k = r.curl * smooth(0, 0.3, i / steps); const sx = norm([v[1] * gl[2] - v[2] * gl[1], v[2] * gl[0] - v[0] * gl[2], v[0] * gl[1] - v[1] * gl[0]]); q = [p[0] + (sx[0] * Math.cos(a) + gl[0] * (0.5 + 0.5 * Math.sin(a))) * k, p[1] + (sx[1] * Math.cos(a) + gl[1] * (0.5 + 0.5 * Math.sin(a))) * k, p[2] + (sx[2] * Math.cos(a) + gl[2] * (0.5 + 0.5 * Math.sin(a))) * k]; }
      pts.push(q); 
      const oc = norm([q[0] - centre[0], (q[1] - centre[1]) * (q[1] > centre[1] ? 1 : 0.1), q[2] - centre[2]]);
      out.push(norm([gl[0] + oc[0], gl[1] + oc[1], gl[2] + oc[2]]));
      if (done || i === steps - 1) break;
      if (G) {
        const to: V3 = [G[0] - p[0], G[1] - p[1], G[2] - p[2]], dist = Math.hypot(...to), st = Math.min(h * 1.0, dist); if (dist < 1.6) { done = true; continue; }
        v = norm(to); p = [p[0] + v[0] * st, p[1] + v[1] * st, p[2] + v[2] * st];
      } else {
        const w = r.heavy * smooth(0.02, 0.5, i / steps) * 0.55;
        v = norm([v[0] * (1 - w * 0.6), v[1] * (1 - w * 0.4) - w, v[2] * (1 - w * 0.6)]);
        p = [p[0] + v[0] * h, p[1] + v[1] * h, p[2] + v[2] * h];
      }
      // Rest on the head, neck and shoulders, and keep clear of the face.
      for (let k = 0; k < 3; k++) { const e = f.at(p[0], p[1], p[2], g), want = layer + (r.lift > 0.7 ? Math.min(i, 3) * 0.35 : 0.1); if (e >= want) break; const gg = norm([g[0]!, g[1]!, g[2]!]); p = [p[0] + gg[0] * (want - e), p[1] + gg[1] * (want - e), p[2] + gg[2] * (want - e)]; }
      // Lie along the head instead of shooting off it, until past its widest part.
      if (!G && r.way !== 'out') {
        const e = f.at(p[0], p[1], p[2], g), room = layer + r.lift * Math.min(i + 1, 4) * (r.way === 'back' ? 0.75 : 0.5) * u, hug = smooth(eyeY - 5 * u, eyeY + 1 * u, p[1]);
        if (e > room && hug > 0) { const gg = norm([g[0]!, g[1]!, g[2]!]), m = (e - room) * hug; p = [p[0] - gg[0] * m, p[1] - gg[1] * m, p[2] - gg[2] * m]; const a = pts[i]!; if (!r.curl) v = norm([p[0] - a[0] + v[0] * 0.2, p[1] - a[1] + v[1] * 0.2, p[2] - a[2] + v[2] * 0.2]); }
      }
      if (r.heavy > 0.5 && !G && p[1] < brow[1] + 0.5 && p[2] > cz + 1.5) { const sg = Math.abs(p[0]) > 1.5 ? Math.sign(p[0]) : sideOf, need = faceEdge * lerp(0.86, 1.0, smooth(brow[1], eyeY, p[1])) + layer; if (p[0] * sg < need) { p[0] = lerp(p[0], sg * need, 0.6); p[2] = lerp(p[2], cz + 2, 0.25); } }
    }
    if (pts.length > 2) ribbon(pts, r.wide * u * (0.75 + rnd() * 0.5), 0.72 + rnd() * 0.5, out);
  }
  if (G && style === 'ponytail') for (let s = 0; s < 110; s++) {
    const a = rnd() * 6.28, q = Math.sqrt(rnd()) * 1.2, pts: V3[] = [], out: V3[] = [], L = 28 * u * (0.8 + rnd() * 0.25);
    let p: V3 = [G[0] + Math.cos(a) * q * 0.6, G[1] + Math.sin(a) * q * 0.6, G[2]], v: V3 = norm([Math.cos(a) * 0.25, 0.35, -1]);
    for (let i = 0; i < 14; i++) {
      pts.push(p); out.push(norm([Math.cos(a) + 0.01, 0.2, Math.min(Math.sin(a), 0.2) - 0.7]));
      v = norm([v[0] * 0.8, v[1] - 0.34, v[2] * 0.82]); p = [p[0] + v[0] * L / 13, p[1] + v[1] * L / 13, p[2] + v[2] * L / 13];
      const e = f.at(p[0], p[1], p[2], g), want = 0.3 + q * 1.5; if (e < want) p = [p[0] + g[0]! * (want - e), p[1], p[2] - Math.abs(want - e) * 0.9];
    }
    ribbon(pts, 1.5 * u, 0.72 + rnd() * 0.5, out);
  }
  if (G && style === 'bun') for (let s = 0; s < 130; s++) {
    const R = 3.1 * u * (0.86 + rnd() * 0.16), tilt = (rnd() - 0.5) * 2.4, st = rnd() * 6.28, pts: V3[] = [], out: V3[] = [], C: V3 = [G[0], G[1] + 0.8 * u, G[2] - 1.6 * u];
    for (let i = 0; i < 10; i++) { const a = st + i * 0.26, y = Math.sin(tilt * 0.6 + 0.3 * Math.sin(a + s)), c = Math.sqrt(Math.max(1 - y * y, 0)), m: V3 = [Math.cos(a) * c, Math.sin(a) * c, -y]; pts.push([C[0] + m[0] * R, C[1] + m[1] * R, C[2] + m[2] * R * 0.8]); out.push(m); }
    ribbon(pts, 1.3 * u, 0.72 + rnd() * 0.5, out);
  }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), tint: Float32Array.from(tint), tri: Uint32Array.from(tri), scalp };
}

const STRANDS = /* glsl */ `
float hh(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float n = i.x + i.y * 57.; return mix(mix(hh(n), hh(n+1.), f.x), mix(hh(n+57.), hh(n+58.), f.x), f.y); }
`;
export function hairMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide, color: 0x2a1a10 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tint; varying float vTint; varying vec2 vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vH = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vTint; varying vec2 vH;${STRANDS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float ac = fract(vH.x), st = hn(vec2(vH.x * 26., vH.y * 2.)), fine = hn(vec2(vH.x * 80. + 13., vH.y * 3.));
float keep = smoothstep(0., .16, ac) * smoothstep(1., .84, ac) * mix(1.25, .55, smoothstep(.55, 1., vH.y));
if (keep * (.45 + .9 * st) < .30) discard;
diffuseColor.rgb *= vTint * mix(.62, 1.12, smoothstep(0., .45, vH.y)) * (.62 + .5 * st + .35 * fine);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (fine - .5) * .3, .3, 1.);')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'));
  };
  return m;
}
export class Hair {
  readonly mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.BufferGeometry(), hairMaterial());
  constructor() { this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.userData.plain = hairPainter(this.mesh.material.color); }
  set(h: HairMesh, colour: RGB) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(h.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(h.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(h.uv, 2)); g.setAttribute('tint', new THREE.BufferAttribute(h.tint, 1));
    g.setIndex(new THREE.BufferAttribute(h.tri, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.mesh.visible = h.tri.length > 0; this.mesh.material.color.setRGB(...colour);
  }
}
