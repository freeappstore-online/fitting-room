// What the page gets from Claude: a look at a photo of clothes, and saving a file. Both only when the person asks.
import { host } from '../src/app/host';
import type { Reader } from '../src/app/recognise';

interface Sample { json(input: string, o: { images: Blob; signal: AbortSignal; onText?: () => void; modelTier: 'default' }): Promise<unknown>; limits(): Promise<{ images?: unknown }> }
interface Downloads { save(f: { filename: string; data: Blob }): Promise<unknown> }
type Use = (name: string) => Promise<unknown>;
const use: Use = async (name) => { try { return (await (window as { claude?: { use?: Use } }).claude?.use?.(name)) ?? null; } catch { return null; } };

/** Failures that last as long as the page is open. */
const GONE = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable']);
const WORDS: Record<string, string> = {
  not_granted: 'Claude was not allowed to look, so the app goes on by itself. To change that, close this page and open it again.',
  rate_limited: 'You have reached a limit on how much Claude can do for now. Go on by yourself, or try again later.',
  session_expired: 'Sign in to Claude again, then try once more.',
  image_rejected: 'Claude could not open this photo. Try another one.',
  refused: 'Claude would not look at this photo. Go on by yourself, or use another photo.',
  empty_completion: 'Claude gave no answer about this photo. Try a clearer one, or go on by yourself.',
  invalid_json: 'Claude’s answer could not be read. Try again, or go on by yourself.',
};
const LOST = 'Claude can’t look at photos here right now, so the app goes on by itself.', AGAIN = 'Claude could not be reached. Try again, or go on by yourself.';

/** Starts the bridge. `changed` is called when Claude becomes able to look at photos, or stops being so. */
export function connect(changed: (told?: string) => void) {
  void (async () => {
    const sample = await use('sample') as Sample | null;
    if (!sample || !(await sample.limits().catch(() => null))?.images) return;
    const look: Reader = async (picture, question, signal, onWords) => {
      try { return await sample.json(question, { images: picture, signal, modelTier: 'default', ...(onWords ? { onText: () => onWords() } : {}) }); } catch (e) {
        const code = String((e as { code?: unknown } | null)?.code ?? '');
        if (GONE.has(code)) { const told = WORDS[code] ?? LOST; delete host.reader; changed(told); throw new Error(told); }
        throw new Error(WORDS[code] ?? AGAIN);
      }
    };
    host.reader = look; changed();
  })();
  const files = use('downloads') as Promise<Downloads | null>;
  host.give = async (data, filename) => {
    const d = await files;
    if (!d) throw new Error('Files can’t be saved from here. Open this page in a web browser and try again.');
    try { await d.save({ filename, data }); } catch (e) { if ((e as { code?: unknown } | null)?.code === 'cancelled') return; throw new Error('The file was not saved.'); }
  };
}
