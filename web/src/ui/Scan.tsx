import { useEffect, useMemo, useState } from 'react';
import { PageHeader, Spinner, useToast } from '@freeappstore/sdk/ui';
import { backFromPhoto, plainBackOf } from '../app/backs';
import { addItem, get, toggle, uid } from '../app/data';
import { ask } from '../app/engine';
import { canvasFrom, jpeg, openPhoto, pixels } from '../app/pics';
import { canPractise, practicePhoto } from '../app/samples';
import { type TypeId, typeOf } from '../app/types';
import type { Marks, P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { pwa } from '../fas-capabilities/pwa';
import { Button, Notice, PhotoButton, says } from './bits';
import { Cutter, type Shape } from './Cutter';
import { Details, type Info, TypePicker } from './Details';
import type { Go } from './MirrorScreen';
import { Points } from './Points';

type Cut = { front: Pic; outline: P2[]; marks: Marks; back: 'plain' | 'same'; toeLeft: boolean };
const STEPS = ['Outline', 'Points', 'Details'];
export function Scan({ go }: { go: Go }) {
  const toast = useToast(), [type, setType] = useState<TypeId>(), [queue, setQueue] = useState<File[]>([]), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [shape, setShape] = useState<Shape | null>(null), [cut, setCut] = useState<Cut | null>(null);
  const [step, setStep] = useState(0), [info, setInfo] = useState<Info | null>(null), [back, setBack] = useState<Uint8Array | null>(null), [backBusy, setBackBusy] = useState(''), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [count, setCount] = useState(0), [practice, setPractice] = useState(false);
  const url = useMemo(() => cut && canvasFrom(cut.front).toDataURL('image/jpeg', 0.9), [cut]);
  useEffect(() => (photo ? pwa?.addBusyGuard(() => true) : undefined), [photo]);
  useEffect(() => { if (type) void import('../../vision/vision').then((v) => v.warmCutter()).catch(() => undefined); }, [type]);
  useEffect(() => { window.scrollTo(0, 0); }, [step, photo]);
  const open = async (files: File[]) => {
    setBad(''); setCut(null); setShape(null); setBack(null); setInfo(null); setStep(0); setPhoto(null); setPractice(false); setQueue(files);
    const f = files[0]; if (!f) return;
    setBusy('Opening the photo');
    try { setPhoto(await openPhoto(f, 1280)); } catch (e) { setBad(says(e)); setQueue(files.slice(1)); }
    setBusy('');
  };
  const practise = async () => {
    if (!type) return;
    await open([]); setBusy('Laying out a sample');
    try { setPhoto(await practicePhoto(type)); setPractice(true); } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const outlined = async (m: Shape) => {
    if (!photo || !type) return;
    setBusy('Cutting it out'); setBad(''); setShape(m);
    try {
      const t = typeOf(type), c = await ask('cut', { photo: pixels(photo), mask: Float32Array.from(m, (v) => v / 255), kind: t.kind });
      if (!c) throw new Error('That outline is too small. Add the rest of the item and try again.');
      setCut(c); setInfo((o) => ({ name: o?.name ?? '', type, size: o?.size ?? { how: 'fits', ease: 'regular' }, back: c.back, toeLeft: c.toeLeft })); setStep(t.kind === 'shoe' ? 2 : 1);
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const backPhoto = async (f: File) => {
    if (!cut || !type) return;
    setBackBusy('Cutting out the back'); setBad('');
    try { setBack(await backFromPhoto(f, type, { outline: cut.outline, w: cut.front.width, h: cut.front.height })); setInfo((o) => o && { ...o, back: 'photo' }); } catch (e) { setBad(says(e)); }
    setBackBusy('');
  };
  const save = async () => {
    if (!cut || !info || !type) return;
    if (info.size.how === 'measured' && !info.size.cm) { setBad('Type the width you measured, or pick how it fits.'); return; }
    setBusy('Saving'); setBad('');
    try {
      const t = typeOf(type), id = uid(), n = get().items.filter((i) => i.type === type).length, front = await jpeg(canvasFrom(cut.front));
      const other = info.back === 'photo' ? back ?? undefined : info.back === 'plain' ? await plainBackOf(cut.front, cut.outline, type) : undefined;
      const it = { id, name: info.name.trim() || (practice ? `Practice ${t.label.toLowerCase().replace('t-', 'T-')}` : n ? `${t.label} ${n + 1}` : t.label), type, ...(practice ? { sample: true } : {}), w: cut.front.width, h: cut.front.height, outline: cut.outline, marks: cut.marks, size: info.size, back: info.back, toeLeft: info.toeLeft, ...(info.heel !== undefined ? { heel: info.heel } : {}), added: Date.now(), worn: [], rev: 1 };
      const ok = await addItem(it, front, other);
      toggle(it); setCount((c) => c + 1);
      toast.show(ok ? `${it.name} added` : `${it.name} is on, but it could not be saved`);
      const rest = queue.slice(1);
      setBusy('');
      if (rest.length) void open(rest); else go('/');
      return;
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const t = type && typeOf(type), left = queue.length;
  if (!photo || !t) return (
    <div>
      <PageHeader title="Scan clothes" />
      <h2 className="text-xl font-bold">What are you scanning?</h2>
      <div className="mt-3"><TypePicker value={type} onPick={setType} /></div>
      {t && <>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-[0.95rem]">
          {t.kind === 'shoe' ? <><li>One shoe only, seen exactly from the side.</li><li>Put it on the floor and hold the phone low, at the height of the shoe.</li></> : <><li>Lay it flat and smooth on a plain floor or bed, in a colour that stands out from it.</li><li>{t.kind === 'trousers' ? 'Spread the legs a little so there is a gap between them.' : t.kind === 'skirt' ? 'Button it up and let it lie in its own shape.' : 'Do it up, and spread the sleeves a little away from the sides.'}</li><li>Hold the phone straight above it, with the whole item in the picture.</li></>}
          <li>Even light, no flash.</li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" onFiles={(f) => void open(f)}>Take a photo</PhotoButton><PhotoButton many onFiles={(f) => void open(f)}>Choose photos</PhotoButton></div>
        <p className="mt-3 text-sm text-muted">You can choose several photos of the same kind of item at once. They stay on this device.</p>
        {canPractise(t.id) && <Button tone="quiet" className="mt-1" disabled={!!busy} onClick={() => void practise()}>Practise with a sample first</Button>}
      </>}
      {busy && <p role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</p>}
      {bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>}
      {left > 0 && bad && <Button className="mt-2" onClick={() => void open(queue)}>Go on with the other {left}</Button>}
    </div>
  );
  return (
    <div>
      <PageHeader title="Scan clothes" />
      <ol className="mb-3 flex gap-3 text-sm" aria-label="Steps">{STEPS.map((s, i) => (t.kind === 'shoe' && i === 1 ? null : <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'font-bold text-accent' : 'text-muted'}>{s}</li>))}{left > 1 && <li className="ml-auto text-muted">{left - 1} more after this</li>}</ol>
      {step === 0 && <Cutter key={count + queue.length} photo={photo} first={shape} onDone={(m) => void outlined(m)} />}
      {step === 1 && cut && url && t.kind !== 'shoe' && <><Points url={url} w={cut.front.width} h={cut.front.height} outline={cut.outline} kind={t.kind} marks={cut.marks} onMove={(marks) => setCut({ ...cut, marks })} /><Button tone="main" className="mt-3 w-full" onClick={() => setStep(2)}>The points are right</Button></>}
      {step === 2 && cut && info && <>
        {url && <svg aria-hidden="true" viewBox={`0 0 ${cut.front.width} ${cut.front.height}`} className="mx-auto mb-4 h-36"><clipPath id="scan-cut"><polygon points={cut.outline.map((p) => p.join(',')).join(' ')} /></clipPath><image href={url} width={cut.front.width} height={cut.front.height} clipPath="url(#scan-cut)" /></svg>}
        <Details info={info} set={(p) => setInfo({ ...info, ...p })} onBack={(f) => void backPhoto(f)} backBusy={backBusy} hasBack={!!back} />
        <Button tone="main" className="mt-6 w-full" disabled={!!busy || !!backBusy} onClick={() => void save()}>{busy || (left > 1 ? 'Save and do the next one' : 'Try it on')}</Button>
      </>}
      {busy && step < 2 && <p role="status" className="mt-3 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</p>}
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      <div className="mt-2 flex justify-between gap-2"><Button tone="quiet" disabled={!!busy} onClick={() => (step === 0 ? void open([]) : setStep(step === 2 && t.kind !== 'shoe' ? 1 : 0))}>{step === 0 ? 'Use another photo' : 'Back'}</Button>{left > 1 && <Button tone="quiet" disabled={!!busy} onClick={() => void open(queue.slice(1))}>Skip this one</Button>}</div>
    </div>
  );
}
