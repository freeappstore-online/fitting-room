// The questions about an item that a photo can't answer: its name, how big it is, and what its back looks like.
import { type Back, type Size, type TypeId, typeOf, TYPES } from '../app/types';
import { Choices, Measure, PhotoButton } from './bits';

export interface Info { name: string; type: TypeId; size: Size; back: Back; toeLeft: boolean; heel?: number | undefined }
const WHERE = (t: TypeId) => { const k = typeOf(t).kind; return k === 'trousers' || k === 'skirt' ? 'across the waistband, end to end' : 'straight across, armpit to armpit'; };
export function Details({ info, set, onBack, backBusy, hasBack }: { info: Info; set: (p: Partial<Info>) => void; onBack: (f: File) => void; backBusy: string; hasBack: boolean }) {
  const t = typeOf(info.type), shoe = t.kind === 'shoe';
  return (
    <div className="space-y-5">
      <label className="block"><span className="text-sm font-semibold">Name</span><input value={info.name} maxLength={60} placeholder={t.label} onChange={(e) => set({ name: e.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-line-strong bg-paper px-3 outline-none focus:border-accent" /></label>
      {shoe ? (
        <>
          <div><p className="mb-1.5 text-sm font-semibold">Which way does the toe point in the photo?</p><Choices label="Toe direction" options={[{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }]} value={info.toeLeft ? 'left' : 'right'} onPick={(v) => set({ toeLeft: v === 'left' })} /></div>
          <Measure label="Heel height" hint="Leave it empty and it is worked out from the photo." placeholder="From the photo" min={0} max={16} value={info.heel} onSet={(heel) => set({ heel })} />
          <p className="text-sm text-muted">Shoes are sized to your 3D feet, so this shows how they look, not whether they fit.</p>
        </>
      ) : (
        <>
          <div>
            <p className="mb-1.5 text-sm font-semibold">How does it fit you?</p>
            <Choices label="How it fits" options={[{ id: 'snug', label: 'Snug' }, { id: 'regular', label: 'Regular' }, { id: 'loose', label: 'Loose' }, { id: 'measured', label: 'I’ll measure it' }]} value={info.size.how === 'measured' ? 'measured' : info.size.ease} onPick={(v) => set({ size: v === 'measured' ? { how: 'measured', cm: info.size.how === 'measured' ? info.size.cm : 0 } : { how: 'fits', ease: v } })} />
            {info.size.how === 'measured'
              ? <div className="mt-3 max-w-60"><Measure needed label="Flat width" hint={`Lay it flat and measure ${WHERE(info.type)}.`} min={15} max={120} value={info.size.cm || undefined} onSet={(cm) => { if (cm) set({ size: { how: 'measured', cm } }); }} /></div>
              : <p className="mt-2 text-sm text-muted">Measuring is what makes the fit real. Without it, the item is sized to match what you pick here.</p>}
          </div>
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
export const TypePicker = ({ value, onPick }: { value: TypeId | undefined; onPick: (t: TypeId) => void }) => <Choices label="Kind of item" options={TYPES} value={value} onPick={onPick} />;
