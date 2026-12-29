import { type ReactNode, useEffect, useState } from 'react';
import { initApp } from '@freeappstore/sdk';
import { type NavItem, type SettingDefinition, Shell, useToast } from '@freeappstore/sdk/ui';
import { open, useData } from './app/data';
import { Icon, IconButton, says } from './ui/bits';
import { BodyScan } from './ui/BodyScan';
import { FaceScan } from './ui/FaceScan';
import { ItemScreen } from './ui/ItemScreen';
import { Make } from './ui/Make';
import { MeScreen } from './ui/Me';
import { type Go, MirrorScreen, sharePicture } from './ui/MirrorScreen';
import { Outfits } from './ui/Outfits';
import { Scan } from './ui/Scan';
import { Wardrobe } from './ui/Wardrobe';

export const fas = initApp({ appId: 'fitting-room' });

const NAV: NavItem[] = [
  { label: 'Mirror', href: '/', title: 'Fitting Room', icon: <Icon name="mirror" /> },
  { label: 'Wardrobe', href: '/wardrobe', title: 'Wardrobe — Fitting Room', icon: <Icon name="hanger" /> },
  { label: 'Outfits', href: '/outfits', title: 'Outfits — Fitting Room', icon: <Icon name="outfits" /> },
  { label: 'Me', href: '/me', title: 'Me — Fitting Room', icon: <Icon name="me" /> },
];
const SETTINGS: SettingDefinition[] = [{ key: 'units', label: 'Sizes in', type: 'select', options: [{ value: 'cm', label: 'Centimetres and kilograms' }, { value: 'inches', label: 'Inches and pounds' }], default: 'cm' }];

function screen(path: string, go: Go): ReactNode {
  if (path.startsWith('/item/')) return <ItemScreen id={decodeURIComponent(path.slice(6))} go={go} />;
  if (path.startsWith('/make/')) return <Make id={decodeURIComponent(path.slice(6))} go={go} />;
  switch (path) {
    case '/wardrobe': return <Wardrobe go={go} />;
    case '/outfits': return <Outfits go={go} />;
    case '/me': return <MeScreen go={go} />;
    case '/me/face': return <FaceScan go={go} />;
    case '/me/shape': return <BodyScan go={go} />;
    case '/add': return <Scan go={go} app={fas} />;
    default: return <MirrorScreen go={go} />;
  }
}
/** Where the back button of an inner screen leads. */
const parent = (path: string) => (path.startsWith('/me/') ? '/me' : path === '/add' || path.startsWith('/item/') ? '/wardrobe' : path.startsWith('/make/') ? `/item/${path.slice(6)}` : null);

function Share() {
  const d = useData(), toast = useToast();
  return <IconButton icon="share" label="Share a picture" disabled={!d.wears.length} onClick={() => void sharePicture().catch((e: unknown) => toast.show(says(e)))} />;
}
export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    void open();
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    // On an iPhone a press on a button leaves the cursor in the box, so what was typed there is taken in first.
    const settle = (e: MouseEvent) => { const a = document.activeElement; if (a instanceof HTMLInputElement && a.type !== 'range' && a.type !== 'file' && e.target instanceof Node && !a.contains(e.target) && !(e.target instanceof Element && e.target.closest('label')?.contains(a))) a.blur(); };
    document.addEventListener('click', settle, true);
    return () => { window.removeEventListener('popstate', sync); document.removeEventListener('click', settle, true); };
  }, []);
  const go = (href: string) => { window.history.pushState(null, '', href); setPath(window.location.pathname); window.scrollTo(0, 0); };
  const up = parent(path), wide = path === '/' || path === '/me';
  return (
    <Shell app={fas} appName="Fitting Room" nav={NAV} navPlacement="bottom" onNavigate={go} settings={SETTINGS} about={<About />}
      headerActions={up ? <IconButton icon="back" label="Back" onClick={() => go(up)} /> : path === '/' ? <Share /> : undefined}>
      <div className={`mx-auto w-full px-4 pt-2 pb-8 sm:px-8 sm:pt-6 ${wide ? 'max-w-3xl lg:max-w-6xl' : 'max-w-3xl'}`}>{screen(path, go)}</div>
    </Shell>
  );
}
function About() {
  return (
    <div className="space-y-2">
      <p>Fitting Room dresses a 3D version of you in your own clothes. It is a free app on <a href="https://freeappstore.online" className="font-semibold text-accent underline">FreeAppStore</a>.</p>
      <p><strong>Your photos stay on this device.</strong> Your face, body and clothes are found and cut out by the app itself, on your phone. Nothing is uploaded.</p>
      <p><strong>Clothes from online.</strong> A picture you choose or paste stays here too. A link is opened straight from the shop, which sees that as any other visit. If you let an AI look for an item, only the link or the words you typed go to OpenAI, with your own key. Fitting Room is not connected to any shop, and it buys nothing.</p>
      <p><strong>Clothes made from their fabric.</strong> A close-up gives the material; the shape is a ready-made one that you pick. Seams, buttons and collars are drawn on, so small details can differ from yours.</p>
      <p><strong>It shows the look, not a promise of fit.</strong> The front comes from your photo, the sides and most backs are worked out, and cloth is treated as slightly soft and not very stretchy. Room and tightness are only as good as the sizes you type in.</p>
      <p>The body is built from MakeHuman data, and the sample clothes come from the Clothing dataset; both are free of copyright (CC0). Photo recognition uses Google’s MediaPipe models; the one that takes clothes off a model’s photo is downloaded from Google the first time.</p>
    </div>
  );
}
