// The fabric and the shape of a made item, changed while the 3D person wears it.
import { useEffect, useState } from 'react';
import { EmptyState, PageHeader } from '@freeappstore/sdk/ui';
import { find, putItOn, useData } from '../app/data';
import { optionsOf, fitShape, remake, settle, uncover, WIDE } from '../app/make';
import { type Item, type Made, type Size, type TypeId } from '../app/types';
import { Button, Choices, Notice, says, Section, Slide, useInches } from './bits';
import { TypePicker } from './Details';
import type { Go } from './MirrorScreen';
import { StageView } from './StageView';

export function Make({ id, go }: { id: string; go: Go }) {
  const d = useData(), it = d.items.find((i) => i.id === id);
  if (!it?.made) return <><PageHeader title="Fabric and shape" />{d.ready && <EmptyState title="That item is gone" message="It may have been deleted." action={<Button onClick={() => go('/wardrobe')}>Go to Wardrobe</Button>} />}</>;
  return <Editor key={id} it={it} first={it.made} go={go} />;
}
function Editor({ it, first, go }: { it: Item; first: Made; go: Go }) {
  const [now, setNow] = useState<{ made: Made; size: Size; type: TypeId }>({ made: first, size: it.size, type: it.type }), [bad, setBad] = useState(''), [off, setOff] = useState<string | null>(null), inch = useInches();
  const { made, size, type } = now, o = optionsOf(type);
  useEffect(() => { const i = find(it.id); if (i) putItOn(i); const n = uncover(it.type); if (n) setOff(n); return settle; }, []); // eslint-disable-line
  const set = (p: Partial<typeof now>) => { const n = { ...now, ...p }; setNow(n); setBad(''); remake({ id: it.id, ...n }, (e) => setBad(says(e))); };
  const lay = (p: Partial<Made>) => set({ made: { ...made, ...p } }), shape = (p: Partial<Made['shape']>) => lay({ shape: { ...made.shape, ...p } });
  const wide = inch ? `${Math.round((made.wide / 2.54) * 10) / 10} in` : `${made.wide < 10 ? Math.round(made.wide * 10) / 10 : Math.round(made.wide)} cm`;
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-8">
      <StageView className="sticky top-14 z-10 h-[42svh] min-h-60 lg:top-20 lg:h-[calc(100dvh-8rem)]" />
      <div className="min-w-0">
        <div className="mt-3"><PageHeader title={it.name} /></div>
        {off && <Notice tone="info">{off} is off, so that you can see this one.</Notice>}
        {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
        <Section title="Fabric">
          <Slide label="Pattern size" says={`Your square is ${wide} wide`} log min={WIDE[0]} max={WIDE[1]} value={made.wide} onMove={(v) => lay({ wide: Math.round(v * 10) / 10 })} ends={['Smaller', 'Bigger']} />
          <Slide label="Direction" says={made.turn ? `${Math.abs(made.turn)}° to the ${made.turn < 0 ? 'left' : 'right'}` : 'Straight'} min={-90} max={90} step={5} value={made.turn} onMove={(turn) => lay({ turn })} />
          <Slide label="Brightness" says={`${Math.round(made.light * 100)}%`} min={0.5} max={1.6} step={0.05} value={made.light} onMove={(light) => lay({ light })} />
          <Button icon="camera" onClick={() => go(`/add?for=${it.id}`)}>Use another fabric</Button>
        </Section>
        {o && <Section title="Shape">
          {o.sleeve && <Row label="Sleeves"><Choices label="Sleeves" options={o.sleeve} value={made.shape.sleeve} onPick={(sleeve) => shape({ sleeve })} /></Row>}
          <Row label="Length"><Choices label="Length" options={o.long} value={made.shape.long} onPick={(long) => shape({ long })} /></Row>
          {o.leg && <Row label={o.legName!}><Choices label={o.legName!} options={o.leg} value={made.shape.leg} onPick={(leg) => shape({ leg })} /></Row>}
          {o.neck && <Row label="Neck"><Choices label="Neck" options={o.neck} value={made.shape.neck} onPick={(neck) => shape({ neck })} /></Row>}
          {o.front && <Row label="Front"><Choices label="Front" options={o.front} value={made.shape.front ?? 'closed'} onPick={(front) => shape({ front })} /></Row>}
          {o.ribs && <Row label="Edges"><Choices label="Edges" options={[{ id: 'plain', label: 'Hemmed' }, { id: 'ribs', label: 'Ribbed, like a jumper' }]} value={made.shape.ribs ? 'ribs' : 'plain'} onPick={(v) => shape({ ribs: v === 'ribs' })} /></Row>}
          <Row label="Fit"><Choices label="Fit" options={[{ id: 'snug', label: 'Snug' }, { id: 'regular', label: 'Regular' }, { id: 'loose', label: 'Loose' }]} value={size.how === 'fits' ? size.ease : undefined} onPick={(ease) => set({ size: { how: 'fits', ease } })} /></Row>
        </Section>}
        <Section title="Kind of item"><TypePicker shoes={false} value={type} onPick={(t) => { if (t !== type) set({ type: t, made: { ...made, shape: fitShape(t, {}) } }); }} /></Section>
        <Button tone="main" className="mt-6 w-full" onClick={() => go('/')}>Done</Button>
      </div>
    </div>
  );
}
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div><p className="mb-1.5 text-sm font-semibold">{label}</p>{children}</div>;
