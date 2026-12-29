// A button that lets Claude look at a picture, once for each press. Only shown where the host has an AI.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Spinner } from '@freeappstore/sdk/ui';
import { Button, Notice, says } from './bits';

export function AskClaude({ label, children, disabled, onBusy, run }: { label: string; children: ReactNode; disabled?: boolean; onBusy?: (on: boolean) => void; run: (stop: AbortSignal, onWords: () => void) => Promise<void> }) {
  const [busy, setBusy] = useState(''), [bad, setBad] = useState(''), now = useRef<AbortController | null>(null);
  useEffect(() => () => { now.current?.abort(); now.current = null; }, []);
  const end = (c: AbortController) => { if (now.current !== c) return; now.current = null; setBusy(''); onBusy?.(false); };
  const ask = async () => {
    const c = new AbortController(); now.current = c; setBad(''); setBusy('Claude is looking. This can take a minute.'); onBusy?.(true);
    try { await run(c.signal, () => { if (now.current === c) setBusy('Claude is answering'); }); } catch (e) { if (now.current === c && !c.signal.aborted) setBad(says(e)); }
    end(c);
  };
  return (
    <div className="mt-4 rounded-2xl bg-panel p-4">
      {busy ? <div className="flex items-center justify-between gap-3"><div role="status" className="flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div><Button onClick={() => { const c = now.current; c?.abort(); if (c) end(c); }}>Stop</Button></div>
        : <Button tone="main" icon="search" className="w-full" disabled={!!disabled} onClick={() => void ask()}>{label}</Button>}
      <div className="mt-2 text-sm">{children}</div>
      {bad && <div className="mt-3"><Notice tone="bad">{bad}</Notice></div>}
    </div>
  );
}
