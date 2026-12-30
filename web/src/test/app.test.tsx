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
it.each([['/', 'Try on your own clothes'], ['/wardrobe', 'Nothing here yet'], ['/outfits', 'No outfits yet'], ['/me', 'Your shape'], ['/me/face', 'Take a selfie'], ['/me/shape', 'From the side'], ['/add', 'Nothing to mark'], ['/item/none', 'That item is gone']])('opens %s with nothing saved', async (path, words) => {
  const s = await show(path); expect(s.text()).toContain(words); await s.close();
});
it('walks from the mirror to a scan and tells each kind of item how to lie', async () => {
  const s = await show('/'); await press(s.host, '3Scan your first piece of clothing');
  expect(window.location.pathname).toBe('/add'); expect(s.text()).not.toContain('Take a photo');
  expect(s.text()).toContain('Nothing to mark'); await press(s.host, 'Just the fabric'); await press(s.host, 'Trousers'); expect(s.text()).toContain('Photograph the fabric'); expect(s.text()).toContain('Tweed'); expect([...s.host.querySelectorAll('button')].some((b) => b.textContent === 'Boots')).toBe(false);
  await press(s.host, 'The whole item'); await press(s.host, 'Trousers'); expect(s.text()).toContain('Spread the legs'); expect(s.text()).toContain('Take a photo');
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
it('opens a shop link, and says so when a shop refuses', async () => {
  const s = await show('/add'); await press(s.host, 'Online');
  const type = async (v: string) => { const f = s.host.querySelector<HTMLInputElement>('form input')!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(f, v); f.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const seen: [string, RequestInit | undefined][] = [];
  vi.stubGlobal('fetch', async (u: RequestInfo | URL, i?: RequestInit) => { seen.push([String(u), i]); if (String(u).includes('closed')) throw new TypeError('Failed to fetch'); return new Response(JSON.stringify({ title: 'Red Wool Jumper', images: ['//cdn.open-shop.com/a.jpg'] }), { status: 200, headers: { 'content-type': 'application/json' } }); });
  await type('https://open-shop.com/products/red-jumper?v=1'); await press(s.host, 'Open the link');
  expect(s.text()).toContain('Red Wool Jumper'); expect(s.host.querySelector('img')!.getAttribute('src')).toBe('https://cdn.open-shop.com/a.jpg');
  expect(seen[0]![0]).toBe('https://open-shop.com/products/red-jumper.js'); expect(seen[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  await type('https://closed.com/item'); await press(s.host, 'Open the link');
  expect(s.text()).toContain('closed.com doesn’t let the app read its page'); expect(seen.filter(([u]) => u.includes('closed'))).toHaveLength(1);
  // Words never go anywhere by themselves: the AI needs a sign-in, a key and a press.
  await type('a blue linen shirt'); await act(async () => { await new Promise((r) => setTimeout(r, 200)); }); expect(s.text()).toContain('Let an AI find it in shops'); expect(s.text()).toMatch(/Sign in with Google|Open my keys/); expect(seen.some(([u]) => /openai|proxy/.test(u) || u.includes('linen'))).toBe(false); await s.close();
});

it('opens on the jacket that was just scanned and says how far it is', async () => {
  const d = await import('../app/data'), it2: Item = { ...tee, id: 'jk', name: 'Black jacket', type: 'jacket' };
  await d.addItem(it2, new Uint8Array([1])); d.putItOn(it2); expect(d.lastOn()?.id).toBe('jk'); d.putItOn(it2); expect(d.get().wears.some((w) => w.id === 'jk')).toBe(true);
  const s = await show('/'); const tile = () => [...s.host.querySelectorAll('button')].find((b) => b.textContent?.includes('Black jacket'));
  expect(tile()?.textContent).toMatch(/Going on|Not on/);
  // A tap while it is still on its way must not take it off again.
  await act(async () => { tile()!.click(); }); expect(d.get().wears.some((w) => w.id === 'jk')).toBe(true);
  d.takeOff('jk'); expect(d.get().wears.some((w) => w.id === 'jk')).toBe(false); await d.removeItem('jk'); await s.close();
});

it('takes in a size that is still being typed when a button is pressed', async () => {
  const d = await import('../app/data'), s = await show('/me'), box = [...s.host.querySelectorAll('label')].find((l) => l.textContent === 'Height')!, f = document.getElementById(box.htmlFor) as HTMLInputElement;
  await act(async () => { f.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(f, '177'); f.dispatchEvent(new Event('input', { bubbles: true })); });
  await press(s.host, 'Curls'); expect(document.activeElement).not.toBe(f); expect(d.get().me.height).toBe(177); await s.close();
});
it('keeps a slider that is let go of without a word from the phone', async () => {
  const d = await import('../app/data'), s = await show('/me'), f = s.host.querySelector<HTMLInputElement>('input[type=range]')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(f, '80'); f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 1100)); }); expect(d.get().me.gender).toBe(0.8); await s.close();
});
it('does not dress the person again for a new name', async () => {
  const d = await import('../app/data'); await d.addItem({ ...tee, id: 'nm' }, new Uint8Array([1])); const rev = d.find('nm')!.rev;
  await d.editItem('nm', { name: 'Best tee' }); expect(d.find('nm')).toMatchObject({ name: 'Best tee', rev }); await d.editItem('nm', { back: 'plain' }); expect(d.find('nm')!.rev).toBe(rev + 1); await d.removeItem('nm');
});

it('shows the choices of a made item, and offers to make a scanned one again', async () => {
  const d = await import('../app/data'), { shapeOf } = await import('../app/make');
  await d.addItem({ ...tee, id: 'm1', name: 'Striped tee', back: 'photo', made: { way: 'fabric', wide: 20, span: 0.5, turn: 0, light: 1, shape: shapeOf('tee') } }, new Uint8Array([1]), new Uint8Array([2]));
  const s = await show('/item/m1'); expect(s.text()).not.toContain('What does the back look like?'); expect(s.text()).not.toContain('Points');
  await press(s.host, 'Change fabric or shape'); expect(window.location.pathname).toBe('/make/m1');
  for (const w of ['Pattern size', 'Your square is 20 cm wide', 'Direction', 'Sleeves', 'Neck', 'Ribbed']) expect(s.text()).toContain(w);
  expect(d.get().wears.some((w) => w.id === 'm1')).toBe(true);
  await press(s.host, 'Use another fabric'); expect(s.text()).toContain('Make Striped tee again'); await s.close();
  await d.addItem({ ...tee, id: 'm2', name: 'Bad scan' }, new Uint8Array([1])); const q = await show('/item/m2'); await press(q.host, 'From a close-up of its fabric');
  expect(q.text()).toContain('Make Bad scan again'); expect(q.text()).toContain('Use the photo it has'); await q.close(); await d.removeItem('m1'); await d.removeItem('m2');
});
