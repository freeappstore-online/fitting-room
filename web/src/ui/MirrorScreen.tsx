import { useState } from 'react';
import { PageHeader, useToast } from '@freeappstore/sdk/ui';
import { keepOutfit, lastOn, putItOn, takeOff, tuck, uid, useData, wear, woreToday } from '../app/data';
import { mirror, retry, useMirror, WHY } from '../app/mirror';
import { addSamples } from '../app/samples';
import { find } from '../app/data';
import { type FitNote, GROUPS, type Group, type Item, typeOf, type TypeId, type Wear } from '../app/types';
import { Button, Choices, CutOut, IconButton, Notice, says, useInches } from './bits';
import { StageView } from './StageView';

export type Go = (href: string) => void;
/** Colours for saved pictures, which are always light. */
const GROUND: [string, string] = ['rgb(247 242 236)', 'rgb(222 212 202)'];
export const pictureOf = async (w = 540, h = 960, caption = '') => { const s = mirror().stage; if (!s) throw new Error('The 3D view is not ready yet.'); return s.snap(w, h, GROUND, 0.25, caption); };
export async function sharePicture() {
  const b = await pictureOf(1080, 1920, 'Fitting Room'), f = new File([b], 'my-outfit.jpg', { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; } }
  const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}
/** A random outfit from what is in the wardrobe. */
export function shuffled(items: Item[], pick = Math.random): Wear[] {
  const of = (g: Group) => { const l = items.filter((i) => typeOf(i.type).group === g); return l.length ? [{ id: l[Math.floor(pick() * l.length)]!.id }] : []; };
  const dress = of('dresses'), top = of('tops'), low = of('bottoms');
  const base = dress.length && (!top.length || !low.length || pick() < 0.3) ? dress : [...top, ...low];
  return [...base, ...(pick() < 0.35 ? of('outer') : []), ...of('shoes')];
}
export function FitLines({ note, item }: { note: FitNote; item: Item }) {
  const inch = useInches(), n = (v: number) => (inch ? `${(Math.abs(v) / 2.54).toFixed(1)} in` : `${Math.round(Math.abs(v))} cm`);
  const parts = note.parts.filter((p) => p.part !== 'Sleeve');
  return (
    <li className="py-2"><p className="font-semibold">{item.name}</p>
      <ul className="mt-0.5 text-sm">{parts.map((p) => { const d = p.garment - p.body; return <li key={p.part} className="flex justify-between gap-3"><span>{p.part}</span><span className={d < -4 ? 'text-danger' : d < 0 ? 'text-warning' : 'text-muted'}>{d < -4 ? `${n(d)} too small` : d < 0 ? `snug, stretches ${n(d)}` : `${n(d)} of room`}</span></li>; })}</ul>
    </li>
  );
}
export function MirrorScreen({ go }: { go: Go }) {
  const d = useData(), m = useMirror(), toast = useToast(), [group, setGroup] = useState<Group>(() => { const i = lastOn(); return i ? typeOf(i.type).group : 'tops'; }), [busy, setBusy] = useState(false);
  const have = GROUPS.filter((g) => d.items.some((i) => typeOf(i.type).group === g.id)), now = have.some((g) => g.id === group) ? group : have[0]?.id;
  const on = new Set(d.wears.map((w) => w.id)), tops = d.wears.filter((w) => { const i = find(w.id); return i && typeOf(i.type).group === 'tops'; });
  const lows = d.wears.some((w) => { const i = find(w.id); return i && typeOf(i.type).group === 'bottoms'; });
  const measured = m.notes.filter((n) => n.measured && on.has(n.id));
  /** How far an item is with going on, and what a tap on it does. */
  const how = (i: Item) => (!on.has(i.id) ? 'off' : m.left.some((x) => x.id === i.id) ? 'stuck' : m.on.includes(i.id) ? 'on' : m.trouble ? 'wait' : 'going');
  const tap = (i: Item) => {
    const h = how(i);
    if (h === 'off') putItOn(i); else if (h === 'on') { takeOff(i.id); toast.show(`${i.name} is off`); } else if (h === 'stuck') go(`/item/${i.id}`); else if (h === 'wait') retry(); else toast.show(`${i.name} is still going on`);
  };
  const save = async () => {
    try {
      const id = uid(); const b = await pictureOf(360, 640); const rank = (x: TypeId) => GROUPS.findIndex((g) => g.id === typeOf(x).group), names = d.wears.flatMap((w) => find(w.id) ?? []).sort((a, c) => rank(a.type) - rank(c.type)).map((i) => i.name);
      const ok = await keepOutfit({ id, name: names.slice(0, 2).join(' + ') || 'Outfit', wears: d.wears, at: Date.now(), worn: [], rev: 1 }, new Uint8Array(await b.arrayBuffer()));
      toast.show(ok ? 'Outfit saved' : 'The outfit could not be saved');
    } catch (e) { toast.show(says(e)); }
  };
  const samples = async () => { setBusy(true); try { await addSamples(); } catch (e) { toast.show(says(e)); } setBusy(false); };
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8">
      <div className="lg:hidden"><PageHeader title="Mirror" /></div>
      <StageView className="h-[54svh] min-h-72 lg:sticky lg:top-20 lg:h-[calc(100dvh-8rem)]">
        <div className="absolute top-2 left-2 flex flex-col rounded-full bg-panel-glass backdrop-blur">
          <IconButton icon="shuffle" label="Pick an outfit for me" disabled={!d.items.length} onClick={() => wear(shuffled(d.items))} />
          <IconButton icon="save" label="Save this outfit" disabled={!d.wears.length || !!m.busy} onClick={() => void save()} />
          <IconButton icon="undo" label="Take everything off" disabled={!d.wears.length} onClick={() => wear([])} />
        </div>
      </StageView>
      <div className="mt-3 min-w-0 lg:mt-0">
        <div className="hidden lg:block"><h2 className="text-2xl font-bold">What are you wearing?</h2></div>
        {d.trouble && <Notice tone="bad">{d.trouble}</Notice>}
        {m.left.map((x) => { const i = on.has(x.id) && find(x.id); return i && <div key={x.id} className="mb-3"><Notice tone="bad"><p><strong>{i.name} couldn’t go on.</strong> {WHY[x.why]}</p><Button className="mt-2" onClick={() => go(`/item/${i.id}`)}>{x.why === 'photo' ? 'Open the item' : 'Check its points'}</Button></Notice></div>; })}
        {!d.ready ? null : d.items.length === 0 ? (
          <div className="mt-2">
            <p className="text-lg font-semibold">Try on your own clothes without getting changed.</p>
            <ol className="mt-3 space-y-2">
              {([['Give the 3D person your shape', d.me.set, '/me'], ['Add your face', !!d.me.face, '/me/face'], ['Scan your first piece of clothing', false, '/add']] as const).map(([t, done, to], i) => (
                <li key={t}><button type="button" onClick={() => go(to)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-line-strong px-3 py-2 text-left font-semibold outline-none hover:bg-panel focus-visible:ring-2 focus-visible:ring-accent"><span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm ${done ? 'bg-success text-paper' : 'bg-accent-soft text-accent-deep'}`}>{done ? '✓' : i + 1}</span>{t}{done && <span className="sr-only">, done</span>}</button></li>
              ))}
            </ol>
            <Button tone="quiet" className="mt-2" icon="hanger" disabled={busy} onClick={() => void samples()}>{busy ? 'Getting the samples' : 'Try sample clothes first'}</Button>
            <p className="mt-1 text-sm text-muted">Your photos stay on this device. They are never uploaded.</p>
          </div>
        ) : (
          <>
            <Choices label="Kind of clothes" wrap={false} options={have} value={now} onPick={setGroup} />
            <ul className="-mx-4 mt-1 flex snap-x gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
              {d.items.filter((i) => typeOf(i.type).group === now).map((i) => (
                <li key={i.id} className="w-24 shrink-0 snap-start lg:w-auto"><button type="button" aria-pressed={on.has(i.id)} onClick={() => tap(i)} className={`relative w-full cursor-pointer rounded-xl border-2 bg-panel p-1.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-accent ${on.has(i.id) ? 'border-accent' : 'border-transparent'}`}><CutOut item={i} className="h-20 w-full" /><span className="mt-1 block truncate text-xs">{i.name}</span>{on.has(i.id) && <span className={`absolute top-1 right-1 rounded-full px-2 py-0.5 text-xs font-semibold ${how(i) === 'on' ? 'bg-accent text-paper' : how(i) === 'stuck' ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent-deep'}`}>{{ on: 'On', stuck: 'Not on', wait: 'Not on', going: 'Going on', off: '' }[how(i)]}</span>}</button></li>
              ))}
              <li className="w-24 shrink-0 snap-start lg:w-auto"><button type="button" onClick={() => go('/add')} className="flex h-full min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line-strong text-sm font-semibold text-accent outline-none focus-visible:ring-2 focus-visible:ring-accent">Scan<br />clothes</button></li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              {tops.length > 0 && lows && <Button aria-pressed={!!tops[0]!.tucked} onClick={() => tuck(tops[0]!.id)}>{tops[0]!.tucked ? 'Untuck the top' : 'Tuck the top in'}</Button>}
              {d.wears.length > 0 && <Button onClick={() => { void woreToday(d.wears); toast.show('Marked as worn today'); }}>Wore it today</Button>}
            </div>
            <div className="mt-4"><p className="mb-1.5 text-sm font-semibold">Pose</p><Choices label="Pose" options={[{ id: 'stand', label: 'Standing' }, { id: 'open', label: 'Arms out' }, { id: 'step', label: 'Walking' }]} value={d.pose} onPick={(p) => wear(d.wears, p)} /></div>
            {measured.length > 0 && <section className="mt-5 border-t border-line pt-4"><h2 className="text-lg font-bold">How it fits</h2><ul className="divide-y divide-line">{measured.map((n) => { const i = find(n.id); return i && <FitLines key={n.id} note={n} item={i} />; })}</ul><p className="mt-2 text-sm text-muted">From the width you measured and your body sizes. Stretchy cloth fits tighter than this says.</p></section>}
            {measured.length === 0 && d.wears.length > 0 && <p className="mt-4 text-sm text-muted">This shows the look, not the exact fit. To see how much room an item has, open it in Wardrobe and measure its width.</p>}
          </>
        )}
      </div>
    </div>
  );
}
