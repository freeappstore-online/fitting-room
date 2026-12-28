// A plain drawing of the same scene for browsers with no 3D graphics: slower and without cast shadows, but the same
// person and clothes. It draws every mesh that carries a `plain` painter in its userData.
import * as THREE from 'three';
import { clamp, smooth } from './math';
import type { RGB } from './pixels';

/** Works out the colour (light-linear) of one dot from the mesh's own values there. False leaves the dot empty. */
export interface Painter { use: string[]; paint: (v: Float32Array, out: Float32Array) => boolean; fixed?: number }
export interface Drawer { render(s: THREE.Object3D, c: THREE.PerspectiveCamera): void; setSize(w: number, h: number, css?: boolean): void; setPixelRatio(r: number): void; getPixelRatio(): number; readonly capabilities: { getMaxAnisotropy(): number } }

const fr = (x: number) => x - Math.floor(x);
const h31 = (x: number, y: number, z: number) => { let a = fr(x * 0.1031), b = fr(y * 0.103), c = fr(z * 0.0973); const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a *= a * (3 - 2 * a); b *= b * (3 - 2 * b); c *= c * (3 - 2 * c);
  const m = (p: number, q: number, t: number) => p + (q - p) * t;
  return m(m(m(h31(i, j, k), h31(i + 1, j, k), a), m(h31(i, j + 1, k), h31(i + 1, j + 1, k), a), b), m(m(h31(i, j, k + 1), h31(i + 1, j, k + 1), a), m(h31(i, j + 1, k + 1), h31(i + 1, j + 1, k + 1), a), b), c);
};
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const OUT = Uint8Array.from({ length: 4097 }, (_, i) => { const x = i / 4096; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); });

type Img = { data: Uint8Array; width: number; height: number };
const imgOf = (t: THREE.Texture | null | undefined) => (t?.image as Img | undefined) ?? null;
const dot4 = new Float32Array(4);
/** Colour and cover of a picture at a point, 0..1 across and down. */
function sample(p: Img, u: number, v: number): Float32Array {
  const x = clamp(u * p.width - 0.5, 0, p.width - 1), y = clamp(v * p.height - 0.5, 0, p.height - 1), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, r = i + 1 < p.width ? 4 : 0, d = j + 1 < p.height ? p.width * 4 : 0, o = (j * p.width + i) * 4, D = p.data;
  for (let k = 0; k < 4; k++) { const f = (q: number) => (k < 3 ? LIN[D[q + k]!]! : D[q + 3]! / 255); dot4[k] = (f(o) * (1 - a) + f(o + r) * a) * (1 - b) + (f(o + d) * (1 - a) + f(o + d + r) * a) * b; }
  return dot4;
}

export interface BasicsAt { main: { value: THREE.Vector4 }; more: { value: THREE.Vector4 } }
/** The same sums as BASICS in figure.ts: cm to the edge of the fitted basics, and whether it is the top. */
function basics(b: BasicsAt, x0: number, y: number, z: number, arm: number): [number, boolean] {
  const B = b.main.value, C = b.more.value, L = B.x - B.y, x = Math.abs(x0), waist = B.y + L * 0.43, shorts = Math.min(y - B.w, waist - y);
  let top: number;
  if (C.x > 0.5) top = Math.min(C.z + 7 - y, 5 - arm * 9);
  else {
    const strap = B.z * 0.47, dip = B.x - L * (z > C.y ? 0.16 : 0.05), q = clamp(x / strap, 0, 1);
    const neck = x < strap ? dip + (B.x + 7 - dip) * (1 - Math.sqrt(Math.max(1 - q * q * q, 0))) - y : 9, hole = B.z * (0.8 + 0.2 * smooth(C.z + 3, C.z - 9, y)) - x;
    top = Math.min(neck, Math.max(hole, -4), 5 - arm * 9);
  }
  top = Math.min(top, y - waist, B.x + 5 - y);
  return [arm > 0.75 ? -1 : Math.max(top, shorts), top > shorts];
}
const paintBasics = (b: [number, boolean], out: Float32Array) => { const k = 0.72 + 0.28 * smooth(0, 0.5, b[0]); out[0] = (b[1] ? 0.34 : 0.1) * k; out[1] = (b[1] ? 0.36 : 0.11) * k; out[2] = (b[1] ? 0.4 : 0.13) * k; };

type V<T> = { value: T };
export const skinPainter = (u: { skin: V<THREE.Color>; lips: V<THREE.Color>; photo: V<THREE.Texture | null>; pmap: V<THREE.Vector4>; usePhoto: V<number>; hair: V<THREE.Vector4> }, b: BasicsAt): Painter => ({
  use: ['rest', 'puv', 'show', 'hide', 'lip', 'arm', 'scalp'],
  paint: (v, out) => {
    if (v[6]! > 0.995) return false;
    const x = v[0]!, y = v[1]!, z = v[2]!, bc = basics(b, x, y, z, v[8]!);
    if (bc[0] > 0) { paintBasics(bc, out); return true; }
    const n1 = noise(x * 0.22, y * 0.22, z * 0.22), n2 = noise(x * 1.3, y * 1.3, z * 1.3), t = 1 + (n1 - 0.5) * 0.1 + (n2 - 0.5) * 0.06, w = smooth(0.45, 0.8, n1), s = u.skin.value, l = u.lips.value, li = Math.max(v[7]!, 0) * 0.75, dk = clamp(-v[7]! * 1.6, 0, 1);
    out[0] = s.r * t * (1 + 0.05 * w) * (1 - li) + l.r * li; out[1] = s.g * t * (1 - 0.04 * w) * (1 - li) + l.g * li; out[2] = s.b * t * (1 - 0.06 * w) * (1 - li) + l.b * li;
    if (dk > 0) { out[0] = out[0]! + (0.035 - out[0]!) * dk; out[1] = out[1]! + (0.008 - out[1]!) * dk; out[2] = out[2]! + (0.008 - out[2]!) * dk; }
    const p = u.usePhoto.value > 0.5 && v[5]! > 0 ? imgOf(u.photo.value) : null, m = u.pmap.value;
    if (p) { const q = v[3]! * m.x + m.z, r = v[4]! * m.y + m.w; if (q >= 0 && q <= 1 && r >= 0 && r <= 1) { const c = sample(p, q, r), k = c[3]! * v[5]!; for (let i = 0; i < 3; i++) out[i] = out[i]! * (1 - k) + c[i]! * k; } }
    const h = u.hair.value, hs = v[9]! > 0.1 ? smooth(0.42, 0.62, v[9]! + (noise(x * 7, y * 7, z * 7) - 0.5) * 0.5 + (n2 - 0.5) * 0.2) * h.w : 0;
    if (hs > 0) { const k = 0.5 + 0.4 * noise(x * 14, y * 5, z * 14); out[0] = out[0]! * (1 - hs) + h.x * k * hs; out[1] = out[1]! * (1 - hs) + h.y * k * hs; out[2] = out[2]! * (1 - hs) + h.z * k * hs; }
    return true;
  },
});
export const basicsPainter = (b: BasicsAt): Painter => ({ use: ['rest', 'arm', 'hide'], paint: (v, out) => { const c = basics(b, v[0]!, v[1]!, v[2]!, v[3]!); if (c[0] < 0 || v[4]! > 0.995) return false; paintBasics(c, out); return true; } });
export const eyePainter = (iris: V<THREE.Color>): Painter => ({
  use: ['position'],
  paint: (v, out) => {
    const n = Math.hypot(v[0]!, v[1]!, v[2]!) || 1, x = v[0]! / n, y = v[1]! / n, r = Math.hypot(x, y) / 0.455, a = Math.atan2(y, x), k = (0.75 + 0.9 * noise(Math.cos(a) * 9, Math.sin(a) * 9, r * 2.5)) * (1.35 - 0.8 * smooth(0.55, 1, r)), w = smooth(1.4, 2.2, r), q = smooth(0.93, 1.06, r), p = smooth(0.32, 0.4, r), lid = v[2]! > 0 ? 0.55 + 0.45 * smooth(0.55, 0.12, y) : 1, i = iris.value;
    const f = (c: number, m: number, e: number) => (0.006 + (c * k * (1 - q) + (m + (e - m) * w) * q - 0.006) * p) * lid;
    out[0] = f(i.r, 0.8, 0.62); out[1] = f(i.g, 0.77, 0.45); out[2] = f(i.b, 0.74, 0.4); return true;
  },
});
const hh = (n: number) => fr(Math.sin(n * 91.345) * 47453.5453);
const hn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), n = i + j * 57; let a = x - i, b = y - j; a *= a * (3 - 2 * a); b *= b * (3 - 2 * b); return (hh(n) * (1 - a) + hh(n + 1) * a) * (1 - b) + (hh(n + 57) * (1 - a) + hh(n + 58) * a) * b; };
export const hairPainter = (colour: THREE.Color): Painter => ({
  use: ['tint', 'uv'], fixed: 1,
  paint: (v, out) => {
    const x = v[1]!, y = v[2]!, ac = fr(x), st = hn(x * 26, y * 2), keep = smooth(0, 0.16, ac) * smooth(1, 0.84, ac) * (1.25 - 0.7 * smooth(0.55, 1, y));
    if (keep * (0.45 + 0.9 * st) < 0.3) return false;
    const k = v[0]! * (0.62 + 0.5 * smooth(0, 0.45, y)) * (0.62 + 0.5 * st + 0.35 * hn(x * 80 + 13, y * 3));
    out[0] = colour.r * k; out[1] = colour.g * k; out[2] = colour.b * k; return true;
  },
});
export const clothPainter = (map: THREE.Texture | null, flat: RGB): Painter => ({ use: ['uv'], paint: (v, out) => { const p = imgOf(map); if (p) { const c = sample(p, v[0]!, v[1]!); out[0] = c[0]!; out[1] = c[1]!; out[2] = c[2]!; } else { out[0] = flat[0]; out[1] = flat[1]; out[2] = flat[2]; } return true; } });

const L1 = new THREE.Vector3(130, 170, 260).normalize(), L2 = new THREE.Vector3(-180, 200, -220).normalize();
export class Plain implements Drawer {
  readonly capabilities = { getMaxAnisotropy: () => 1 };
  private g: CanvasRenderingContext2D; private ratio = 1; private css: [number, number] = [1, 1]; private pic!: ImageData; private depth = new Float32Array(1);
  constructor(private canvas: HTMLCanvasElement) { const g = canvas.getContext('2d'); if (!g) throw new Error('This browser can’t draw the 3D view.'); this.g = g; }
  setPixelRatio(r: number) { this.ratio = r; }
  getPixelRatio() { return this.ratio; }
  setSize(w: number, h: number) {
    this.css = [w, h]; const W = Math.max(1, Math.round(w * this.ratio)), H = Math.max(1, Math.round(h * this.ratio));
    this.canvas.width = W; this.canvas.height = H; this.pic = this.g.createImageData(W, H); this.depth = new Float32Array(W * H);
  }
  render(scene: THREE.Object3D, cam: THREE.PerspectiveCamera) {
    if (!this.pic) this.setSize(...this.css);
    scene.updateMatrixWorld(); cam.updateMatrixWorld();
    const { width: W, height: H, data } = this.pic, Z = this.depth, VP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), out = new Float32Array(3);
    data.fill(0); Z.fill(Infinity);
    scene.traverseVisible((o) => {
      const m = o as THREE.Mesh, p = m.userData.plain as Painter | undefined; if (!p) return;
      const G = m.geometry, idx = G.index?.array, pos = G.getAttribute('position'), nor = G.getAttribute('normal'); if (!idx || !pos || !nor) return;
      const two = (m.material as THREE.Material).side === THREE.DoubleSide, T = new THREE.Matrix4().multiplyMatrices(VP, m.matrixWorld).elements, N = new THREE.Matrix3().getNormalMatrix(m.matrixWorld).elements, n = pos.count, P = pos.array, Q = nor.array;
      const S = new Float32Array(n * 3), M = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, w = T[3]! * x + T[7]! * y + T[11]! * z + T[15]!;
        S[i * 3] = ((T[0]! * x + T[4]! * y + T[8]! * z + T[12]!) / w * 0.5 + 0.5) * W; S[i * 3 + 1] = (0.5 - (T[1]! * x + T[5]! * y + T[9]! * z + T[13]!) / w * 0.5) * H; S[i * 3 + 2] = w;
        const a = Q[i * 3]!, b = Q[i * 3 + 1]!, c = Q[i * 3 + 2]!; for (let k = 0; k < 3; k++) M[i * 3 + k] = N[k]! * a + N[3 + k]! * b + N[6 + k]! * c;
      }
      const A = p.use.map((k) => { const q = G.getAttribute(k); return { a: q.array, s: q.itemSize }; }), v = new Float32Array(A.reduce((s, q) => s + q.s, 0));
      for (let t = 0; t < idx.length; t += 3) {
        const i = idx[t]!, j = idx[t + 1]!, k = idx[t + 2]!, x0 = S[i * 3]!, y0 = S[i * 3 + 1]!, x1 = S[j * 3]!, y1 = S[j * 3 + 1]!, x2 = S[k * 3]!, y2 = S[k * 3 + 1]!, area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (!area || (area > 0 && !two)) continue; // on screen y runs down, so a front face turns the other way
        const w0 = S[i * 3 + 2]!, w1 = S[j * 3 + 2]!, w2 = S[k * 3 + 2]!; if (w0 < 1 || w1 < 1 || w2 < 1) continue;
        const l = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), r = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5)), u = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), d = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
        for (let y = u; y <= d; y++) for (let x = l; x <= r; x++) {
          const X = x + 0.5, Y = y + 0.5, b = ((X - x0) * (y2 - y0) - (x2 - x0) * (Y - y0)) / area, c = ((x1 - x0) * (Y - y0) - (X - x0) * (y1 - y0)) / area, a = 1 - b - c;
          if (a < 0 || b < 0 || c < 0) continue;
          const z = a * w0 + b * w1 + c * w2, o = y * W + x; if (z >= Z[o]!) continue;
          let f = 0; for (const q of A) for (let e = 0; e < q.s; e++) v[f++] = a * q.a[i * q.s + e]! + b * q.a[j * q.s + e]! + c * q.a[k * q.s + e]!;
          if (!p.paint(v, out)) continue;
          let nx = a * M[i * 3]! + b * M[j * 3]! + c * M[k * 3]!, ny = a * M[i * 3 + 1]! + b * M[j * 3 + 1]! + c * M[k * 3 + 1]!, nz = a * M[i * 3 + 2]! + b * M[j * 3 + 2]! + c * M[k * 3 + 2]!;
          const q = ((area > 0 && !p.fixed) ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1); nx *= q; ny *= q; nz *= q;
          const up = 0.5 + 0.5 * ny, key = Math.max(0, nx * L1.x + ny * L1.y + nz * L1.z) * 0.557, rim = Math.max(0, nx * L2.x + ny * L2.y + nz * L2.z) * 0.22;
          const e0 = 0.557 * (0.32 + 0.68 * up) + key + rim, e1 = 0.557 * (0.29 + 0.71 * up) + key + rim * 0.89, e2 = 0.557 * (0.26 + 0.74 * up) + key + rim * 0.78;
          Z[o] = z; const O = o * 4;
          data[O] = OUT[Math.min(4096, (out[0]! * e0 + 0.004) * 4096) | 0]!; data[O + 1] = OUT[Math.min(4096, (out[1]! * e1 + 0.004) * 4096) | 0]!; data[O + 2] = OUT[Math.min(4096, (out[2]! * e2 + 0.004) * 4096) | 0]!; data[O + 3] = 255;
        }
      }
    });
    this.g.putImageData(this.pic, 0, 0);
    // The pool of shadow under the feet, behind everything.
    const at = (x: number, y: number, z: number) => { const q = new THREE.Vector4(x, y, z, 1).applyMatrix4(VP); return [(q.x / q.w * 0.5 + 0.5) * W, (0.5 - q.y / q.w * 0.5) * H] as const; };
    const c = at(0, -0.4, 0), ex = at(52, -0.4, 0)[0] - c[0], ey = Math.max(2, at(0, -0.4, 40)[1] - c[1]), g = this.g;
    g.save(); g.globalCompositeOperation = 'destination-over'; g.translate(c[0], c[1]); g.scale(ex, ey);
    const s = g.createRadialGradient(0, 0, 0.06, 0, 0, 1); s.addColorStop(0, 'rgb(0 0 0 / 55%)'); s.addColorStop(0.45, 'rgb(0 0 0 / 22%)'); s.addColorStop(1, 'rgb(0 0 0 / 0%)');
    g.fillStyle = s; g.fillRect(-1, -1, 2, 2); g.restore();
  }
}
