import { parseAttributes } from '@tiptap/core';
import type { DocumentLocation } from '../services';
import { BLOCK_NAME, splitBlocks } from './markdown';

/** 문서의 일부를 원문 그대로 꺼내거나 바꾼다. 나머지 글자는 건드리지 않는다 */

interface Range {
  from: number;
  to: number;
}

/** 위치가 가리키는 부분. 제목이면 다음 같은 단계 제목 전까지, block이면 그 `:::syncedSource`의 안쪽. 없으면 null */
export function readSection(markdown: string, { heading, block }: DocumentLocation): string | null {
  if (!heading && !block) return markdown;
  const range = block ? findSyncedSource(markdown, block) : heading!.startsWith('^') ? findNamedBlock(markdown, heading!.slice(1)) : findHeadingPath(markdown, heading!);
  return range && markdown.slice(range.from, range.to).trim().replace(BLOCK_NAME, '');
}

/** `:::syncedSource`의 안쪽을 바꾼 문서. 그 블록이 없으면 null */
export function replaceSyncedSource(markdown: string, id: string, content: string): string | null {
  const range = findSyncedSource(markdown, id);
  return range && `${markdown.slice(0, range.from)}\n${content.trim()}\n\n${markdown.slice(range.to)}`;
}

/** 문서의 제목 목록 */
export function readHeadings(markdown: string): { level: number; text: string }[] {
  return splitBlocks(markdown).flatMap((token) =>
    token.type === 'heading' ? [{ level: token.depth as number, text: plainText(token.text as string) }] : [],
  );
}

const plainText = (markdown: string) => markdown.replace(/[*_`]/g, '').trim();

/** `큰 제목#작은 제목`이면 큰 제목의 아래에서 찾는다 */
function findHeadingPath(markdown: string, path: string): Range | null {
  const whole = findHeading(markdown, path);
  if (whole || !path.includes('#')) return whole;
  let range: Range | null = { from: 0, to: markdown.length };
  for (const heading of path.split('#').filter(Boolean)) {
    const inside: Range | null = range && findHeading(markdown.slice(range.from, range.to), heading);
    range = inside && { from: range!.from + inside.from, to: range!.from + inside.to };
  }
  return range;
}

/** 끝에 `^이름`이 적힌 블록. 목록이면 그 항목과 딸린 항목이다. 이름만 따로 한 줄에 적었으면 바로 위의 블록이다 */
function findNamedBlock(markdown: string, name: string): Range | null {
  let offset = 0;
  let before: Range | null = null;
  for (const token of splitBlocks(markdown)) {
    const range = { from: offset, to: offset + token.raw.length };
    offset = range.to;
    if (token.type === 'space' || token.type === 'code') continue;
    const raw = token.raw as string;
    if (raw.trim() === `^${name}`) return before;
    if (token.type === 'list') {
      const item = findNamedItem(raw, name);
      if (item) return { from: range.from + item.from, to: range.from + item.to };
    } else if (BLOCK_NAME.exec(raw.trimEnd())?.[1] === name) return range;
    before = range;
  }
  return null;
}
function findNamedItem(list: string, name: string): Range | null {
  const lines = list.split('\n');
  const indentOf = (line: string) => /^\s*/.exec(line)![0].length;
  const at = lines.findIndex((line) => BLOCK_NAME.exec(line.trimEnd())?.[1] === name);
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && lines[end].trim() && indentOf(lines[end]) > indentOf(lines[at])) end += 1;
  const from = lines.slice(0, at).join('\n').length + (at > 0 ? 1 : 0);
  return { from, to: from + lines.slice(at, end).join('\n').length };
}

function findHeading(markdown: string, heading: string): Range | null {
  let offset = 0;
  let found: { from: number; depth: number } | null = null;
  for (const token of splitBlocks(markdown)) {
    if (token.type === 'heading') {
      const depth = token.depth as number;
      if (found && depth <= found.depth) return { from: found.from, to: offset };
      if (!found && plainText(token.text as string) === plainText(heading)) found = { from: offset, depth };
    }
    offset += token.raw.length;
  }
  return found && { from: found.from, to: offset };
}

function findSyncedSource(markdown: string, id: string): Range | null {
  let offset = 0;
  let from: number | null = null;
  let depth = 0;
  let fence: string | null = null;
  for (const line of markdown.split('\n')) {
    const start = offset;
    offset += line.length + 1;
    // 코드 블록 안의 `:::`는 세지 않는다
    const mark = /^ *(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence)) fence = null;
      continue;
    }
    if (mark) fence = mark;

    if (from === null) {
      const attributes = /^:::syncedSource\s+\{([^}]*)\}\s*$/.exec(line)?.[1];
      if (attributes !== undefined && parseAttributes(attributes).id === id) {
        from = offset;
        depth = 1;
      }
    } else if (/^:::\s*$/.test(line)) {
      depth -= 1;
      if (depth === 0) return { from, to: start };
    } else if (/^:::[\w-]/.test(line) && !/:::\s*$/.test(line)) depth += 1;
  }
  return null;
}
