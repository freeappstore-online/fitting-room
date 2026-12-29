// Clothes from a shop or anywhere else online: a saved or copied picture, a link, or words for an AI to look for.
import { useEffect, useRef, useState } from 'react';
import type { FreeAppStore } from '@freeappstore/sdk';
import { Spinner } from '@freeappstore/sdk/ui';
import type { Ready } from '../app/finder';
import { type Found, linkIn } from '../app/found';
import { host } from '../app/host';
import { getPicture, lookUp, Refused, showsPicture, whose } from '../app/shop';
import { Button, Notice, PhotoButton, says } from './bits';

export type Web = Partial<Omit<Found, 'pictures'>>;
/** What another app shared to this one, once. */
async function shared(): Promise<Blob | undefined> {
  try { const c = await caches.open('fitting-room-shared'), r = await c.match('/shared-picture'); if (!r) return undefined; const b = await r.blob(); await c.delete('/shared-picture'); return b; } catch { return undefined; }
}
/** A picture or some words out of what was copied or dropped. */
const LONGEST = 4000;
const from = (d: DataTransfer | null) => ({ file: [...(d?.files ?? [])].find((f) => f.type.startsWith('image/')), text: d?.getData('text/plain') ?? '' });

export function Online({ app, onPicture }: { app: FreeAppStore; onPicture: (b: Blob, w: Web) => Promise<void> }) {
  const [text, setText] = useState(() => { const q = host.query().get('find') ?? ''; return linkIn(q) ?? q; }), [busy, setBusy] = useState(''), [bad, setBad] = useState('');
  const [found, setFound] = useState<Found[]>([]), [stuck, setStuck] = useState<{ about: Found; picture?: string } | null>(null), [ai, setAi] = useState<Ready | null>(null);
  const link = linkIn(text), stop = useRef(0);
  const run = async (what: string, job: (still: () => boolean) => Promise<void>) => {
    const me = ++stop.current; setBusy(what); setBad('');
    try { await job(() => stop.current === me); } catch (e) { if (stop.current === me) setBad(says(e)); }
    if (stop.current === me) setBusy('');
  };
  // A picture that comes in while an item is open belongs to that item.
  const about = stuck?.about, picture = (b: Blob) => run('Opening the picture', async () => { const { name, type, link: l, shop, sizes, shown } = about ?? {} as Web; await onPicture(b, { name, type, link: l, shop, sizes: sizes ?? [], ...(about ? {} : { shown }) }); });
  const pick = (f: Found, url: string) => run('Getting the picture', async (still) => {
    try { const b = await getPicture(url); if (still()) await onPicture(b, { ...f, ...(url === f.pictures[0] ? {} : { shown: undefined }) }); } catch (e) { if (!still()) return; if (!(e instanceof Refused)) throw e; setStuck({ about: f, picture: url }); }
  });
  const show = (l: Found[]) => { setFound(l); setStuck(null); };
  const look = (l = link) => run('Opening the page', async (still) => {
    show([]); if (!l) return;
    try { const f = await lookUp(l); if (still()) show([f]); } catch (e) {
      if (!still()) return; if (!(e instanceof Refused)) throw e;
      const about: Found = { name: '', pictures: [], link: l, shop: whose(l), sizes: [] };
      setStuck({ about }); void check(); void showsPicture(l).then((yes) => { if (yes && still()) setStuck({ about, picture: l }); });
    }
  });
  const check = () => import('../app/finder').then((m) => m.readiness(app)).then(setAi, () => setAi('key'));
  const search = () => run('The AI is looking', async (still) => { const m = await import('../app/finder'), l = await m.findOnline(app, text.trim(), link); if (still()) show(l); });
  const taken = useRef(picture); taken.current = picture;
  const paste = async () => { let go: string | undefined; await run('Reading what you copied', async () => {
    if (!navigator.clipboard?.read) throw new Error('This browser can’t paste with a button. Save the picture and choose it instead.');
    let items: ClipboardItems; try { items = await navigator.clipboard.read(); } catch { throw new Error('The browser did not let the app read what you copied. Allow it when it asks, or save the picture and choose it.'); }
    for (const i of items) { const t = i.types.find((x) => x.startsWith('image/')); if (t) { await onPicture(await i.getType(t), about ? { ...about, shown: undefined } : { sizes: [] }); return; } }
    // An iPhone gives a copied link as an address, not as words.
    for (const t of ['text/uri-list', 'text/plain', 'text/html']) for (const i of items) if (i.types.includes(t)) {
      let s = (await (await i.getType(t)).text()).trim();
      if (t === 'text/html') { const p = new DOMParser().parseFromString(s, 'text/html'); s = p.querySelector('img[src^="http"]')?.getAttribute('src') ?? p.querySelector('a[href^="http"]')?.getAttribute('href') ?? ''; }
      s = s.slice(0, LONGEST); if (!s) continue;
      const l = linkIn(s); if (l && l === stuck?.picture) throw new Error('Only the picture’s address was copied, not the picture. Save it to your photos, then use Choose a picture.');
      setText(l ?? s); setStuck(null); go = l; return;
    }
    throw new Error('There is no picture or link in what you copied.');
  }); if (go) void look(go); };
  useEffect(() => {
    const q = host.query();
    if (q.get('shared') === '1') void shared().then((b) => { if (b) void taken.current(b); else setBad('The shared picture did not arrive. Save it and choose it here.'); });
    else if (q.get('shared')) setBad('What you shared did not arrive. Save the picture and choose it here.');
    if (q.size) host.tidy();
    const onPaste = (e: ClipboardEvent) => { const { file, text: t } = from(e.clipboardData); if (file) { e.preventDefault(); void taken.current(file); } else if (host.links && !(e.target instanceof HTMLInputElement) && t.trim()) setText(linkIn(t) ?? t.trim().slice(0, LONGEST)); };
    const over = (e: DragEvent) => e.preventDefault(), drop = (e: DragEvent) => { e.preventDefault(); const { file, text: t } = from(e.dataTransfer); if (file) void taken.current(file); else if (host.links && t.trim()) setText(linkIn(t) ?? t.trim().slice(0, LONGEST)); };
    window.addEventListener('paste', onPaste); window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    const off = host.links ? app.auth.onChange(() => void check()) : () => {}, back = () => { if (host.links && document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', back);
    return () => { window.removeEventListener('paste', onPaste); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); document.removeEventListener('visibilitychange', back); off(); stop.current++; };
  }, []); // eslint-disable-line
  const words = text.trim(), askAi = !!words && (!link || !!stuck && !stuck.picture);
  return (
    <div>
      <h2 className="mt-5 text-xl font-bold">Use a picture</h2>
      <p className="mt-1 text-[0.95rem]">{host.links ? 'Save or copy' : 'Save'} a picture of the item from any shop. It can lie flat, stand on its own, or be worn by a model seen from the front.</p>
      <div className="mt-3 flex flex-wrap gap-2"><PhotoButton tone="main" disabled={!!busy} onFiles={(f) => void picture(f[0]!)}>Choose a picture</PhotoButton>{host.links && <Button icon="paste" disabled={!!busy} onClick={() => void paste()}>Paste</Button>}</div>
      {host.links && <form className="mt-7" onSubmit={(e) => { e.preventDefault(); if (busy || !words) return; if (link) void look(); else if (ai === 'ready') void search(); }}>
        <h2 className="text-xl font-bold">Or find it</h2>
        <label className="mt-1 block"><span className="text-[0.95rem]">Paste a link to the item, or describe it</span><input value={text} maxLength={LONGEST} autoComplete="off" autoCapitalize="off" enterKeyHint="search" placeholder="Shop link, or “red wool jumper”" onChange={(e) => { setText(e.target.value); setStuck(null); }} className="mt-2 min-h-11 w-full rounded-xl border border-line-strong bg-paper px-3 outline-none placeholder:text-muted focus:border-accent" /></label>
        {link && !askAi && <Button type="submit" icon="link" className="mt-3" disabled={!!busy}>Open the link</Button>}
      </form>}
      {busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>}
      {stuck && !busy && <div className="mt-4"><Notice>
        <p className="font-semibold">{stuck.about.shop} doesn’t let the app {stuck.picture ? 'use this picture by itself' : 'read its page'}.</p>
        {stuck.picture
          ? <><p className="mt-1">Press and hold the picture here and save it to your photos, then choose it. Or copy it, then paste it.</p>
            <img src={stuck.picture} alt={stuck.about.name || 'The item'} referrerPolicy="no-referrer" className="mt-3 max-h-80 rounded-xl" />
            <div className="mt-3 flex flex-wrap gap-2"><PhotoButton onFiles={(f) => void picture(f[0]!)}>Choose the saved picture</PhotoButton><Button icon="paste" onClick={() => void paste()}>Paste the picture</Button></div>
            {stuck.about.shop === 'Google' && <p className="mt-3 text-sm">This is Google’s small preview. The link to the shop’s own page often gives a sharper one.</p>}</>
          : <p className="mt-1">Open <a href={stuck.about.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">the item’s page</a>, press and hold its picture, and copy or save it. Then come back and use Paste or Choose a picture above.</p>}
      </Notice></div>}
      {askAi && !busy && <AskAi app={app} ready={ai} link={link} onFind={() => void search()} />}
      {bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>}
      {!busy && !stuck?.picture && found.map((f, n) => <section key={`${n}${f.name}`} className="mt-5"><h3 className="font-semibold">{f.name || 'The item'}</h3><p className="text-sm text-muted">{f.shop}{f.pictures.length > 1 ? `${f.shop ? '. ' : ''}Pick the picture that shows it best from the front, or from the side for shoes.` : ''}</p>
        <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">{f.pictures.map((u, i) => <li key={u}><button type="button" aria-label={`Use picture ${i + 1} of ${f.name || 'the item'}`} onClick={() => void pick(f, u)} className="flex h-36 w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl bg-panel outline-none focus-visible:ring-2 focus-visible:ring-accent"><img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" /></button></li>)}</ul></section>)}
      <p className="mt-6 text-sm text-muted">{host.links ? 'Pictures you choose or paste stay on this device. A link is opened straight from the shop.' : 'Pictures you choose stay on this device until you let Claude look at one.'}</p>
    </div>
  );
}
function AskAi({ app, ready, link, onFind }: { app: FreeAppStore; ready: Ready | null; link: string | undefined; onFind: () => void }) {
  const row = 'mt-3 inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 font-semibold text-ink';
  // Signing in leaves the page, so what was typed goes into the address and is there on the way back.
  const signIn = (p: 'google' | 'github') => { const t = document.querySelector<HTMLInputElement>('form input')?.value ?? ''; window.history.replaceState(null, '', `/add?online=1&find=${encodeURIComponent(t)}`); app.auth.signIn(p); };
  return (
    <div className="mt-4 rounded-2xl bg-panel p-4">
      <h3 className="font-semibold">{link ? 'Let an AI look for this item' : 'Let an AI find it in shops'}</h3>
      <p className="mt-1 text-sm">It uses your own OpenAI key, and each search costs you a few US cents. Only {link ? 'the link goes' : 'the words you typed go'} to OpenAI, never your photos or sizes.</p>
      {ready === 'ready' && <Button tone="main" icon="search" className="mt-3" onClick={onFind}>Find it</Button>}
      {ready === 'signin' && <><p className="mt-2 text-sm">Your key is kept with your FreeAppStore account, so sign in first.</p><div className="mt-3 flex flex-wrap gap-2"><Button onClick={() => signIn('google')}>Sign in with Google</Button><Button onClick={() => signIn('github')}>Sign in with GitHub</Button></div></>}
      {(ready === 'key' || ready === 'allow') && <><p className="mt-2 text-sm">{ready === 'key' ? 'Add your key on FreeAppStore’s key page and allow Fitting Room to use it.' : 'You have a key. Allow Fitting Room to use it on FreeAppStore’s key page.'} Then come back here.</p><a href={app.keys.manageUrl('openai')} target="_blank" rel="noopener noreferrer" className={row}>Open my keys</a></>}
      {ready === null && <p className="mt-2 text-sm text-muted">Checking whether your key is ready…</p>}
    </div>
  );
}
