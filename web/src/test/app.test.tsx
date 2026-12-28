// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Item } from '../app/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });
beforeAll(() => { window.scrollTo = () => undefined; });
const tee: Item = { id: 't1', name: 'Blue tee', type: 'tee', w: 100, h: 100, outline: [[10, 10], [40, 5], [60, 5], [90, 10], [80, 95], [20, 95]], marks: { neckL: [40, 5], neckR: [60, 5], neckF: [50, 12], pitL: [22, 40], pitR: [78, 40], cuffTopL: [10, 12], cuffBotL: [14, 30], cuffTopR: [90, 12], cuffBotR: [86, 30], hemL: [20, 95], hemR: [80, 95] }, size: { how: 'fits', ease: 'regular' }, back: 'same', added: 1, worn: [], rev: 1 };

async function show(path: string) {
  window.history.replaceState(null, '', path);
  const { default: App } = await import('../App'), host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  await act(async () => { root.render(<App />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  return { host, text: () => host.textContent ?? '', close: () => act(async () => { root.unmount(); }) };
}
const press = (host: HTMLElement, name: string) => act(async () => { const b = [...host.querySelectorAll('button')].find((x) => x.textContent?.trim() === name || x.getAttribute('aria-label') === name); if (!b) throw new Error(`No button ${name}`); b.click(); await new Promise((r) => setTimeout(r, 20)); });

it('uses this app id for SDK requests', async () => {
  localStorage.setItem('fas:session', JSON.stringify({ token: 'synthetic-token', user: { id: 'synthetic-user', login: 'synthetic' } }));
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (u: RequestInfo | URL) => { seen.push(String(u)); return new Response('null', { status: 200 }); });
  const { fas } = await import('../App');
  await fas.kv.get('identity-probe');
  localStorage.clear();
  expect(seen).toContain('https://api.freeappstore.online/v1/apps/fitting-room/kv/identity-probe');
});
it.each([['/', 'Try on your own clothes'], ['/wardrobe', 'Nothing here yet'], ['/outfits', 'No outfits yet'], ['/me', 'Your shape'], ['/me/face', 'Take a selfie'], ['/me/shape', 'From the side'], ['/add', 'What are you scanning?'], ['/item/none', 'That item is gone']])('opens %s with nothing saved', async (path, words) => {
  const s = await show(path); expect(s.text()).toContain(words); await s.close();
});
it('walks from the mirror to a scan and tells each kind of item how to lie', async () => {
  const s = await show('/'); await press(s.host, '3Scan your first piece of clothing');
  expect(window.location.pathname).toBe('/add'); expect(s.text()).not.toContain('Take a photo');
  await press(s.host, 'Trousers'); expect(s.text()).toContain('Spread the legs'); expect(s.text()).toContain('Take a photo');
  await press(s.host, 'Boots'); expect(s.text()).toContain('One shoe only'); await press(s.host, 'Back'); expect(window.location.pathname).toBe('/wardrobe'); await s.close();
});
it('shows, wears, edits and deletes an item', async () => {
  const d = await import('../app/data'); await d.addItem(tee, new Uint8Array([1, 2, 3]));
  const s = await show('/wardrobe'); expect(s.text()).toContain('Blue tee');
  await act(async () => { [...s.host.querySelectorAll('button')].find((b) => b.textContent?.includes('Blue tee'))!.click(); });
  expect(window.location.pathname).toBe('/item/t1'); expect(s.text()).toContain('How does it fit you?'); expect(s.host.querySelectorAll('g[role=button]').length).toBe(11);
  await press(s.host, 'Loose'); expect(d.find('t1')!.size).toEqual({ how: 'fits', ease: 'loose' });
  await press(s.host, 'Wore it today'); expect(d.find('t1')!.worn).toHaveLength(1);
  await press(s.host, 'Try it on'); expect(d.get().wears).toEqual([{ id: 't1' }]); expect(window.location.pathname).toBe('/');
  await d.keepOutfit({ id: 'o1', name: 'Look', wears: [{ id: 't1' }], at: 1, worn: [], rev: 1 });
  await d.removeItem('t1'); expect(d.get().items).toHaveLength(0); expect(d.get().outfits).toHaveLength(0); expect(d.get().wears).toHaveLength(0); await s.close();
});
it('keeps a typed size only when it makes sense', async () => {
  const d = await import('../app/data'), s = await show('/me'), box = [...s.host.querySelectorAll('label')].find((l) => l.textContent === 'Height')!, f = document.getElementById(box.htmlFor) as HTMLInputElement;
  const type = async (v: string) => { await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; f.focus(); set.call(f, v); f.dispatchEvent(new Event('input', { bubbles: true })); }); await act(async () => { f.blur(); f.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };
  await type('181'); expect(d.get().me.height).toBe(181); expect(d.get().me.set).toBe(true);
  await type('18'); expect(d.get().me.height).toBe(181); expect(s.text()).toContain('Between 130 and 215 cm'); await s.close();
});
