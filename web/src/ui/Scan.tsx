import { useEffect, useMemo, useRef, useState } from 'react';
import type { FreeAppStore } from '@freeappstore/sdk';
import { PageHeader, Spinner, useToast } from '@freeappstore/sdk/ui';
import { backFromPhoto, plainBackOf } from '../app/backs';
import { findWearer, overlay, tools, useFreeTools, type Wearer } from '../app/cutout';
import { addItem, get, putItOn, uid } from '../app/data';
import { ask } from '../app/engine';
import type { Shown } from '../app/found';
import { wearable } from '../app/mirror';
import { canvasFrom, jpeg, openPhoto, pixels, turned, widen } from '../app/pics';
import { canPractise, practicePhoto } from '../app/samples';
import { type TypeId, typeOf } from '../app/types';
import type { Marks, P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { pwa } from '../fas-capabilities/pwa';
import { Button, Choices, Notice, PhotoButton, says } from './bits';
import { Cutter, type Shape } from './Cutter';
import { Details, type Info, TypePicker } from './Details';
import { Fabric } from './Fabric';
import type { Go } from './MirrorScreen';
import { Online, type Web } from './Online';
import { Points } from './Points';

type Cut = { front: Pic; outline: P2[]; marks: Marks; back: 'plain' | 'same'; toeLeft: boolean };
const STEPS = ['Outline', 'Points', 'Details'];
type Way = 'fabric' | 'whole' | 'online';
const WAYS: { id: Way; label: string; note: string }[] = [
  { id: 'fabric', label: 'Just the fabric', note: 'Take a close-up of the material and pick a shape. Nothing to lay flat or cut out.' },
  { id: 'whole', label: 'The whole item', note: 'Lay it flat and photograph all of it. Best for logos, prints in one place, and shoes.' },
  { id: 'online', label: 'Online', note: 'Use a shop’s link or a picture you saved.' },
];
/** The way used last, for adding several things in a row. */
let lastWay: Way = 'fabric';
/** The step before the outline, for pictures from online: what the item is and how the picture shows it. */
const LOOK = -1;
const HOW: { id: Shown; label: string }[] = [{ id: 'flat', label: 'Lying flat' }, { id: 'standing', label: 'On its own, but not flat' }, { id: 'worn', label: 'Worn by a person' }];
function Shot({ photo }: { photo: HTMLCanvasElement }) {
  const url = useMemo(() => photo.toDataURL('image/jpeg', 0.85), [photo]);
  return <img src={url} alt="The picture you picked" className="mx-auto max-h-[40svh] rounded-2xl" />;
}
export function Scan({ go, app }: { go: Go; app: FreeAppStore }) {
  const [way, setWayNow] = useState<Way>(() => { const q = new URLSearchParams(window.location.search); return q.has('online') ? 'online' : q.has('for') ? 'fabric' : lastWay; }), [again] = useState(() => new URLSearchParams(window.location.search).get('for')), online = way === 'online', setWay = (v: Way) => { lastWay = v; setWayNow(v); }, [web, setWeb] = useState<Web | null>(null), [shown, setShown] = useState<Shown>(), [wearer, setWearer] = useState<Wearer | null>(), [doubt, setDoubt] = useState(''), newest = useRef(0);
  const toast = useToast(), [type, setType] = useState<TypeId>(), [queue, setQueue] = useState<File[]>([]), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [shape, setShape] = useState<Shape | null>(null), [cut, setCut] = useState<Cut | null>(null);
  const [step, setStep] = useState(0), [info, setInfo] = useState<Info | null>(null), [back, setBack] = useState<Uint8Array | null>(null), [backBusy, setBackBusy] = useState(''), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [count, setCount] = useState(0), [practice, setPractice] = useState(false), [turns, setTurns] = useState(0);
  const url = useMemo(() => cut && canvasFrom(cut.front).toDataURL('image/jpeg', 0.9), [cut]);
  useEffect(() => (photo ? pwa?.addBusyGuard(() => true) : undefined), [photo]);
  useEffect(() => { if (type) void tools().then((v) => v.warmCutter()).catch(() => undefined); }, [type]);
  useFreeTools();
  useEffect(() => { window.scrollTo(0, 0); }, [step, photo]);
  const open = async (files: File[]) => {
    setWeb(null); setShown(undefined); setWearer(undefined); setDoubt(''); setBad(''); setCut(null); setShape(null); setBack(null); setInfo(null); setStep(0); setPhoto(null); setPractice(false); setQueue(files);
    const f = files[0]; if (!f) return;
    setBusy('Opening the photo');
    try { setPhoto(await openPhoto(f, 1280)); } catch (e) { setBad(says(e)); setQueue(files.slice(1)); }
    setBusy('');
  };
  /** A picture from online: opens it, then finds out by itself whether somebody is wearing the item. */
  const fromWeb = async (b: Blob, w: Web) => {
    const p = await openPhoto(b, 1280), me = ++newest.current;
    await open([]); setType(w.type); setWeb(w); setShown(w.shown); setStep(LOOK); setPhoto(p);
    if (w.type && typeOf(w.type).kind === 'shoe') return;
    let sure = true; const f = await findWearer(p).catch((e: unknown) => { console.warn(e); sure = false; return null; }), on = !!f && await ask('worn', { photo: pixels(p), ...f, kind: 'top' }).then((r) => r.worn, () => false);
    if (newest.current !== me) return;
    setWearer(f); if (sure) setShown((o) => (on ? 'worn' : o === 'worn' ? 'flat' : o ?? 'flat'));
  };
  /** From the Look step on to the outline: clothes on a person are cut out in one go, the rest with a tap. */
  const start = async () => {
    if (!photo || !type) return;
    const { kind } = typeOf(type); setBad(''); setShape(null);
    if (shown !== 'worn' || kind === 'shoe') { setStep(0); return; }
    setBusy('Finding the item on the person');
    try {
      const f = wearer ?? await findWearer(photo); setWearer(f);
      if (!f) throw new Error('No person was found in this picture. If the item is on its own, pick that above. If not, use a picture that shows the model from the front, down to the knees.');
      const { cut: m } = await ask('worn', { photo: pixels(photo), ...f, kind });
      if (!m) throw new Error('That item was not found on the person. Check what kind of item it is, or use another picture.');
      setShape(Uint8Array.from(overlay(m, photo.width, photo.height, 255))); setStep(0);
    } catch (e) { setBad(says(e)); }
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
      const t = typeOf(type), mask = { data: m, w: photo.width, h: photo.height }; let c: Cut | null, note = '';
      if (t.kind !== 'shoe' && shown === 'worn' && wearer) {
        const f = await ask('flat', { photo: pixels(photo), mask: overlay(mask, mask.w, mask.h, 1 / 255), points: wearer.points, kind: t.kind });
        if (!f) throw new Error('This picture can’t be laid flat. Use one where the model stands facing the front, with arms and legs in view.');
        if (f.hidden > 0.22) note = 'A good part of this item is hidden in the picture, so that part is filled in. A picture with the arms by the sides works best.';
        c = f;
      } else {
        const p = t.kind !== 'shoe' && shown === 'standing' ? widen(photo, 1.3) : photo;
        c = await ask('cut', { photo: pixels(p), mask: overlay(mask, p.width, p.height, 1 / 255), kind: t.kind });
        if (!c) throw new Error('That outline is too small. Add the rest of the item and try again.');
      }
      setDoubt(note); const { back } = c, { toeLeft } = c;
      setCut(c); setInfo((o) => ({ name: o?.name ?? web?.name ?? '', type, size: o?.size ?? { how: 'fits', ease: 'regular' }, back, toeLeft })); setStep(t.kind === 'shoe' ? 2 : 1);
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  /** For a photo that came in on its side: a quarter turn to the right. */
  const turn = () => { if (!photo) return; setPhoto(turned(photo)); setShape(null); setCut(null); setBack(null); setBad(''); setTurns((n) => n + 1); setStep(0); };
  /** Points that would make an item nobody can wear are caught here, not in front of the mirror. */
  const pointed = async () => {
    if (!cut || !info || !type) return;
    setBusy('Checking the points'); setBad('');
    try { const no = await wearable({ id: 'new', name: '', type, w: cut.front.width, h: cut.front.height, outline: cut.outline, marks: cut.marks, size: { how: 'fits', ease: 'regular' }, back: 'same', added: 0, worn: [], rev: 0 }); if (no) setBad(no); else setStep(2); } catch (e) { setBad(says(e)); }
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
      const it = { id, name: info.name.trim() || (practice ? `Practice ${t.label.toLowerCase().replace('t-', 'T-')}` : n ? `${t.label} ${n + 1}` : t.label), type, ...(practice ? { sample: true } : {}), w: cut.front.width, h: cut.front.height, outline: cut.outline, marks: cut.marks, size: info.size, back: info.back, toeLeft: info.toeLeft, ...(info.heel !== undefined ? { heel: info.heel } : {}), added: Date.now(), worn: [], rev: 1, ...(web ? { from: { link: web.link, shop: web.shop }, ...(web.sizes?.length ? { sizes: web.sizes } : {}) } : {}) };
      const ok = await addItem(it, front, other);
      putItOn(it); setCount((c) => c + 1);
      toast.show(ok ? `${it.name} added${queue.length > 1 ? '' : ', and going on now'}` : `${it.name} is on, but it could not be saved`);
      const rest = queue.slice(1);
      setBusy('');
      if (rest.length) void open(rest); else go('/');
      return;
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const t = type && typeOf(type), left = queue.length;
  const where = <div className="mt-1"><Choices label="How to add it" value={way} onPick={(v) => { setWay(v); setBad(''); }} options={WAYS} /><p className="mt-2 text-sm text-muted">{WAYS.find((w) => w.id === way)!.note}</p></div>;
  if (!photo && way === 'fabric') return <Fabric go={go} again={again ?? undefined} where={where} />;
  if (!photo && online) return <div><PageHeader title="Add clothes" />{where}<Online app={app} onPicture={fromWeb} /></div>;
  if (photo && step === LOOK) return (
    <div>
      <PageHeader title="Add clothes" />
      <Shot photo={photo} />
      <h2 className="mt-4 text-xl font-bold">What is it?</h2>
      <div className="mt-2"><TypePicker value={type} onPick={setType} /></div>
      {t?.kind === 'shoe' ? <p className="mt-4 text-sm">For shoes, the picture has to show one shoe exactly from the side. A pair, or shoes on a person, won’t work well.</p> : <>
        <h2 className="mt-5 text-xl font-bold">How is it shown?</h2>
        <div className="mt-2"><Choices label="How it is shown" options={HOW} value={shown} onPick={setShown} /></div>
        {shown === undefined && (wearer === undefined ? <div role="status" className="mt-2 flex items-center gap-2 text-sm"><Spinner size={18} />Looking for a person in the picture</div> : <p className="mt-2 text-sm text-muted">Pick the one that fits this picture.</p>)}
        {shown === 'worn' && <p className="mt-2 text-sm">The item is taken off the person and laid flat. It works best with one person, seen from the front, arms a little away from the body.</p>}
      </>}
      <Button tone="main" className="mt-5 w-full" disabled={!!busy || !type || (!shown && t?.kind !== 'shoe')} onClick={() => void start()}>{busy || 'Cut it out'}</Button>
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      <Button tone="quiet" className="mt-2" disabled={!!busy} onClick={() => void open([])}>Use another picture</Button>
    </div>
  );
  if (!photo || !t) return (
    <div>
      <PageHeader title="Add clothes" />
      {where}
      <h2 className="mt-5 text-xl font-bold">What are you scanning?</h2>
      <div className="mt-3"><TypePicker value={type} onPick={setType} /></div>
      {t && <>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-[0.95rem]">
          {t.kind === 'shoe' ? <><li>One shoe only, seen exactly from the side.</li><li>Put it on the floor and hold the phone low, at the height of the shoe.</li></> : <><li>Lay it flat and smooth on a plain floor or bed, in a colour that stands out from it.</li><li>{t.kind === 'trousers' ? 'Spread the legs a little so there is a gap between them.' : t.kind === 'skirt' ? 'Button it up and let it lie in its own shape.' : 'Do it up, and spread the sleeves a little away from the sides.'}</li><li>Hold the phone straight above it, with the whole item in the picture.</li>{['jacket', 'coat', 'jumper'].includes(t.id) && <li>A hood isn’t shown on the 3D person yet. The rest of the item is.</li>}</>}
          <li>Even light, no flash.</li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" onFiles={(f) => void open(f)}>Take a photo</PhotoButton><PhotoButton many onFiles={(f) => void open(f)}>Choose photos</PhotoButton></div>
        <p className="mt-3 text-sm text-muted">You can choose several photos of the same kind of item at once. They stay on this device.</p>
        {canPractise(t.id) && <Button tone="quiet" className="mt-1" disabled={!!busy} onClick={() => void practise()}>Practise with a sample first</Button>}
      </>}
      {busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>}
      {bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>}
      {left > 0 && bad && <Button className="mt-2" onClick={() => void open(queue)}>Go on with the other {left}</Button>}
    </div>
  );
  return (
    <div>
      <PageHeader title="Add clothes" />
      <ol className="mb-3 flex gap-3 text-sm" aria-label="Steps">{STEPS.map((s, i) => (t.kind === 'shoe' && i === 1 ? null : <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'font-bold text-accent' : 'text-muted'}>{s}</li>))}{left > 1 && <li className="ml-auto text-muted">{left - 1} more after this</li>}</ol>
      {step > 0 && doubt && <div className="mb-3"><Notice>{doubt}</Notice></div>}
      {step === 0 && t.kind !== 'shoe' && shown !== 'worn' && <div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm">{t.kind === 'trousers' || t.kind === 'skirt' ? 'The waistband' : 'The collar'} has to be at the top.</p><Button icon="right" className="shrink-0" disabled={!!busy} onClick={turn}>Turn</Button></div>}
      {step === 0 && <Cutter key={`${count + queue.length}/${turns}`} photo={photo} first={shape} onDone={(m) => void outlined(m)} />}
      {step === 1 && cut && url && t.kind !== 'shoe' && <><Points url={url} w={cut.front.width} h={cut.front.height} outline={cut.outline} kind={t.kind} marks={cut.marks} onMove={(marks) => setCut({ ...cut, marks })} /><Button tone="main" className="mt-3 w-full" disabled={!!busy} onClick={() => void pointed()}>{busy || 'The points are right'}</Button>{!web && <Button tone="quiet" className="mt-1" icon="right" disabled={!!busy} onClick={turn}>It’s on its side. Turn the photo</Button>}</>}
      {step === 2 && cut && info && <>
        {url && <svg aria-hidden="true" viewBox={`0 0 ${cut.front.width} ${cut.front.height}`} className="mx-auto mb-4 h-36"><clipPath id="scan-cut"><polygon points={cut.outline.map((p) => p.join(',')).join(' ')} /></clipPath><image href={url} width={cut.front.width} height={cut.front.height} clipPath="url(#scan-cut)" /></svg>}
        <Details info={info} sizes={web?.sizes} set={(p) => setInfo({ ...info, ...p })} onBack={(f) => void backPhoto(f)} backBusy={backBusy} hasBack={!!back} />
        <Button tone="main" className="mt-6 w-full" disabled={!!busy || !!backBusy} onClick={() => void save()}>{busy || (left > 1 ? 'Save and do the next one' : 'Try it on')}</Button>
      </>}
      {busy && step < 1 && <div role="status" className="mt-3 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>}
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      <div className="mt-2 flex justify-between gap-2"><Button tone="quiet" disabled={!!busy} onClick={() => (step === 0 ? (web ? setStep(LOOK) : void open([])) : setStep(step === 2 && t.kind !== 'shoe' ? 1 : 0))}>{step === 0 && !web ? 'Use another photo' : 'Back'}</Button>{left > 1 && <Button tone="quiet" disabled={!!busy} onClick={() => void open(queue.slice(1))}>Skip this one</Button>}</div>
    </div>
  );
}
