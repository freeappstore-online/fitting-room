// Step one of a scan: say what is clothing and what is background.
import { type PointerEvent as Press, useEffect, useRef, useState } from 'react';
import { Spinner } from '@freeappstore/sdk/ui';
import { cutAt, cutItem } from '../app/cutout';
import { Button, IconButton, Notice, says } from './bits';

type Tool = 'plus' | 'minus' | 'paint' | 'rub';
const HELP: Record<Tool, string> = { plus: 'Tap a part that is missing.', minus: 'Tap a part that should not be there.', paint: 'Rub over cloth that is missing.', rub: 'Rub over background to take it away.' };
export type Shape = Uint8Array;
export function Cutter({ photo, first, onDone }: { photo: HTMLCanvasElement; first: Shape | null; onDone: (m: Shape) => void }) {
  const W = photo.width, H = photo.height, canvas = useRef<HTMLCanvasElement>(null), shape = useRef<Shape>(first ?? new Uint8Array(W * H)), past = useRef<Shape[]>([]), last = useRef<[number, number] | null>(null);
  const [tool, setTool] = useState<Tool>('plus'), [busy, setBusy] = useState(!first), [bad, setBad] = useState(''), [steps, setSteps] = useState(0), [size, setSize] = useState(1), [some, setSome] = useState(!!first);
  const paint = () => {
    const c = canvas.current, g = c?.getContext('2d'); if (!g) return;
    g.drawImage(photo, 0, 0);
    // What stays is shown as it is; the rest fades towards a flat tint, with a bright line between them.
    const d = g.getImageData(0, 0, W, H), p = d.data, m = shape.current;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const on = m[i]! > 127, q = i * 4;
      if (!on) { p[q] = p[q]! * 0.28 + 105; p[q + 1] = p[q + 1]! * 0.28 + 92; p[q + 2] = p[q + 2]! * 0.28 + 96; }
      const w = W > 900 ? 2 : 1;
      if (on && (x < w || y < w || x >= W - w || y >= H - w || m[i - w]! < 128 || m[i + w]! < 128 || m[i - W * w]! < 128 || m[i + W * w]! < 128)) { p[q] = 255; p[q + 1] = 60; p[q + 2] = 110; }
    }
    g.putImageData(d, 0, 0);
  };
  const keep = () => { past.current.push(shape.current.slice()); if (past.current.length > 8) past.current.shift(); setSteps(past.current.length); };
  const tap = async (x: number, y: number, add: boolean, fresh = false) => {
    setBusy(true); setBad('');
    try {
      const f = await (fresh ? cutItem(photo) : cutAt(photo, x, y));
      if (!fresh) keep();
      const m = shape.current; let n = 0;
      for (let j = 0, i = 0; j < H; j++) { const v = Math.min(Math.floor(((j + 0.5) * f.h) / H), f.h - 1) * f.w; for (let k = 0; k < W; k++, i++) { const a = f.data[v + Math.min(Math.floor(((k + 0.5) * f.w) / W), f.w - 1)]! * 255; if (add) m[i] = Math.max(m[i]!, a); else m[i] = Math.min(m[i]!, 255 - a); if (m[i]! > 127) n++; } }
      setSome(n > W * H * 0.004);
      if (n <= W * H * 0.004) setBad('Nothing was found there. Tap the middle of the item.');
    } catch (e) { setBad(`The cutting tool could not run. You can still rub over the item with the brush. ${says(e)}`); }
    paint(); setBusy(false);
  };
  useEffect(() => { paint(); if (!first) void tap(0.5, 0.5, true, true); }, []); // eslint-disable-line
  const where = (e: Press): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const dab = (to: [number, number], width: number) => {
    const a = last.current ?? to, r = ((size === 0 ? 9 : size === 1 ? 18 : 36) * W) / Math.max(width, 1), v = tool === 'paint' ? 255 : 0, m = shape.current, n = Math.max(1, Math.ceil(Math.hypot(to[0] - a[0], to[1] - a[1]) / (r / 2)));
    for (let s = 0; s <= n; s++) { const x = a[0] + ((to[0] - a[0]) * s) / n, y = a[1] + ((to[1] - a[1]) * s) / n; for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r) m[j * W + i] = v; }
    last.current = to; setSome(true);
  };
  const raf = useRef(0), later = () => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; paint(); }); };
  const rub = tool === 'paint' || tool === 'rub';
  return (
    <div>
      <p className="text-sm">{busy ? 'Finding the edges…' : some ? `The bright line should follow the item. ${HELP[tool]}` : HELP[tool]}</p>
      <div className="relative mt-2 rounded-2xl bg-panel">
        <canvas ref={canvas} width={W} height={H} role="img" aria-label="Your photo with the item's outline" className={`mx-auto block h-auto max-h-[56svh] w-auto max-w-full rounded-2xl ${rub ? 'touch-none' : ''} ${busy ? 'opacity-70' : 'cursor-crosshair'}`}
          onPointerDown={(e) => { if (busy) return; if (rub) { e.currentTarget.setPointerCapture(e.pointerId); keep(); last.current = null; dab(where(e), e.currentTarget.clientWidth); later(); } }}
          onPointerMove={(e) => { if (rub && last.current && e.buttons) { dab(where(e), e.currentTarget.clientWidth); later(); } }}
          onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}
          onClick={(e) => { if (busy || rub) return; const r = e.currentTarget.getBoundingClientRect(); void tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, tool === 'plus'); }} />
        {busy && <div className="absolute inset-0 flex items-center justify-center"><Spinner size={32} /></div>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-1">
        <div role="group" aria-label="Tools" className="flex gap-1"><IconButton icon="tapPlus" label="Tap to add a part" on={tool === 'plus'} onClick={() => setTool('plus')} /><IconButton icon="tapMinus" label="Tap to remove a part" on={tool === 'minus'} onClick={() => setTool('minus')} /><IconButton icon="brush" label="Brush to add" on={tool === 'paint'} onClick={() => setTool('paint')} /><IconButton icon="erase" label="Brush to remove" on={tool === 'rub'} onClick={() => setTool('rub')} /></div>
        <IconButton icon="undo" label="Undo" disabled={!steps || busy} onClick={() => { const p = past.current.pop(); if (p) { shape.current = p; setSteps(past.current.length); setSome(p.some((v) => v > 127)); paint(); } }} />
      </div>
      {rub && <div role="group" aria-label="Brush size" className="mt-1 flex gap-1">{['Small', 'Medium', 'Large'].map((n, i) => <button key={n} type="button" aria-pressed={size === i} onClick={() => setSize(i)} className={`min-h-11 cursor-pointer rounded-full px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent ${size === i ? 'bg-accent-soft font-semibold text-accent-deep' : ''}`}>{n}</button>)}</div>}
      {bad && <div className="mt-2"><Notice tone="bad">{bad}</Notice></div>}
      <Button tone="main" className="mt-3 w-full" disabled={busy || !some} onClick={() => onDone(shape.current)}>The outline is right</Button>
    </div>
  );
}
