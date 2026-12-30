import { useState } from 'react';
import { ConfirmDialog, EmptyState, PageHeader, useToast } from '@freeappstore/sdk/ui';
import { backFromPhoto, plainBackOf } from '../app/backs';
import { useFreeTools } from '../app/cutout';
import { addItem, editItem, find, picture, putItOn, removeItem, takeOff, useData, woreToday } from '../app/data';
import { ask } from '../app/engine';
import { safeLink, shopOf } from '../app/found';
import { wearable } from '../app/mirror';
import { picOf } from '../app/pics';
import { type Item, looks, typeOf } from '../app/types';
import type { Marks } from '../engine/pattern';
import { Button, CutOut, Notice, says, Section, usePicture } from './bits';
import { Details, type Info, TypePicker } from './Details';
import type { Go } from './MirrorScreen';
import { Points } from './Points';
import { ago } from './Wardrobe';

export function ItemScreen({ id, go }: { id: string; go: Go }) {
  const d = useData(), it = d.items.find((i) => i.id === id);
  if (!it) return <><PageHeader title="Item" />{d.ready && <EmptyState title="That item is gone" message="It may have been deleted." action={<Button onClick={() => go('/wardrobe')}>Go to Wardrobe</Button>} />}</>;
  return <Editor key={it.id} it={it} on={d.wears.some((w) => w.id === id)} go={go} />;
}
function Editor({ it, on, go }: { it: Item; on: boolean; go: Go }) {
  const toast = useToast(), url = usePicture(`${it.id}:front`, looks(it)), t = typeOf(it.type), [marks, setMarks] = useState<Marks | null>(null), [bin, setBin] = useState(false), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [wrong, setWrong] = useState('');
  useFreeTools();
  const [hasBack, setHasBack] = useState(it.back === 'photo'), [draft, setDraft] = useState<Partial<Info>>({});
  const info: Info = { name: it.name, type: it.type, size: it.size, back: it.back, toeLeft: !!it.toeLeft, heel: it.heel, ...draft };
  const set = async (p: Partial<Info>) => {
    setBad(''); setDraft({ ...draft, ...p });
    if (p.size?.how === 'measured' && !p.size.cm) return;
    if (p.name !== undefined) return;
    try {
      if (p.back === 'plain') { const f = await picture(`${it.id}:front`), b = f && await plainBackOf(await picOf(f), it.outline, it.type); if (f && b) { setHasBack(false); await addItem({ ...it, back: 'plain', rev: it.rev + 1 }, f, b); setDraft({}); } return; }
      const { heel, ...rest } = p; await editItem(it.id, { ...rest, ...('heel' in p ? { heel } : {}) } as Partial<Item>); setDraft({});
    } catch (e) { setBad(says(e)); }
  };
  const back = async (file: File) => {
    setBusy('Cutting out the back'); setBad('');
    try { const b = await backFromPhoto(file, it.type, it), f = await picture(`${it.id}:front`); if (f) await addItem({ ...it, back: 'photo', rev: it.rev + 1 }, f, b); setHasBack(true); } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const kind = async (type: Item['type']) => {
    if (type === it.type) return;
    const k = typeOf(type).kind;
    if (on) takeOff(it.id);
    await editItem(it.id, { type, ...(k !== 'shoe' && k !== t.kind ? { marks: await ask('marks', { kind: k, outline: it.outline }) } : {}) }); setMarks(null);
    // Back on in its new place.
    const now = find(it.id); if (on && now) putItOn(now);
  };
  const keepMarks = async (l: Marks) => {
    setWrong('');
    try { const no = await wearable({ ...it, marks: l }); if (no) { setWrong(no); return; } } catch (e) { setWrong(says(e)); return; }
    await editItem(it.id, { marks: l }); setMarks(null); toast.show('Points saved');
  };
  const link = safeLink(it.from?.link);
  return (
    <div>
      <PageHeader title={it.name} />
      <CutOut item={it} className="mx-auto h-44 w-full" />
      <p className="mt-2 text-center text-sm text-muted">{ago(it.worn)}{it.worn.length > 1 ? `, ${it.worn.length} times in all` : ''}</p>
      {link && <p className="text-center text-sm"><a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-accent underline">See it at {shopOf(link)}</a></p>}
      <div className="mt-3 flex flex-wrap justify-center gap-2"><Button tone="main" onClick={() => { putItOn(it); go('/'); }}>{on ? 'See it on' : 'Try it on'}</Button><Button onClick={() => { void woreToday([{ id: it.id }]); toast.show('Marked as worn today'); }}>Wore it today</Button></div>
      <div className="mt-6" onBlur={() => { if (draft.name !== undefined) { const n = draft.name.trim(); setDraft({}); if (n && n !== it.name) void editItem(it.id, { name: n }); } }}><Details info={info} made={!!it.made} sizes={it.sizes} set={(p) => void set(p)} onBack={(f) => void back(f)} backBusy={busy} hasBack={hasBack} /></div>
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
      {it.made && <Section title={it.made.way === 'parts' ? 'Photos and shape' : 'Fabric and shape'} note={it.made.way === 'parts' ? 'Photos and their corners, sleeves, length, neck and how it fits.' : 'Pattern size and direction, sleeves, length, neck and how it fits.'}><Button onClick={() => go(`/make/${it.id}`)}>{it.made.way === 'parts' ? 'Change photos or shape' : 'Change fabric or shape'}</Button></Section>}
      {!it.made && t.kind !== 'shoe' && url && <Section title="Points" note="If it sits oddly on you, one of these is usually in the wrong place."><Points url={url} w={it.w} h={it.h} outline={it.outline} kind={t.kind} marks={marks ?? it.marks} onMove={setMarks} />{marks && <div className="flex gap-2"><Button tone="main" onClick={() => void keepMarks(marks)}>Save the points</Button><Button onClick={() => { setMarks(null); setWrong(''); }}>Put them back</Button></div>}{wrong && <Notice tone="bad">{wrong}</Notice>}</Section>}
      {!it.made && t.kind !== 'shoe' && <Section title="Doesn’t look right?" note="Put its cloth on a ready-made shape, from the photo it has or a new one. It keeps its name and its place in your outfits."><div className="flex flex-wrap gap-2"><Button tone="main" onClick={() => go(`/add?for=${it.id}&ready=1`)}>Use a ready-made shape</Button><Button icon="camera" onClick={() => go(`/add?for=${it.id}`)}>From a close-up of its fabric</Button><Button onClick={() => go(`/add?for=${it.id}&parts=1`)}>In parts</Button></div></Section>}
      {!it.made && <Section title="Kind of item"><TypePicker value={it.type} onPick={(v) => void kind(v)} /></Section>}
      <Button tone="danger" icon="bin" className="mt-8" onClick={() => setBin(true)}>Delete this item</Button>
      <ConfirmDialog open={bin} title={`Delete ${it.name}?`} message="It also leaves any saved outfits. This can't be undone." confirmLabel="Delete" variant="danger" onCancel={() => setBin(false)} onConfirm={() => { go('/wardrobe'); void removeItem(it.id); }} />
    </div>
  );
}
