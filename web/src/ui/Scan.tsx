import { useEffect, useMemo, useRef, useState } from 'react';
import type { FreeAppStore } from '@freeappstore/sdk';
import { PageHeader, Spinner, useToast } from '@freeappstore/sdk/ui';
import { backFromPhoto, plainBackOf } from '../app/backs';
import { findWearer, overlay, tools, useFreeTools, type Wearer } from '../app/cutout';
import { addItem, get, putItOn, uid } from '../app/data';
import { ask } from '../app/engine';
import type { Shown } from '../app/found';
import { host } from '../app/host';
import { cutSeen, lookAt, lookAtCut, someoneIn } from '../app/look';
import { makeFrom, square, WIDE } from '../app/make';
import { mirror, wearable } from '../app/mirror';
import { canvasFrom, jpeg, openPhoto, pixels, turned, widen } from '../app/pics';
import { canPractise, practicePhoto } from '../app/samples';
import { type Seen, summary } from '../app/recognise';
import { flatWidth, type TypeId, typeOf, widthMarks } from '../app/types';
import type { Marks, P2 } from '../engine/pattern';
import type { Pic } from '../engine/pixels';
import { pwa } from '../fas-capabilities/pwa';
import { AskClaude } from './AskClaude';
import { Button, Choices, Notice, PhotoButton, says } from './bits';
import { Cutter, type Shape } from './Cutter';
import { Details, type Info, TypePicker } from './Details';
import { Fabric } from './Fabric';
import type { Go } from './MirrorScreen';
import { Online, type Web } from './Online';
import { Parts } from './Parts';
import { Points } from './Points';
import { ReadyMade } from './Ready';

type Cut = { front: Pic; outline: P2[]; marks: Marks; back: 'plain' | 'same'; toeLeft: boolean };
const STEPS = ['Outline', 'Points', 'Details'];
type Way = 'ready' | 'fabric' | 'parts' | 'whole' | 'online';
const WAYS: { id: Way; label: string; note: string }[] = [
  { id: 'ready', label: 'Ready-made shape', note: 'Pick a shape and take one photo. The app puts its cloth on the shape. Nothing to mark.' },
  { id: 'fabric', label: 'Just the fabric', note: 'Take a close-up of the material and pick a shape. Nothing to lay flat or cut out.' },
  { id: 'parts', label: 'In parts', note: 'Photograph the body and a sleeve, and mark their corners. It can hang, lie on a bed or be on you.' },
  { id: 'whole', label: 'The whole item', note: 'Lay it flat and photograph all of it. Best for logos, prints in one place, and shoes.' },
  { id: 'online', label: 'Online', note: 'Use a shop’s link or a picture you saved.' },
];
/** The way used last, for adding several things in a row. */
let lastWay: Way = 'ready';
/** The step before the outline, for pictures from online: what the item is and how the picture shows it. */
const LOOK = -1;
const HOW: { id: Shown; label: string }[] = [{ id: 'flat', label: 'Lying flat' }, { id: 'standing', label: 'On its own, but not flat' }, { id: 'worn', label: 'Worn by a person' }];
function Shot({ photo }: { photo: HTMLCanvasElement }) {
  const url = useMemo(() => photo.toDataURL('image/jpeg', 0.85), [photo]);
  return <img src={url} alt="The picture you picked" className="mx-auto max-h-[40svh] rounded-2xl" />;
}
export function Scan({ go, app }: { go: Go; app: FreeAppStore }) {
  const [way, setWayNow] = useState<Way>(() => { const q = host.query(); return q.has('online') ? 'online' : q.has('for') ? (q.has('parts') ? 'parts' : q.has('ready') ? 'ready' : 'fabric') : lastWay; }), [again] = useState(() => host.query().get('for')), online = way === 'online', setWay = (v: Way) => { lastWay = v; setWayNow(v); }, [web, setWeb] = useState<Web | null>(null), [shown, setShown] = useState<Shown>(), [wearer, setWearer] = useState<Wearer | null>(), [doubt, setDoubt] = useState(''), newest = useRef(0);
  const toast = useToast(), [type, setType] = useState<TypeId>(), [queue, setQueue] = useState<File[]>([]), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [shape, setShape] = useState<Shape | null>(null), [cut, setCut] = useState<Cut | null>(null);
  const [step, setStep] = useState(0), [info, setInfo] = useState<Info | null>(null), [back, setBack] = useState<Uint8Array | null>(null), [backBusy, setBackBusy] = useState(''), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [count, setCount] = useState(0), [practice, setPractice] = useState(false), [turns, setTurns] = useState(0);
  /** With an AI at hand: whether somebody is in the photo (null: this browser can't tell), what the AI saw, and whether its points are in use. */
  const [people, setPeople] = useState<boolean | null>(), [alone, setAlone] = useState(false), [seen, setSeen] = useState<Seen | null>(null), [placed, setPlaced] = useState<boolean>(), [asking, setAsking] = useState(false);
  const url = useMemo(() => cut && canvasFrom(cut.front).toDataURL('image/jpeg', 0.9), [cut]);
  useEffect(() => (photo ? pwa?.addBusyGuard(() => true) : undefined), [photo]);
  useEffect(() => { if (type) void tools().then((v) => v.warmCutter()).catch(() => undefined); }, [type]);
  useFreeTools();
  useEffect(() => { window.scrollTo(0, 0); }, [step, photo]);
  const open = async (files: File[]) => {
    setWeb(null); setShown(undefined); setWearer(undefined); setDoubt(''); setBad(''); setCut(null); setShape(null); setBack(null); setInfo(null); setStep(0); setPhoto(null); setPractice(false); setPeople(undefined); setAlone(false); setSeen(null); setPlaced(undefined); newest.current++; setQueue(files);
    const f = files[0]; if (!f) return;
    setBusy('Opening the photo');
    try { const p = await openPhoto(f, 1280); setPhoto(p); if (host.reader) { setStep(LOOK); void inspect(p); } } catch (e) { setBad(says(e)); setQueue(files.slice(1)); }
    setBusy('');
  };
  /** Finds out by itself whether somebody is wearing the item. */
  const inspect = async (p: HTMLCanvasElement, kind?: TypeId) => {
    const me = ++newest.current;
    if (host.reader) void someoneIn(p).catch((e: unknown) => { console.warn(e); return null; }).then((v) => { if (newest.current === me) setPeople(v); });
    if (kind && typeOf(kind).kind === 'shoe') return;
    let sure = true; const f = await findWearer(p).catch((e: unknown) => { console.warn(e); sure = false; return null; }), on = !!f && await ask('worn', { photo: pixels(p), ...f, kind: 'top' }).then((r) => r.worn, () => false);
    if (newest.current !== me) return;
    setWearer(f); if (sure) setShown((o) => (on ? 'worn' : o === 'worn' ? 'flat' : o ?? 'flat'));
  };
  /** A picture from online. */
  const fromWeb = async (b: Blob, w: Web) => {
    const p = await openPhoto(b, 1280);
    await open([]); setType(w.type); setWeb(w); setShown(w.shown); setStep(LOOK); setPhoto(p);
    await inspect(p, w.type);
  };
  /** The person pressed the button: the AI says what the item is, the photo is turned upright, and the item is cut out from the spots it named. */
  const recognise = async (stop: AbortSignal, onWords: () => void) => {
    if (!photo) return;
    setBad(''); const { seen: s, photo: p } = await lookAt(photo, stop, onWords);
    stop.throwIfAborted();
    if (!s.type) throw new Error(s.trouble);
    newest.current++; setType(s.type); setSeen(s); setShown(s.shown ?? 'flat'); setPhoto(p); setShape(null); setTurns((n) => n + 1);
    if (s.turns) setWearer(undefined);
    // Clothes on a person go on by the usual way, with the kind filled in.
    if (s.shown === 'worn' && typeOf(s.type).kind !== 'shoe') return;
    setBusy('Cutting it out');
    try { setShape(await cutSeen(p, s)); } catch (e) { console.warn(e); }
    setBusy(''); setStep(0);
  };
  /** The same for an item that is cut out already: only its points and details. */
  const place = async (stop: AbortSignal, onWords: () => void) => {
    if (!cut || !type) return;
    const { kind } = typeOf(type), w = cut.front.width, h = cut.front.height; if (kind === 'shoe') return;
    const r = await lookAtCut(cut.front, cut.outline, type, stop, onWords), m = await ask('place', { kind, outline: cut.outline, w, h, hints: Object.fromEntries(Object.entries(r.marks).map(([k, [x, y]]) => [k, [x * w, y * h]])) });
    stop.throwIfAborted();
    setInfo((o) => o && { ...o, name: o.name || r.name });
    if (!m.used) throw new Error('Claude’s points didn’t fit this outline, so nothing was moved. Drag the ones that are wrong.');
    setCut({ ...cut, outline: m.outline, marks: m.marks }); setPlaced(true);
  };
  /** Where the photo is no good as it is: the same item on a ready-made shape, in its own cloth. */
  const cloth = photo && type && seen?.fabric && typeOf(type).kind !== 'shoe' ? { x: seen.fabric[0] * photo.width, y: seen.fabric[1] * photo.height, size: Math.min((seen.fabric[2] - seen.fabric[0]) * photo.width, (seen.fabric[3] - seen.fabric[1]) * photo.height) } : null;
  const fromCloth = async () => {
    if (!photo || !type || !seen || !cloth) return;
    setBusy('Making it from the fabric'); setBad('');
    try {
      const t = typeOf(type), [a, b] = t.kind === 'shoe' ? ['', ''] : widthMarks(t.kind), p = seen.marks?.[a], q = seen.marks?.[b];
      const cm = p && q ? flatWidth(t, 'regular', mirror().reading ?? { chest: 96, waist: 80, hips: 98 }) / Math.max(Math.hypot((p[0] - q[0]) * photo.width, (p[1] - q[1]) * photo.height), 20) : 60 / Math.max((seen.box[2] - seen.box[0]) * photo.width, 20);
      go(`/make/${await makeFrom(square(photo, cloth.x, cloth.y, cloth.size), type, Math.min(Math.max(Math.round(cloth.size * cm * 10) / 10, WIDE[0]), WIDE[1]), undefined, { name: seen.name, shape: seen.shape })}`); return;
    } catch (e) { setBad(says(e)); }
    setBusy('');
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
    try { const p = await practicePhoto(type); setPhoto(p); setPractice(true); if (host.reader) { setStep(LOOK); void inspect(p, type); } } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const outlined = async (m: Shape) => {
    if (!photo || !type) return;
    setBusy('Cutting it out'); setBad(''); setShape(m);
    try {
      const t = typeOf(type), mask = { data: m, w: photo.width, h: photo.height }; let c: (Cut & { used?: boolean }) | null, note = '';
      if (t.kind !== 'shoe' && shown === 'worn' && wearer) {
        const f = await ask('flat', { photo: pixels(photo), mask: overlay(mask, mask.w, mask.h, 1 / 255), points: wearer.points, kind: t.kind });
        if (!f) throw new Error('This picture can’t be laid flat. Use one where the model stands facing the front, with arms and legs in view.');
        if (f.hidden > 0.22) note = 'A good part of this item is hidden in the picture, so that part is filled in. A picture with the arms by the sides works best.';
        c = f;
      } else {
        const p = t.kind !== 'shoe' && shown === 'standing' ? widen(photo, 1.3) : photo;
        c = await ask('cut', { photo: pixels(p), mask: overlay(mask, p.width, p.height, 1 / 255), kind: t.kind, hints: seen?.marks && seen.type && typeOf(seen.type).kind === t.kind ? Object.fromEntries(Object.entries(seen.marks).map(([k, [x, y]]) => [k, [x * p.width, y * p.height]])) : undefined });
        if (!c) throw new Error('That outline is too small. Add the rest of the item and try again.');
        setPlaced(seen?.marks ? c.used : undefined); c = { front: c.front, outline: c.outline, marks: c.marks, back: c.back, toeLeft: c.toeLeft };
      }
      setDoubt(note); const { back } = c, { toeLeft } = c;
      setCut(c); setInfo((o) => ({ name: o?.name || web?.name || seen?.name || '', type, size: o?.size ?? { how: 'fits', ease: 'regular' }, back, toeLeft })); setStep(t.kind === 'shoe' ? 2 : 1);
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  /** For a photo that came in on its side: a quarter turn to the right. */
  const turn = () => { if (!photo) return; setPhoto(turned(photo)); setSeen(null); setPlaced(undefined); setWearer(undefined); setShape(null); setCut(null); setBack(null); setBad(''); setTurns((n) => n + 1); setStep(0); };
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
  if (!photo && way === 'ready') return <ReadyMade go={go} again={again ?? undefined} where={where} onFabric={() => setWay('fabric')} />;
  if (!photo && way === 'fabric') return <Fabric go={go} again={again ?? undefined} where={where} />;
  if (!photo && way === 'parts') return <Parts go={go} again={again ?? undefined} where={where} />;
  if (!photo && online) return <div><PageHeader title="Add clothes" />{where}<Online app={app} onPicture={fromWeb} /></div>;
  if (photo && step === LOOK) return (
    <div>
      <PageHeader title="Add clothes" />
      <Shot photo={photo} />
      {host.reader && !seen && (people === undefined ? <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />Checking on this device that nobody is in the picture</div>
        : people === false || alone ? <AskClaude label="Recognise it with Claude" disabled={!!busy} onBusy={setAsking} run={recognise}><p>This sends this one photo to Claude, and it counts towards your Claude limits. Your face, body and sizes are never sent.</p></AskClaude>
          : <div className="mt-4"><Notice><p>{people ? 'It looks like somebody is in this picture, so it isn’t sent to Claude. Pick what the item is and cut it out here. After that, Claude can place the points on the cut-out alone.' : 'This browser can’t check whether somebody is in the picture. If nobody is, Claude can look at it.'}</p><Button className="mt-3" onClick={() => setAlone(true)}>Nobody is in it</Button></Notice></div>)}
      {seen && <div className="mt-4"><Notice>Claude sees: {summary(seen)}.{seen.trouble && ` ${seen.trouble}`}</Notice></div>}
      <h2 className="mt-4 text-xl font-bold">{host.reader && !seen ? 'Or go on by yourself: what is it?' : 'What is it?'}</h2>
      <div className="mt-2"><TypePicker value={type} onPick={setType} /></div>
      {t?.kind === 'shoe' ? <p className="mt-4 text-sm">For shoes, the picture has to show one shoe exactly from the side. A pair, or shoes on a person, won’t work well.</p> : <>
        <h2 className="mt-5 text-xl font-bold">How is it shown?</h2>
        <div className="mt-2"><Choices label="How it is shown" options={HOW} value={shown} onPick={setShown} /></div>
        {shown === undefined && (wearer === undefined ? <div role="status" className="mt-2 flex items-center gap-2 text-sm"><Spinner size={18} />Looking for a person in the picture</div> : <p className="mt-2 text-sm text-muted">Pick the one that fits this picture.</p>)}
        {shown === 'worn' && <p className="mt-2 text-sm">The item is taken off the person and laid flat. It works best with one person, seen from the front, arms a little away from the body.</p>}
      </>}
      <Button tone="main" className="mt-5 w-full" disabled={!!busy || asking || !type || (!shown && t?.kind !== 'shoe')} onClick={() => void start()}>{busy || 'Cut it out'}</Button>
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      <Button tone="quiet" className="mt-2" disabled={!!busy} onClick={() => void open([])}>Use another picture</Button>
    </div>
  );
  if (!photo || !t) return (
    <div>
      <PageHeader title="Add clothes" />
      {where}
      {host.reader && !t && <>
        <h2 className="mt-5 text-xl font-bold">Take its picture</h2>
        <p className="mt-1 text-[0.95rem]">Get the whole item in, on a plain floor, on a bed or on a hanger. It may be sideways: Claude can say what it is, turn it upright and find its edges.</p>
        <div className="mt-3 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" onFiles={(f) => void open(f)}>Take a photo</PhotoButton><PhotoButton many onFiles={(f) => void open(f)}>Choose photos</PhotoButton></div>
        <p className="mt-3 text-sm text-muted">Photos stay on this device until you press the button that lets Claude look at one.</p>
      </>}
      <h2 className="mt-5 text-xl font-bold">{host.reader ? 'Or say what it is first' : 'What are you scanning?'}</h2>
      <div className="mt-3"><TypePicker value={type} onPick={setType} /></div>
      {t && <>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-[0.95rem]">
          {t.kind === 'shoe' ? <><li>One shoe only, seen exactly from the side.</li><li>Put it on the floor and hold the phone low, at the height of the shoe.</li></> : <><li>Lay it flat and smooth on a plain floor or bed, in a colour that stands out from it.</li><li>{t.kind === 'trousers' ? 'Spread the legs a little so there is a gap between them.' : t.kind === 'skirt' ? 'Button it up and let it lie in its own shape.' : 'Do it up, and spread the sleeves a little away from the sides.'}</li><li>Hold the phone straight above it, with the whole item in the picture.</li>{['jacket', 'coat', 'jumper'].includes(t.id) && <li>A hood isn’t shown on the 3D person yet. The rest of the item is.</li>}</>}
          <li>Even light, no flash.</li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2"><PhotoButton tone="main" camera="environment" onFiles={(f) => void open(f)}>Take a photo</PhotoButton><PhotoButton many onFiles={(f) => void open(f)}>Choose photos</PhotoButton></div>
        <p className="mt-3 text-sm text-muted">You can choose several photos of the same kind of item at once. They stay on this device{host.reader ? ' until you let Claude look at one' : ''}.</p>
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
      {step === 0 && seen && <div className="mb-3"><Notice><p>Claude sees: {summary(seen)}.{seen.trouble && ` ${seen.trouble}`}{seen.hood && ' The 3D person can’t show the hood yet.'}</p>
        {cloth && left < 2 && cloth.size >= 60 && <><p className="mt-2">{seen.good ? 'If the outline is hard to get right, the app can sew it from its cloth instead.' : 'This photo may not look right when worn. The app can sew the same shape from its cloth instead.'}</p><Button tone={seen.good ? 'plain' : 'main'} className="mt-2" disabled={!!busy} onClick={() => void fromCloth()}>Make it from its fabric</Button></>}
      </Notice></div>}
      {step === 0 && t.kind !== 'shoe' && shown !== 'worn' && <div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm">{t.kind === 'trousers' || t.kind === 'skirt' ? 'The waistband' : 'The collar'} has to be at the top.</p><Button icon="right" className="shrink-0" disabled={!!busy} onClick={turn}>Turn</Button></div>}
      {step === 0 && <Cutter key={`${count + queue.length}/${turns}`} photo={photo} first={shape} onDone={(m) => void outlined(m)} />}
      {step === 1 && placed !== undefined && <p className="mb-2 text-sm">{placed ? 'Claude placed these points. Check them before you go on.' : 'Claude’s points didn’t fit this outline, so the app placed them itself. Check them before you go on.'}</p>}
      {step === 1 && cut && url && t.kind !== 'shoe' && <><Points url={url} w={cut.front.width} h={cut.front.height} outline={cut.outline} kind={t.kind} marks={cut.marks} onMove={(marks) => setCut({ ...cut, marks })} /><Button tone="main" className="mt-3 w-full" disabled={!!busy || asking} onClick={() => void pointed()}>{busy || 'The points are right'}</Button>{host.reader && !placed && <AskClaude label="Let Claude place the points" disabled={!!busy} onBusy={setAsking} run={place}><p>This sends only the cut-out item on a white ground, not the rest of the photo. It counts towards your Claude limits.</p></AskClaude>}{!web && <Button tone="quiet" className="mt-1" icon="right" disabled={!!busy} onClick={turn}>It’s on its side. Turn the photo</Button>}</>}
      {step === 2 && cut && info && <>
        {url && <svg aria-hidden="true" viewBox={`0 0 ${cut.front.width} ${cut.front.height}`} className="mx-auto mb-4 h-36"><clipPath id="scan-cut"><polygon points={cut.outline.map((p) => p.join(',')).join(' ')} /></clipPath><image href={url} width={cut.front.width} height={cut.front.height} clipPath="url(#scan-cut)" /></svg>}
        <Details info={info} sizes={web?.sizes} set={(p) => setInfo({ ...info, ...p })} onBack={(f) => void backPhoto(f)} backBusy={backBusy} hasBack={!!back} />
        <Button tone="main" className="mt-6 w-full" disabled={!!busy || !!backBusy} onClick={() => void save()}>{busy || (left > 1 ? 'Save and do the next one' : 'Try it on')}</Button>
      </>}
      {busy && step < 1 && <div role="status" className="mt-3 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>}
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      <div className="mt-2 flex justify-between gap-2"><Button tone="quiet" disabled={!!busy || asking} onClick={() => (step === 0 ? (web || (host.reader && step === 0) ? setStep(LOOK) : void open([])) : setStep(step === 2 && t.kind !== 'shoe' ? 1 : 0))}>{step === 0 && !web && !host.reader ? 'Use another photo' : 'Back'}</Button>{left > 1 && <Button tone="quiet" disabled={!!busy} onClick={() => void open(queue.slice(1))}>Skip this one</Button>}</div>
    </div>
  );
}
