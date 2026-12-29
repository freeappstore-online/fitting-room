// Gets an item from a shop's own page. The page is asked once, the way any visitor's browser would; when a shop
// doesn't let other sites read it, the app says so and leaves it at that.
import { cleanSizes, type Found, guessType, readTable, safeLink, shopOf, words } from './found';
import type { SizeRow } from './types';

/** Whose address it is. The hosts Google keeps its preview pictures on mean nothing to a person. */
export const whose = (link: string) => (/(^|\.)(gstatic|googleusercontent|ggpht)\.com$/.test(shopOf(link)) ? 'Google' : shopOf(link));
export class Refused extends Error { constructor(readonly shop: string, readonly what: 'page' | 'picture') { super(`${shop} doesn’t let other apps open its ${what === 'page' ? 'pages' : 'pictures'}.`); this.name = 'Refused'; } }
const ask = async (url: string, what: 'page' | 'picture'): Promise<Response> => {
  try { return await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }); } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') throw new Error(`${shopOf(url)} did not answer. Try again.`);
    if (!navigator.onLine) throw new Error('There is no connection. Try again when you are online.');
    throw new Refused(whose(url), what);
  }
};
const check = (r: Response, url: string, what: 'page' | 'picture') => {
  if (r.ok) return;
  if (r.status === 404 || r.status === 410) throw new Error(`${shopOf(url)} says that ${what} doesn’t exist.`);
  throw new Refused(whose(url), what);
};
/** The picture itself, if its site lets apps use it. */
export async function getPicture(url: string): Promise<Blob> {
  const r = await ask(url, 'picture'); check(r, url, 'picture');
  if (!/^image\//.test(r.headers.get('content-type') ?? '')) throw new Error('That address is not a picture.');
  if (Number(r.headers.get('content-length') ?? 0) > 25e6) throw new Error('That picture is too big. Save it and choose it instead.');
  return r.blob();
}

type Bag = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isA = (o: Bag, t: string) => list(o['@type']).includes(t);
function products(v: unknown, depth = 0): Bag[] {
  if (depth > 6 || !v || typeof v !== 'object') return [];
  if (Array.isArray(v)) return v.flatMap((x) => products(x, depth + 1));
  const o = v as Bag;
  if (isA(o, 'Product')) return [o];
  if (isA(o, 'ProductGroup')) { const [first] = products(o.hasVariant, depth + 1); return [{ ...first, ...o, image: o.image ?? first?.image }]; }
  return [...products(o['@graph'], depth + 1), ...products(o.mainEntity, depth + 1), ...products(o.itemListElement, depth + 1), ...products(o.item, depth + 1)];
}
const images = (v: unknown): string[] => list(v).flatMap((x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? list((x as Bag).contentUrl ?? (x as Bag).url).filter((u): u is string => typeof u === 'string') : []));
/** Bigger pictures cut out better; shops often write a small one in the page. */
const uniq = (l: (string | undefined)[]) => [...new Map(l.filter((u): u is string => !!u && !/\.svg(\?|$)|logo|placeholder/i.test(u)).map((u) => [u.split('?')[0], u])).values()].slice(0, 12);

/** Reads a shop's page: the data it gives to search engines first, then the picture it gives for sharing. */
export function readPage(html: string, url: string): Found | null {
  const doc = new DOMParser().parseFromString(html, 'text/html'), meta = (n: string) => doc.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.getAttribute('content') ?? undefined;
  let p: Bag | undefined;
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) { try { p ??= products(JSON.parse(s.textContent ?? ''))[0]; } catch { /* a broken block says nothing */ } }
  const name = words(p?.name) || words(meta('og:title')) || words(doc.title), pictures = uniq([...images(p?.image), meta('og:image:secure_url'), meta('og:image'), meta('twitter:image')].map((u) => safeLink(u, url)));
  if (!pictures.length) return null;
  let sizes: SizeRow[] = [];
  for (const t of doc.querySelectorAll('table')) if (!sizes.length) sizes = readTable([...t.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('th,td')].map((c) => words(c.textContent, 60))), words(t.previousElementSibling?.textContent, 200));
  const link = safeLink(p?.url, url), own = link && shopOf(link) === shopOf(url) ? link : url;
  return { name, type: guessType(`${name} ${words(p?.category, 200)}`) ?? guessType(new URL(url).pathname), pictures, link: own, shop: shopOf(url), sizes };
}
/** Reads what a Shopify shop gives for one product. */
export function readProduct(v: unknown, url: string): Found | null {
  const o = v as Bag | null; if (!o || typeof o !== 'object' || typeof o.title !== 'string') return null;
  const pictures = uniq([...images(o.images), ...images(o.featured_image)].map((u) => safeLink(u, url))); if (!pictures.length) return null;
  const about = typeof o.description === 'string' ? o.description : '', name = words(o.title);
  let sizes: SizeRow[] = [];
  if (/<table/i.test(about)) for (const t of new DOMParser().parseFromString(about, 'text/html').querySelectorAll('table')) if (!sizes.length) sizes = readTable([...t.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('th,td')].map((c) => words(c.textContent, 60))));
  return { name, type: guessType(name) ?? guessType(`${words(o.type)} ${list(o.tags).filter((t) => typeof t === 'string').join(' ')}`), pictures, link: url, shop: shopOf(url), sizes: cleanSizes(sizes) };
}
/** Whether an address that can't be read is a picture all the same: many have no ending that says so. */
export const showsPicture = (url: string) => new Promise<boolean>((yes) => {
  const i = new Image(), end = (ok: boolean) => { clearTimeout(t); i.onload = i.onerror = null; yes(ok); }, t = setTimeout(() => end(false), 15000);
  i.referrerPolicy = 'no-referrer'; i.onload = () => end(i.naturalWidth > 40 && i.naturalHeight > 40); i.onerror = () => end(false); i.src = url;
});
/** A result copied out of Google holds the shop's own addresses. */
function outOfGoogle(u: URL): { page?: string; picture?: string } {
  if (!/^(www\.|images\.)?google\.[a-z.]+$/.test(u.hostname)) return {};
  const q = (...n: string[]) => n.map((k) => safeLink(u.searchParams.get(k))).find(Boolean);
  return u.pathname === '/imgres' ? { page: q('imgrefurl'), picture: q('imgurl') } : u.pathname === '/url' ? { page: q('url', 'q') } : {};
}
export async function lookUp(given: string): Promise<Found> {
  const g = outOfGoogle(new URL(given)), link = g.page ?? given;
  if (g.picture) return { name: '', pictures: [g.picture], link, shop: shopOf(link), sizes: [] };
  const u = new URL(link), handle = /^(.*\/products\/[^/]+?)(\.js|\.json)?\/?$/.exec(u.pathname)?.[1];
  if (/\.(jpe?g|png|webp|avif)$/i.test(u.pathname)) { const name = words(decodeURIComponent(u.pathname.split('/').at(-1)!).replace(/\.\w+$/, '').replace(/^\d+px-/, '').replace(/[-_]+/g, ' ')); return { name, type: guessType(name), pictures: [link], link, shop: shopOf(link), sizes: [] }; }
  if (handle) {
    const r = await ask(`${u.origin}${handle}.js`, 'page');
    if (r.ok) { const f = readProduct(await r.json().catch(() => null), link); if (f) return f; } else if (r.status !== 404) check(r, link, 'page');
  }
  const r = await ask(link, 'page'); check(r, link, 'page');
  if (/^image\//.test(r.headers.get('content-type') ?? '')) return { name: '', pictures: [link], link, shop: shopOf(link), sizes: [] };
  const f = readPage(await r.text(), link);
  if (!f) throw new Error(`No picture of an item was found on that ${shopOf(link)} page. Open the item’s own page and copy its link.`);
  return f;
}
