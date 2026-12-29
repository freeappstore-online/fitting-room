import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useState } from 'react';
import { useSetting } from '@freeappstore/sdk/ui';
import { pictureUrl } from '../app/data';
import { type Item, looks } from '../app/types';

const PATHS = {
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2',
  mirror: 'M7 3h10v14a5 5 0 0 1-10 0zM10 7l3-2M9 21h6', hanger: 'M12 8.5V8a2.2 2.2 0 1 0-2.2-2.2M12 8.5 21 15.5c1 .8.5 2.5-.8 2.5H3.8c-1.3 0-1.8-1.7-.8-2.5z', outfits: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5', plus: 'M12 5v14M5 12h14', camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', pictures: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 3-3L20 17M15 9.5h.01',
  share: 'M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8', shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.7 0 2.8-1.1 3.7-2.6M14 9.3C14.8 8 15.7 7 17 7h3M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5', save: 'M7 4h10v16l-5-4-5 4z',
  face: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 10h.01M15 10h.01M9 15c1.7 1.3 4.3 1.3 6 0', feet: 'M4 6h5v6l8 2.5c2 .6 3 1.8 3 3.5H4z', body: 'M12 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 9.5l6-1 6 1M12 8.5V14M12 14l-3 7.5M12 14l3 7.5', back: 'M15 5l-7 7 7 7', left: 'M9 14 4 9l5-5M4 9h9a6 6 0 0 1 0 12h-2', right: 'M15 14l5-5-5-5M20 9h-9a6 6 0 0 0 0 12h2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1', paste: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6M9 16h4', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', undo: 'M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3', check: 'M5 12.5 10 17.5 19.5 7', erase: 'M8 20h12M5 15.5 14 6.5l5.5 5.5-8 8H8.5z', brush: 'M20 4 10.5 13.5M8 13c-3 0-2 4-5 5.5 2.5 2 8 1.5 8-2.5a3 3 0 0 0-3-3z', tapPlus: 'M12 8v8M8 12h8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', tapMinus: 'M8 12h8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', flip: 'M12 3v18M9 7 3.5 17H9zM15 7l5.5 10H15z', edit: 'M4 20h4L19 9l-4-4L4 16z',
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={PATHS[name]} /></svg>;
}
const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper';
type Tone = 'main' | 'plain' | 'quiet' | 'danger';
const TONES: Record<Tone, string> = { main: 'bg-accent text-paper hover:bg-accent-hover', plain: 'border border-line-strong bg-paper text-ink hover:bg-panel', quiet: 'text-accent hover:bg-accent-soft', danger: 'border border-line-strong bg-paper text-danger hover:bg-danger-soft' };
export function Button({ tone = 'plain', icon, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; icon?: IconName }) {
  return <button type="button" {...p} className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2 text-[0.95rem] font-semibold transition-colors disabled:cursor-default disabled:opacity-50 ${TONES[tone]} ${RING} ${className}`}>{icon && <Icon name={icon} />}{children}</button>;
}
export function IconButton({ icon, label, on, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; on?: boolean }) {
  return <button type="button" aria-label={label} title={label} {...(on === undefined ? {} : { 'aria-pressed': on })} {...p} className={`inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-default disabled:opacity-40 ${on ? 'bg-accent text-paper' : 'text-ink hover:bg-accent-soft'} ${RING} ${className}`}><Icon name={icon} /></button>;
}
/** A slider that tells every step of the way what it stands at. `log` spreads small values out. */
export function Slide({ label, says: say, min, max, step = 1, value, log = false, onMove, ends }: { label: string; says: string; min: number; max: number; step?: number; value: number; log?: boolean; onMove: (v: number) => void; ends?: [string, string] }) {
  const to = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) * 200 : v), from = (v: number) => (log ? min * (max / min) ** (v / 200) : v);
  return <label className="block"><span className="flex items-baseline justify-between gap-3"><span className="text-sm font-semibold">{label}</span><span className="text-sm text-muted tabular-nums">{say}</span></span><input type="range" min={to(min)} max={to(max)} step={log ? 1 : step} value={to(value)} aria-valuetext={say} onChange={(e) => onMove(from(Number(e.target.value)))} className="mt-1 h-11 w-full cursor-pointer accent-accent" />{ends && <span className="flex justify-between text-xs text-muted"><span>{ends[0]}</span><span>{ends[1]}</span></span>}</label>;
}
/** A row of choices where one is picked. */
export function Choices<T extends string>({ label, options, value, onPick, wrap = true }: { label: string; options: readonly { id: T; label: string }[]; value: T | undefined; onPick: (v: T) => void; wrap?: boolean }) {
  return (
    <div role="group" aria-label={label} className={`flex gap-2 ${wrap ? 'flex-wrap' : '-mx-4 snap-x overflow-x-auto px-4 py-1'}`}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onPick(o.id)} className={`min-h-11 shrink-0 cursor-pointer rounded-full border px-4 text-[0.95rem] transition-colors ${value === o.id ? 'border-accent bg-accent font-semibold text-paper' : 'border-line-strong bg-paper text-ink hover:bg-panel'} ${RING}`}>{o.label}</button>)}
    </div>
  );
}
export function Swatches({ label, options, value, auto, names, onPick }: { label: string; options: string[]; value: string | undefined; auto?: string | undefined; names: string[]; onPick: (v: string | undefined) => void }) {
  const dot = (c: string, on: boolean, name: string, pick: () => void, word?: string) => (
    <button key={name} type="button" aria-label={name} title={name} aria-pressed={on} onClick={pick} className={`flex size-11 cursor-pointer items-center justify-center rounded-full border-2 ${on ? 'border-accent' : 'border-transparent'} ${RING}`}>
      <svg aria-hidden="true" viewBox="0 0 32 32" className="size-9"><circle cx="16" cy="16" r="15" fill={`rgb(${c})`} className="stroke-line-strong" />{word && <text x="16" y="19.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="white" stroke="black" strokeOpacity=".45" strokeWidth="2" paintOrder="stroke">{word}</text>}</svg>
    </button>
  );
  return <div role="group" aria-label={label} className="-mx-1 flex flex-wrap gap-0.5">{auto && dot(auto, !value, 'From my photo', () => onPick(undefined), 'photo')}{options.map((c, i) => dot(c, value === c || (!value && !auto && i === (names.indexOf('start') >= 0 ? names.indexOf('start') : -1)), names[i] ?? `Colour ${i + 1}`, () => onPick(c)))}</div>;
}
export const useInches = () => useSetting<string>('units')[0] === 'inches';
/** A length or weight someone types in. It is saved when they leave the box, if it makes sense. */
export function Measure({ label, hint, value, onSet, min, max, kg = false, needed = false, placeholder }: { label: string; hint?: string; value: number | undefined; onSet: (v: number | undefined) => void; min: number; max: number; kg?: boolean; needed?: boolean; placeholder?: string | undefined }) {
  const inch = useInches(), k = inch ? (kg ? 0.45359237 : 2.54) : 1, unit = inch ? (kg ? 'lb' : 'in') : kg ? 'kg' : 'cm', id = useId();
  const show = (v: number | undefined) => (v === undefined ? '' : String(Math.round((v / k) * 10) / 10));
  const [text, setText] = useState(show(value)), [bad, setBad] = useState('');
  useEffect(() => { setText(show(value)); setBad(''); }, [value, k]); // eslint-disable-line
  const done = () => {
    const t = text.trim().replace(',', '.');
    if (!t && !needed) { setBad(''); if (value !== undefined) onSet(undefined); return; }
    const v = Number(t) * k;
    if (!t || !Number.isFinite(v) || v < min - 0.1 || v > max + 0.1) { setBad(`Between ${Math.ceil(min / k)} and ${Math.floor(max / k)} ${unit}`); return; }
    setBad('');
    if (t !== show(value)) onSet(Math.round(v * 10) / 10);
  };
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      <div className={`mt-1 flex min-h-11 items-center rounded-xl border bg-paper px-3 focus-within:border-accent ${bad ? 'border-danger' : 'border-line-strong'}`}>
        <input id={id} inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder} aria-invalid={!!bad} aria-describedby={`${id}h`} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className="w-full min-w-0 bg-transparent py-2 outline-none placeholder:text-muted" />
        <span className="shrink-0 pl-2 text-sm whitespace-nowrap text-muted">{unit}</span>
      </div>
      <p id={`${id}h`} role={bad ? 'alert' : undefined} className={`mt-1 text-xs ${bad ? 'text-danger' : 'text-muted'}`}>{bad || hint}</p>
    </div>
  );
}
/** Opens the camera or the photo library through the phone's own picker, so the app needs no camera permission. */
export function PhotoButton({ onFiles, camera, many = false, children, tone = 'plain', disabled = false }: { onFiles: (f: File[]) => void; camera?: 'user' | 'environment'; many?: boolean; children: ReactNode; tone?: Tone; disabled?: boolean }) {
  return (
    <label className={`relative inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2 text-center text-[0.95rem] font-semibold focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-paper ${disabled ? 'pointer-events-none opacity-50' : ''} ${TONES[tone]}`}>
      <Icon name={camera ? 'camera' : 'pictures'} />{children}
      <input type="file" accept="image/*" {...(camera ? { capture: camera } : {})} multiple={many} disabled={disabled} className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </label>
  );
}
export function usePicture(key: string | undefined, rev?: number) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { let on = true; setUrl(undefined); if (key) void pictureUrl(key).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [key, rev]);
  return url;
}
/** An item cut out of its photo. */
export function CutOut({ item, className = '' }: { item: Item; className?: string }) {
  const url = usePicture(`${item.id}:front`, looks(item)), id = useId();
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${item.w} ${item.h}`} className={className}>
      <defs><clipPath id={id}><polygon points={item.outline.map((p) => p.join(',')).join(' ')} /></clipPath></defs>
      {url && <image href={url} width={item.w} height={item.h} clipPath={`url(#${id})`} preserveAspectRatio="none" />}
    </svg>
  );
}
export function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return <section className="mt-6 border-t border-line pt-5"><h2 className="text-xl font-bold">{title}</h2>{note && <p className="mt-1 text-sm text-muted">{note}</p>}<div className="mt-3 space-y-4">{children}</div></section>;
}
export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'info'; children: ReactNode }) {
  return <div role={tone === 'bad' ? 'alert' : undefined} className={`rounded-xl px-4 py-3 text-sm ${tone === 'bad' ? 'bg-danger-soft' : tone === 'warn' ? 'bg-warning-soft' : 'bg-panel'}`}>{children}</div>;
}
export const says = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
