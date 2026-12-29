// The 3D mirror: draws the person and what they wear, and lets a finger turn, move and zoom them.
import * as THREE from 'three';
import { type BodyData, readBody } from './body';
import type { FacePhoto } from './facephoto';
import { Figure, picTexture } from './figure';
import { Hair, type HairMesh } from './hair';
import type { V3 } from './math';
import type { Look } from './outfit';
import type { Pic, RGB } from './pixels';
import { clothPainter, type Drawer, Plain } from './plain';

export interface Person { P: Float32Array; basics: Parameters<Figure['setRest']>[1]; uv?: Float32Array | undefined; show?: Float32Array | undefined; hair: HairMesh; eyeSize: number; height: number }
export interface Colours { skin: RGB; hair: RGB; iris: RGB; face?: FacePhoto | undefined; scalp: number }
export type Cloth = { front: Pic; back?: Pic | undefined };
type View = 'body' | 'face' | 'feet';

const FOV = 24;
/** The colour of cloth whose picture is missing. */
const BARE: RGB = [0.0103, 0.0086, 0.0075];
export class Stage {
  readonly canvas = document.createElement('canvas');
  private r: Drawer; readonly plain: boolean; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(FOV, 1, 10, 3000);
  private turn = new THREE.Group(); private fig: Figure; private hair = new Hair(); private worn = new THREE.Group(); private shoes = new THREE.Group();
  private tex = new Map<string, { front: THREE.Texture; back?: THREE.Texture }>(); private face?: THREE.Texture;
  private key: THREE.DirectionalLight; private floor: THREE.Mesh;
  private tall = 172; private lift = 0; private eyeY = 160; private eyeSize = 1.3;
  // Where the view is, and where it is going.
  private at = { a: 0.35, y: 88, d: 480, tilt: 0.03 }; private to = { ...this.at }; private view: View = 'body';
  private frame = 0; private size = [0, 0]; private host: HTMLElement | null = null; private watch: ResizeObserver;
  private still = window.matchMedia('(prefers-reduced-motion: reduce)');
  onView?: (v: View) => void;
  /** Called when the phone took the 3D drawing away and did not give it back. */
  onLost?: () => void;
  private gone = false;

  constructor(raw: ArrayBuffer) {
    const D: BodyData = readBody(raw.slice(0));
    // A canvas keeps the first kind of drawing asked of it, so 3D graphics are tried on a spare one first.
    const probe = document.createElement('canvas'), gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.plain = !gl;
    if (gl) {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
      r.setClearColor(0, 0); r.toneMapping = THREE.NoToneMapping;
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.r = r;
    } else { this.r = new Plain(this.canvas); this.r.setPixelRatio(1.5); }
    this.fig = new Figure(D);
    this.turn.add(this.fig.group, this.hair.mesh, this.worn, this.shoes); this.turn.visible = false;
    this.scene.add(this.turn, new THREE.HemisphereLight(0xffffff, 0x9a938c, 1.75));
    this.key = new THREE.DirectionalLight(0xffffff, 1.75); this.key.position.set(130, 260, 260); this.key.target.position.set(0, 90, 0); this.key.castShadow = true;
    const c = this.key.shadow.camera; c.left = -90; c.right = 90; c.top = 130; c.bottom = -120; c.near = 50; c.far = 700;
    this.key.shadow.mapSize.set(1536, 1536); this.key.shadow.radius = 5; this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 1.1;
    const rim = new THREE.DirectionalLight(0xfff1e4, 0.7); rim.position.set(-180, 200, -220);
    this.scene.add(this.key, this.key.target, rim);
    this.floor = this.makeFloor(); this.scene.add(this.floor);
    this.canvas.className = 'block h-full w-full touch-none select-none outline-none';
    this.canvas.tabIndex = 0; this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'You in 3D. Drag to turn, pinch to zoom. Arrow keys turn and move, plus and minus zoom.');
    this.fingers(); this.canvas.addEventListener('keydown', this.keys);
    this.canvas.addEventListener('webglcontextlost', () => { this.gone = true; setTimeout(this.back, 2500); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.gone = false; this.draw(); });
    document.addEventListener('visibilitychange', this.shown);
    this.watch = new ResizeObserver(() => this.fit());
  }
  /** A soft pool of shadow under the feet. */
  private makeFloor(): THREE.Mesh {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    if (g) { const q = g.createRadialGradient(64, 64, 4, 64, 64, 62); q.addColorStop(0, 'rgb(0 0 0 / 55%)'); q.addColorStop(0.45, 'rgb(0 0 0 / 22%)'); q.addColorStop(1, 'rgb(0 0 0 / 0%)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(105, 80), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.4;
    return m;
  }
  private back = () => { if (this.gone && !document.hidden) { this.gone = false; this.onLost?.(); } };
  private shown = () => { if (!document.hidden) { this.draw(); if (this.gone) setTimeout(this.back, 1500); } };
  /** Lets go of everything, for when another stage takes over. */
  dispose() {
    this.gone = false; delete this.onLost; delete this.onView; cancelAnimationFrame(this.frame); this.frame = 1; this.watch.disconnect(); this.canvas.remove(); this.host = null;
    document.removeEventListener('visibilitychange', this.shown);
    for (const k of [...this.tex.keys()]) this.dropCloth(k);
    this.face?.dispose(); if (this.r instanceof THREE.WebGLRenderer) this.r.dispose();
  }
  /** Lets go of the pictures of clothes that are not in `keep`. */
  keepCloths(keep: Set<string>) { for (const k of [...this.tex.keys()]) if (!keep.has(k)) this.dropCloth(k); }
  mount(host: HTMLElement) { this.host = host; host.append(this.canvas); this.watch.disconnect(); this.watch.observe(host); this.fit(); }
  unmount(host: HTMLElement) { if (this.host === host) { this.watch.disconnect(); this.canvas.remove(); this.host = null; } }
  private fit() {
    const h = this.host; if (!h) return;
    const w = h.clientWidth, t = h.clientHeight;
    if (!w || !t) return;
    if (w !== this.size[0] || t !== this.size[1]) { this.size = [w, t]; this.r.setSize(w, t, false); this.cam.aspect = w / t; this.cam.updateProjectionMatrix(); if (this.view === 'body') this.look('body', true); }
    this.draw();
  }
  /** Distance that fits so many cm of height, and of width, in the picture. */
  private far(h: number, w: number) { const t = Math.tan((FOV * Math.PI) / 360); return Math.max(h / 2 / t, w / 2 / t / Math.max(this.cam.aspect, 0.2)); }
  look(v: View, now = false) {
    this.view = v; this.onView?.(v);
    const H = this.tall + this.lift, whole = this.far(H * 1.1, 74);
    if (v === 'body') Object.assign(this.to, { y: H * 0.5, d: whole, tilt: 0.03 });
    else if (v === 'face') Object.assign(this.to, { y: this.eyeY - 4, d: this.far(44, 36), a: Math.abs(Math.sin(this.to.a)) > 0.6 ? 0.25 : this.to.a, tilt: 0.02 });
    else Object.assign(this.to, { y: 14, d: this.far(46, 56), tilt: 0.14 });
    if (now) Object.assign(this.at, this.to);
    this.draw();
  }
  turnTo(a: number) { this.to.a = a; this.draw(); }
  /** Quarter turns for people who would rather press than drag. */
  spin(by: number) { this.to.a += by; this.draw(); }
  private limit() {
    const near = this.far(26, 20), far = this.far((this.tall + this.lift) * 1.25, 80);
    this.to.d = Math.min(Math.max(this.to.d, near), far);
    const H = this.tall + this.lift, room = Math.tan((FOV * Math.PI) / 360) * this.to.d, free = Math.max(H * 0.55 - room, 0);
    this.to.y = Math.min(Math.max(this.to.y, H * 0.5 - free), H * 0.5 + free);
  }
  private keys = (e: KeyboardEvent) => {
    const k = { ArrowLeft: [-0.3, 0, 1], ArrowRight: [0.3, 0, 1], ArrowUp: [0, 8, 1], ArrowDown: [0, -8, 1], '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18] }[e.key];
    if (!k) return;
    e.preventDefault(); this.to.a += k[0]!; this.to.y += k[1]!; this.to.d *= k[2]!; this.limit(); this.draw();
  };
  private fingers() {
    const pts = new Map<number, [number, number]>(); let gap = 0, tapAt = 0, moved = 0;
    const el = this.canvas, span = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); gap = span(); moved = 0; });
    el.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      const cm = (2 * Math.tan((FOV * Math.PI) / 360) * this.at.d) / Math.max(this.size[1]!, 1);
      if (pts.size > 1) { const g = span(); if (gap > 0 && g > 0) this.to.d *= gap / g; gap = g; this.to.y += (dy * cm) / 2; this.to.a += dx * 0.004; } else { this.to.a += dx * 0.011; this.to.y += dy * cm; }
      this.limit(); Object.assign(this.at, { a: this.to.a, y: this.to.y, d: this.to.d }); this.draw();
    });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      gap = span();
      if (e.type === 'pointerup' && moved < 8 && !pts.size) { if (e.timeStamp - tapAt < 320) { this.look(this.view === 'body' ? 'face' : 'body'); tapAt = 0; } else tapAt = e.timeStamp; }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.to.d *= Math.exp(e.deltaY * 0.0012); this.limit(); this.draw(); }, { passive: false });
  }
  /** Draws on the next frame, and keeps drawing only while the view is still moving. */
  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const k = this.still.matches ? 1 : this.plain ? 0.5 : 0.16; let go = false;
      for (const q of ['a', 'y', 'd', 'tilt'] as const) { const g = this.to[q] - this.at[q]; if (Math.abs(g) > (q === 'a' || q === 'tilt' ? 0.002 : 0.05)) { this.at[q] += g * k; go = true; } else this.at[q] = this.to[q]; }
      this.paint();
      if (go) this.draw();
    });
  }
  private paint() {
    if (!this.host) return;
    const { a, y, d, tilt } = this.at;
    this.turn.rotation.y = a;
    this.cam.position.set(0, y + d * tilt, d); this.cam.lookAt(0, y, 0);
    this.r.render(this.scene, this.cam);
  }
  setPerson(p: Person, c: Colours) {
    this.tall = p.height; this.eyeSize = p.eyeSize;
    this.fig.setRest(p.P, p.basics);
    this.face?.dispose(); this.face = undefined;
    const f = c.face;
    if (f && p.uv && p.show) { this.face = picTexture(f.pic); this.fig.look({ photo: this.face, map: f.map, uv: p.uv, show: p.show, skin: c.skin, iris: c.iris }); } else this.fig.look({ skin: c.skin, iris: c.iris });
    this.hair.set(p.hair, c.hair); this.fig.setScalp(p.hair.scalp, c.hair, c.scalp);
  }
  hasCloth(key: string) { return this.tex.has(key); }
  /** Clothes that are on already change with it. */
  setCloth(key: string, c: Cloth) {
    this.dropCloth(key);
    const t = (p: Pic) => { const q = picTexture(p); q.generateMipmaps = true; q.minFilter = THREE.LinearMipmapLinearFilter; q.anisotropy = Math.min(4, this.r.capabilities.getMaxAnisotropy()); return q; };
    this.tex.set(key, { front: t(c.front), ...(c.back ? { back: t(c.back) } : {}) });
    const now = this.tex.get(key)!; let on = false;
    for (const m of this.worn.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) if (m.userData.key === key) { const map = (m.userData.back && now.back) || now.front; m.material.map = map; m.material.color.set(0xffffff); m.material.needsUpdate = true; m.userData.plain = clothPainter(map, BARE); on = true; }
    if (on) this.draw();
  }
  dropCloth(key: string) { const t = this.tex.get(key); t?.front.dispose(); t?.back?.dispose(); this.tex.delete(key); }
  private clear(g: THREE.Group) { for (const m of [...g.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) { m.geometry.dispose(); m.material.dispose(); g.remove(m); } }
  /** Shows a worked-out outfit. `key` gives the picture that belongs to an item. */
  setLook(L: Look, key: (id: string) => string, bottoms: boolean) {
    const R = L.head, M = new THREE.Matrix4().set(R[0]!, R[1]!, R[2]!, 0, R[4]!, R[5]!, R[6]!, 0, R[8]!, R[9]!, R[10]!, 0, 0, 0, 0, 1);
    this.lift = L.tall; this.eyeY = (L.eyes[0][1] + L.eyes[1][1]) / 2;
    this.fig.setBand(L.covers, bottoms); this.fig.setPose(L.Q, L.eyes as [V3, V3], this.eyeSize, M); this.fig.setHidden(L.hidden, L.hiddenBasics);
    this.hair.mesh.matrix.set(R[0]!, R[1]!, R[2]!, R[3]!, R[4]!, R[5]!, R[6]!, R[7]!, R[8]!, R[9]!, R[10]!, R[11]!, 0, 0, 0, 1); this.hair.mesh.matrixWorldNeedsUpdate = true;
    this.clear(this.worn); this.clear(this.shoes);
    const add = (to: THREE.Group, c: { pos: Float32Array; nor: Float32Array; uv: Float32Array }, tri: number[], map: THREE.Texture | null, rough: number, of?: { key: string; back: boolean }) => {
      if (!tri.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(c.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2)); g.setIndex(tri);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: rough, side: THREE.DoubleSide, ...(map ? {} : { color: 0x1a1715 }) }));
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.plain = clothPainter(map, BARE); Object.assign(m.userData, of); to.add(m);
    };
    for (const c of L.clothes) {
      const t = this.tex.get(key(c.id)), a: number[] = [], b: number[] = [];
      for (let i = 0; i < c.tri.length; i += 3) { const v = [c.tri[i]!, c.tri[i + 1]!, c.tri[i + 2]!]; if (v.every((q) => c.hide[q])) continue; (c.back[v[0]!] ? b : a).push(...v); }
      const k = key(c.id); add(this.worn, c, a, t?.front ?? null, 0.9, { key: k, back: false }); add(this.worn, c, b, t?.back ?? t?.front ?? null, 0.9, { key: k, back: true });
    }
    const s = L.shoes;
    if (s) { const a: number[] = [], b: number[] = []; for (let i = 0; i < s.tri.length; i += 3) { const v = [s.tri[i]!, s.tri[i + 1]!, s.tri[i + 2]!]; (s.sole[v[0]!] === 2 ? b : a).push(...v); } add(this.shoes, s, a, this.tex.get(key(s.id))?.front ?? null, 0.6); add(this.shoes, s, b, null, 0.9); }
    this.turn.visible = true;
    if (this.view === 'body') this.look('body'); else this.draw();
  }
  /** A picture of the outfit from the front, on a plain ground. */
  async snap(w: number, h: number, ground: [string, string], a = 0.25, caption = ''): Promise<Blob> {
    const keep = { ...this.at }, old = [...this.size] as [number, number], ratio = this.r.getPixelRatio(), asp = this.cam.aspect;
    this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const H = this.tall + this.lift; Object.assign(this.at, { a, y: H * 0.5, d: this.far(H * 1.12, 80), tilt: 0.03 });
    this.turn.rotation.y = a; this.cam.position.set(0, this.at.y + this.at.d * 0.03, this.at.d); this.cam.lookAt(0, this.at.y, 0); this.r.render(this.scene, this.cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (g) {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, ground[0]); q.addColorStop(1, ground[1]); g.fillStyle = q; g.fillRect(0, 0, w, h); g.drawImage(this.canvas, 0, 0, w, h);
      if (caption) { g.fillStyle = 'rgb(0 0 0 / 60%)'; g.font = `600 ${Math.round(h / 45)}px Manrope, system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(caption, w / 2, h - h / 45); }
    }
    Object.assign(this.at, keep); this.r.setPixelRatio(ratio); this.cam.aspect = asp; this.cam.updateProjectionMatrix();
    if (old[0]) this.r.setSize(old[0], old[1], false);
    this.paint(); this.draw();
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/jpeg', 0.9));
  }
}
