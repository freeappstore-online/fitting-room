// Dresses the figure in a whole outfit, inner layers first, and hands back plain arrays to draw.
import { type BodyData, build, type Fitted, type Pose, POSES, Tape } from './body';
import { carry, covered, dummy, type Dummy, type Fitting, type Layer, posed, type Posed, pushUp, putOn, settle, type Worn } from './cloth';
import { buried, flat, inside as within, pressed, under } from './layers';
import { normals as normalsOf, type V3 } from './math';
import { type Field } from './sdf';
import { type Limb, limbOf, limbs, type Skin, spread, tucked } from './poke';
import { type Fault, makePattern, type Kind, type Marks, Misfit, type P2, type Pattern } from './pattern';
import { makeShoe, type Shoe } from './shoes';

export interface GarmentShape { id: string; kind: Kind; outline: P2[]; marks: Marks; w: number; h: number; cmPerPx: number }
export interface ShoeShape { id: string; outline: P2[]; w: number; h: number; toeLeft: boolean; heel?: number; open?: boolean; length: number }
export interface Wearing { shape: GarmentShape; tucked?: boolean; outer?: boolean }
export interface Drawn { id: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; tri: Uint16Array; back: Uint8Array; hide: Float32Array; report: Fitting[]; stretch: number }
export interface DrawnShoe { id: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; tri: Uint16Array; sole: Float32Array }
/** Something that could not go on, and why. */
export interface Left { id: string; why: Fault | 'other' }
export interface Look { left: Left[]; Q: Float32Array; eyes: [V3, V3]; head: Float64Array; hidden: Uint8Array; hiddenBasics: Uint8Array; clothes: Drawn[]; shoes?: DrawnShoe; covers: boolean; tall: number }

const rank = (w: Wearing) => (w.outer ? 4 : w.shape.kind === 'trousers' || w.shape.kind === 'skirt' ? 2 : w.tucked ? 1 : 3);

/** How far round a trouser leg is at its hem, cm: the wider of the two. */
const hemGirth = (p: Pattern) => { const c = p.cm, w = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 2; return Math.max(w(c.hemOutL!, c.hemInL!), w(c.hemOutR!, c.hemInR!)); };
/** The opening of each shoe: how far round it is, and which points are down inside it. */
export function collar(s: DrawnShoe): { girth: number; tuck: (X: Float32Array, i: number, leg: Field) => boolean } {
  const n = s.sole.length / 2, A = 24, feet: { x: number; z: number; Y: Float32Array; R: Float32Array }[] = []; let girth = 0;
  const way = (u: number, v: number) => Math.round(((Math.atan2(v, u) / Math.PI + 1) * A) / 2) % A;
  for (let f = 0; f < 2; f++) {
    const on: number[] = [], Y = new Float32Array(A).fill(-1), R = new Float32Array(A); let x = 0, z = 0;
    for (let i = f * n; i < (f + 1) * n; i++) if (s.sole[i] === 2) on.push(i * 3);
    if (on.length < 6) continue;
    for (const i of on) { x += s.pos[i]! / on.length; z += s.pos[i + 2]! / on.length; }
    for (const i of on) { const u = s.pos[i]! - x, v = s.pos[i + 2]! - z, a = way(u, v); Y[a] = Math.max(Y[a]!, s.pos[i + 1]!); R[a] = Math.max(R[a]!, Math.hypot(u, v)); }
    // Directions with no point of the opening take the nearest one that has.
    const full = [...Y.keys()].filter((a) => Y[a]! >= 0), far = (a: number, b: number) => Math.min(Math.abs(a - b), A - Math.abs(a - b));
    const near = [...Y.keys()].map((a) => full.reduce((p, q) => (far(q, a) < far(p, a) ? q : p)));
    let g = 0; near.forEach((q, a) => { const o = near[(a + 1) % A]!, t = (2 * Math.PI) / A; g += Math.sqrt(R[q]! ** 2 + R[o]! ** 2 - 2 * R[q]! * R[o]! * Math.cos(t)); });
    girth = Math.max(girth, g); feet.push({ x, z, Y: Float32Array.from(near, (q) => Y[q]!), R: Float32Array.from(near, (q) => R[q]!) });
  }
  const g = new Float64Array(3), at = (x: number, z: number) => { let b = feet[0]!; for (const f of feet) if (Math.hypot(x - f.x, z - f.z) < Math.hypot(x - b.x, z - b.z)) b = f; return { b, a: way(x - b.x, z - b.z), r: Math.hypot(x - b.x, z - b.z) }; };
  return {
    girth,
    /** Draws cloth in towards the opening, and tells which points are down inside the shoe. */
    tuck: (X, i, leg) => {
      if (!feet.length) return false;
      let x = X[i]!, z = X[i + 2]!; const { b, a, r } = at(x, z), up = X[i + 1]! - b.Y[a]!, most = b.R[a]! - 0.3 + Math.max(up, 0) * 0.55;
      // In small steps, stopping at the leg, or a little under it where the shoe hides both.
      if (up < 5) for (let q = r - 0.25; q > most - 0.25; q -= 0.25) {
        const k = Math.max(q, most) / r, u = b.x + (X[i]! - b.x) * k, v = b.z + (X[i + 2]! - b.z) * k;
        if (leg.at(u, X[i + 1]!, v, g) < (up < 0.4 ? -1.6 : 0.35)) break;
        x = u; z = v;
      }
      X[i] = x; X[i + 2] = z;
      return up < -0.4;
    },
  };
}

export class Dresser {
  readonly tape: Tape;
  private who!: Dummy; private rest!: Float32Array;
  private patterns = new Map<string, Pattern>(); private worn = new Map<string, Worn>(); private poses = new Map<string, Posed>(); private shoeMade = new Map<string, Shoe>();
  private of: Limb[]; private bodyLimb: Uint8Array;
  constructor(readonly D: BodyData) { this.tape = new Tape(D); this.of = limbs(D.bones); this.bodyLimb = limbOf(D.nBody, 4, D.bi, D.bw, this.of); }
  /** Sets the body: its shape, and the moves that give it the person's face. */
  person(f: { shape: Fitted['shape']; scale: number }, move?: Float32Array): Float32Array {
    this.rest = build(this.D, f);
    if (move) for (let i = 0; i < move.length; i++) this.rest[i] = this.rest[i]! + move[i]!;
    this.who = dummy(this.D, this.tape, this.rest);
    this.worn.clear(); this.poses.clear();
    return this.rest;
  }
  forget(id: string) { for (const m of [this.patterns, this.worn, this.shoeMade]) for (const k of [...m.keys()]) if (k.startsWith(id + '|')) m.delete(k); }
  private key(s: GarmentShape) { return `${s.id}|${s.kind}|${s.cmPerPx.toFixed(5)}|${Object.values(s.marks).flat().map((x) => Math.round(x)).join()}|${s.outline.length}`; }
  private pattern(s: GarmentShape) { const k = this.key(s); let p = this.patterns.get(k); if (!p) { p = makePattern(s.kind, s.outline, s.marks, s.w, s.h, s.cmPerPx); this.patterns.set(k, p); } return p; }
  private shoe(s: ShoeShape) { const k = `${s.id}|${s.length}|${s.heel}|${s.toeLeft}`; let p = this.shoeMade.get(k); if (!p) { p = makeShoe(s.outline, s.w, s.h, s); this.shoeMade.set(k, p); } return p; }

  private dressed(s: GarmentShape, p: Pattern) { const k = this.key(s); let w = this.worn.get(k); if (!w) { w = putOn(this.who, p); this.worn.set(k, w); } return w; }
  private limb(w: Worn) { return limbOf(w.m.n, 6, w.w.i, w.w.k, this.of); }
  private skin(to: Posed): Skin { return { count: this.D.nBody, Q: to.Q, N: to.N, limb: this.bodyLimb, joint: (b) => this.tape.bone(to.Q, b) }; }

  dress(clothes: Wearing[], shoes: ShoeShape | undefined, poseName = 'stand', tick: (done: number, of: number) => void = () => undefined): Look {
    const { D, tape } = this, base: Pose = POSES[poseName] ?? POSES.stand!, left: Left[] = [];
    // One item that can't be worn must not keep the others off.
    const spare = <T>(id: string, make: () => T): T | undefined => { try { return make(); } catch (e) { left.push({ id, why: e instanceof Misfit ? e.fault : 'other' }); if (!(e instanceof Misfit)) console.warn(e); return undefined; } };
    const made = shoes && spare(shoes.id, () => this.shoe(shoes));
    const foot = this.footLength(), drop = made ? Math.max(made.heel - made.fore - 0.8, 0) : 0;
    const pose: Pose = { ...base, heel: made ? (Math.asin(Math.min(drop / (foot * 0.72), 0.85)) * 180) / Math.PI : 0 };
    const lift = made ? made.fore : 0, pk = JSON.stringify([pose, lift]);
    let to = this.poses.get(pk);
    if (!to) { to = posed(this.who, pose, [], lift, false); if (this.poses.size > 3) this.poses.clear(); this.poses.set(pk, to); }
    const sleeves = (s: GarmentShape) => s.kind === 'top' || s.kind === 'dress';
    // Hands hang outside a wide coat or skirt, not in it.
    const on = clothes.flatMap((it) => { try { const p = this.pattern(it.shape), w = this.dressed(it.shape, p); return [{ X: carry(w, to!), limb: this.limb(w) }]; } catch { return []; } });
    const out = Math.round(spread(this.skin(to), on));
    if (out) { const wide: Pose = { ...pose, arm: Math.min((pose.arm ?? 0) + out, 38) }, wk = JSON.stringify([wide, lift]); to = this.poses.get(wk); if (!to) { to = posed(this.who, wide, [], lift, false); if (this.poses.size > 3) this.poses.clear(); this.poses.set(wk, to); } }
    const skinned = this.skin(to);
    const Q = to.Q, hidden = new Uint8Array(D.nBody), sink = new Float32Array(D.nBody), hiddenBasics = new Uint8Array(D.nTights);
    const list = [...clothes].sort((a, b) => rank(a) - rank(b)), total = list.length + 1;
    tick(0, total);
    const F = to.field.copy(), here: Posed = { ...to, field: F };
    let drawnShoe: DrawnShoe | undefined;
    if (made && shoes) {
      drawnShoe = this.pair(made, shoes.id, Q);
      if (!shoes.open) for (let i = 0; i < D.nBody; i++) {
        let f = 0;
        for (let k = 0; k < 4; k++) if (/foot|toe|lowerleg/.test(D.bones[D.bi[i * 4 + k]!]!)) f += D.bw[i * 4 + k]!;
        if (f > 160 && Q[i * 3 + 1]! < made.top - 1.2) hidden[i] = 1;
      }
      // Tall boots go over the trousers, everything else goes under them.
      if (made.top < 22) F.addSurface(drawnShoe.pos, drawnShoe.nor, 0, drawnShoe.pos.length / 3, 2, 1, 0);
    }
    const rim = drawnShoe && !shoes!.open && made!.top > 10.5 && made!.top < 22 ? collar(drawnShoe) : undefined;
    const tights = Q.slice(D.nBody * 3, (D.nBody + D.nTights) * 3), tightsN = normalsOf(tights, D.ttri);
    const done: { p: Pattern; w: Worn; X: Float32Array; N: Float32Array; hide: Uint8Array; id: string }[] = [];
    list.forEach((it, n) => {
      const got = spare(it.shape.id, () => {
        const p = this.pattern(it.shape), k = this.key(it.shape);
        const w = this.dressed(it.shape, p);
        tick(n + 0.5, total);
        // A hem too narrow to go over a high shoe is worn inside it: only the leg holds it, and what the shoe covers isn't drawn.
        const inside = rim && it.shape.kind === 'trousers' && hemGirth(p) < rim.girth * 1.12, at = inside ? to! : here; let s = settle(p, w, at, 60);
        for (let r = 0; r < 2 && sleeves(it.shape) && pushUp(p, w, s.X, skinned.joint); r++) s = settle(p, w, at, 45);
        if (sleeves(it.shape)) { flat(s.X, p.edge, w.m, skinned.joint('neck01'), at.field); s.N = normalsOf(s.X, w.m.tri); }
        for (const q of s.X) if (!Number.isFinite(q)) { this.worn.delete(k); throw new Error('The cloth came apart.'); }
        return { p, w, inside, ...s };
      });
      if (!got) { tick(n + 1, total); return; }
      const { p, w, X, N, inside } = got, hide = new Uint8Array(w.m.n);
      if (inside && rim) for (let i = 0; i < hide.length; i++) if (rim.tuck(X, i * 3, to!.field)) hide[i] = 1;
      const mine = new Uint8Array(D.nBody);
      covered(Q, to!.N, D.nBody, X, N, p.edge, mine, 4.4);
      tucked(skinned, { X, N, edge: p.edge, limb: this.limb(w), sleeves: sleeves(it.shape) }, mine, sink);
      // Under loose cloth too, well away from its edges; an arm in front of a coat is left alone.
      const loose = under(Q, to!.N, D.nBody, X, N, p.edge, 7), basicsUnder = under(tights, tightsN, D.nTights, X, N, p.edge, 7);
      for (let i = 0; i < mine.length; i++) { if (loose[i] && this.bodyLimb[i] !== 1 && this.bodyLimb[i] !== 2) mine[i] = 1; if (mine[i]) hidden[i] = 1; }
      for (let i = 0; i < hiddenBasics.length; i++) if (basicsUnder[i]) hiddenBasics[i] = 1;
      // Right up to the hem, so the basics can't poke through it: the skin below is painted as basics too.
      covered(tights, tightsN, D.nTights, X, N, p.edge, hiddenBasics, -1, 3.4, 3);
      tucked({ ...skinned, count: D.nTights, Q: tights, N: tightsN, limb: new Uint8Array(D.nTights) }, { X, N, edge: p.edge, limb: this.limb(w), sleeves: false }, hiddenBasics);
      if (made && made.top >= 22 && it.shape.kind === 'trousers') for (let i = 0; i < hide.length; i++) if (X[i * 3 + 1]! < made.top - 1) hide[i] = 1;
      const below = done.length ? under(Q, to!.N, D.nBody, X, N, p.edge) : mine;
      for (const d of done) { covered(d.X, d.N, d.hide.length, X, N, p.edge, d.hide, 1.4, 4); buried(d.X, d.N, d.hide, Q, to!.N, below, X, N, p.edge); within(d.X, d.N, X, N, p.edge, to!.field, d.w.m.e); d.N = normalsOf(d.X, d.w.m.tri); }
      done.push({ p, w, X, N, hide, id: it.shape.id });
      if (n < list.length - 1) { const l: Layer = { ...(it.shape.kind === 'top' ? pressed(X, N, p.edge, Q, to!.N, D.nBody) : { pos: X, nor: N }), inflate: 0.35 }; F.addSurface(l.pos, l.nor, 0, X.length / 3, 2, 1.7, l.inflate); }
      tick(n + 1, total);
    });
    const J = D.nBody + D.nTights + 2 * D.bones.length, seen = Q.slice();
    for (let i = 0; i < sink.length; i++) if (sink[i]) for (let c = 0; c < 3; c++) seen[i * 3 + c] = Q[i * 3 + c]! - to.N[i * 3 + c]! * sink[i]!;
    return {
      left, Q: seen, eyes: [tape.at(Q, J), tape.at(Q, J + 1)], head: to.M[D.bones.indexOf('head')]!, hidden, hiddenBasics, shoes: drawnShoe,
      covers: clothes.some((c) => done.some((d) => d.id === c.shape.id) && c.shape.kind !== 'trousers' && c.shape.kind !== 'skirt'), tall: lift + drop,
      clothes: done.map(({ p, w, X, N, hide, id }) => {
        const n = p.draw.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), h = new Float32Array(n);
        for (let i = 0; i < n; i++) { const s = p.draw[i]!; for (let c = 0; c < 3; c++) { pos[i * 3 + c] = X[s * 3 + c]!; nor[i * 3 + c] = N[s * 3 + c]!; } h[i] = hide[s]!; }
        let st = 0;
        for (let l = 0; l < w.m.r.length; l++) { const a = w.m.e[l * 2]! * 3, b = w.m.e[l * 2 + 1]! * 3; st += Math.hypot(X[a]! - X[b]!, X[a + 1]! - X[b + 1]!, X[a + 2]! - X[b + 2]!) / w.real[l]!; }
        return { id, pos, nor, uv: p.uv, tri: p.tri, back: p.back, hide: h, report: w.report, stretch: st / w.m.r.length };
      }),
    };
  }
  /** Where the basics go on this body. */
  basics() {
    const r = this.tape.read(this.rest), hip = this.tape.bone(this.rest, 'upperleg01.L'), knee = this.tape.bone(this.rest, 'lowerleg01.L'), sh = this.tape.bone(this.rest, 'upperarm01.L');
    return { shoulderY: r.shoulderY, crotchY: r.crotchY, shoulderX: sh[0], hem: hip[1] + (knee[1] - hip[1]) * 0.36, chestY: r.chestY, sideZ: sh[2] };
  }
  /** Foot length of the body as built, cm. */
  footLength(): number {
    const D = this.D, P = this.rest;
    let a = 1e9, b = -1e9;
    for (let i = 0; i < D.nBody; i++) if (P[i * 3 + 1]! < 5 && P[i * 3]! > 0) { a = Math.min(a, P[i * 3 + 2]!); b = Math.max(b, P[i * 3 + 2]!); }
    return b - a;
  }
  /** Stands a shoe under each foot, the right one mirrored. */
  private pair(s: Shoe, id: string, Q: Float32Array): DrawnShoe {
    const D = this.D, n = s.pos.length / 3, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), sole = new Float32Array(n * 2), tri = new Uint16Array(s.tri.length * 2);
    ([1, -1] as const).forEach((sg, f) => {
      const side = sg > 0 ? '.L' : '.R', mine: number[] = [];
      for (let i = 0; i < D.nBody; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) { const b = D.bones[D.bi[i * 4 + k]!]!; if (b.endsWith(side) && /foot|toe/.test(b)) w += D.bw[i * 4 + k]!; }
        if (w > 150) mine.push(i * 3);
      }
      // The foot's own middle and long axis, seen from above.
      const an: V3 = [0, 0, 0]; let xx = 0, xz = 0, zz = 0;
      for (const i of mine) { an[0] += Q[i]! / mine.length; an[2] += Q[i + 2]! / mine.length; }
      for (const i of mine) { const x = Q[i]! - an[0], z = Q[i + 2]! - an[2]; xx += x * x; xz += x * z; zz += z * z; }
      const turn = 0.5 * Math.atan2(2 * xz, zz - xx), tx = Math.sin(turn), tz = Math.cos(turn);
      // How far the foot reaches along its own direction.
      let lo = 1e9, hi = -1e9;
      for (const i of mine) { const u = (Q[i]! - an[0]) * tx + (Q[i + 2]! - an[2]) * tz; lo = Math.min(lo, u); hi = Math.max(hi, u); }
      const off = (lo + hi) / 2 - s.length / 2 + 0.2;
      for (let i = 0; i < n; i++) {
        const u = s.pos[i * 3]! + off, v = s.pos[i * 3 + 2]! * sg, o = (f * n + i) * 3;
        // Outside of the foot is away from the body's middle.
        pos[o] = an[0] + tx * u + tz * v; pos[o + 1] = s.pos[i * 3 + 1]!; pos[o + 2] = an[2] + tz * u - tx * v;
        uv[(f * n + i) * 2] = s.uv[i * 2]!; uv[(f * n + i) * 2 + 1] = s.uv[i * 2 + 1]!; sole[f * n + i] = s.sole[i]!;
      }
      for (let t = 0; t < s.tri.length; t += 3) { const o = f * s.tri.length + t, a = s.tri[t]! + f * n, b = s.tri[t + 1]! + f * n, c = s.tri[t + 2]! + f * n; tri[o] = a; tri[o + 1] = sg > 0 ? b : c; tri[o + 2] = sg > 0 ? c : b; }
    });
    const nor = normalsOf(pos, tri);
    return { id, pos, nor, uv, tri, sole };
  }
}
