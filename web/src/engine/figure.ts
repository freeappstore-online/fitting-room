// The 3D person: skin with the face photo wrapped on, eyes, and plain fitted basics that never come off.
import * as THREE from 'three';
import type { BodyData } from './body';
import type { Pic, RGB } from './pixels';
import { normals, type V3 } from './math';
import { basicsPainter, eyePainter, skinPainter } from './plain';

const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
`;
/** Plain fitted basics, worked out per pixel from the resting body: x is cm to the cloth's edge (above 0 means covered), y is 1 for the top. */
const BASICS = /* glsl */ `
uniform vec4 uB; uniform vec4 uC;
vec2 basics(vec3 p, float arm){
  // uB: shoulder height, crotch height, shoulder half width, hem of the shorts. uC: 1 for a low band, z of the chest's side line, chest height.
  float L = uB.x - uB.y, x = abs(p.x), waist = uB.y + L * .43;
  float shorts = min(p.y - uB.w, waist - p.y);
  float top;
  if (uC.x > .5) top = min(uC.z + 7. - p.y, 5. - arm * 9.);
  else {
    float strap = uB.z * .47, dip = uB.x - L * (p.z > uC.y ? .16 : .05), q = clamp(x / strap, 0., 1.);
    float neck = x < strap ? dip + (uB.x + 7. - dip) * (1. - sqrt(max(1. - q * q * q, 0.))) - p.y : 9.;
    float hole = uB.z * (.80 + .2 * smoothstep(uC.z + 3., uC.z - 9., p.y)) - x;
    top = min(neck, max(hole, -4.)) ; top = min(top, 5. - arm * 9.);
  }
  top = min(top, min(p.y - waist, uB.x + 5. - p.y));
  float a = max(top, shorts);
  if (arm > .75) a = -1.;
  return vec2(a, top > shorts ? 1. : 0.);
}
vec3 basicsColour(vec2 b){ vec3 c = b.y > .5 ? vec3(.34,.36,.40) : vec3(.10,.11,.13); return c * mix(.72, 1., smoothstep(.0, .5, b.x)); }
`;
export interface FaceLook { photo?: THREE.Texture; map?: [number, number, number, number]; uv?: Float32Array; show?: Float32Array; skin: RGB; iris: RGB; lips?: RGB }

const picTexture = (p: Pic) => {
  const t = new THREE.DataTexture(new Uint8Array(p.data.buffer as ArrayBuffer, p.data.byteOffset, p.data.length), p.width, p.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
};
export { picTexture };

const armWeight = (D: BodyData, i: number) => { let a = 0; for (let k = 0; k < 4; k++) if (/upperarm|lowerarm|wrist|finger/.test(D.bones[D.bi[i * 4 + k]!]!)) a += D.bw[i * 4 + k]! / 255; return a; };
export class Figure {
  readonly group = new THREE.Group();
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly basics: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly eyes: THREE.Mesh[] = [];
  private u = { skin: { value: new THREE.Color() }, lips: { value: new THREE.Color() }, photo: { value: null as THREE.Texture | null }, pmap: { value: new THREE.Vector4(1, 1, 0, 0) }, usePhoto: { value: 0 }, hair: { value: new THREE.Vector4(0.03, 0.02, 0.015, 0) } };
  private b = { main: { value: new THREE.Vector4(145, 80, 18, 65) }, more: { value: new THREE.Vector4(0, 0, 125, 0) } };
  private iris: THREE.MeshPhysicalMaterial;
  private srcTri: Uint16Array;
  constructor(readonly D: BodyData) {
    const n = D.src.length, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('puv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('show', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('hide', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('arm', new THREE.BufferAttribute(Float32Array.from(D.src, (i) => armWeight(D, i)), 1));
    g.setAttribute('scalp', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('lip', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setIndex(new THREE.BufferAttribute(D.tri, 1));
    this.srcTri = Uint16Array.from(D.tri, (i) => D.src[i]!);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uSkin: this.u.skin, uLips: this.u.lips, uPhoto: this.u.photo, uMap: this.u.pmap, uUse: this.u.usePhoto, uHair: this.u.hair, uB: this.b.main, uC: this.b.more });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 rest; attribute vec2 puv; attribute float show; attribute float hide; attribute float lip; attribute float scalp; varying float vScalp;
varying vec3 vRest; varying vec2 vPuv; varying float vShow; varying float vHide; varying float vLip; attribute float arm; varying float vArm;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vPuv = puv; vShow = show; vHide = hide; vLip = lip; vArm = arm; vScalp = scalp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uSkin; uniform vec4 uHair; varying float vScalp; uniform vec3 uLips; uniform sampler2D uPhoto; uniform vec4 uMap; uniform float uUse;
varying vec3 vRest; varying vec2 vPuv; varying float vShow; varying float vHide; varying float vLip; varying float vArm;${NOISE}${BASICS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
if (vHide > .995) discard;
float n1 = vnoise(vRest * .22), n2 = vnoise(vRest * 1.3), n3 = vnoise(vRest * 9.);
vec3 tone = uSkin * (1. + (n1 - .5) * .10 + (n2 - .5) * .06 + (n3 - .5) * .05);
tone *= mix(vec3(1.), vec3(1.05, .96, .94), smoothstep(.45, .8, n1));
tone = mix(tone, uLips, max(vLip, 0.) * .75); tone = mix(tone, vec3(.035, .008, .008), clamp(-vLip * 1.6, 0., 1.));
if (uUse > .5) { vec2 q = vPuv * uMap.xy + uMap.zw; vec4 ph = texture2D(uPhoto, q);
  float inb = step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.);
  tone = mix(tone, ph.rgb, ph.a * vShow * inb); }
float hs = smoothstep(.42, .62, vScalp + (vnoise(vRest * 7.) - .5) * .5 + (n2 - .5) * .2) * uHair.a;
tone = mix(tone, uHair.rgb * (.5 + .4 * vnoise(vRest * vec3(14., 5., 14.))), hs);
vec2 bc = basics(vRest, vArm); if (bc.x > 0.) tone = basicsColour(bc);
diffuseColor.rgb = tone;`);
    };
    this.body = new THREE.Mesh(g, m);
    this.body.castShadow = this.body.receiveShadow = true; this.body.userData.plain = skinPainter(this.u, this.b);
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D.nTights * 3), 3));
    b.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.nTights * 3), 3));
    b.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(D.nTights * 3), 3));
    b.setAttribute('arm', new THREE.BufferAttribute(Float32Array.from({ length: D.nTights }, (_, i) => armWeight(D, D.nBody + i)), 1));
    b.setAttribute('hide', new THREE.BufferAttribute(new Float32Array(D.nTights), 1));
    b.setIndex(new THREE.BufferAttribute(D.ttri, 1));
    const bm = new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide });
    bm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uB: this.b.main, uC: this.b.more });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; attribute float arm; attribute float hide; varying vec3 vRest; varying float vArm; varying float vHide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vArm = arm; vHide = hide;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying float vArm; varying float vHide;${BASICS}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 bc = basics(vRest, vArm);\nif (bc.x < 0. || vHide > .995) discard;\ndiffuseColor.rgb = basicsColour(bc);');
    };
    this.basics = new THREE.Mesh(b, bm);
    this.basics.castShadow = this.basics.receiveShadow = true; this.basics.userData.plain = basicsPainter(this.b);
    // Eyeballs: white with a coloured iris, drawn from the direction on the ball.
    this.iris = new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
    const ic = { value: new THREE.Color(0.12, 0.06, 0.03) };
    this.iris.userData.iris = ic;
    this.iris.onBeforeCompile = (s) => {
      s.uniforms.uIris = ic;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDir;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDir = normalize(position);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uIris; varying vec3 vDir;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 e = normalize(vDir); float r = length(e.xy) / .455; float ang = atan(e.y, e.x);
float streak = vnoise(vec3(cos(ang) * 9., sin(ang) * 9., r * 2.5));
vec3 ir = uIris * (.75 + .9 * streak) * mix(1.35, .55, smoothstep(.55, 1., r));
vec3 white = mix(vec3(.80, .77, .74), vec3(.62, .45, .40), smoothstep(1.4, 2.2, r));
vec3 c = mix(ir, white, smoothstep(.93, 1.06, r)); c = mix(vec3(.006), c, smoothstep(.32, .40, r));
diffuseColor.rgb = e.z > 0. ? c * mix(.55, 1., smoothstep(.55, .12, e.y)) : white;`);
    };
    for (let k = 0; k < 2; k++) { const e = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 30), this.iris); e.userData.plain = eyePainter(ic); this.eyes.push(e); }
    this.group.add(this.body, this.basics, ...this.eyes);
    this.look({ skin: [0.55, 0.32, 0.22], iris: [0.1, 0.055, 0.03] });
  }
  look(f: FaceLook) {
    this.u.skin.value.setRGB(...f.skin);
    const l = f.lips ?? [f.skin[0] * 0.8, f.skin[1] * 0.5, f.skin[2] * 0.5];
    this.u.lips.value.setRGB(l[0]!, l[1]!, l[2]!);
    (this.iris.userData.iris as { value: THREE.Color }).value.setRGB(...f.iris);
    this.u.usePhoto.value = f.photo ? 1 : 0;
    this.u.photo.value = f.photo ?? null;
    if (f.map) this.u.pmap.value.set(...f.map);
    const D = this.D, g = this.body.geometry, uv = g.getAttribute('puv') as THREE.BufferAttribute, sh = g.getAttribute('show') as THREE.BufferAttribute;
    for (let i = 0; i < D.src.length; i++) {
      const s = D.src[i]!;
      if (f.uv) uv.setXY(i, f.uv[s * 2]!, f.uv[s * 2 + 1]!);
      sh.setX(i, f.show?.[s] ?? 0);
    }
    uv.needsUpdate = sh.needsUpdate = true;
  }
/** Marks the skin inside the mouth, which lies behind the lips, so a gap between them reads as dark. */
  private markMouth(P: Float32Array) {
    const D = this.D, T = this.srcTri, a = this.body.geometry.getAttribute('lip') as THREE.BufferAttribute;
    let top = -1e9; for (let i = 0; i < D.nBody; i++) top = Math.max(top, P[i * 3 + 1]!);
    const tall = top / 172, box = (i: number) => P[i * 3 + 1]! > top - 23 * tall && P[i * 3 + 1]! < top - 15 * tall && Math.abs(P[i * 3]!) < 4 * tall && P[i * 3 + 2]! > 0;
    const near: number[] = []; for (let t = 0; t < T.length; t += 3) if (box(T[t]!) && box(T[t + 1]!) && box(T[t + 2]!)) near.push(t);
    const inside = new Float32Array(D.nBody);
    for (let i = 0; i < D.nBody; i++) {
      if (!box(i)) continue;
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      for (const t of near) {
        const p = T[t]! * 3, q = T[t + 1]! * 3, r = T[t + 2]! * 3, ax = P[p]! - x, ay = P[p + 1]! - y, bx = P[q]! - x, by = P[q + 1]! - y, cx = P[r]! - x, cy = P[r + 1]! - y;
        const u = bx * cy - cx * by, v = cx * ay - ax * cy, w = ax * by - bx * ay, s = u + v + w;
        if (Math.abs(s) < 1e-7 || u / s < 0 || v / s < 0 || w / s < 0) continue;
        if ((u * P[p + 2]! + v * P[q + 2]! + w * P[r + 2]!) / s > z + 0.06) { inside[i] = -1; break; }
      }
    }
    // The mouth is the largest patch of these: bits under the chin or at the nape are something else.
    const patch = new Int32Array(D.nBody), sizes = [0];
    for (let i = 0; i < D.nBody; i++) {
      if (inside[i] !== -1 || patch[i]) continue;
      const id = sizes.length; let size = 1; patch[i] = id;
      for (let grew = true; grew;) { grew = false; for (const t of near) { const c = [T[t]!, T[t + 1]!, T[t + 2]!]; if (c.some((v) => patch[v] === id)) for (const v of c) if (inside[v] === -1 && !patch[v]) { patch[v] = id; size++; grew = true; } } }
      sizes.push(size);
    }
    const mouth = sizes.indexOf(Math.max(...sizes));
    for (let i = 0; i < D.nBody; i++) if (patch[i] !== mouth) inside[i] = 0;
    // The next two rings out are the rolled edge where the lips meet. The photo still covers the lips themselves.
    let ring = inside;
    for (let turn = 0; turn < 2; turn++) {
      const from = ring; ring = from.slice();
      for (const t of near) for (let k = 0; k < 3; k++) if (from[T[t + k]!]! < 0) for (let q = 0; q < 3; q++) { const i = T[t + q]!; if (!from[i] && P[i * 3 + 1]! < top - 16 * tall) ring[i] = -0.55; }
    }
    for (let i = 0; i < D.src.length; i++) a.setX(i, ring[D.src[i]!]!);
    a.needsUpdate = true; this.mouth = true;
  }
  private mouth = false;
  /** Hair colour painted on the scalp under the strands; how strong it is depends on the style. */
  setScalp(w: Float32Array, colour: RGB, amount: number) {
    const a = this.body.geometry.getAttribute('scalp') as THREE.BufferAttribute; for (let i = 0; i < this.D.src.length; i++) a.setX(i, w[this.D.src[i]!]!); a.needsUpdate = true;
    this.u.hair.value.set(colour[0], colour[1], colour[2], amount);
  }
  /** Rest-pose points: they keep skin texture still when the pose changes, and place the basics. */
  setRest(P: Float32Array, m: { shoulderY: number; crotchY: number; shoulderX: number; hem: number; chestY: number; sideZ: number }) {
    const r = this.body.geometry.getAttribute('rest') as THREE.BufferAttribute;
    for (let i = 0; i < this.D.src.length; i++) { const s = this.D.src[i]! * 3; r.setXYZ(i, P[s]!, P[s + 1]!, P[s + 2]!); }
    r.needsUpdate = true; if (!this.mouth) this.markMouth(P);
    const c = this.basics.geometry.getAttribute('rest') as THREE.BufferAttribute;
    (c.array as Float32Array).set(P.subarray(this.D.nBody * 3, (this.D.nBody + this.D.nTights) * 3)); c.needsUpdate = true;
    this.hem = m.hem; this.b.main.value.set(m.shoulderY, m.crotchY, m.shoulderX, m.hem); this.b.more.value.y = m.sideZ; this.b.more.value.z = m.chestY;
  }
  /** Under other clothes the tank top becomes a low band, so it doesn't show at necklines. */
  setBand(top: boolean, bottom = false) { this.b.more.value.x = top ? 1 : 0; this.b.main.value.w = bottom ? this.b.main.value.y + 1.5 : this.hem; }
  private hem = 65;
  /** Posed points: body, fitted layer, joints; and where the eyeballs sit and look. */
  setPose(Q: Float32Array, eyes: [V3, V3], eyeSize: number, headTurn: THREE.Matrix4, gap = 0.18) {
    const D = this.D, B = D.nBody * 3;
    const bn = normals(Q.subarray(0, B) as Float32Array, this.srcTri), g = this.body.geometry;
    const p = g.getAttribute('position') as THREE.BufferAttribute, q = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < D.src.length; i++) { const s = D.src[i]! * 3; p.setXYZ(i, Q[s]!, Q[s + 1]!, Q[s + 2]!); q.setXYZ(i, bn[s]!, bn[s + 1]!, bn[s + 2]!); }
    p.needsUpdate = q.needsUpdate = true; g.computeBoundingSphere();
    const t = Q.slice(B, B + D.nTights * 3), tn = normals(t, D.ttri), h = this.basics.geometry;
    for (let i = 0; i < t.length; i++) t[i] = t[i]! + tn[i]! * gap;
    const tp = h.getAttribute('position') as THREE.BufferAttribute, tq = h.getAttribute('normal') as THREE.BufferAttribute;
    (tp.array as Float32Array).set(t); (tq.array as Float32Array).set(tn); tp.needsUpdate = tq.needsUpdate = true; h.computeBoundingSphere();
    this.eyes.forEach((e, k) => { e.position.set(...eyes[k as 0 | 1]); e.scale.setScalar(eyeSize); e.quaternion.setFromRotationMatrix(headTurn); });
  }
  /** Hides skin and basics that clothes or shoes fully cover, so they can't poke through. */
  setHidden(hidden: Uint8Array, basics?: Uint8Array) {
    const a = this.body.geometry.getAttribute('hide') as THREE.BufferAttribute;
    for (let i = 0; i < this.D.src.length; i++) a.setX(i, hidden[this.D.src[i]!] ? 1 : 0);
    a.needsUpdate = true;
    const c = this.basics.geometry.getAttribute('hide') as THREE.BufferAttribute;
    for (let i = 0; i < this.D.nTights; i++) c.setX(i, basics?.[i] ? 1 : 0);
    c.needsUpdate = true;
  }
}
