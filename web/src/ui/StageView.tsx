import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ProgressBar } from '@freeappstore/sdk/ui';
import { retry, start, useMirror } from '../app/mirror';
import { Button, IconButton } from './bits';

/** The 3D person. There is one, and it moves to whichever screen shows it. */
export function StageView({ className, children, view = 'body' }: { className: string; children?: ReactNode; view?: 'body' | 'face' }) {
  const host = useRef<HTMLDivElement>(null), m = useMirror(), stage = m.stage, [at, setAt] = useState<string>(view);
  useEffect(() => { void start(); }, []);
  useEffect(() => {
    const h = host.current; if (!h || !stage) return;
    stage.onView = setAt; stage.mount(h); stage.look(view, true);
    return () => stage.unmount(h);
  }, [stage]); // eslint-disable-line
  useEffect(() => { stage?.look(view); }, [view, stage]);
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-linear-to-b from-panel to-paper-deep ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {stage && <div className="absolute top-2 right-2 flex flex-col rounded-full bg-panel-glass backdrop-blur">
        <IconButton icon="face" label="Look at the face" on={at === 'face'} onClick={() => stage.look(at === 'face' ? 'body' : 'face')} />
        <IconButton icon="feet" label="Look at the shoes" on={at === 'feet'} onClick={() => stage.look(at === 'feet' ? 'body' : 'feet')} />
        <IconButton icon="left" label="Turn left" onClick={() => stage.spin(-Math.PI / 4)} />
        <IconButton icon="right" label="Turn right" onClick={() => stage.spin(Math.PI / 4)} />
      </div>}
      {children}
      <div role="status" className="pointer-events-none absolute inset-x-3 bottom-3">
        {m.busy && <div className="mx-auto max-w-xs rounded-xl bg-panel-glass px-4 py-2 text-center text-sm font-semibold backdrop-blur">{m.busy}<div className="mt-1.5"><ProgressBar value={m.share > 0 ? m.share * 100 : 8} label={m.busy} height={4} /></div></div>}
      </div>
      {m.trouble && <div role="alert" className="absolute inset-x-3 bottom-3 rounded-xl bg-paper p-3 text-center text-sm shadow-lg"><p>{m.trouble}</p><Button className="mt-2" onClick={retry}>Try again</Button></div>}
    </div>
  );
}
