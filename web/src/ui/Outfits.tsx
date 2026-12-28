import { useState } from 'react';
import { ConfirmDialog, EmptyState, PageHeader, useToast } from '@freeappstore/sdk/ui';
import { find, keepOutfit, removeOutfit, useData, wear, woreToday } from '../app/data';
import { type Outfit, today } from '../app/types';
import { Button, Icon, IconButton, usePicture } from './bits';
import type { Go } from './MirrorScreen';
import { ago } from './Wardrobe';

function Look({ o, go, drop }: { o: Outfit; go: Go; drop: () => void }) {
  const url = usePicture(`outfit:${o.id}`, o.rev), toast = useToast(), [name, setName] = useState(o.name), done = o.worn.includes(today());
  return (
    <li className="min-w-0 rounded-2xl bg-panel p-2">
      <button type="button" aria-label={`Put on ${o.name}`} onClick={() => { wear(o.wears.filter((w) => find(w.id))); go('/'); }} className="block w-full cursor-pointer overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent">{url ? <img src={url} alt="" className="aspect-[9/16] w-full object-cover" /> : <span className="block aspect-[9/16] w-full bg-paper-deep" />}</button>
      <input aria-label="Outfit name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => { const n = name.trim() || o.name; setName(n); if (n !== o.name) void keepOutfit({ ...o, name: n }); }} className="mt-2 w-full rounded-lg bg-transparent px-1 py-1.5 font-semibold outline-none focus:bg-paper focus-visible:ring-2 focus-visible:ring-accent" />
      <p className="px-1 text-xs text-muted">{ago(o.worn)}{o.worn.length > 1 ? `, ${o.worn.length} times in all` : ''}</p>
      <div className="mt-1 flex items-center justify-between"><IconButton icon="check" on={done} label="Wore it today" onClick={() => void woreToday(o.wears, o.id).then((on) => toast.show(on ? 'Marked as worn today' : 'Mark removed'))} /><IconButton icon="bin" label={`Delete ${o.name}`} onClick={drop} /></div>
    </li>
  );
}
export function Outfits({ go }: { go: Go }) {
  const d = useData(), [bin, setBin] = useState<Outfit | null>(null);
  return (
    <>
      <PageHeader title="Outfits" description={d.outfits.length ? 'Tap one to put it on.' : undefined} />
      {d.ready && !d.outfits.length && <EmptyState icon={<Icon name="outfits" size={40} />} title="No outfits yet" message="Put something on in the Mirror, then press the bookmark to keep the look." action={<Button tone="main" onClick={() => go('/')}>Go to the Mirror</Button>} />}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{d.outfits.map((o) => <Look key={o.id} o={o} go={go} drop={() => setBin(o)} />)}</ul>
      <ConfirmDialog open={!!bin} title="Delete this outfit?" message="The clothes in it stay in your wardrobe." confirmLabel="Delete" variant="danger" onCancel={() => setBin(null)} onConfirm={() => { if (bin) void removeOutfit(bin.id); setBin(null); }} />
    </>
  );
}
