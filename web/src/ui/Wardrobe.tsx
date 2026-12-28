import { useState } from 'react';
import { ConfirmDialog, EmptyState, PageHeader, useToast } from '@freeappstore/sdk/ui';
import { useData } from '../app/data';
import { addSamples, removeSamples } from '../app/samples';
import { GROUPS, type Group, typeOf } from '../app/types';
import { Button, Choices, CutOut, Icon, says } from './bits';
import type { Go } from './MirrorScreen';

const ago = (l: string[]) => { const last = [...l].sort().at(-1); if (!last) return 'Not worn yet'; const n = Math.round((new Date(new Date().toDateString()).getTime() - new Date(`${last}T00:00`).getTime()) / 864e5); return n <= 0 ? 'Worn today' : n === 1 ? 'Worn yesterday' : `Worn ${n} days ago`; };
export { ago };
export function Wardrobe({ go }: { go: Go }) {
  const d = useData(), toast = useToast(), [group, setGroup] = useState<Group | 'all' | 'rest'>('all'), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const last = (l: string[]) => [...l].sort().at(-1) ?? '';
  const items = group === 'rest' ? [...d.items].sort((a, b) => last(a.worn).localeCompare(last(b.worn))) : d.items.filter((i) => group === 'all' || typeOf(i.type).group === group);
  const samples = d.items.some((i) => i.sample);
  const add = async () => { setBusy(true); try { await addSamples(); } catch (e) { toast.show(says(e)); } setBusy(false); };
  return (
    <>
      <PageHeader title="Wardrobe" description={d.items.length ? `${d.items.length} ${d.items.length === 1 ? 'item' : 'items'}` : undefined} />
      {d.ready && !d.items.length && <EmptyState icon={<Icon name="hanger" size={40} />} title="Nothing here yet" message="Lay something flat on a plain floor or bed and take its photo from above, or use a picture from a shop." action={<div className="flex flex-wrap justify-center gap-2"><Button tone="main" icon="plus" onClick={() => go('/add')}>Add clothes</Button><Button disabled={busy} onClick={() => void add()}>{busy ? 'Getting the samples' : 'Add sample clothes'}</Button></div>} />}
      {d.items.length > 0 && <>
        <div className="mt-2"><Choices label="Show" wrap={false} value={group} onPick={setGroup} options={[{ id: 'all', label: 'All' }, ...GROUPS.filter((g) => d.items.some((i) => typeOf(i.type).group === g.id)), { id: 'rest', label: 'Worn least lately' }]} /></div>
        <ul className="mt-3 grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4">
          {items.map((i) => <li key={i.id} className="min-w-0"><button type="button" onClick={() => go(`/item/${i.id}`)} className="w-full cursor-pointer rounded-2xl bg-panel p-2 text-left outline-none hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent"><CutOut item={i} className="h-32 w-full" /><span className="mt-2 block truncate text-sm font-semibold">{i.name}</span><span className="block truncate text-xs text-muted">{i.from && !i.worn.length ? 'From online' : ago(i.worn)}</span></button></li>)}
        </ul>
        <div className="mt-5 flex flex-wrap gap-2"><Button tone="main" icon="plus" onClick={() => go('/add')}>Add clothes</Button>{samples && <Button onClick={() => setSure(true)}>Remove the samples</Button>}</div>
      </>}
      <ConfirmDialog open={sure} title="Remove the sample clothes?" message="Your own clothes stay. Saved outfits lose the samples in them." confirmLabel="Remove" onCancel={() => setSure(false)} onConfirm={() => { setSure(false); void removeSamples(); }} />
    </>
  );
}
