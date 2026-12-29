// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { host } from '../app/host';

vi.mock('@freeappstore/sdk/ui', () => import('../../claude/ui'));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeAll(() => { window.scrollTo = () => undefined; host.links = false; });
beforeEach(() => { document.body.innerHTML = ''; delete host.reader; });
const wait = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const claude = (json: (q: string, o: unknown) => Promise<unknown>, save = vi.fn(async () => ({}))) => { const ask = vi.fn(json); vi.stubGlobal('claude', { use: async (n: string) => (n === 'sample' ? Object.assign(async () => ({}), { json: ask, limits: async () => ({ images: { maxCount: 4 } }) }) : n === 'downloads' ? { save } : null) }); return { ask, save }; };
async function show(at = '/') {
  const { Frame, place } = await import('../../claude/Frame'); place.now = at;
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box);
  await act(async () => { root.render(<Frame engine />); }); await wait();
  const press = async (name: string) => { await act(async () => { const b = [...box.querySelectorAll('button')].find((x) => x.textContent?.trim() === name || x.getAttribute('aria-label') === name); if (!b) throw new Error(`No button ${name}`); b.click(); }); await wait(); };
  return { box, press, text: () => box.textContent ?? '', close: () => act(async () => { root.unmount(); }) };
}
it('walks through every screen without an address, and never asks Claude by itself', async () => {
  const c = claude(async () => ({})), s = await show(), was = window.location.href;
  expect(s.text()).toContain('Try on your own clothes');
  await s.press('Wardrobe'); expect(s.text()).toContain('Nothing here yet');
  await s.press('Outfits'); expect(s.text()).toContain('No outfits yet');
  await s.press('Me'); expect(s.text()).toContain('Your shape');
  await s.press('Settings'); await s.press('Inches and pounds'); expect(s.text()).toContain('your body photos and your sizes are never sent');
  await s.press('Back'); await s.press('3Scan your first piece of clothing'); expect(host.reader).toBeDefined();
  await s.press('The whole item'); expect(s.text()).toContain('Claude');
  await s.press('Online'); expect(s.text()).toContain('Choose a picture'); expect(s.text()).not.toContain('Or find it'); expect(s.text()).not.toContain('OpenAI');
  expect(window.location.href).toBe(was); expect(c.ask).not.toHaveBeenCalled(); await s.close();
});
it('works the same with no Claude there', async () => {
  vi.stubGlobal('claude', undefined); const s = await show('/add'); await s.press('The whole item');
  expect(host.reader).toBeUndefined(); expect(s.text()).not.toContain('Claude'); await s.close();
});
it('stops offering Claude after a no, and keeps it after a passing trouble', async () => {
  const { connect } = await import('../../claude/bridge'), told: (string | undefined)[] = [], picture = new Blob(['x'], { type: 'image/jpeg' }), stop = new AbortController().signal; let code = 'rate_limited';
  const c = claude(async () => { throw { code }; }); connect((t) => told.push(t)); await wait();
  await expect(host.reader!(picture, 'What is it?', stop)).rejects.toThrow('limit'); expect(host.reader).toBeDefined();
  expect(c.ask.mock.calls[0]![1]).toMatchObject({ images: picture });
  code = 'not_granted'; await expect(host.reader!(picture, 'What is it?', stop)).rejects.toThrow('not allowed'); expect(host.reader).toBeUndefined(); expect(told.at(-1)).toContain('not allowed');
  await host.give(new Blob(['{}']), 'backup.json', false); expect(c.save).toHaveBeenCalledWith(expect.objectContaining({ filename: 'backup.json' }));
});
