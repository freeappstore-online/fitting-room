// A garment from photos of its parts: the body, the sleeves and the back, each with four corners to check.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, Spinner } from '@freeappstore/sdk/ui';
import { picture, useData } from '../app/data';
import { besideBody, fits, guessCorners, makeParts, optionsOf, usualCorners } from '../app/make';
import { blobOf, openPhoto } from '../app/pics';
import { canPractise, practicePhoto } from '../app/samples';
import { type Item, type TypeId, typeOf } from '../app/types';
import type { Kind, P2 } from '../engine/pattern';
import { pwa } from '../fas-capabilities/pwa';
import { Button, Choices, Notice, PhotoButton, says } from './bits';
import { TypePicker } from './Details';
import { Handles } from './Handles';
import type { Go } from './MirrorScreen';

type Slot = 'body' | 'sleeve' | 'rear';
interface Pic { photo: HTMLCanvasElement; at: P2[] }
type Arm = 'fabric' | 'body' | 'own';
const TITLE: Record<Slot, string> = { body: 'Body', sleeve: 'Sleeve', rear: 'Back' };
/** What each corner is, in the order of the points. */
export function cornersOf(slot: Slot, kind: Kind): string[] {
  if (slot === 'sleeve') return ['Top of the sleeve, where it meets the shoulder', 'Armpit', 'Cuff, the side under the arm', 'Cuff, the outer side'];
  if (kind === 'trousers') return ['Left end of the waistband', 'Right end of the waistband', 'Right leg, outer side at the bottom', 'Left leg, outer side at the bottom'];
  if (kind === 'skirt') return ['Left end of the waistband', 'Right end of the waistband', 'Right end of the bottom edge', 'Left end of the bottom edge'];
  const top = kind === 'top' || kind === 'dress' ? 'shoulder, where the sleeve starts' : 'shoulder, outer edge'; return [`Left ${top}`, `Right ${top}`, 'Right end of the bottom edge', 'Left end of the bottom edge'];
}
const line = (at: P2[], w: number, h: number) => at.map(([x, y]) => `${x * w},${y * h}`).join(' ');

export function Parts({ go, again, where }: { go: Go; again?: string | undefined; where: ReactNode }) {
  const old = useData().items.find((i) => i.id === again), [picked, setType] = useState<TypeId>(), type = picked ?? (old && typeOf(old.type).kind !== 'shoe' ? old.type : undefined), kind = type && typeOf(type).kind;
  const [pics, setPics] = useState<Partial<Record<Slot, Pic>>>({}), [arm, setArm] = useState<Arm>('fabric'), [beside, setBeside] = useState<P2[] | null>(null), [slot, setSlot] = useState<Slot | null>(null), [busy, setBusy] = useState(''), [looking, setLooking] = useState(false), [lost, setLost] = useState(false), [bad, setBad] = useState(''), turn = useRef(0), practice = useRef(false);
  const sleeves = !!type && !!optionsOf(type)?.sleeve, some = !!pics.body || !!pics.sleeve || !!pics.rear;
  useEffect(() => (some ? pwa?.addBusyGuard(() => true) : undefined), [some]);
  useEffect(() => { window.scrollTo(0, 0); }, [slot]);
  useEffect(() => () => { turn.current++; }, []);
  const run = async (word: string, f: () => Promise<void>) => { setBusy(word); setBad(''); try { await f(); } catch (e) { setBad(says(e)); } setBusy(''); };
  // An item made this way opens with its photos and corners as they were.
  useEffect(() => { if (old?.made?.way === 'parts') void run('Opening its photos', async () => { const p = await reopen(old); setPics(p.pics); setArm(p.arm); setBeside(p.beside); }); }, []); // eslint-disable-line
  const open = (s: Slot, f: File) => run('Opening the photo', async () => { const c = await openPhoto(f, 1400); if (s === 'body') practice.current = false; take(s, c); });
  const take = (s: Slot, photo: HTMLCanvasElement) => {
    const me = ++turn.current;
    setPics((p) => ({ ...p, [s]: { photo, at: usualCorners(type!, s) } })); if (s === 'body') setBeside(null); setSlot(s); setLooking(true); setLost(false);
    // The first guess comes a moment later, and only where nobody has moved a corner yet.
    void guessCorners(photo, type!, s).then((g) => {
      if (turn.current !== me) return;
      setLooking(false); setLost(!g.body || !fits(g.body));
      if (g.body && fits(g.body)) setPics((p) => ({ ...p, [s]: { photo, at: g.body! } }));
      if (s === 'body' && g.sleeve && fits(g.sleeve)) { setBeside(g.sleeve); setArm((a) => (a === 'fabric' ? 'body' : a)); }
    });
  };
  const hold = () => { turn.current++; setLooking(false); };
  const shared = slot === 'sleeve' && arm === 'body', shown = slot && (shared ? pics.body && beside && { photo: pics.body.photo, at: beside } : pics[slot]);
  const title = old ? `Make ${old.name} again` : 'Add clothes';
  const status = busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>, trouble = bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>;
  if (slot && shown && kind && kind !== 'shoe') {
    const names = cornersOf(slot, kind), right = fits(shown.at);
    const set = (at: P2[]) => { if (shared) setBeside(at); else setPics((p) => ({ ...p, [slot]: { photo: shown.photo, at } })); };
    return (
      <div>
        <PageHeader title={`${TITLE[slot]}: check the corners`} />
        <p className="mb-3 text-sm">Put each corner just inside the edge of the cloth. {slot === 'sleeve' ? 'One sleeve is enough, the other one is its mirror image.' : kind === 'top' || kind === 'dress' ? 'Leave the sleeves outside the lines. The collar can stick out at the top.' : ''}</p>
        <Corners photo={shown.photo} at={shown.at} names={names} onHold={hold} onMove={(at) => { hold(); set(at); }} />
        {looking && <div role="status" className="flex items-center gap-2 text-sm"><Spinner size={18} />Looking for the corners. You can move them already.</div>}
        {lost && <div className="mt-3"><Notice>The app couldn’t find the edges in this photo, so the corners are only in their usual places. Drag each one to its spot, or go back and pick Ready-made shape, which needs no corners.</Notice></div>}
        {!right && <div className="mt-3"><Notice>The lines cross or lie on top of each other. Tap a corner to see which one it is.</Notice></div>}
        <Button tone="main" className="mt-4 w-full" disabled={!right} onClick={() => { hold(); setSlot(null); }}>These are right</Button>
        {!shared && <Button tone="quiet" className="mt-2" onClick={() => { hold(); setPics((p) => { const n = { ...p }; delete n[slot]; return n; }); if (slot === 'body') setBeside(null); setSlot(null); }}>Use another photo</Button>}
      </div>
    );
  }
  const make = () => run('Putting the parts together', async () => {
    const b = pics.body!; hold();
    const id = await makeParts({ body: b, sleeve: arm === 'own' && pics.sleeve ? { from: 'own', ...pics.sleeve } : arm === 'body' && beside ? { from: 'body', at: beside } : null, rear: pics.rear ?? null }, type!, old?.id, practice.current);
    go(`/make/${id}`);
  });
  const shots = (s: Slot, a: string, b: string, main = false) => <div className="mt-3 flex flex-wrap gap-2"><PhotoButton tone={main ? 'main' : 'plain'} camera="environment" disabled={!!busy} onFiles={(f) => void open(s, f[0]!)}>{a}</PhotoButton><PhotoButton disabled={!!busy} onFiles={(f) => void open(s, f[0]!)}>{b}</PhotoButton></div>;
  const card = (s: Slot, p: Pic) => <div className="mt-3 flex items-center gap-3"><Thumb {...p} /><Button disabled={!!busy} onClick={() => setSlot(s)}>Check the corners</Button></div>;
  const waits = sleeves && arm === 'own' && !pics.sleeve;
  return (
    <div>
      <PageHeader title={title} />
      {!old && where}
      {old && old.made?.way !== 'parts' && <p className="text-sm">The new pictures take the place of the ones it has.</p>}
      <h2 className="mt-5 text-xl font-bold">What is it?</h2>
      <div className="mt-3"><TypePicker shoes={false} value={type} onPick={setType} /></div>
      {type && <>
        <ul className="mt-5 list-disc space-y-1.5 pl-5 text-[0.95rem]"><li>It can lie on a bed, hang on a door or be on you.</li><li>Each part gets its own photo, so folds and background outside it don’t matter.</li></ul>
        <h3 className="mt-6 font-bold">{kind === 'trousers' ? 'Front, both legs' : kind === 'skirt' ? 'Front' : 'Body, from the front'}</h3>
        {pics.body ? card('body', pics.body) : <>{shots('body', 'Photograph it', 'Choose a photo', true)}{!old && canPractise(type) && <Button tone="quiet" className="mt-1" disabled={!!busy} onClick={() => void run('Making a practice photo', async () => { const c = await practicePhoto(type); practice.current = true; take('body', c); })}>Practise with a sample first</Button>}</>}
        {sleeves && pics.body && <>
          <h3 className="mt-6 font-bold">Sleeves</h3>
          <div className="mt-2"><Choices label="Where the sleeves come from" value={arm} options={[{ id: 'body', label: 'In the same photo' }, { id: 'own', label: 'Their own photo' }, { id: 'fabric', label: 'Same cloth as the body' }]} onPick={(a) => { setArm(a); if (a === 'body' && !beside) { setBeside(besideBody(pics.body!.at)); setSlot('sleeve'); } }} /></div>
          {arm === 'body' && beside && card('sleeve', { photo: pics.body.photo, at: beside })}
          {arm === 'own' && (pics.sleeve ? card('sleeve', pics.sleeve) : <><p className="mt-2 text-sm">Stretch out one sleeve and photograph it from shoulder to cuff.</p>{shots('sleeve', 'Photograph a sleeve', 'Choose a photo')}</>)}
        </>}
        {pics.body && <>
          <h3 className="mt-6 font-bold">Back, if you like</h3>
          {pics.rear ? <>{card('rear', pics.rear)}<Button tone="quiet" className="mt-1" disabled={!!busy} onClick={() => setPics((p) => { const n = { ...p }; delete n.rear; return n; })}>Leave out the back</Button></> : <><p className="mt-1 text-sm">Without a photo, the back is made from the cloth and stripes of the front.</p>{shots('rear', 'Photograph the back', 'Choose a photo')}</>}
          <Button tone="main" className="mt-6 w-full" disabled={!!busy || waits} onClick={() => void make()}>{busy || 'Put it together and try it on'}</Button>
          {waits && <p className="mt-2 text-sm">It still needs the photo of the sleeve.</p>}
        </>}
        <p className="mt-3 text-sm text-muted">The photos stay on this device.</p>
      </>}
      {status}{trouble}
    </div>
  );
}
async function reopen(it: Item): Promise<{ pics: Partial<Record<Slot, Pic>>; arm: Arm; beside: P2[] | null }> {
  const m = it.made, pics: Partial<Record<Slot, Pic>> = {}; if (m?.way !== 'parts') return { pics, arm: 'fabric', beside: null };
  const get = async (s: Slot, at: P2[]) => { const b = await picture(`${it.id}:${s}`); if (b) pics[s] = { photo: await openPhoto(blobOf(b), 1400), at }; };
  await get('body', m.body); if (m.sleeve?.from === 'own') await get('sleeve', m.sleeve.at); if (m.rear) await get('rear', m.rear);
  return { pics, arm: m.sleeve?.from ?? 'fabric', beside: m.sleeve?.from === 'body' ? m.sleeve.at : null };
}
const useUrl = (photo: HTMLCanvasElement) => useMemo(() => photo.toDataURL('image/jpeg', 0.85), [photo]);
function Thumb({ photo, at }: Pic) {
  const url = useUrl(photo), { width: w, height: h } = photo;
  return <svg viewBox={`0 0 ${w} ${h}`} className="h-28 max-w-40 rounded-xl bg-panel" aria-hidden="true"><image href={url} width={w} height={h} /><polygon points={line(at, w, h)} className="fill-accent stroke-accent" fillOpacity="0.15" strokeWidth={Math.max(w, h) / 60} /></svg>;
}
function Corners({ photo, at, names, onMove, onHold }: Pic & { names: string[]; onMove: (at: P2[]) => void; onHold: () => void }) {
  const url = useUrl(photo), { width: w, height: h } = photo, unit = Math.max(w, h) / 100;
  return <Handles w={w} h={h} points={at.map(([x, y], i) => [String(i), [x * w, y * h]])} name={(k) => names[+k]!} onHold={onHold} onMove={(k, p) => onMove(at.map((q, i): P2 => (i === +k ? [p[0] / w, p[1] / h] : q)))} hint="Drag a corner that is in the wrong place. Left and right are as you see them in the picture."
    picture={<image href={url} width={w} height={h} />} lines={<polygon points={line(at, w, h)} className="fill-accent stroke-accent" fillOpacity="0.12" strokeWidth={unit * 0.6} />} />;
}
