import type { DocumentBlock, Uri } from 'contracts';
import { parseOutline, type OutlineNode } from 'editor-outline';
import { hashText } from '../../base/common/ids';
import { AppError } from '../../platform/ipc/common/appError';
import { isMarkdown, isOutline } from './editorRegistry';

/** 글 한 덩이. 이어 붙이면 원래 글이 되도록 처음과 끝을 함께 적는다 */
export interface TextBlock {
  /** 같은 글이면 어느 프로세스에서 세든 같은 번호가 된다. 글이 바뀌면 번호도 바뀐다 */
  nodeId: string;
  type: string;
  start: number;
  /** 줄바꿈 앞까지 */
  end: number;
  text: string;
}

interface Line {
  start: number;
  end: number;
  text: string;
}

function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start <= text.length) {
    const next = text.indexOf('\n', start);
    const end = next < 0 ? text.length : next;
    lines.push({ start, end: end > start && text[end - 1] === '\r' ? end - 1 : end, text: text.slice(start, end).replace(/\r$/, '') });
    if (next < 0) break;
    start = next + 1;
  }
  return lines;
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const LIST = /^\s*(?:[-*+]|\d+[.)])\s+/;
const typeOfLine = (line: string): string => {
  if (/^\s{0,3}#{1,6}\s/.test(line)) return 'heading';
  if (/^\s{0,3}(?:[-*_]\s*){3,}$/.test(line)) return 'divider';
  if (/^\[\^[^\]]+\]:/.test(line)) return 'footnote';
  if (LIST.test(line)) return 'listItem';
  if (/^\s*>/.test(line)) return /^\s*>\s*\[!/.test(line) ? 'callout' : 'quote';
  if (/^\s*\|/.test(line)) return 'table';
  return 'paragraph';
};
/** 다음 줄도 같은 덩이인지 */
function continues(type: string, line: string): boolean {
  if (line.trim() === '') return false;
  const next = typeOfLine(line);
  if (type === 'table') return next === 'table';
  if (type === 'quote' || type === 'callout') return next === 'quote' || next === 'callout';
  if (type === 'paragraph') return next === 'paragraph' && !FENCE.test(line) && !line.startsWith(':::');
  if (type === 'listItem' || type === 'footnote') return next === 'paragraph' && /^\s/.test(line);
  return false;
}

/** Markdown을 원문 그대로의 덩이로 나눈다. 편집기를 띄우지 않으므로 본체에서도 돈다 */
export function splitMarkdown(text: string): TextBlock[] {
  const lines = linesOf(text);
  const spans: { type: string; from: number; to: number }[] = [];
  let at = 0;
  if (lines[0]?.text === '---') {
    const close = lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)$/.test(line.text));
    if (close > 0) {
      spans.push({ type: 'properties', from: 0, to: close });
      at = close + 1;
    }
  }
  while (at < lines.length) {
    const line = lines[at]!.text;
    if (line.trim() === '') {
      at += 1;
      continue;
    }
    let to = at;
    let type = typeOfLine(line);
    const fence = FENCE.exec(line)?.[1];
    const container = /^(:{3,})/.exec(line)?.[1];
    if (fence || container) {
      type = fence ? 'code' : 'container';
      let depth = 1;
      for (to = at + 1; to < lines.length; to += 1) {
        const inner = lines[to]!.text;
        if (fence) {
          if (inner.trim().startsWith(fence) && inner.trim().replaceAll(fence[0]!, '') === '') break;
        } else if (/^:{3,}\s*$/.test(inner)) {
          depth -= 1;
          if (depth === 0) break;
        } else if (/^:{3,}\s*\S/.test(inner)) depth += 1;
      }
      // 닫는 줄이 없으면 끝까지가 한 덩이다
      to = Math.min(to, lines.length - 1);
    } else {
      while (to + 1 < lines.length && continues(type, lines[to + 1]!.text)) to += 1;
      if (type === 'paragraph' && /^!\[.*\]\(.*\)$/.test(line.trim()) && to === at) type = 'image';
    }
    spans.push({ type, from: at, to });
    at = to + 1;
  }
  return number(spans.map(({ type, from, to }) => ({ type, start: lines[from]!.start, end: lines[to]!.end, text: text.slice(lines[from]!.start, lines[to]!.end) })));
}

function splitLines(text: string): TextBlock[] {
  return number(linesOf(text).filter((line) => line.text.trim() !== '').map((line) => ({ type: 'line', start: line.start, end: line.end, text: line.text })));
}

/** 번호는 글의 지문에 몇 번째인지를 더한 것 */
function number(blocks: Omit<TextBlock, 'nodeId'>[]): TextBlock[] {
  const seen = new Map<string, number>();
  return blocks.map((block) => {
    const hash = hashText(block.text);
    const nth = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, nth);
    return { nodeId: nth === 1 ? hash : `${hash}-${nth}`, ...block };
  });
}

/** 글로 된 문서의 덩이. 아웃라인은 불릿마다 번호가 있으므로 여기서 다루지 않는다 */
export const splitText = (uri: Uri, text: string): TextBlock[] => (isMarkdown(uri) ? splitMarkdown(text) : splitLines(text));

/** 문서를 에이전트와 주고받는 모양으로. 어느 편집기의 것이든 같다 */
export function readBlocks(uri: Uri, text: string): DocumentBlock[] {
  if (!isOutline(uri)) {
    return splitText(uri, text).map((block) => ({
      nodeId: block.nodeId,
      type: block.type,
      parentId: null,
      options: block.type === 'heading' ? { level: /^\s*(#+)/.exec(block.text)![1]!.length } : {},
      text: block.text,
      inView: true,
    }));
  }
  const parsed = parseOutline(text);
  if (!parsed.success) return [];
  const blocks: DocumentBlock[] = [];
  const walk = (nodes: readonly OutlineNode[], parentId: string | null, inView: boolean) => {
    for (const node of nodes) {
      const { id, text: content, children, nodeType = 'bullet', isFolded, isCompleted, note, file } = node;
      blocks.push({
        nodeId: id,
        type: nodeType,
        parentId,
        options: { ...(isCompleted !== undefined && { done: isCompleted }), ...(note && { note }), ...(file && { file: file.target }) },
        text: content,
        inView,
      });
      walk(children, id, inView && !isFolded);
    }
  };
  walk(parsed.document.rootNodes, null, true);
  return blocks;
}

const PAGE_LETTERS = 40_000;
/** 긴 문서는 나누어 준다. next는 이어 읽을 자리 */
export function pageBlocks(blocks: readonly DocumentBlock[], next: string | null = null): { blocks: DocumentBlock[]; next: string | null } {
  const from = next === null ? 0 : Number(/^block:(\d+)$/.exec(next)?.[1] ?? Number.NaN);
  if (Number.isNaN(from)) throw new AppError('invalid', '이어 읽을 자리가 맞지 않습니다');
  let letters = 0;
  let to = from;
  while (to < blocks.length && (to === from || letters + blocks[to]!.text.length <= PAGE_LETTERS)) letters += blocks[to++]!.text.length;
  return { blocks: blocks.slice(from, to), next: to < blocks.length ? `block:${to}` : null };
}

/** 문서의 제목들. 어디쯤인지 말할 때 쓴다 */
export function headingBefore(blocks: readonly DocumentBlock[], nodeId: string): string | null {
  const at = blocks.findIndex((block) => block.nodeId === nodeId);
  const heading = blocks.slice(0, at + 1).findLast((block) => block.type === 'heading' || /^h[1-3]$/.test(block.type));
  return heading ? heading.text.replace(/^\s*#+\s*/, '') : null;
}
