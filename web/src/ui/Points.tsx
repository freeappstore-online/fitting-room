// Step two of a scan: check the points where the garment meets the body.
import { useId } from 'react';
import { MARKS, type Kind, type Marks, type P2 } from '../engine/pattern';
import { widthMarks } from '../app/types';
import { Handles } from './Handles';

const NAMES: Record<string, string> = { neck: 'neck edge, at the shoulder', neckF: 'front of the neckline', cuffTop: 'cuff, top edge', cuffBot: 'cuff, under edge', pit: 'armpit', hem: 'bottom edge', shoulder: 'shoulder edge', waist: 'waistband end', crotch: 'crotch', hemOut: 'leg opening, outside', hemIn: 'leg opening, inside' };
export const nameOf = (k: string) => (k === 'neckF' || k === 'crotch' ? NAMES[k]! : `${k.endsWith('L') ? 'Left' : 'Right'} ${NAMES[k.slice(0, -1)] ?? k}`);
/** The join lines help the eye see which points belong together. */
const LINES: Record<Kind, [string, string][]> = {
  top: [['neckL', 'neckF'], ['neckF', 'neckR'], ['cuffTopL', 'cuffBotL'], ['cuffTopR', 'cuffBotR'], ['hemL', 'hemR']], dress: [['neckL', 'neckF'], ['neckF', 'neckR'], ['cuffTopL', 'cuffBotL'], ['cuffTopR', 'cuffBotR'], ['hemL', 'hemR']],
  sleeveless: [['neckL', 'neckF'], ['neckF', 'neckR'], ['shoulderL', 'pitL'], ['shoulderR', 'pitR'], ['hemL', 'hemR']], strapdress: [['neckL', 'neckF'], ['neckF', 'neckR'], ['shoulderL', 'pitL'], ['shoulderR', 'pitR'], ['hemL', 'hemR']],
  trousers: [['waistL', 'waistR'], ['hemOutL', 'hemInL'], ['hemInR', 'hemOutR']], skirt: [['waistL', 'waistR'], ['hemL', 'hemR']],
};
export function Points({ url, w, h, outline, kind, marks, onMove }: { url: string; w: number; h: number; outline: P2[]; kind: Kind; marks: Marks; onMove: (m: Marks) => void }) {
  const id = useId(), unit = Math.max(w, h) / 100, wide = widthMarks(kind), poly = outline.map((p) => p.join(',')).join(' ');
  return <Handles w={w} h={h} points={MARKS[kind].flatMap((k): [string, P2][] => (marks[k] ? [[k, marks[k]]] : []))} name={nameOf} sky={(k) => wide.includes(k)} onMove={(k, p) => onMove({ ...marks, [k]: p })} hint="Drag any point that is in the wrong place. Left and right are as you see them in the picture."
    picture={<><clipPath id={id}><polygon points={poly} /></clipPath><image href={url} width={w} height={h} clipPath={`url(#${id})`} preserveAspectRatio="none" /></>}
    lines={<><polygon points={poly} fill="none" className="stroke-ink" strokeWidth={unit * 0.3} strokeOpacity="0.5" />{LINES[kind].map(([a, b]) => marks[a] && marks[b] && <line key={a + b} x1={marks[a][0]} y1={marks[a][1]} x2={marks[b][0]} y2={marks[b][1]} className="stroke-accent" strokeWidth={unit * 0.5} strokeDasharray={`${unit * 1.4} ${unit}`} />)}</>} />;
}
