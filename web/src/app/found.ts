// What a shop's page or an AI search says about an item: names, pictures and size tables, read with care because
// anyone may have written them.
import { type Reading, type SizeRow, type TypeId, typeOf } from './types';

export type Shown = 'flat' | 'standing' | 'worn';
export interface Found { name: string; type?: TypeId | undefined; pictures: string[]; link?: string | undefined; shop?: string | undefined; sizes: SizeRow[]; shown?: Shown | undefined }

/** Only plain https addresses, with no name or password in them. */
export function safeLink(u: unknown, base?: string): string | undefined {
  if (typeof u !== 'string' || !u.trim()) return undefined;
  try { const v = new URL(u.trim(), base); if (v.protocol === 'http:') v.protocol = 'https:'; return v.protocol === 'https:' && !v.username && !v.password && v.hostname.includes('.') ? v.href : undefined; } catch { return undefined; }
}
export const shopOf = (link: string) => new URL(link).hostname.replace(/^www\./, '');
/** A web address in what somebody pasted or shared, if there is one. */
export function linkIn(text: string): string | undefined {
  const m = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0].replace(/[).,;!?]+$/, '');
  if (m) return safeLink(m);
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text.trim()) ? safeLink(`https://${text.trim()}`) : undefined;
}
export const words = (s: unknown, max = 60) => (typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

const KINDS: [RegExp, TypeId][] = [
  [/\b(sandals?|flip.?flops?|sliders?|espadrilles?)\b/, 'sandals'], [/\bboots?\b(?!.?cut)/, 'boots'], [/\b(shoes?|trainers?|sneakers?|loafers?|heels|pumps|brogues|oxfords|ballerinas?|ballet flats|mules)\b/, 'shoes'],
  [/\b(sleeveless|strappy|slip|cami|halter|sun)\b.*\bdress\b|\bsundress\b|\bpinafore\b/, 'strapdress'], [/\b(dress(es)?|gown)\b(?! (shirt|trousers|pants))/, 'dress'],
  [/\b(shorts|bermudas?)\b/, 'shorts'], [/\b(skirt|skort)\b/, 'skirt'], [/\b(trousers|jeans|pants|chinos?|leggings|joggers|slacks|culottes)\b/, 'trousers'],
  [/\b(coat|parka|trench|overcoat)\b/, 'coat'], [/\bblazer\b/, 'blazer'], [/\b(jacket|gilet|anorak|windbreaker|bomber)\b/, 'jacket'], [/\b(tank|vest|camisole|cami|sleeveless|singlet)\b/, 'vest'],
  [/\b(jumper|sweater|sweatshirt|hoodie|hoody|cardigan|pullover|fleece|knitwear)\b/, 'jumper'], [/\blong.?sleeved?\b.*\b(tee|t.?shirt|top)\b|\b(tee|t.?shirt|top)\b.*\blong.?sleeved?\b/, 'longsleeve'], [/\b(t.?shirts?|tee|polo)\b/, 'tee'], [/\b(shirt|blouse)\b/, 'shirt'], [/\btop\b/, 'tee'],
];
/** The kind of item a name speaks of. */
export const guessType = (name: string): TypeId | undefined => { const s = name.toLowerCase().replace(/[-_/]+/g, ' '); return KINDS.find(([r]) => r.test(s))?.[1]; };

type Part = 'chest' | 'waist' | 'hips' | 'width';
const PARTS: [RegExp, Part][] = [[/pit.to.pit|flat|half chest|chest width|width/i, 'width'], [/chest|bust/i, 'chest'], [/waist/i, 'waist'], [/hips?\b|seat/i, 'hips']];
const LIMITS: Record<Part, [number, number]> = { chest: [50, 190], waist: [40, 180], hips: [55, 200], width: [20, 110] };
/** Reads "86-91", "34 to 36 in" or 88 as centimetres, low to high. */
export function range(v: unknown, inches: boolean): [number, number] | undefined {
  const s = String(v ?? '').replace(/(\d)\s*(½|1\/2)/g, '$1.5').replace(/(\d),(\d)/g, '$1.$2'), n = (s.match(/\d+(\.\d+)?/g) ?? []).map(Number), k = inches || /["”]|\bin(ch(es)?)?\b/i.test(s) ? 2.54 : 1;
  if (!n.length || n.length > 4) return undefined;
  const a = Math.min(n[0]!, n[1] ?? n[0]!), b = Math.max(n[0]!, n[1] ?? n[0]!);
  return [Math.round(a * k * 10) / 10, Math.round(b * k * 10) / 10];
}
/** Keeps the size rows that make sense. */
export function cleanSizes(rows: unknown): SizeRow[] {
  if (!Array.isArray(rows)) return [];
  const out: SizeRow[] = [];
  for (const r of rows.slice(0, 30) as Record<string, unknown>[]) {
    const size = words(typeof r?.size === 'number' ? String(r.size) : r?.size, 16); if (!size || out.some((o) => o.size === size)) continue;
    const row: SizeRow = { size };
    for (const p of ['chest', 'waist', 'hips', 'width'] as const) {
      const v = r[p], q = Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : typeof v === 'number' ? [v] : [];
      if (!q.length) continue;
      const a = Math.min(...q), b = Math.max(...q), [lo, hi] = LIMITS[p];
      if (a >= lo && b <= hi) row[p] = [a, b];
    }
    if (row.chest || row.waist || row.hips || row.width) out.push(row);
  }
  return out;
}
/** Reads a size table written as rows of cells, with sizes down the side or along the top. */
export function readTable(cells: string[][], note = ''): SizeRow[] {
  const part = (s: string) => PARTS.find(([r]) => r.test(s))?.[1], head = cells[0] ?? [];
  if (head.filter(part).length < 1) {
    // Sizes along the top: turn the table on its side.
    if (!cells.some((r) => part(r[0] ?? ''))) return [];
    const wide = Math.max(...cells.map((r) => r.length)), turned = Array.from({ length: wide }, (_, i) => cells.map((r) => r[i] ?? ''));
    return turned[0]?.some(part) ? readTable(turned, note) : [];
  }
  const all = `${note} ${cells.map((r) => r.join(' ')).join(' ')}`, cm = /\bcms?\b|centimet/i.test(all), says = !cm && /\binch|\bin\b|["”]/i.test(all);
  const rows = cells.slice(1).map((r) => {
    const o: Record<string, unknown> = { size: r[0] };
    head.forEach((h, i) => { const p = i ? part(h) : undefined; if (p && !o[p] && !(cm && /\binch|\(in\)|["”]/i.test(h))) o[p] = range(r[i], says); });
    return o;
  });
  // With no unit written, a chest or waist that small can only be in inches.
  const firsts = rows.flatMap((o) => [o.chest, o.hips]).filter(Array.isArray).map((v) => (v as number[])[0]!);
  if (!cm && !says && firsts.length && Math.max(...firsts) < 65) for (const o of rows) for (const p of ['chest', 'waist', 'hips', 'width']) if (Array.isArray(o[p])) o[p] = (o[p] as number[]).map((v) => Math.round(v * 25.4) / 10);
  return cleanSizes(rows);
}
export interface Near { size: string; part: 'chest' | 'waist' | 'hips'; yours: number; off: number }
/** The size in a shop's table that is nearest to a body. `off` is how many cm the body is outside that size. */
export function nearSize(rows: SizeRow[], type: TypeId, r: Pick<Reading, 'chest' | 'waist' | 'hips'>): Near | null {
  const { group } = typeOf(type); if (group === 'shoes') return null;
  for (const part of (group === 'bottoms' ? ['waist', 'hips'] : ['chest', 'waist']) as ('chest' | 'waist' | 'hips')[]) {
    const l = rows.flatMap((o) => { const v = o[part]; return v ? [{ size: o.size, part, yours: r[part], off: r[part] < v[0] ? v[0] - r[part] : r[part] > v[1] ? r[part] - v[1] : 0, mid: Math.abs((v[0] + v[1]) / 2 - r[part]) }] : []; });
    const best = l.sort((a, b) => a.off - b.off || a.mid - b.mid)[0];
    if (best && l.length > 1) return { size: best.size, part, yours: Math.round(best.yours), off: Math.round(best.off) };
  }
  return null;
}
