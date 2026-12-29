// The app's screens and how they hang together, whatever frame they are shown in.
import { type ReactNode, useEffect } from 'react';
import type { FreeAppStore } from '@freeappstore/sdk';
import { useToast } from '@freeappstore/sdk/ui';
import { useData } from './app/data';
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

export type App = FreeAppStore;
export const NAV = [
  { label: 'Mirror', href: '/', title: 'Fitting Room', icon: <Icon name="mirror" /> },
  { label: 'Wardrobe', href: '/wardrobe', title: 'Wardrobe — Fitting Room', icon: <Icon name="hanger" /> },
  { label: 'Outfits', href: '/outfits', title: 'Outfits — Fitting Room', icon: <Icon name="outfits" /> },
  { label: 'Me', href: '/me', title: 'Me — Fitting Room', icon: <Icon name="me" /> },
];
export function screen(path: string, go: Go, app: App): ReactNode {
  if (path.startsWith('/item/')) return <ItemScreen id={decodeURIComponent(path.slice(6))} go={go} />;
  if (path.startsWith('/make/')) return <Make id={decodeURIComponent(path.slice(6))} go={go} />;
  switch (path) {
    case '/wardrobe': return <Wardrobe go={go} />;
    case '/outfits': return <Outfits go={go} />;
    case '/me': return <MeScreen go={go} />;
    case '/me/face': return <FaceScan go={go} />;
    case '/me/shape': return <BodyScan go={go} />;
    case '/add': return <Scan go={go} app={app} />;
    default: return <MirrorScreen go={go} />;
  }
}
/** Where the back button of an inner screen leads. */
export const parent = (path: string) => (path.startsWith('/me/') ? '/me' : path === '/add' || path.startsWith('/item/') ? '/wardrobe' : path.startsWith('/make/') ? `/item/${path.slice(6)}` : null);

export function Share() {
  const d = useData(), toast = useToast();
  return <IconButton icon="share" label="Share a picture" disabled={!d.wears.length} onClick={() => void sharePicture().catch((e: unknown) => toast.show(says(e)))} />;
}
/** On an iPhone a press on a button leaves the cursor in the box, so what was typed there is taken in first. */
export function useSettled() {
  useEffect(() => {
    const settle = (e: MouseEvent) => { const a = document.activeElement; if (a instanceof HTMLInputElement && a.type !== 'range' && a.type !== 'file' && e.target instanceof Node && !a.contains(e.target) && !(e.target instanceof Element && e.target.closest('label')?.contains(a))) a.blur(); };
    document.addEventListener('click', settle, true);
    return () => document.removeEventListener('click', settle, true);
  }, []);
}
/** How wide a screen may grow. */
export const width = (path: string) => `mx-auto w-full px-4 pt-2 pb-8 sm:px-8 sm:pt-6 ${path === '/' || path === '/me' ? 'max-w-3xl lg:max-w-6xl' : 'max-w-3xl'}`;
/** What to know about the clothes and the body, wherever the app runs. */
export function Notes() {
  return <>
    <p><strong>Clothes made from their fabric.</strong> A close-up gives the material; the shape is a ready-made one that you pick. Seams, buttons and collars are drawn on, so small details can differ from yours.</p>
    <p><strong>It shows the look, not a promise of fit.</strong> The front comes from your photo, the sides and most backs are worked out, and cloth is treated as slightly soft and not very stretchy. Room and tightness are only as good as the sizes you type in.</p>
  </>;
}
