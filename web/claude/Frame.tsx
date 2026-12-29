// The frame around the screens when the app runs as a page in Claude: a header, the four main screens, and settings.
import { useCallback, useEffect, useRef, useState } from 'react';
import { open } from '../src/app/data';
import { host } from '../src/app/host';
import { type App, NAV, Notes, parent, screen, Share, useSettled, width } from '../src/screens';
import { Button, Icon, IconButton, Notice } from '../src/ui/bits';
import { connect } from './bridge';
import { type Check, checkUp } from './start';
import { PageHeader, Spinner, ToastProvider, useSetting, useToast } from './ui';

/** The screens are written for the store's app; without links and accounts they need nothing from it. */
const none = {} as App;
export const place = { now: '/' };

export function Frame({ engine }: { engine: boolean }) { return <ToastProvider><Pages engine={engine} /></ToastProvider>; }
function Pages({ engine }: { engine: boolean }) {
  const [at, setAt] = useState(place.now), [, redraw] = useState(0), toast = useToast(), box = useRef<HTMLElement>(null), moved = useRef(false);
  const go = useCallback((href: string) => { place.now = href; moved.current = true; setAt(href); window.scrollTo(0, 0); }, []);
  useEffect(() => {
    host.query = () => new URLSearchParams(place.now.split('?')[1] ?? ''); host.tidy = () => { place.now = place.now.split('?')[0]!; };
    void open(); connect((told) => { redraw((n) => n + 1); if (told) toast.show(told); });
  }, []); // eslint-disable-line
  useEffect(() => { if (moved.current) box.current?.querySelector<HTMLElement>('[data-fas-page-heading]')?.focus({ preventScroll: true }); }, [at]);
  useSettled();
  const path = at.split('?')[0]!, settings = path === '/settings', up = settings ? '/' : parent(path), main = `/${path.split('/')[1]}`;
  return (
    <div data-fas-bottom-nav-frame="" className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-paper px-2 sm:px-6">
        {up ? <IconButton icon="back" label="Back" onClick={() => go(up)} /> : <span className="w-2" />}
        <p className="m-0 flex-1 truncate font-display text-lg font-bold">Fitting Room</p>
        {path === '/' && <Share />}
        {!settings && <IconButton icon="gear" label="Settings" onClick={() => go('/settings')} />}
      </header>
      <main ref={box} className="pb-20"><div className={width(path)}>{settings ? <Settings engine={engine} /> : <div key={at}>{screen(path, go, none)}</div>}</div></main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-paper">
        {NAV.map((n) => { const on = n.href === '/' ? path === '/' : n.href === main || (n.href === '/wardrobe' && ['/item', '/make', '/add'].includes(main)); return <button key={n.href} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(n.href)} className={`flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${on ? 'text-accent' : 'text-muted'}`}>{n.icon}{n.label}</button>; })}
      </nav>
    </div>
  );
}
function Settings({ engine }: { engine: boolean }) {
  const [units, setUnits] = useSetting<'cm' | 'inches'>('units'), [checks, setChecks] = useState<Check[] | null>(null), [busy, setBusy] = useState(false);
  return (
    <div className="space-y-7">
      <PageHeader title="Settings" />
      <section><h2 className="text-xl font-bold">Sizes in</h2>
        <div role="radiogroup" aria-label="Sizes in" className="mt-2 flex flex-wrap gap-2">{([['cm', 'Centimetres and kilograms'], ['inches', 'Inches and pounds']] as const).map(([v, label]) => <Button key={v} role="radio" aria-checked={(units ?? 'cm') === v} tone={(units ?? 'cm') === v ? 'main' : 'plain'} onClick={() => setUnits(v)}>{label}</Button>)}</div></section>
      <section><h2 className="text-xl font-bold">Bring your wardrobe over</h2>
        <p className="mt-1 text-[0.95rem]">In the Fitting Room app, open Me and save a backup. Then open Me here and choose that file. Later changes in one place don’t show in the other.</p></section>
      <section><h2 className="text-xl font-bold">What works here</h2>
        <p className="mt-1 text-[0.95rem]">If something goes wrong, this shows what this browser and page allow.</p>
        {checks ? <ul className="mt-3 space-y-2">{checks.map((c) => <li key={c.what} className="flex items-start gap-2 text-[0.95rem]"><span className={c.ok ? 'text-success' : 'text-warning'}><Icon name={c.ok ? 'check' : 'undo'} /></span><span><strong>{c.what}:</strong> {c.ok ? 'works' : c.bad}</span></li>)}</ul>
          : <Button className="mt-3" disabled={busy} onClick={() => { setBusy(true); void checkUp(engine).then(setChecks); }}>{busy ? <><Spinner size={18} />Checking</> : 'Check'}</Button>}</section>
      <section className="space-y-2 text-[0.95rem]"><h2 className="text-xl font-bold">About</h2>
        <p>Fitting Room dresses a 3D version of you in your own clothes. This private copy runs in Claude, so Claude can help to recognise your clothes.</p>
        <p><strong>What Claude sees.</strong> A photo of a piece of clothing goes to Claude only when you press the button for it. If someone is in the photo, only the cut-out garment goes. Each look counts towards your Claude limits.</p>
        <p><strong>What stays on this device.</strong> Your face, your body photos and your sizes are never sent. Your wardrobe is kept in this browser, so save a backup under Me now and then.</p>
        <Notes />
        <p>The body is built from MakeHuman data, and the sample clothes come from the Clothing dataset; both are free of copyright (CC0). Clothes are cut out on this device with Google’s MediaPipe models, which come with this page.</p></section>
      {!engine && <Notice tone="bad">The 3D engine can’t start on this page. Open it in another browser.</Notice>}
    </div>
  );
}
