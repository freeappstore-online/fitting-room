// Points on a picture that can be dragged, or moved with the arrow keys, with a magnifier while one is held.
import { type PointerEvent as Press, type ReactNode, useId, useRef, useState } from 'react';
import type { P2 } from '../engine/pattern';

/** `picture` is drawn in a box of w by h, `lines` over it. `sky` says which points get the second colour. */
export function Handles({ w, h, points, name, sky, picture, lines, hint, onMove, onHold }: { w: number; h: number; points: [string, P2][]; name: (k: string) => string; sky?: (k: string) => boolean; picture: ReactNode; lines: ReactNode; hint: string; onMove: (k: string, p: P2) => void; onHold?: () => void }) {
  const svg = useRef<SVGSVGElement>(null), [held, setHeld] = useState<string | null>(null), [seen, setSeen] = useState<string | null>(null), off = useRef<P2>([0, 0]), id = useId();
  const pad = Math.max(w, h) * 0.07, unit = Math.max(w, h) / 100;
  const spot = (e: Press): P2 => { const s = svg.current, m = s?.getScreenCTM(); if (!s || !m) return [0, 0]; const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [q.x, q.y]; };
  const put = (k: string, p: P2) => onMove(k, [Math.min(Math.max(p[0], 0), w), Math.min(Math.max(p[1], 0), h)]);
  const now = held ?? seen, at = held ? points.find(([k]) => k === held)?.[1] : undefined, zoom = 3, R = unit * 17;
  // The magnifier sits in the corner away from the finger.
  const lx = at && at[0] < w / 2 ? w + pad - R - unit : -pad + R + unit, ly = -pad + R + unit;
  return (
    <div>
      <svg ref={svg} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} className="max-h-[56svh] w-full touch-none rounded-2xl bg-panel">
        {picture}{lines}
        {points.map(([k, p]) => (
          <g key={k} role="button" tabIndex={0} aria-label={`${name(k)}. Arrow keys move it.`} className="cursor-grab touch-none outline-none" onFocus={() => setSeen(k)}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const q = spot(e); off.current = [p[0] - q[0], p[1] - q[1]]; setHeld(k); setSeen(k); onHold?.(); }}
            onPointerMove={(e) => { if (held === k) { const q = spot(e); put(k, [q[0] + off.current[0], q[1] + off.current[1]]); } }} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}
            onKeyDown={(e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); put(k, [p[0] + d[0]! * unit, p[1] + d[1]! * unit]); } }}>
            <circle cx={p[0]} cy={p[1]} r={unit * 6} fill="transparent" /><circle cx={p[0]} cy={p[1]} r={unit * (now === k ? 2.4 : 1.8)} className={`stroke-paper ${sky?.(k) ? 'fill-sky' : 'fill-accent'}`} strokeWidth={unit * 0.6} />
          </g>))}
        {at && <g pointerEvents="none"><clipPath id={`${id}z`}><circle cx={lx} cy={ly} r={R} /></clipPath><g clipPath={`url(#${id}z)`}><rect x={lx - R} y={ly - R} width={2 * R} height={2 * R} className="fill-paper" /><g transform={`translate(${lx - at[0] * zoom} ${ly - at[1] * zoom}) scale(${zoom})`}>{picture}{lines}</g></g><circle cx={lx} cy={ly} r={R} fill="none" className="stroke-accent" strokeWidth={unit * 0.6} /><circle cx={lx} cy={ly} r={unit * 0.9} className="fill-accent" /></g>}
      </svg>
      <p className="mt-2 min-h-10 text-sm" aria-live="polite">{now ? name(now) : hint}</p>
    </div>
  );
}
