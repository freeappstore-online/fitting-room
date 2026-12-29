// Where the app is running. FreeAppStore is the usual place; another entry (see ../../claude) changes these before it draws.
import type { Reader } from './recognise';

export interface Host {
  /** What follows the ? in the address of the screen. */
  query(): URLSearchParams;
  /** Takes that away again once it has been read. */
  tidy(): void;
  /** Hands a file to the person: a picture goes to the share sheet first, a backup only where downloads don't work. */
  give(b: Blob, name: string, picture: boolean): Promise<void>;
  /** Where the model that tells clothes from skin is, when it isn't fetched from Google's model store. */
  parts?: string;
  /** Whether pages and pictures of other sites can be opened from here. */
  links: boolean;
  /** Another way to start the engine. */
  engine?: () => Worker;
  /** An AI that looks at a photo of clothes when the person asks for it. */
  reader?: Reader;
}
export const host: Host = {
  query: () => new URLSearchParams(window.location.search),
  tidy: () => window.history.replaceState(null, '', '/add'),
  async give(b, name, picture) {
    const f = new File([b], name, { type: b.type });
    // An app on an iPhone's home screen has no downloads, so there the share sheet saves the file.
    if ((picture || (navigator as { standalone?: boolean }).standalone) && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; } }
    const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000);
  },
  links: true,
};
