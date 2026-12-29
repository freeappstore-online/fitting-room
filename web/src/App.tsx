import { useEffect, useState } from 'react';
import { initApp } from '@freeappstore/sdk';
import { type SettingDefinition, Shell } from '@freeappstore/sdk/ui';
import { open } from './app/data';
import { NAV, Notes, parent, screen, Share, useSettled, width } from './screens';
import { IconButton } from './ui/bits';

export const fas = initApp({ appId: 'fitting-room' });

const SETTINGS: SettingDefinition[] = [{ key: 'units', label: 'Sizes in', type: 'select', options: [{ value: 'cm', label: 'Centimetres and kilograms' }, { value: 'inches', label: 'Inches and pounds' }], default: 'cm' }];

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    void open();
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('popstate', sync); };
  }, []);
  useSettled();
  const go = (href: string) => { window.history.pushState(null, '', href); setPath(window.location.pathname); window.scrollTo(0, 0); };
  const up = parent(path);
  return (
    <Shell app={fas} appName="Fitting Room" nav={NAV} navPlacement="bottom" onNavigate={go} settings={SETTINGS} about={<About />}
      headerActions={up ? <IconButton icon="back" label="Back" onClick={() => go(up)} /> : path === '/' ? <Share /> : undefined}>
      <div className={width(path)}>{screen(path, go, fas)}</div>
    </Shell>
  );
}
function About() {
  return (
    <div className="space-y-2">
      <p>Fitting Room dresses a 3D version of you in your own clothes. It is a free app on <a href="https://freeappstore.online" className="font-semibold text-accent underline">FreeAppStore</a>.</p>
      <p><strong>Your photos stay on this device.</strong> Your face, body and clothes are found and cut out by the app itself, on your phone. Nothing is uploaded.</p>
      <p><strong>Clothes from online.</strong> A picture you choose or paste stays here too. A link is opened straight from the shop, which sees that as any other visit. If you let an AI look for an item, only the link or the words you typed go to OpenAI, with your own key. Fitting Room is not connected to any shop, and it buys nothing.</p>
      <Notes />
      <p>The body is built from MakeHuman data, and the sample clothes come from the Clothing dataset; both are free of copyright (CC0). Photo recognition uses Google’s MediaPipe models; the one that takes clothes off a model’s photo is downloaded from Google the first time.</p>
    </div>
  );
}
