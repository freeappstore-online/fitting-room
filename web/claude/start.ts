// Gets the engine going in a page that may not let a worker load its own file.
import Inline from '../src/engine/worker?worker&inline';
import { host } from '../src/app/host';

/** Whether a worker answers at all, to any question. */
const answers = (make: () => Worker) => new Promise<boolean>((ok) => {
  let w: Worker; try { w = make(); } catch { ok(false); return; }
  const end = (yes: boolean) => { clearTimeout(t); w.terminate(); ok(yes); }, t = setTimeout(() => end(false), 8000);
  w.onmessage = () => end(true); w.onerror = () => end(false);
  w.postMessage({ id: 0, job: 'hello', arg: null });
});
/** Picks the first way to start the engine that works; false when none does. */
export async function pickEngine(): Promise<boolean> {
  if (await answers(() => new Inline())) { host.engine = () => new Inline(); return true; }
  const plain = () => new Worker(new URL('../src/engine/worker.ts', import.meta.url), { type: 'module' });
  if (await answers(plain)) { host.engine = plain; return true; }
  return false;
}
export interface Check { what: string; ok: boolean; bad: string }
/** What this browser and this page can do, in plain words. */
export async function checkUp(engine: boolean): Promise<Check[]> {
  const draws = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  const runs = await (async () => { try { return !!(await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))); } catch { return false; } })();
  const reach = async (p: string) => { try { return (await fetch(new URL(p, document.baseURI), { cache: 'force-cache' })).ok; } catch { return false; } };
  const [body, tool] = await Promise.all([reach('data/face.json'), reach('vision/vision_wasm_internal.js')]);
  const keeps = await new Promise<boolean>((ok) => { try { const r = indexedDB.open('fitting-room-check'); r.onsuccess = () => { r.result.close(); indexedDB.deleteDatabase('fitting-room-check'); ok(true); }; r.onerror = r.onblocked = () => ok(false); } catch { ok(false); } });
  return [
    { what: 'Drawing in 3D', ok: draws, bad: 'This browser can’t draw the 3D person.' },
    { what: 'Putting clothes on', ok: engine && body, bad: 'The 3D engine can’t start on this page.' },
    { what: 'Cutting clothes out of photos', ok: runs && tool, bad: 'Items are cut out by colour alone, so touch up more by hand.' },
    { what: 'Keeping your wardrobe', ok: keeps, bad: 'Your clothes are gone when you close the page. Save a backup under Me.' },
    { what: 'Claude looking at photos', ok: !!host.reader, bad: 'The app goes on without Claude’s help.' },
  ];
}
