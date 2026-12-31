import { splitLines, type RawLine } from './lines';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { insertByNeighbor } from '../../lib/order';
import type { PropertyRow } from './types';

interface Frontmatter {
  /** 이름 → 원문 줄과 값. 여러 줄 값과 주석도 원문 그대로 둔다 */
  entries: Map<string, { lines: RawLine[]; value: unknown; /** 이름이 적힌 줄. 1부터 센다 */ line: number }>;
  open: RawLine;
  close: RawLine;
}

/** 속성 블록의 글을 속성마다 나눈다. 읽을 수 없으면 undefined */
export function readFrontmatter(text: string, tools: DiffTools): Frontmatter | undefined {
  const match = /^---[ \t]*(?:\r\n|\n)([\s\S]*?)(?<=\n)---[ \t]*(?:\r\n|\n|$)/.exec(text);
  if (match?.[0].length !== text.length) return undefined;
  const all = splitLines(match[0]);
  const values = match[1]!.trim() === '' ? {} : tools.parseYaml(match[1]!);
  if (!values) return undefined;

  const entries: Frontmatter['entries'] = new Map();
  let waiting: RawLine[] = [];
  let current: RawLine[] | null = null;
  for (const [index, line] of all.slice(1, -1).entries()) {
    const key = /^(?:"([^"]+)"|'([^']+)'|([^\s#\-"'{[][^:]*|-[^\s:][^:]*))\s*:(?:\s|$)/.exec(line.text);
    const name = key?.[1] ?? key?.[2] ?? key?.[3]?.trim();
    if (name !== undefined) {
      if (!(name in values) || entries.has(name)) return undefined;
      current = [...waiting, line];
      waiting = [];
      entries.set(name, { lines: current, value: values[name], line: index + 2 });
    } else if (/^\s*#/.test(line.text) && !/^\s/.test(line.text)) waiting.push(line);
    else if (current) current.push(...waiting.splice(0), line);
    else waiting.push(line);
  }
  if (current) current.push(...waiting);
  if (entries.size !== Object.keys(values).length) return undefined;
  return { entries, open: all[0]!, close: all.at(-1)! };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function reviewProperties(before: Frontmatter | null, after: Frontmatter | null) {
  const old: Frontmatter['entries'] = before?.entries ?? new Map();
  const now: Frontmatter['entries'] = after?.entries ?? new Map();
  const removed = new Set([...old.keys()].filter((key) => !now.has(key)));
  const rows: PropertyRow[] = insertByNeighbor([...now.keys()], [...old.keys()], removed).map((key) => {
    const changed = !old.has(key) || !now.has(key) || !same(old.get(key)!.value, now.get(key)!.value);
    return { key, change: changed ? `property:${key}` : null, ...(old.has(key) && { before: old.get(key)!.value }), ...(now.has(key) && { after: now.get(key)!.value }) };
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
  const lines = rows.flatMap(({ key, change }): SourceLine[] => (change === null ? [] : now.has(key) ? [{ change, side: 'after', line: now.get(key)!.line }] : [{ change, side: 'before', line: old.get(key)!.line }]));
  return { rows, changes, lines, compose };
}
