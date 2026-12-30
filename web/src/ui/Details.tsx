// The questions about an item that a photo can't answer: its name, how big it is, and what its back looks like.
import { cleanSizes, nearSize } from '../app/found';
import { useMirror } from '../app/mirror';
import { get } from '../app/data';
import { type Back, type Size, type SizeRow, type TypeId, typeOf, TYPES } from '../app/types';
import { Choices, Measure, PhotoButton, useInches } from './bits';

export interface Info { name: string; type: TypeId; size: Size; back: Back; toeLeft: boolean; heel?: number | undefined }
const WHERE = (t: TypeId) => { const k = typeOf(t).kind; return k === 'trousers' || k === 'skirt' ? 'across the waistband, end to end' : 'straight across, armpit to armpit'; };
export function Details({ info, set, onBack, backBusy, hasBack, sizes, made = false }: { made?: boolean; sizes?: SizeRow[] | undefined; info: Info; set: (p: Partial<Info>) => void; onBack: (f: File) => void; backBusy: string; hasBack: boolean }) {
  const t = typeOf(info.type), shoe = t.kind === 'shoe';
  return (
    <div className="space-y-5">
      <label className="block"><span className="text-sm font-semibold">Name</span><input value={info.name} maxLength={60} placeholder={t.label} onChange={(e) => set({ name: e.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-line-strong bg-paper px-3 outline-none focus:border-accent" /></label>
      {made ? null : shoe ? (
        <>
          <div><p className="mb-1.5 text-sm font-semibold">Which way does the toe point in the photo?</p><Choices label="Toe direction" options={[{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }]} value={info.toeLeft ? 'left' : 'right'} onPick={(v) => set({ toeLeft: v === 'left' })} /></div>
          <Measure label="Heel height" hint="Leave it empty and it is worked out from the photo." placeholder="From the photo" min={0} max={16} value={info.heel} onSet={(heel) => set({ heel })} />
          <p className="text-sm text-muted">Shoes are sized to your 3D feet, so this shows how they look, not whether they fit.</p>
        </>
      ) : (
        <>
          <div>
            <p className="mb-1.5 text-sm font-semibold">How does it fit you?</p>
            <Choices label="How it fits" options={[{ id: 'snug', label: 'Snug' }, { id: 'regular', label: 'Regular' }, { id: 'loose', label: 'Loose' }, { id: 'oversized', label: 'Oversized' }, { id: 'measured', label: 'I’ll measure it' }]} value={info.size.how === 'measured' ? 'measured' : info.size.ease} onPick={(v) => set({ size: v === 'measured' ? { how: 'measured', cm: info.size.how === 'measured' ? info.size.cm : 0 } : { how: 'fits', ease: v } })} />
            {info.size.how === 'measured'
              ? <div className="mt-3 max-w-60"><Measure needed label="Flat width" hint={`Lay it flat and measure ${WHERE(info.type)}.`} min={15} max={120} value={info.size.cm || undefined} onSet={(cm) => { if (cm) set({ size: { how: 'measured', cm } }); }} /></div>
              : <p className="mt-2 text-sm text-muted">Measuring is what makes the fit real. Without it, the item is sized to match what you pick here.</p>}
          </div>
          {!!sizes?.length && <Sizes rows={sizes} info={info} set={set} />}
          <div>
            <p className="mb-1.5 text-sm font-semibold">What does the back look like?</p>
            <Choices label="Back" options={[{ id: 'plain', label: 'Plain, same colour' }, { id: 'same', label: 'Like the front' }, ...(hasBack ? [{ id: 'photo' as const, label: 'My photo of it' }] : [])]} value={info.back} onPick={(back) => set({ back })} />
            <div className="mt-2 flex flex-wrap items-center gap-2"><PhotoButton camera="environment" disabled={!!backBusy} onFiles={(f) => onBack(f[0]!)}>{backBusy || (hasBack ? 'Take the back again' : 'Take a photo of the back')}</PhotoButton><PhotoButton disabled={!!backBusy} onFiles={(f) => onBack(f[0]!)}>Choose one</PhotoButton></div>
          </div>
        </>
      )}
    </div>
  );
}
export const TypePicker = ({ value, onPick, shoes = true }: { value: TypeId | undefined; onPick: (t: TypeId) => void; shoes?: boolean }) => <Choices label="Kind of item" options={shoes ? TYPES : TYPES.filter((t) => t.kind !== 'shoe')} value={value} onPick={onPick} />;
/** The shop's size table, with the size nearest to the person marked. */
function Sizes({ rows, info, set }: { rows: SizeRow[]; info: Info; set: (p: Partial<Info>) => void }) {
  const r = useMirror().reading, inch = useInches(), l = cleanSizes(rows), known = get().me.set, near = r && known ? nearSize(l, info.type, r) : null, k = inch ? 2.54 : 1, unit = inch ? 'in' : 'cm';
  const say = (v?: [number, number]) => (v ? [...new Set(v.map((x) => Math.round((x / k) * 2) / 2))].join(' to ') : ''), parts = (['chest', 'waist', 'hips', 'width'] as const).filter((p) => l.some((o) => o[p]));
  if (!l.length) return null;
  return (
    <div>
      <p className="text-sm font-semibold">The shop’s sizes, in {unit}</p>
      {near && <p className="mt-1 text-sm">{near.size} is nearest to your {near.part} of {Math.round(near.yours / k)} {unit}{near.off > 1 ? `, but you are ${Math.max(1, Math.round(near.off / k))} ${unit} outside it` : ''}. {near.part === 'chest' ? 'Shops cut differently, so take it as a hint.' : 'Take it as a hint.'}</p>}
      {!near && !known && <p className="mt-1 text-sm">Fill in your shape on the Me screen to see which size is nearest to you.</p>}
      <div className="mt-2 max-w-full overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-muted"><th className="py-1 pr-3 font-normal">Size</th>{parts.map((p) => <th key={p} className="py-1 pr-3 font-normal">{{ chest: 'Chest', waist: 'Waist', hips: 'Hips', width: 'Flat width' }[p]}</th>)}</tr></thead>
        <tbody>{l.map((o) => <tr key={o.size} className={`border-t border-line ${near?.size === o.size ? 'font-semibold text-accent' : ''}`}><th scope="row" className="py-2 pr-3 font-semibold">{o.size}</th>{parts.map((p) => <td key={p} className="py-2 pr-3 tabular-nums">{p === 'width' && o.width ? <button type="button" className="min-h-11 cursor-pointer font-semibold text-accent underline" onClick={() => set({ size: { how: 'measured', cm: (o.width![0] + o.width![1]) / 2 } })}>{say(o.width)}</button> : say(o[p])}</td>)}</tr>)}</tbody></table></div>
      {parts.includes('width') && <p className="mt-1 text-sm text-muted">Tap a flat width to see that size on you.</p>}
    </div>
  );
}
