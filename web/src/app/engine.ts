// Asks the worker for sums and hands back the answers.
import type { JobName, Jobs } from '../engine/worker';
import { host } from './host';

type Out<J extends JobName> = Awaited<ReturnType<Jobs[J]>>;
interface Wait { job: JobName; ok(v: unknown): void; no(e: Error): void; tick?: ((a: number, b: number) => void) | undefined }
let worker: Worker | undefined, next = 1, booted: Promise<ArrayBuffer> | undefined;
const waits = new Map<number, Wait>();
let lives = 0, quiet = 0, clock: ReturnType<typeof setInterval> | undefined;
/** Goes up each time the engine had to start again, and has forgotten the person. */
export const life = () => lives;
/** An engine that dies takes its waiting jobs with it; the next ask starts a new one. */
function stop(w: Worker) {
  if (w !== worker) return;
  const lost = [...waits.values()];
  waits.clear(); w.terminate(); worker = undefined; booted = undefined; lives++; clearInterval(clock);
  for (const q of lost) q.no(new Error('The 3D engine stopped. Close other apps and try again.'));
}

function start(): Worker {
  if (worker) return worker;
  const w = host.engine?.() ?? new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<{ id: number; tick?: [number, number]; ok?: boolean; value?: unknown; error?: string }>) => {
    const m = e.data, q = waits.get(m.id);
    quiet = 0;
    if (!q) return;
    if (m.tick) { q.tick?.(...m.tick); return; }
    waits.delete(m.id);
    if (m.ok) q.ok(m.value); else q.no(new Error(m.error ?? 'Something went wrong.'));
  };
  w.onerror = w.onmessageerror = () => stop(w);
  // A phone short of memory can end the engine without a word. Loading the body and time in the background don't count.
  quiet = 0; clock = setInterval(() => { quiet = waits.size && !document.hidden && ![...waits.values()].some((q) => q.job === 'boot') ? quiet + 1 : 0; if (quiet > 18) stop(w); }, 5000);
  worker = w;
  return w;
}
function send<J extends JobName>(job: J, arg: Parameters<Jobs[J]>[0], tick?: (a: number, b: number) => void): Promise<Out<J>> {
  return new Promise((ok, no) => {
    const id = next++;
    waits.set(id, { job, ok: ok as (v: unknown) => void, no, tick });
    start().postMessage({ id, job, arg });
  });
}
/** Loads the 3D body once; gives its raw data for drawing. */
export function boot(): Promise<ArrayBuffer> {
  booted ??= send('boot', { base: new URL(import.meta.env.BASE_URL, document.baseURI).href }).then((r) => r.raw).catch((e: unknown) => { booted = undefined; throw e; });
  return booted;
}
export async function ask<J extends Exclude<JobName, 'boot'>>(job: J, arg: Parameters<Jobs[J]>[0], tick?: (a: number, b: number) => void): Promise<Out<J>> {
  if (job === 'person' || job === 'dress') await boot();
  return send(job, arg, tick);
}
