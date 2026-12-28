// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { findOnline, readAnswer, request } from '../app/finder';
import { cleanSizes, guessType, linkIn, nearSize, range, readTable, safeLink } from '../app/found';
import { readPage, readProduct } from '../app/shop';
import type { P2 } from '../engine/pattern';
import { unfold } from '../engine/unfold';
import { isWorn, wornCut } from '../engine/worn';

it('takes only plain web addresses', () => {
  expect(safeLink('http://shop.com/a')).toBe('https://shop.com/a'); expect(safeLink('//cdn.shop.com/a.jpg', 'https://shop.com/x')).toBe('https://cdn.shop.com/a.jpg');
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'https://me:pw@shop.com', 'https://localhost/x', '', 7]) expect(safeLink(u)).toBeUndefined();
  expect(linkIn('Look at this! https://shop.com/p/1?x=2.')).toBe('https://shop.com/p/1?x=2'); expect(linkIn('shop.com/p/1')).toBe('https://shop.com/p/1'); expect(linkIn('red wool jumper')).toBeUndefined();
});
it.each([['Organic Cotton T-Shirt', 'tee'], ['501 Original Fit Jeans', 'trousers'], ['Bootcut jeans', 'trousers'], ['Chelsea boot', 'boots'], ['Oxford shirt dress', 'dress'], ['Strappy midi dress', 'strapdress'], ['Dress shirt', 'shirt'], ['Quilted jacket', 'jacket'], ['Long sleeve top', 'longsleeve'], ['Running shoes', 'shoes'], ['Pleated skirt', 'skirt'], ['Merino crew sweater', 'jumper'], ['Chino shorts', 'shorts'], ['Mug', undefined]])('knows what kind of item "%s" is', (n, t) => { expect(guessType(n)).toBe(t); });
it('reads size tables in cm or inches, either way up', () => {
  expect(range('34-36"', false)).toEqual([86.4, 91.4]); expect(range('86,5', false)).toEqual([86.5, 86.5]); expect(range('One size', false)).toBeUndefined();
  const cm = readTable([['Size', 'Chest (cm)', 'Waist (cm)'], ['S', '88-92', '74-78'], ['M', '96-100', '82-86']]); expect(cm).toEqual([{ size: 'S', chest: [88, 92], waist: [74, 78] }, { size: 'M', chest: [96, 100], waist: [82, 86] }]);
  expect(readTable([['', 'S', 'M'], ['Bust', '34', '36'], ['Length', '25', '26']])).toEqual([{ size: 'S', chest: [86.4, 86.4] }, { size: 'M', chest: [91.4, 91.4] }]);
  expect(readTable([['Colour', 'Price'], ['Red', '20']])).toEqual([]); expect(cleanSizes([{ size: 'M', chest: [5, 9000] }, { size: '<b>L</b>', chest: [100, 104] }, null, 'x'])).toEqual([{ size: 'L', chest: [100, 104] }]);
  expect(nearSize(cm, 'tee', { chest: 97, waist: 80, hips: 95 })).toEqual({ size: 'M', part: 'chest', yours: 97, off: 0 }); expect(nearSize(cm, 'tee', { chest: 120, waist: 80, hips: 95 })).toMatchObject({ size: 'M', off: 20 }); expect(nearSize(cm, 'boots', { chest: 97, waist: 80, hips: 95 })).toBeNull();
});
it('reads a shop page', () => {
  const ld = JSON.stringify({ '@graph': [{ '@type': 'BreadcrumbList' }, { '@type': ['Product'], name: 'Linen <i>Shirt</i>', image: [{ url: '/img/1.jpg?w=200' }, 'https://cdn.x.com/2.jpg'], url: 'https://evil.com/p' }] });
  const f = readPage(`<title>x</title><meta property="og:image" content="https://cdn.x.com/2.jpg?b"><script type="application/ld+json">{bad</script><script type="application/ld+json">${ld}</script><table><tr><th>Size</th><th>Chest cm</th></tr><tr><td>M</td><td>96</td></tr></table>`, 'https://www.x.com/p/1')!;
  expect(f).toMatchObject({ name: 'Linen Shirt', type: 'shirt', shop: 'x.com', link: 'https://www.x.com/p/1', sizes: [{ size: 'M', chest: [96, 96] }] }); expect(f.pictures).toEqual(['https://www.x.com/img/1.jpg?w=200', 'https://cdn.x.com/2.jpg?b']);
  expect(readPage('<title>Hello</title>', 'https://x.com')).toBeNull();
  expect(readProduct({ title: 'Wool Coat', images: ['//cdn.s.com/a.jpg'], type: 'Outerwear', description: '' }, 'https://s.com/products/a')).toMatchObject({ type: 'coat', pictures: ['https://cdn.s.com/a.jpg'], shop: 's.com' }); expect(readProduct({ no: 1 }, 'https://s.com')).toBeNull();
});
const reply = (items: unknown[], results: unknown[]) => ({ status: 'completed', output: [{ type: 'web_search_call', results }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ items }) }] }] });
const item = { name: 'Red jumper', kind: 'jumper', shop_page: 'https://s.com/p/1', pictures: ['https://cdn.s.com/a.jpg?w=900', 'https://made.up/b.jpg'], shown: 'worn', sizes: [{ size: 'M', chest: [96, 100], waist: null, hips: null, width: null }] };
const pic = { type: 'image_result', image_url: 'https://cdn.s.com/a.jpg', thumbnail_url: 'https://t.com/a', source_website_url: 'https://s.com/p/1' };
it('trusts an AI answer only for pictures its search returned', () => {
  expect(readAnswer(reply([item], [pic]))).toEqual([{ name: 'Red jumper', type: 'jumper', pictures: ['https://cdn.s.com/a.jpg'], link: 'https://s.com/p/1', shop: 's.com', sizes: [{ size: 'M', chest: [96, 100] }], shown: 'worn' }]);
  expect(readAnswer(reply([item], []))).toEqual([]); expect(readAnswer(null)).toEqual([]);
  expect(() => readAnswer({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] })).toThrow('would not look'); expect(() => readAnswer({ status: 'incomplete', output: [] })).toThrow('ran out of room');
});
it('sends the AI the link or the words and nothing else, and explains what goes wrong', async () => {
  const sent: string[] = [], app = (status: number, body: unknown) => ({ proxy: { fetch: async (_: string, i: RequestInit) => { sent.push(String(i.body)); return new Response(JSON.stringify(body), { status }); } } }) as unknown as Parameters<typeof findOnline>[0];
  expect(await findOnline(app(200, reply([item], [pic])), 'red wool jumper')).toHaveLength(1);
  const b = JSON.parse(sent[0]!) as ReturnType<typeof request>; expect(b.input).toBe('The item: red wool jumper'); expect(b).toMatchObject({ store: false }); expect(Object.keys(b).sort()).toEqual(['include', 'input', 'instructions', 'max_output_tokens', 'model', 'reasoning', 'store', 'text', 'tool_choice', 'tools']);
  expect(request('x', 'https://www.s.com/p/1')).toMatchObject({ input: 'The product page: https://www.s.com/p/1', tools: [{ filters: { allowed_domains: ['s.com'] } }] });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await expect(findOnline(app(403, {}), 'x')).rejects.toThrow('isn’t switched on'); await expect(findOnline(app(429, {}), 'x')).rejects.toThrow('limit'); await expect(findOnline(app(200, {}), 'x')).rejects.toThrow('found no picture');
});
it('takes a jumper off a person and lays it flat with its sleeves out', () => {
  const W = 300, H = 600, photo = { data: new Uint8ClampedArray(W * H * 4).fill(235), width: W, height: H }, clothes = new Float32Array(W * H), skin = new Float32Array(W * H);
  const paint = (x0: number, y0: number, w: number, h: number, c: [number, number, number], m: Float32Array) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = y * W + x; photo.data.set([...c, 255], i * 4); m[i] = 1; } };
  paint(110, 110, 80, 190, [170, 40, 40], clothes); paint(80, 112, 26, 170, [170, 40, 40], clothes); paint(194, 112, 26, 170, [170, 40, 40], clothes); paint(106, 112, 4, 60, [170, 40, 40], clothes); paint(190, 112, 4, 60, [170, 40, 40], clothes);
  paint(112, 300, 34, 240, [40, 60, 120], clothes); paint(154, 300, 34, 240, [40, 60, 120], clothes); paint(112, 300, 76, 30, [40, 60, 120], clothes); paint(82, 283, 22, 30, [220, 170, 140], skin); paint(196, 283, 22, 30, [220, 170, 140], skin); paint(135, 80, 30, 30, [220, 170, 140], skin);
  const pts: P2[] = Array.from({ length: 33 }, () => [0.5, 0.1]), put = (i: number, x: number, y: number) => { pts[i] = [x / W, y / H]; };
  put(11, 200, 122); put(12, 100, 122); put(13, 207, 200); put(14, 93, 200); put(15, 207, 284); put(16, 93, 284); put(23, 172, 305); put(24, 128, 305); put(25, 171, 420); put(26, 129, 420); put(27, 171, 535); put(28, 129, 535);
  const cl = { w: W, h: H, clothes, skin }; expect(isWorn(cl, pts)).toBe(true); expect(isWorn(cl, null)).toBe(false);
  const lay = (kind: 'top' | 'trousers') => { const m = wornCut(photo, cl, pts, kind)!, mask = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = m.data[Math.min(m.h - 1, Math.floor((y * m.h) / H)) * m.w + Math.min(m.w - 1, Math.floor((x * m.w) / W))]!; return unfold(photo, mask, pts.map(([x, y]): P2 => [x * W, y * H]), kind)!; };
  const top = lay('top'), k = top.marks, wide = (a: string, b: string) => Math.hypot(k[a]![0] - k[b]![0], k[a]![1] - k[b]![1]);
  expect(k.cuffTopL![0]).toBeLessThan(k.pitL![0]); expect(k.cuffTopR![0]).toBeGreaterThan(k.pitR![0]); expect(wide('neckL', 'cuffTopL')).toBeGreaterThan(wide('pitL', 'pitR') * 0.9); expect(top.hidden).toBeLessThan(0.2);
  const mid = (Math.floor((k.pitL![1] + k.hemL![1]) / 2) * top.front.width + Math.floor((k.pitL![0] + k.pitR![0]) / 2)) * 4; expect(top.front.data[mid]).toBeGreaterThan(120); expect(top.front.data[mid + 2]).toBeLessThan(80);
  const legs = lay('trousers').marks; expect(legs.crotch![1]).toBeLessThan(legs.hemInL![1]); expect(legs.hemOutL![0]).toBeLessThan(legs.hemInL![0]);
});
