// A garment from one close-up: pick what it is, photograph the material, put the square on a clean part of it.
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, Spinner } from '@freeappstore/sdk/ui';
import { picture, useData } from '../app/data';
import { ask } from '../app/engine';
import { makeFrom, square, SWATCHES, WIDE } from '../app/make';
import { mirror } from '../app/mirror';
import { blobOf, canvasFrom, openPhoto } from '../app/pics';
import { cmPerPx, type TypeId, typeOf } from '../app/types';
import { type Swatch, SWATCH_CM } from '../engine/swatches';
import { pwa } from '../fas-capabilities/pwa';
import { Button, Notice, PhotoButton, says, Slide } from './bits';
import { TypePicker } from './Details';
import type { Go } from './MirrorScreen';

interface Spot { x: number; y: number; size: number }
/** Keeps the square inside the photo. */
const inside = (s: Spot, w: number, h: number): Spot => { const size = Math.min(s.size, w, h); return { size, x: Math.min(Math.max(s.x, 0), w - size), y: Math.min(Math.max(s.y, 0), h - size) }; };

export function Fabric({ go, again, where }: { go: Go; again?: string | undefined; where: ReactNode }) {
  const old = useData().items.find((i) => i.id === again), [type, setType] = useState<TypeId | undefined>(), kind = type ?? (old && typeOf(old.type).kind !== 'shoe' ? old.type : undefined);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [spot, setSpot] = useState<Spot>({ x: 0, y: 0, size: 1 }), [scale, setScale] = useState(0.1), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [thumbs, setThumbs] = useState<Partial<Record<Swatch, string>>>({});
  useEffect(() => (photo ? pwa?.addBusyGuard(() => true) : undefined), [photo]);
  useEffect(() => { window.scrollTo(0, 0); }, [photo]);
  const ready = !!kind && !photo;
  useEffect(() => {
    if (!ready) return;
    let on = true;
    void (async () => { for (const s of SWATCHES) { const p = await ask('swatch', { kind: s.id, n: 160 }); if (!on) return; const u = canvasFrom(p).toDataURL('image/jpeg', 0.8); setThumbs((t) => ({ ...t, [s.id]: u })); } })().catch((e: unknown) => console.warn(e));
    return () => { on = false; };
  }, [ready]);
  const run = async (word: string, f: () => Promise<void>) => { setBusy(word); setBad(''); try { await f(); } catch (e) { setBad(says(e)); } setBusy(''); };
  /** `cm` is the real size of one of its pixels, where that is known. A close-up is taken to show about 28 cm. */
  const open = (b: Blob, share = 0.7, cm?: number) => run('Opening the photo', async () => {
    const c = await openPhoto(b, 2048), size = Math.round(Math.min(c.width, c.height) * share);
    setSpot(inside({ x: (c.width - size) / 2, y: (c.height - size) / 2, size }, c.width, c.height)); setScale(cm ?? 28 / Math.min(c.width, c.height)); setPhoto(c);
  });
  const make = (fabric: HTMLCanvasElement | Swatch, wide: number) => run('Making it from the fabric', async () => { const id = await makeFrom(fabric, kind!, wide, old?.id); go(`/make/${id}`); });
  const title = old ? `Make ${old.name} again` : 'Add clothes';
  const status = busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>, trouble = bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>;
  if (photo) return (
    <div>
      <PageHeader title={title} />
      <p className="mb-3 text-sm">Move the square to a part with only the fabric: no seams, buttons or background. Shadows and a slight tilt are evened out.</p>
      <SquarePicker photo={photo} spot={spot} onMove={(s) => setSpot(inside(s, photo.width, photo.height))} />
      <div className="mt-3"><Slide label="Size of the square" says={`${Math.round((spot.size / Math.min(photo.width, photo.height)) * 100)}%`} min={Math.min(120, Math.min(photo.width, photo.height))} max={Math.min(photo.width, photo.height)} value={spot.size} onMove={(size) => setSpot((o) => inside({ size, x: o.x + (o.size - size) / 2, y: o.y + (o.size - size) / 2 }, photo.width, photo.height))} ends={['Small', 'All of the photo']} /></div>
      <p className="mt-2 text-sm text-muted">For stripes, checks and prints, have the pattern in it at least twice.</p>
      <Button tone="main" className="mt-4 w-full" disabled={!!busy} onClick={() => void make(square(photo, spot.x, spot.y, spot.size), Math.min(Math.max(Math.round(spot.size * scale * 10) / 10, WIDE[0]), WIDE[1]))}>{busy || 'Make it and put it on'}</Button>
      {trouble}
      <Button tone="quiet" className="mt-2" disabled={!!busy} onClick={() => { setPhoto(null); setBad(''); }}>Use another photo</Button>
    </div>
  );
  return (
    <div>
      <PageHeader title={title} />
      {!old && where}
      {old && !old.made && <p className="text-sm">The new pictures take the place of its scan.</p>}
      <h2 className="mt-5 text-xl font-bold">What is it?</h2>
      <div className="mt-3"><TypePicker shoes={false} value={kind} onPick={setType} /></div>
      {kind && <>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-[0.95rem]">
          <li>Hold the phone about 30 cm away, straight above or in front of the fabric.</li>
          <li>It can hang, lie in a heap or be on you. One smooth patch is enough.</li>
          <li>Any light will do, as long as the colours look right.</li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" disabled={!!busy} onFiles={(f) => void open(f[0]!)}>Photograph the fabric</PhotoButton><PhotoButton disabled={!!busy} onFiles={(f) => void open(f[0]!)}>Choose a photo</PhotoButton>{old && !old.made && <Button disabled={!!busy} onClick={() => void picture(`${old.id}:front`).then((b) => (b ? open(blobOf(b), 0.35, cmPerPx(old, mirror().reading ?? { chest: 96, waist: 80, hips: 98 })) : setBad('Its photo is missing on this device. Take a new one.')))}>Use the photo it has</Button>}</div>
        <p className="mt-3 text-sm text-muted">The photo stays on this device.</p>
        <h3 className="mt-5 text-sm font-semibold">Or try a sample fabric</h3>
        <div className="mt-2 flex flex-wrap gap-3">{SWATCHES.map((s) => <button key={s.id} type="button" disabled={!!busy} onClick={() => void make(s.id, SWATCH_CM[s.id])} className="w-16 cursor-pointer rounded-xl text-center text-xs outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default disabled:opacity-50"><span className="block size-16 overflow-hidden rounded-xl border border-line-strong bg-panel">{thumbs[s.id] && <img src={thumbs[s.id]} alt="" className="size-full object-cover" />}</span><span className="mt-1 block">{s.label}</span></button>)}</div>
      </>}
      {status}{trouble}
    </div>
  );
}
function SquarePicker({ photo, spot, onMove }: { photo: HTMLCanvasElement; spot: Spot; onMove: (s: Spot) => void }) {
  const url = useMemo(() => photo.toDataURL('image/jpeg', 0.85), [photo]), svg = useRef<SVGSVGElement>(null), from = useRef<{ x: number; y: number } | null>(null), { width: w, height: h } = photo;
  const at = (e: PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h }; };
  const down = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e), hit = p.x > spot.x && p.x < spot.x + spot.size && p.y > spot.y && p.y < spot.y + spot.size, s = hit ? spot : { ...spot, x: p.x - spot.size / 2, y: p.y - spot.size / 2 };
    if (!hit) onMove(s);
    from.current = { x: p.x - s.x, y: p.y - s.y };
  };
  const move = (e: PointerEvent) => { const f = from.current; if (!f) return; const p = at(e); onMove({ ...spot, x: p.x - f.x, y: p.y - f.y }); };
  const step = (e: KeyboardEvent) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); onMove({ ...spot, x: spot.x + (d[0]! * w) / 40, y: spot.y + (d[1]! * h) / 40 }); };
  return (
    <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="mx-auto max-h-[52svh] max-w-full touch-none rounded-2xl select-none" onPointerDown={down} onPointerMove={move} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
      <image href={url} width={w} height={h} />
      <path d={`M0 0H${w}V${h}H0ZM${spot.x} ${spot.y}v${spot.size}h${spot.size}v${-spot.size}Z`} className="fill-ink opacity-50" />
      <rect x={spot.x} y={spot.y} width={spot.size} height={spot.size} tabIndex={0} role="button" aria-label="The square on the fabric. Move it with the arrow keys." onKeyDown={step} fill="transparent" stroke="white" strokeWidth={3} vectorEffect="non-scaling-stroke" className="cursor-move outline-none focus-visible:stroke-accent" />
    </svg>
  );
}
