import { useState } from 'react';
import { PageHeader, Spinner, useToast } from '@freeappstore/sdk/ui';
import { useFreeTools } from '../app/cutout';
import { setFace } from '../app/data';
import { type FaceShot, scanFace } from '../app/facescan';
import { Button, Notice, PhotoButton, says } from './bits';
import type { Go } from './MirrorScreen';

export function FaceScan({ go }: { go: Go }) {
  const toast = useToast(), [file, setFile] = useState<File | null>(null), [flip, setFlip] = useState(false), [shot, setShot] = useState<FaceShot | null>(null), [busy, setBusy] = useState(''), [bad, setBad] = useState('');
  useFreeTools();
  const read = async (f: File, turned: boolean) => {
    setFile(f); setFlip(turned); setBusy('Finding your face'); setBad(''); setShot(null);
    try { setShot(await scanFace(f, turned)); } catch (e) { setBad(says(e)); }
    setBusy('');
  };
  const use = async () => {
    if (!shot) return;
    setBusy('Saving');
    const ok = await setFace(shot.face, shot.bytes);
    toast.show(ok ? 'Your face is on' : 'Your face is on, but it could not be saved'); go('/me');
  };
  return (
    <div>
      <PageHeader title="Scan your face" />
      <h2 className="text-xl font-bold">Put your face on the 3D person</h2>
      {shot ? <img src={shot.url} alt="The photo, trimmed to your face" className="mx-auto mt-4 max-h-[46svh] rounded-2xl" /> : (
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.95rem]"><li>Look straight at the camera, held level with your eyes.</li><li>Relaxed face, mouth closed, no glasses, hair off your forehead.</li><li>Soft, even light, such as facing a window. One-sided light leaves shadows on the 3D face.</li></ul>
      )}
      {busy && <div role="status" className="mt-4 flex items-center gap-2 text-sm"><Spinner size={18} />{busy}</div>}
      {bad && <div className="mt-4"><Notice tone="bad">{bad}</Notice></div>}
      {shot && shot.advice.length > 0 && <div className="mt-4"><Notice><p className="font-semibold">You can use it, but another photo would look better.</p><ul className="mt-1 list-disc pl-5">{shot.advice.map((a) => <li key={a}>{a}</li>)}</ul></Notice></div>}
      {shot && <Button tone="main" className="mt-4 w-full" disabled={!!busy} onClick={() => void use()}>Use this face</Button>}
      <div className="mt-3 flex flex-wrap gap-2"><PhotoButton tone={shot ? 'plain' : 'main'} camera="user" disabled={!!busy} onFiles={(f) => void read(f[0]!, false)}>{shot ? 'Take another' : 'Take a selfie'}</PhotoButton><PhotoButton disabled={!!busy} onFiles={(f) => void read(f[0]!, false)}>Choose a photo</PhotoButton>{shot && file && <Button icon="flip" disabled={!!busy} onClick={() => void read(file, !flip)}>Flip it</Button>}</div>
      <p className="mt-3 text-sm text-muted">Your photo stays on this device. If a parting or a mole ends up on the wrong side, the camera mirrored the photo: press Flip it.</p>
      <Button tone="quiet" className="mt-2" onClick={() => go('/me')}>Cancel</Button>
    </div>
  );
}
