import { splitLines, type RawLine } from './markdownBlocks';
import type { DiffTools, ReviewChange } from '../../contract/types';
import { insertByNeighbor } from '../../lib/order';
import type { PropertyRow } from './types';

interface Frontmatter {
  /** 이름 → 원문 줄과 값. 여러 줄 값과 주석도 원문 그대로 둔다 */
  entries: Map<string, { lines: RawLine[]; value: unknown }>;
  open: RawLine;
  close: RawLine;
}

/** 맨 앞의 속성과 나머지 본문. 속성이 없으면 frontmatter는 null, 읽을 수 없으면 undefined */
export function splitFrontmatter(text: string, tools: DiffTools): { frontmatter: Frontmatter | null | undefined; body: string; bodyLine: number } {
  const match = /^---[ \t]*(?:\r\n|\n)([\s\S]*?)(?<=\n)---[ \t]*(?:\r\n|\n|$)/.exec(text);
  if (!match) return { frontmatter: null, body: text, bodyLine: 1 };
  const all = splitLines(match[0]);
  const rest = { body: text.slice(match[0].length), bodyLine: all.length + 1 };
  const values = match[1]!.trim() === '' ? {} : tools.parseYaml(match[1]!);
  if (!values) return { frontmatter: undefined, ...rest };

  const entries: Frontmatter['entries'] = new Map();
  let waiting: RawLine[] = [];
  let current: RawLine[] | null = null;
  for (const line of all.slice(1, -1)) {
    const key = /^(?:"([^"]+)"|'([^']+)'|([^\s#\-"'{[][^:]*|-[^\s:][^:]*))\s*:(?:\s|$)/.exec(line.text);
    const name = key?.[1] ?? key?.[2] ?? key?.[3]?.trim();
    if (name !== undefined) {
      if (!(name in values) || entries.has(name)) return { frontmatter: undefined, ...rest };
      current = [...waiting, line];
      waiting = [];
      entries.set(name, { lines: current, value: values[name] });
    } else if (/^\s*#/.test(line.text) && !/^\s/.test(line.text)) waiting.push(line);
    else if (current) current.push(...waiting.splice(0), line);
    else waiting.push(line);
  }
  if (current) current.push(...waiting);
  if (entries.size !== Object.keys(values).length) return { frontmatter: undefined, ...rest };
  return { frontmatter: { entries, open: all[0]!, close: all.at(-1)! }, ...rest };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function reviewProperties(before: Frontmatter | null, after: Frontmatter | null) {
  const old = before?.entries ?? new Map();
  const now = after?.entries ?? new Map();
  const removed = new Set([...old.keys()].filter((key) => !now.has(key)));
  const rows: PropertyRow[] = insertByNeighbor([...now.keys()], [...old.keys()], removed).map((key) => {
    const changed = !old.has(key) || !now.has(key) || !same(old.get(key).value, now.get(key).value);
    return { key, change: changed ? `property:${key}` : null, ...(old.has(key) && { before: old.get(key).value }), ...(now.has(key) && { after: now.get(key).value }) };
  });
  const changes: ReviewChange[] = rows
    .filter((row) => row.change !== null)
    .map((row) => ({ id: row.change!, target: 'property', label: row.key, requires: [], kind: !('before' in row) ? 'added' : !('after' in row) ? 'removed' : 'modified' }));

  const compose = (rejected: ReadonlySet<string>): RawLine[] => {
    const lines = rows.flatMap((row): RawLine[] => (row.change && rejected.has(row.change) ? old.get(row.key) : now.get(row.key))?.lines ?? []);
    const frame = after ?? before;
    if (!frame || (lines.length === 0 && !after)) return [];
    // 속성이 모두 새로 생긴 것이었는데 다 되돌렸으면 틀도 없앤다
    if (lines.length === 0 && !before) return [];
    return [frame.open, ...lines, frame.close];
  };
  return { rows, changes, compose };
}
