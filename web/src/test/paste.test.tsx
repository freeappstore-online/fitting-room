// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { FreeAppStore } from '@freeappstore/sdk';
import { lookUp, whose } from '../app/shop';
import { Online } from '../ui/Online';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });
it('takes the shop out of a link copied from Google', async () => {
  const f = await lookUp('https://www.google.com/imgres?imgurl=https%3A%2F%2Fcdn.s.com%2Fa.jpg&imgrefurl=https%3A%2F%2Fs.com%2Fp%2F1&h=9');
  expect(f).toMatchObject({ pictures: ['https://cdn.s.com/a.jpg'], link: 'https://s.com/p/1', shop: 's.com' });
  expect(whose('https://encrypted-tbn2.gstatic.com/shopping?q=tbn:x')).toBe('Google'); expect(whose('https://notgstatic.com/a')).toBe('notgstatic.com');
});
it('shows a picture it may not read, so that it can be saved', async () => {
  // The address has no ending that says it is a picture, and a link copied on an iPhone comes as an address, not as words.
  const small = 'https://encrypted-tbn2.gstatic.com/shopping?q=tbn:x', took = vi.fn(async () => undefined);
  const copied = (type: string, b: Blob) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: async () => [{ types: [type], getType: async () => b }] } });
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
  vi.stubGlobal('Image', class { onload: (() => void) | null = null; onerror = null; naturalWidth = 200; naturalHeight = 200; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
  const app = { auth: { onChange: () => () => undefined, user: null } } as unknown as FreeAppStore, host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  const press = (name: string) => act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click(); await new Promise((r) => setTimeout(r, 150)); });
  await act(async () => { root.render(<Online app={app} onPicture={took} />); });
  copied('text/uri-list', new Blob([small])); await press('Paste');
  expect(host.textContent).toContain('Google doesn’t let the app use this picture by itself'); expect(host.querySelector('img')!.getAttribute('src')).toBe(small);
  await press('Paste the picture'); expect(host.textContent).toContain('Only the picture’s address was copied'); expect(host.querySelector('img')).not.toBeNull(); expect(took).not.toHaveBeenCalled();
  copied('image/png', new Blob(['x'], { type: 'image/png' })); await press('Paste the picture'); expect(took).toHaveBeenCalledOnce();
  await act(async () => { root.unmount(); });
});
