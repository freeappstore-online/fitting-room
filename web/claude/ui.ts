// The parts of the store's kit that the screens use, without its shell: no account, no install, no router.
import { useSyncExternalStore } from 'react';

export { ConfirmDialog, EmptyState, ProgressBar, Spinner } from '../node_modules/@freeappstore/sdk/dist/ui/components.js';
export { PageHeader } from '../node_modules/@freeappstore/sdk/dist/ui/page.js';
export { ToastProvider, useToast } from '../node_modules/@freeappstore/sdk/dist/ui/shell-resilience.js';

const KEY = 'fitting-room:', memory = new Map<string, string>(), hears = new Set<() => void>();
const read = (k: string) => { if (memory.has(k)) return memory.get(k)!; try { return localStorage.getItem(KEY + k) ?? ''; } catch { return ''; } };
/** A setting kept in this browser. */
export function useSetting<T extends string>(key: string): [T | undefined, (v: T) => void] {
  const v = useSyncExternalStore((f) => { hears.add(f); return () => hears.delete(f); }, () => read(key));
  return [(v || undefined) as T | undefined, (x) => { memory.set(key, x); try { localStorage.setItem(KEY + key, x); } catch { /* kept until the page closes */ } hears.forEach((f) => f()); }];
}
