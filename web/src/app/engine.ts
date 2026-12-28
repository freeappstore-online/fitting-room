// Asks the worker for sums and hands back the answers.
import type { JobName, Jobs } from '../engine/worker';

type Out<J extends JobName> = Awaited<ReturnType<Jobs[J]>>;
interface Wait { ok(v: unknown): void; no(e: Error): void; tick?: ((a: number, b: number) => void) | undefined }
let worker: Worker | undefined, next = 1, booted: Promise<ArrayBuffer> | undefined;
const waits = new Map<number, Wait>();

function start(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<{ id: number; tick?: [number, number]; ok?: boolean; value?: unknown; error?: string }>) => {
    const m = e.data, q = waits.get(m.id);
    if (!q) return;
    if (m.tick) { q.tick?.(...m.tick); return; }
    waits.delete(m.id);
    if (m.ok) q.ok(m.value); else q.no(new Error(m.error ?? 'Something went wrong.'));
  };
  w.onerror = () => {
    // A worker that dies takes its waiting jobs with it; the next ask starts a new one.
    for (const q of waits.values()) q.no(new Error('The 3D engine stopped. Try again.'));
    waits.clear(); w.terminate(); worker = undefined; booted = undefined;
  };
  worker = w;
  return w;
}
function send<J extends JobName>(job: J, arg: Parameters<Jobs[J]>[0], tick?: (a: number, b: number) => void): Promise<Out<J>> {
  return new Promise((ok, no) => {
    const id = next++;
    waits.set(id, { ok: ok as (v: unknown) => void, no, tick });
    start().postMessage({ id, job, arg });
  });
}
/** Loads the 3D body once; gives its raw data for drawing. */
export function boot(): Promise<ArrayBuffer> {
  booted ??= send('boot', { base: new URL(import.meta.env.BASE_URL, window.location.href).href }).then((r) => r.raw).catch((e: unknown) => { booted = undefined; throw e; });
  return booted;
}
export async function ask<J extends Exclude<JobName, 'boot'>>(job: J, arg: Parameters<Jobs[J]>[0], tick?: (a: number, b: number) => void): Promise<Out<J>> {
  if (job === 'person' || job === 'dress') await boot();
  return send(job, arg, tick);
}
