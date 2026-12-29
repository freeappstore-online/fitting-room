import { useState } from 'react';
import { PageHeader, Spinner, useToast } from '@freeappstore/sdk/ui';
import { readShot, sane, type Shot, TROUBLE } from '../app/bodyscan';
import { findPerson, useFreeTools } from '../app/cutout';
import { setMe, useData } from '../app/data';
import { openPhoto } from '../app/pics';
import type { Me } from '../app/types';
import { Button, Icon, Measure, Notice, PhotoButton, says } from './bits';
import type { Go } from './MirrorScreen';

type Found = NonNullable<Me['photo']>;
interface Side { url: string; shot: Shot }
export function BodyScan({ go }: { go: Go }) {
  const { me, ready } = useData(), toast = useToast(), [shots, setShots] = useState<{ front?: Side; side?: Side }>({}), [busy, setBusy] = useState(''), [bad, setBad] = useState<{ front?: string; side?: string }>({});
  useFreeTools();
  const read = (s: Side | undefined, side: boolean) => (s ? readShot(s.shot, me.height, side) : null);
  const take = async (file: File, which: 'front' | 'side') => {
    setBusy(which); setBad((b) => ({ ...b, [which]: undefined })); setShots((s) => ({ ...s, [which]: undefined }));
    try {
      const c = await openPhoto(file, 1600), p = await findPerson(c);
      if (!p) throw new Error('Nobody was found in that photo. Stand in good light, with your whole body in the picture.');
      const r = readShot(p, me.height, which === 'side');
      if (!r.ok) throw new Error(TROUBLE[r.why]);
      setShots((s) => ({ ...s, [which]: { url: c.toDataURL('image/jpeg', 0.7), shot: p } }));
    } catch (e) { setBad((b) => ({ ...b, [which]: says(e) })); }
    setBusy('');
  };
  const use = async () => {
    const a = read(shots.front, false), b = read(shots.side, true), found: Found = sane({ ...(a?.ok ? a.found : {}), ...(b?.ok ? b.found : {}) }, me.height);
    if (Object.keys(found).length < 3) { setBad({ front: 'The sizes that came out don’t look right. Check your height, and take the photos again in fitted clothes.' }); return; }
    const { chest: _c, waist: _w, hips: _h, ...rest } = me; void _c; void _w; void _h;
    const ok = await setMe({ ...rest, chest: undefined, waist: undefined, hips: undefined, photo: found, set: true } as unknown as Partial<Me>);
    toast.show(ok ? 'Your shape is updated' : 'Your shape is updated, but it could not be saved'); go('/me');
  };
  const card = (which: 'front' | 'side', title: string, how: string) => {
    const s = shots[which];
    return (
      <section className="min-w-0 rounded-2xl bg-panel p-3">
        <h3 className="text-lg font-bold">{title}</h3><p className="mt-1 text-sm">{how}</p>
        {s ? <div className="relative mt-3"><img src={s.url} alt={`Your ${which} photo`} className="mx-auto max-h-56 rounded-xl" /><p className="mt-1 flex items-center justify-center gap-1 text-sm font-semibold text-success"><Icon name="check" />Outline found</p></div> : null}
        {busy === which && <div role="status" className="mt-3 flex items-center gap-2 text-sm"><Spinner size={18} />Finding your outline</div>}
        {bad[which] && <div className="mt-3"><Notice tone="bad">{bad[which]}</Notice></div>}
        <div className="mt-3 flex flex-wrap gap-2"><PhotoButton camera="environment" disabled={!!busy} onFiles={(f) => void take(f[0]!, which)}>{s ? 'Again' : 'Camera'}</PhotoButton><PhotoButton disabled={!!busy} onFiles={(f) => void take(f[0]!, which)}>Choose</PhotoButton></div>
      </section>
    );
  };
  if (!ready) return <PageHeader title="Shape from photos" />;
  return (
    <div>
      <PageHeader title="Shape from photos" />
      <h2 className="text-xl font-bold">Your shape from two photos</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.95rem]"><li>Wear something close-fitting, such as sports clothes. Loose clothes make you look wider.</li><li>Prop the phone up at waist height and use its timer, or ask someone to help.</li><li>Your whole body in the picture, hair to feet, against a plain wall.</li></ul>
      <div className="mt-4 max-w-60"><Measure needed label="Your height" hint="Everything is measured against this." min={130} max={215} value={me.height} onSet={(height) => { if (height) void setMe({ height }); }} /></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{card('front', 'From the front', 'Feet apart, arms held a little away from your sides.')}{card('side', 'From the side', 'Turn sideways, stand tall, arms straight down.')}</div>
      <Button tone="main" className="mt-4 w-full" disabled={!!busy || !shots.front || !shots.side} onClick={() => void use()}>Use these</Button>
      <p className="mt-3 text-sm text-muted">Expect it to be a few centimetres out. A tape measure is better, and you can type those sizes in on the Me screen. The photos are not kept, and they never leave this device.</p>
      <Button tone="quiet" className="mt-2" onClick={() => go('/me')}>Cancel</Button>
    </div>
  );
}
