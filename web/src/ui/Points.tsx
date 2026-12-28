// Step two of a scan: check the points where the garment meets the body.
import { type PointerEvent as Press, useId, useRef, useState } from 'react';
import { MARKS, type Kind, type Marks, type P2 } from '../engine/pattern';
import { widthMarks } from '../app/types';

const NAMES: Record<string, string> = { neck: 'neck edge, at the shoulder', neckF: 'front of the neckline', cuffTop: 'cuff, top edge', cuffBot: 'cuff, under edge', pit: 'armpit', hem: 'bottom edge', shoulder: 'shoulder edge', waist: 'waistband end', crotch: 'crotch', hemOut: 'leg opening, outside', hemIn: 'leg opening, inside' };
export const nameOf = (k: string) => (k === 'neckF' || k === 'crotch' ? NAMES[k]! : `${k.endsWith('L') ? 'Left' : 'Right'} ${NAMES[k.slice(0, -1)] ?? k}`);
/** The join lines help the eye see which points belong together. */
const LINES: Record<Kind, [string, string][]> = {
  top: [['neckL', 'neckF'], ['neckF', 'neckR'], ['cuffTopL', 'cuffBotL'], ['cuffTopR', 'cuffBotR'], ['hemL', 'hemR']], dress: [['neckL', 'neckF'], ['neckF', 'neckR'], ['cuffTopL', 'cuffBotL'], ['cuffTopR', 'cuffBotR'], ['hemL', 'hemR']],
  sleeveless: [['neckL', 'neckF'], ['neckF', 'neckR'], ['shoulderL', 'pitL'], ['shoulderR', 'pitR'], ['hemL', 'hemR']], strapdress: [['neckL', 'neckF'], ['neckF', 'neckR'], ['shoulderL', 'pitL'], ['shoulderR', 'pitR'], ['hemL', 'hemR']],
  trousers: [['waistL', 'waistR'], ['hemOutL', 'hemInL'], ['hemInR', 'hemOutR']], skirt: [['waistL', 'waistR'], ['hemL', 'hemR']],
};
export function Points({ url, w, h, outline, kind, marks, onMove }: { url: string; w: number; h: number; outline: P2[]; kind: Kind; marks: Marks; onMove: (m: Marks) => void }) {
  const svg = useRef<SVGSVGElement>(null), [held, setHeld] = useState<string | null>(null), [seen, setSeen] = useState<string | null>(null), off = useRef<P2>([0, 0]), id = useId();
  const pad = Math.max(w, h) * 0.07, unit = Math.max(w, h) / 100, wide = widthMarks(kind);
  const spot = (e: Press): P2 => { const s = svg.current, m = s?.getScreenCTM(); if (!s || !m) return [0, 0]; const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [q.x, q.y]; };
  const put = (k: string, p: P2) => onMove({ ...marks, [k]: [Math.min(Math.max(p[0], 0), w), Math.min(Math.max(p[1], 0), h)] });
  const now = held ?? seen, at = held ? marks[held] : undefined, poly = outline.map((p) => p.join(',')).join(' '), zoom = 3, R = unit * 17;
  // The magnifier sits in the corner away from the finger.
  const lx = at && at[0] < w / 2 ? w + pad - R - unit : -pad + R + unit, ly = -pad + R + unit;
  const picture = <><clipPath id={id}><polygon points={poly} /></clipPath><image href={url} width={w} height={h} clipPath={`url(#${id})`} preserveAspectRatio="none" /></>;
  return (
    <div>
      <svg ref={svg} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} className="max-h-[56svh] w-full touch-none rounded-2xl bg-panel">
        {picture}
        <polygon points={poly} fill="none" className="stroke-ink" strokeWidth={unit * 0.3} strokeOpacity="0.5" />
        {LINES[kind].map(([a, b]) => marks[a] && marks[b] && <line key={a + b} x1={marks[a][0]} y1={marks[a][1]} x2={marks[b][0]} y2={marks[b][1]} className="stroke-accent" strokeWidth={unit * 0.5} strokeDasharray={`${unit * 1.4} ${unit}`} />)}
        {MARKS[kind].map((k) => { const p = marks[k]; return p && (
          <g key={k} role="button" tabIndex={0} aria-label={`${nameOf(k)}. Arrow keys move it.`} className="cursor-grab touch-none outline-none" onFocus={() => setSeen(k)}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const q = spot(e); off.current = [p[0] - q[0], p[1] - q[1]]; setHeld(k); setSeen(k); }}
            onPointerMove={(e) => { if (held === k) { const q = spot(e); put(k, [q[0] + off.current[0], q[1] + off.current[1]]); } }} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}
            onKeyDown={(e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); put(k, [p[0] + d[0]! * unit, p[1] + d[1]! * unit]); } }}>
            <circle cx={p[0]} cy={p[1]} r={unit * 6} fill="transparent" /><circle cx={p[0]} cy={p[1]} r={unit * (now === k ? 2.4 : 1.8)} className={`stroke-paper ${wide.includes(k) ? 'fill-sky' : 'fill-accent'}`} strokeWidth={unit * 0.6} />
          </g>); })}
        {at && <g pointerEvents="none"><clipPath id={`${id}z`}><circle cx={lx} cy={ly} r={R} /></clipPath><g clipPath={`url(#${id}z)`}><rect x={lx - R} y={ly - R} width={2 * R} height={2 * R} className="fill-paper" /><g transform={`translate(${lx - at[0] * zoom} ${ly - at[1] * zoom}) scale(${zoom})`}><image href={url} width={w} height={h} preserveAspectRatio="none" clipPath={`url(#${id})`} /><polygon points={poly} fill="none" className="stroke-ink" strokeWidth={unit * 0.2} /></g></g><circle cx={lx} cy={ly} r={R} fill="none" className="stroke-accent" strokeWidth={unit * 0.6} /><circle cx={lx} cy={ly} r={unit * 0.9} className="fill-accent" /></g>}
      </svg>
      <p className="mt-2 min-h-10 text-sm" aria-live="polite">{now ? nameOf(now) : 'Drag any point that is in the wrong place. Left and right are as you see them in the picture.'}</p>
    </div>
  );
}
