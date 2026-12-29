import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog, PageHeader, useToast } from '@freeappstore/sdk/ui';
import { backup, isBackup, removeItem, removeOutfit, restore, setFace, setMe, useData, wear, get } from '../app/data';
import { EYES, HAIRS, SKINS, useMirror } from '../app/mirror';
import { type Me as Person, START } from '../app/types';
import { HAIR_STYLES, type HairStyle } from '../app/hairstyles';
import { Button, Choices, Measure, Notice, says, Section, Swatches, useInches } from './bits';
import type { Go } from './MirrorScreen';
import { StageView } from './StageView';
import { cleanMade } from '../app/make';

const HAIR: Record<HairStyle, string> = { none: 'No hair', buzz: 'Buzz cut', short: 'Short', swept: 'Swept back', side: 'Side parting', curls: 'Curls', afro: 'Afro', bob: 'Bob', long: 'Long', waves: 'Long waves', ponytail: 'Ponytail', bun: 'Bun' };
const SKIN_NAMES = ['Very light', 'Light', 'Light tan', 'Tan', 'Brown', 'Dark brown', 'Deep brown', 'Very deep brown'], HAIR_NAMES = ['Black', 'Dark brown', 'Brown', 'Light brown', 'Dark blonde', 'Blonde', 'Red', 'Grey', 'White', 'Purple', 'Pink', 'Blue'], EYE_NAMES = ['Dark brown', 'Brown', 'Hazel', 'Green', 'Blue', 'Grey'];
function Slide({ label, from, to, value, onSet }: { label: string; from: string; to: string; value: number; onSet: (v: number) => void }) {
  const [v, setV] = useState<number | null>(null), done = () => { if (v !== null) { onSet(v / 100); setV(null); } }, late = useRef(done); late.current = done;
  // Not every phone says when a finger leaves a slider, so resting for a moment counts too.
  useEffect(() => { if (v === null) return; const t = setTimeout(() => late.current(), 900); return () => clearTimeout(t); }, [v]);
  return <label className="block"><span className="text-sm font-semibold">{label}</span><input type="range" min={0} max={100} value={v ?? Math.round(value * 100)} onChange={(e) => setV(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} className="mt-1 h-11 w-full cursor-pointer accent-accent" /><span className="flex justify-between text-xs text-muted"><span>{from}</span><span>{to}</span></span></label>;
}
export function MeScreen({ go }: { go: Go }) {
  const { me, items, outfits, ready, trouble } = useData(), m = useMirror(), toast = useToast(), inch = useInches(), [wipe, setWipe] = useState(false), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [near, setNear] = useState(false), file = useRef<HTMLInputElement>(null);
  const set = (p: { [K in keyof Person]?: Person[K] | undefined }) => void setMe({ ...p, set: true } as Partial<Person>);
  const look = (p: { [K in keyof Person]?: Person[K] | undefined }) => void setMe(p as Partial<Person>);
  const r = m.reading, n = (v: number | undefined, kg = false) => (v === undefined ? undefined : `about ${Math.round(inch ? v / (kg ? 0.4536 : 2.54) : v)}`);
  const save = async () => {
    setBusy('save'); setBad('');
    try {
      const b = new Blob([JSON.stringify({ app: 'fitting-room', version: 1, ...(await backup()) })], { type: 'application/json' }), name = `fitting-room-${new Date().toISOString().slice(0, 10)}.json`, f = new File([b], name, { type: b.type });
      // An app on an iPhone's home screen has no downloads, so the file goes to the share sheet, which can save it.
      let sent = false;
      if ((navigator as { standalone?: boolean }).standalone && navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); sent = true; } catch (e) { sent = e instanceof DOMException && e.name === 'AbortError'; }
      if (!sent) { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000); }
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const load = async (f: File) => {
    setBusy('load'); setBad('');
    try {
      let v: unknown; try { v = JSON.parse(await f.text()); } catch { v = null; }
      if (!isBackup(v)) throw new Error('That file is not a Fitting Room backup.');
      toast.show(await restore({ ...v, items: v.items.map(({ made, ...i }) => { const m = cleanMade(made, i.type); return m ? { ...i, made: m } : i; }) }, true) ? `Brought back ${v.items.length} ${v.items.length === 1 ? 'item' : 'items'}` : 'Some of the backup could not be saved');
    } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const erase = async () => {
    setWipe(false); setBusy('wipe'); wear([]);
    for (const o of get().outfits) await removeOutfit(o.id);
    for (const i of get().items) await removeItem(i.id);
    await setFace(undefined); await setMe({ ...START, weight: undefined, chest: undefined, waist: undefined, hips: undefined, inseam: undefined, photo: undefined, hairColour: undefined, skin: undefined, eyes: undefined, faceRev: get().me.faceRev } as unknown as Partial<Person>);
    setBusy(''); toast.show('Everything is deleted');
  };
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
      <div className="lg:hidden"><PageHeader title="Me" /></div>
      <StageView view={near ? 'face' : 'body'} className="sticky top-14 z-10 h-[40svh] min-h-60 lg:top-20 lg:h-[calc(100dvh-8rem)]" />
      <div className="min-w-0">
        {trouble && <div className="mt-3"><Notice tone="bad">{trouble}</Notice></div>}
        {ready && <>
          <section className="mt-4 lg:mt-0" onFocusCapture={() => setNear(false)}>
            <h2 className="text-xl font-bold">Your shape</h2>
            <p className="mt-1 text-sm text-muted">Type what you know. The rest is worked out from an average body of your height.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Measure needed label="Height" min={130} max={215} value={me.height} onSet={(v) => { if (v) set({ height: v }); }} />
              <Measure kg label="Weight" min={35} max={200} value={me.weight} placeholder={n(r?.weight, true)} onSet={(v) => set({ weight: v })} />
              <Measure label="Chest" hint="Around the fullest part" min={60} max={170} value={me.chest} placeholder={n(r?.chest)} onSet={(v) => set({ chest: v })} />
              <Measure label="Waist" hint="Around the narrowest part" min={45} max={170} value={me.waist} placeholder={n(r?.waist)} onSet={(v) => set({ waist: v })} />
              <Measure label="Hips" hint="Around the widest part" min={60} max={180} value={me.hips} placeholder={n(r?.hips)} onSet={(v) => set({ hips: v })} />
              <Measure label="Inside leg" hint="Crotch to floor" min={55} max={105} value={me.inseam} placeholder={n(r?.inseam)} onSet={(v) => set({ inseam: v })} />
            </div>
            <div className="mt-4 space-y-3"><Slide label="Build" from="Feminine" to="Masculine" value={me.gender} onSet={(gender) => set({ gender })} /><Slide label="Muscle" from="Soft" to="Strong" value={me.muscle} onSet={(muscle) => set({ muscle })} /></div>
            <div className="mt-4 flex flex-wrap gap-2"><Button icon="camera" onClick={() => go('/me/shape')}>{me.photo ? 'Take the shape photos again' : 'Get my shape from photos'}</Button>{me.photo && <Button tone="quiet" onClick={() => set({ photo: undefined })}>Forget the photo sizes</Button>}</div>
          </section>
          <div onFocusCapture={() => setNear(true)}>
            <Section title="Your face"><div className="flex flex-wrap gap-2"><Button tone={me.face ? 'plain' : 'main'} icon="face" onClick={() => go('/me/face')}>{me.face ? 'Scan it again' : 'Add my face'}</Button>{me.face && <Button tone="quiet" onClick={() => void setFace(undefined)}>Remove it</Button>}</div></Section>
            <Section title="Hair, skin and eyes">
              <Choices label="Hair style" options={HAIR_STYLES.map((id) => ({ id, label: HAIR[id] }))} value={me.hair} onPick={(hair) => look({ hair })} />
              <div><p className="mb-1 text-sm font-semibold">Hair colour</p><Swatches label="Hair colour" options={HAIRS} names={HAIR_NAMES} value={me.hairColour ?? (m.faceColours ? undefined : HAIRS[1])} auto={m.faceColours?.hair} onPick={(hairColour) => look({ hairColour })} /></div>
              <div><p className="mb-1 text-sm font-semibold">Skin</p><Swatches label="Skin" options={SKINS} names={SKIN_NAMES} value={me.skin ?? (m.faceColours ? undefined : SKINS[2])} auto={m.faceColours?.skin} onPick={(skin) => look({ skin })} /></div>
              <div><p className="mb-1 text-sm font-semibold">Eyes</p><Swatches label="Eyes" options={EYES} names={EYE_NAMES} value={me.eyes ?? (m.faceColours ? undefined : EYES[1])} auto={m.faceColours?.eyes} onPick={(eyes) => look({ eyes })} /></div>
            </Section>
          </div>
          <Section title="Your data" note="Everything is on this device only. Clearing the browser’s data deletes it, so keep a backup.">
            <div className="flex flex-wrap gap-2"><Button disabled={!!busy} onClick={() => void save()}>{busy === 'save' ? 'Getting it ready' : 'Save a backup'}</Button><Button disabled={!!busy} onClick={() => file.current?.click()}>{busy === 'load' ? 'Bringing it back' : 'Bring back a backup'}</Button><Button tone="danger" icon="bin" disabled={!!busy || (!items.length && !outfits.length && !me.set && !me.face)} onClick={() => setWipe(true)}>Delete everything</Button></div>
            <input ref={file} type="file" accept="application/json,.json" aria-label="Backup file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
            <p className="text-sm text-muted">The backup holds your face and clothes photos, so keep it somewhere private.</p>
            {bad && <Notice tone="bad">{bad}</Notice>}
          </Section>
        </>}
      </div>
      <ConfirmDialog open={wipe} title="Delete everything?" message="Your face, shape, clothes and outfits are removed from this device. This can't be undone." confirmLabel="Delete everything" variant="danger" onCancel={() => setWipe(false)} onConfirm={() => void erase()} />
    </div>
  );
}
