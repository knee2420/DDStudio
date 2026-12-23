import type { TextBlock } from './types';

/** 줄바꿈까지 그대로 가진 줄 */
export interface RawLine {
  text: string;
  end: string;
}

/** 글 한 덩어리와 그 뒤의 빈 줄 */
export interface RawBlock extends TextBlock {
  lines: RawLine[];
  gap: RawLine[];
}

export function splitLines(text: string): RawLine[] {
  return Array.from(text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g), (match) => ({ text: match[1]!, end: match[2]! })).filter((line) => line.text !== '' || line.end !== '');
}

export function makeBlock(kind: TextBlock['kind'], lines: RawLine[], startLine: number, gap: RawLine[] = []): RawBlock {
  return { kind, lines, gap, startLine, endLine: startLine + lines.length - 1, text: lines.map((line) => line.text).join('\n') };
}

const LIST_ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const CONTAINER = /^(:{3,})\s*\S/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const isTable = (lines: RawLine[], i: number) => lines[i]!.text.includes('|') && i + 1 < lines.length && lines[i + 1]!.text.includes('-') && lines[i + 1]!.text.includes('|') && TABLE_RULE.test(lines[i + 1]!.text);
const isBlank = (line: RawLine) => line.text.trim() === '';

/** Markdown을 문단, 목록 항목, 표, 코드처럼 사람이 하나로 보는 덩어리로 나눈다 */
export function markdownBlocks(lines: RawLine[], firstLine: number): { lead: RawLine[]; blocks: RawBlock[] } {
  const blocks: RawBlock[] = [];
  let i = 0;
  while (i < lines.length && isBlank(lines[i]!)) i += 1;
  const lead = lines.slice(0, i);

  const startsNew = (at: number) => {
    const { text } = lines[at]!;
    return /^\s{0,3}#{1,6}\s/.test(text) || LIST_ITEM.test(text) || FENCE.test(text) || CONTAINER.test(text) || /^\s*>/.test(text) || /^\s*\$\$/.test(text) || isTable(lines, at);
  };
  /** 끝을 알리는 줄까지. 없으면 끝까지 */
  const until = (from: number, closes: (text: string) => boolean) => {
    let end = from;
    while (end < lines.length && !closes(lines[end]!.text)) end += 1;
    return Math.min(end + 1, lines.length);
  };

  while (i < lines.length) {
    const start = i;
    const { text } = lines[i]!;
    let kind: TextBlock['kind'] = 'paragraph';
    const fence = FENCE.exec(text)?.[1];
    if (fence) {
      kind = 'code';
      i = until(i + 1, (line) => new RegExp(`^\\s*\\${fence[0]}{${fence.length},}\\s*$`).test(line));
    } else if (CONTAINER.test(text)) {
      kind = 'container';
      let depth = 1;
      i = until(i + 1, (line) => {
        if (CONTAINER.test(line)) depth += 1;
        else if (/^:{3,}\s*$/.test(line)) depth -= 1;
        return depth === 0;
      });
    } else if (/^\s*\$\$/.test(text) && !/\$\$.*\$\$\s*$/.test(text)) {
      kind = 'code';
      i = until(i + 1, (line) => /\$\$\s*$/.test(line));
    } else if (isTable(lines, i)) {
      kind = 'table';
      while (i < lines.length && lines[i]!.text.includes('|')) i += 1;
    } else if (/^\s{0,3}#{1,6}\s/.test(text)) {
      kind = 'heading';
      i += 1;
    } else if (/^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(text)) {
      kind = 'rule';
      i += 1;
    } else if (/^\s*>/.test(text)) {
      kind = 'quote';
      while (i < lines.length && /^\s*>/.test(lines[i]!.text)) i += 1;
    } else {
      if (LIST_ITEM.test(text)) kind = 'listItem';
      else if (/^\s{0,3}<[a-zA-Z!/]/.test(text)) kind = 'html';
      i += 1;
      while (i < lines.length && !isBlank(lines[i]!) && (kind === 'html' || !startsNew(i))) i += 1;
    }
    const content = lines.slice(start, i);
    const gapStart = i;
    while (i < lines.length && isBlank(lines[i]!)) i += 1;
    blocks.push(makeBlock(kind, content, firstLine + start, lines.slice(gapStart, i)));
  }
  return { lead, blocks };
}
