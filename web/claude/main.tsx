// Fitting Room as a private page in Claude. The screens, the 3D and the cut-out are the store app's own.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './claude.css';
import { host } from '../src/app/host';
import { Frame, place } from './Frame';
import { pickEngine } from './start';

host.links = false;
host.parts = new URL('vision/parts.bin', document.baseURI).href;

const hot = (window as { claude?: { hot?: { data?: unknown; ready?: (f: (d: unknown) => void) => void; snapshot?: (f: () => unknown) => void } } }).claude?.hot;
let begun = false;
async function start(old: unknown) {
  if (begun) return; begun = true;
  // After a new version the page opens where it was, but not halfway through a scan.
  const at = (old as { at?: unknown } | null)?.at; if (typeof at === 'string' && /^\/(wardrobe|outfits|me|item\/[\w-]+)?$/.test(at)) place.now = at;
  const engine = await pickEngine();
  createRoot(document.getElementById('root')!).render(<StrictMode><Frame engine={engine} /></StrictMode>);
}
hot?.snapshot?.(() => ({ at: place.now.split('?')[0] }));
if (hot?.ready) hot.ready((d) => void start(d)); else void start(hot?.data);
