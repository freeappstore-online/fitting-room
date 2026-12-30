// The first way to add clothes: pick the kind and a ready-made shape, and one photo puts its cloth on it.
import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, Spinner } from '@freeappstore/sdk/ui';
import { picture, useData } from '../app/data';
import { useFreeTools } from '../app/cutout';
import { drawing, type Fit, fitsOf, usualFit } from '../app/fits';
import { makeReady } from '../app/make';
import { blobOf, canvasOf, openPhoto } from '../app/pics';
import { type Look, lookFor, shade } from '../app/ready';
import { canPractise, practicePhoto } from '../app/samples';
import { type TypeId, typeOf } from '../app/types';
import { fill } from '../engine/pixels';
import { pwa } from '../fas-capabilities/pwa';
import { Button, Choices, Notice, PhotoButton, says } from './bits';
import { TypePicker } from './Details';
import type { Go } from './MirrorScreen';

const low = (type: TypeId) => typeOf(type).label.replace(/^(?!T-)[A-Z]/, (c) => c.toLowerCase());
/** Trousers and shorts are "them", everything else is "it". */
const it = (type: TypeId) => (type === 'trousers' || type === 'shorts' ? 'them' : 'it');

/** A scanned item on a plain ground: its saved picture carries stretched cloth all round it, which isn't meant to be seen. */
function onPlain(c: HTMLCanvasElement, line: [number, number][]) {
  const o = canvasOf(c.width, c.height), g = o.getContext('2d'); if (!g) return c;
  g.fillStyle = 'rgb(196 184 167)'; g.fillRect(0, 0, o.width, o.height); g.beginPath(); line.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip(); g.drawImage(c, 0, 0);
  return o;
}
export function ReadyMade({ go, again, where, onFabric }: { go: Go; again?: string | undefined; where: ReactNode; onFabric: () => void }) {
  const old = useData().items.find((i) => i.id === again), [picked, setType] = useState<TypeId>(), type = picked ?? (old && typeOf(old.type).kind !== 'shoe' ? old.type : undefined), [fits, setFits] = useState<Partial<Record<TypeId, string>>>({});
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [look, setLook] = useState<Look | null>(null), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), turn = useRef(0), practice = useRef(false), known = useRef<{ data: Float32Array; w: number; h: number; view: HTMLCanvasElement } | undefined>(undefined);
  const all = type ? fitsOf(type) : [], fit = type && (all.find((f) => f.id === fits[type]) ?? usualFit(type));
  useFreeTools();
  useEffect(() => (photo ? pwa?.addBusyGuard(() => true) : undefined), [photo]);
  useEffect(() => { window.scrollTo(0, 0); }, [photo]);
  useEffect(() => () => { turn.current++; }, []);
  const find = async (c: HTMLCanvasElement, t: TypeId, spot?: [number, number]) => {
    const me = ++turn.current; setBad(''); setBusy(`Looking for the ${low(t)}`);
    try { const l = await lookFor(c, t, spot, known.current); if (turn.current === me) setLook(l); } catch (e) { if (turn.current === me) { setLook(null); setBad(says(e)); } }
    if (turn.current === me) setBusy('');
  };
  const show = (c: HTMLCanvasElement, sample = false) => { practice.current = sample; setLook(null); setPhoto(c); void find(c, type!); };
  const open = async (b: Blob) => { known.current = undefined; setBusy('Opening the photo'); setBad(''); try { show(await openPhoto(b, 1280)); } catch (e) { setBad(says(e)); setBusy(''); } };
  const sample = async () => { known.current = undefined; setBusy('Laying out a sample'); setBad(''); try { show(await practicePhoto(type!), true); } catch (e) { setBad(says(e)); setBusy(''); } };
  /** A scanned item has its photo already, cut out. */
  const reuse = async () => {
    setBusy('Opening its photo'); setBad('');
    try { const b = old && await picture(`${old.id}:front`); if (!old || !b) throw new Error('Its photo is missing on this device. Take a new one.'); const c = await openPhoto(blobOf(b), 1280), k = c.width / old.w, line = old.outline.map(([x, y]): [number, number] => [x * k, y * k]); known.current = { data: fill(line, c.width, c.height), w: c.width, h: c.height, view: onPlain(c, line) }; show(c); } catch (e) { setBad(says(e)); setBusy(''); }
  };
  const pickType = (t: TypeId) => { setType(t); if (photo && t !== type) { setLook(null); void find(photo, t); } };
  const put = async () => {
    if (!look?.ready || !type || !fit) return;
    setBusy('Putting it on the shape'); setBad('');
    try { go(`/make/${await makeReady(look.ready, type, fit.ease, fit.shape, old?.id, practice.current)}`); return; } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const shapes = type && fit && <><h2 className="mt-5 text-xl font-bold">Which shape is closest?</h2><Shapes type={type} fits={all} value={fit.id} onPick={(f) => setFits((o) => ({ ...o, [type]: f.id }))} /></>;
  const status = busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>, trouble = bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>;
  const kinds = <div className="mt-3"><TypePicker shoes={false} value={type} onPick={pickType} /></div>, title = old ? `Make ${old.name} again` : 'Add clothes';
  if (photo && type && fit) return (
    <div>
      <PageHeader title={title} />
      <Lit photo={known.current?.view ?? photo} look={look} label={`Tap the ${low(type)} in the photo`} onTap={known.current ? undefined : (x, y) => void find(photo, type, [x, y])} />
      {status}
      {!busy && !bad && (!look ? <div className="mt-3"><Notice><p>The app couldn’t find the {low(type)} in this photo. Tap {it(type)}, or use another photo.</p></Notice></div>
        : !look.sure ? <div className="mt-3"><Notice><p>The app isn’t sure that the lit part is the {low(type)}. If it isn’t, tap the {low(type)} in the photo.</p></Notice></div>
          : !look.ready ? <div className="mt-3"><Notice><p>There is no clean piece of cloth in the lit part that is big enough. Go closer, or take a close-up of the cloth.</p></Notice></div>
            : known.current ? null : <p className="mt-3 text-sm">The lit part goes onto the shape. If that’s not the {low(type)}, tap {it(type)} in the photo.</p>)}
      {trouble}
      {look?.ready && !busy && <><h2 className="mt-5 text-xl font-bold">What is the cloth like?</h2><div className="mt-2"><Choices label="Cloth" options={[{ id: 'plain', label: 'Plain' }, { id: 'pattern', label: 'Has a pattern' }]} value={look.ready.plain ? 'plain' : 'pattern'} onPick={(v) => setLook((o) => (o?.ready ? { ...o, ready: { ...o.ready, plain: v === 'plain' } } : o))} /></div><p className="mt-1 text-sm">{look.ready.plain ? 'Creases are smoothed out.' : 'The pattern repeats all over.'}</p></>}
      {shapes}
      <Button tone="main" className="mt-5 w-full" disabled={!!busy || !look?.ready} onClick={() => void put()}>{busy === 'Putting it on the shape' ? busy : 'Put it on'}</Button>
      <div className="mt-2 flex flex-wrap gap-2"><Button tone="quiet" disabled={busy === 'Putting it on the shape'} onClick={() => { turn.current++; known.current = undefined; setPhoto(null); setLook(null); setBusy(''); setBad(''); }}>Use another photo</Button><Button tone="quiet" disabled={busy === 'Putting it on the shape'} onClick={onFabric}>Take a close-up of the cloth</Button></div>
    </div>
  );
  return (
    <div>
      <PageHeader title={title} />
      {!old && where}
      {old && <p className="text-sm">It keeps its name and its place in your outfits.</p>}
      <h2 className="mt-5 text-xl font-bold">What is it?</h2>
      {kinds}
      {shapes}
      {type && <>
        <h2 className="mt-5 text-xl font-bold">Take its picture</h2>
        <p className="mt-1 text-[0.95rem]">Hanging, lying on the bed or on you: any of them will do. Get all of it in, from the front.</p>
        <div className="mt-3 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" disabled={!!busy} onFiles={(f) => void open(f[0]!)}>Take a photo</PhotoButton><PhotoButton disabled={!!busy} onFiles={(f) => void open(f[0]!)}>Choose a photo</PhotoButton>{old && !old.made && typeOf(old.type).kind !== 'shoe' && <Button disabled={!!busy} onClick={() => void reuse()}>Use the photo it has</Button>}</div>
        {!old && canPractise(type) && <Button tone="quiet" className="mt-1" disabled={!!busy} onClick={() => void sample()}>Practise with a sample first</Button>}
        <p className="mt-3 text-sm text-muted">The photo stays on this device.</p>
      </>}
      {status}{trouble}
    </div>
  );
}
/** The photo with everything but the found item in the dark. */
function Lit({ photo, look, label, onTap }: { photo: HTMLCanvasElement; look: Look | null; label: string; onTap: ((x: number, y: number) => void) | undefined }) {
  const url = useMemo(() => photo.toDataURL('image/jpeg', 0.85), [photo]), dark = useMemo(() => look && shade(look.mask), [look]);
  const tap = (e: MouseEvent) => { const r = e.currentTarget.getBoundingClientRect(); if (e.detail) onTap?.((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  return <div className="flex justify-center"><button type="button" aria-label={label} disabled={!onTap} onClick={tap} className="relative block max-w-full cursor-pointer overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"><img src={url} alt="" draggable={false} className="block max-h-[46svh] max-w-full select-none" />{dark && <img src={dark} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />}</button></div>;
}
/** The ready-made shapes, drawn to the same scale. */
function Shapes({ type, fits, value, onPick }: { type: TypeId; fits: Fit[]; value: string; onPick: (f: Fit) => void }) {
  const l = useMemo(() => fits.map((f) => ({ f, b: drawing(type, f) })), [type, fits]), high = Math.max(...l.map(({ b }) => (b ? b.h * b.cm : 0))), wide = Math.max(...l.map(({ b }) => (b ? b.w * b.cm : 0)));
  return (
    <div role="group" aria-label="Shape" className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {l.map(({ f, b }) => b && <button key={f.id} type="button" aria-pressed={value === f.id} onClick={() => onPick(f)} className={`cursor-pointer rounded-xl border-2 bg-panel p-1.5 text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent ${value === f.id ? 'border-accent font-semibold' : 'border-transparent'}`}>
        <svg aria-hidden="true" viewBox={`${-wide / 2} 0 ${wide} ${high}`} className="h-24 w-full"><g transform={`translate(${(-b.w * b.cm) / 2} 0) scale(${b.cm})`}><polygon points={b.outline.map((p) => p.join(',')).join(' ')} className="fill-paper stroke-ink" strokeWidth={0.9 / b.cm} strokeLinejoin="round" />{b.paint.lines.filter((x) => x.side < 2 && x.dark > 0.24 && !x.stitch).map((x, i) => <polyline key={i} points={x.at.map(([u, v]) => `${(u - b.paint.x0) / b.cm},${(v - b.paint.y0) / b.cm}`).join(' ')} fill="none" className="stroke-ink" strokeOpacity="0.55" strokeWidth={0.55 / b.cm} />)}</g></svg>
        <span className="mt-1 block">{f.label}</span></button>)}
    </div>
  );
}
