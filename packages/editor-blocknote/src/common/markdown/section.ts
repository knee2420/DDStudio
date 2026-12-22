import { parseAttributes } from '@tiptap/core';
import type { DocumentLocation } from '../services';
import { splitBlocks } from './markdown';

/** 문서의 일부를 원문 그대로 꺼내거나 바꾼다. 나머지 글자는 건드리지 않는다 */

interface Range {
  from: number;
  to: number;
}

/** 위치가 가리키는 부분. 제목이면 다음 같은 단계 제목 전까지, block이면 그 `:::syncedSource`의 안쪽. 없으면 null */
export function readSection(markdown: string, { heading, block }: DocumentLocation): string | null {
  if (!heading && !block) return markdown;
  const range = block ? findSyncedSource(markdown, block) : findHeading(markdown, heading!);
  return range && markdown.slice(range.from, range.to).trim();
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
