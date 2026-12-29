import type { Citation } from 'contracts';
import type { NewCitation } from '../contract/types';
import { parseName } from './names';

const KINDS: Readonly<Record<string, Citation['kind']>> = {
  article: 'article', inproceedings: 'article', conference: 'article', incollection: 'article', book: 'book', inbook: 'book', techreport: 'report', phdthesis: 'report', mastersthesis: 'report', online: 'web', misc: 'document',
  JOUR: 'article', CONF: 'article', CPAPER: 'article', CHAP: 'article', BOOK: 'book', RPRT: 'report', THES: 'report', ELEC: 'web', WEB: 'web',
};
const year = (text: string | undefined): number | null => (/\d{4}/.exec(text ?? '') ? Number(/\d{4}/.exec(text!)![0]) : null);

/** `@article{key, title = {…}}`. 읽지 못한 항목은 건너뛴다 */
export function parseBibtex(text: string): NewCitation[] {
  const found: NewCitation[] = [];
  for (const { index, 0: head, 1: type } of text.matchAll(/@(\w+)\s*\{[^,{}]*,/g)) {
    const fields = readFields(text, index + head.length);
    const title = fields.get('title');
    if (!title || /^(string|comment|preamble)$/i.test(type!)) continue;
    found.push({
      title, kind: KINDS[type!.toLowerCase()] ?? 'document', origin: 'import',
      authors: (fields.get('author') ?? '').split(/\s+and\s+/i).filter(Boolean).map(parseName),
      year: year(fields.get('year') ?? fields.get('date')), venue: fields.get('journal') ?? fields.get('booktitle') ?? fields.get('publisher') ?? fields.get('institution') ?? fields.get('school') ?? null,
      volume: fields.get('volume') ?? null, issue: fields.get('number') ?? null, pages: fields.get('pages') ?? null, doi: fields.get('doi') ?? null, url: fields.get('url') ?? null, abstract: fields.get('abstract') ?? '',
    });
  }
  return found;
}
function readFields(text: string, from: number): Map<string, string> {
  const fields = new Map<string, string>();
  const next = /\s*,?\s*(\w[\w-]*)\s*=\s*/y;
  next.lastIndex = from;
  for (let match = next.exec(text); match; match = next.exec(text)) {
    let at = next.lastIndex;
    const start = at;
    const open = text[at];
    if (open === '{' || open === '"') {
      let depth = 0;
      for (at += 1; at < text.length; at += 1) {
        if (text[at] === '\\') at += 1;
        else if (text[at] === '{') depth += 1;
        else if (depth === 0 && text[at] === (open === '{' ? '}' : '"')) break;
        else if (text[at] === '}') depth -= 1;
      }
      fields.set(match[1]!.toLowerCase(), clean(text.slice(start + 1, at)));
      at += 1;
    } else {
      while (at < text.length && !/[,}\n]/.test(text[at]!)) at += 1;
      fields.set(match[1]!.toLowerCase(), clean(text.slice(start, at)));
    }
    next.lastIndex = at;
  }
  return fields;
}
const clean = (text: string): string => text.replace(/\\([&%$#_{}])/g, '$1').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

/** `TY  - JOUR`로 시작해 `ER  -`로 끝난다 */
export function parseRis(text: string): NewCitation[] {
  return text.split(/^ER\s{2}-.*$/m).flatMap((entry): NewCitation[] => {
    const lines = [...entry.matchAll(/^([A-Z][A-Z0-9])\s{2}-\s?(.*?)\r?$/gm)].map(([, tag, value]) => [tag!, value!.trim()] as const);
    const get = (...tags: string[]) => tags.map((tag) => lines.find(([name, value]) => name === tag && value !== '')?.[1]).find((value) => value !== undefined);
    const title = get('TI', 'T1');
    if (!title) return [];
    const [first, last] = [get('SP'), get('EP')];
    return [{
      title, kind: KINDS[get('TY') ?? ''] ?? 'document', origin: 'import', authors: lines.filter(([tag, value]) => (tag === 'AU' || tag === 'A1') && value !== '').map(([, value]) => parseName(value)),
      year: year(get('PY', 'Y1', 'DA')), venue: get('JO', 'T2', 'JF', 'PB') ?? null, volume: get('VL') ?? null, issue: get('IS') ?? null, pages: first && last ? `${first}–${last}` : (first ?? null), doi: get('DO') ?? null, url: get('UR') ?? null, abstract: get('AB', 'N2') ?? '',
    }];
  });
}
