import type { MarkdownToken } from '@tiptap/core';
import { basicBlocks } from './basicBlocks';
import type { Contribution } from './DocumentEditor';
import { splitFrontmatter } from './markdown/frontmatterSource';
import { documentMarkdown } from './markdown/markdown';
import { blockRules, type BlockRule } from './markdownSyntax';

/**
 * Markdown 원문에서 파싱한 블록 하나.
 * `markdown.slice(start, end) === text`가 항상 성립한다.
 * 블록을 담는 블록(약속에 `holdsBlocks`를 적은 것)이나
 * 중첩 목록(`listItem`) 안의 자식 블록은 `parentIndex`로 바로 위 부모의 배열 인덱스를 가리킨다.
 */
export interface MarkdownBlock {
  type: string;
  start: number;
  end: number;
  text: string;
  options: Record<string, unknown>;
  /** 최상위 블록이면 null, 컨테이너·상위 목록 안의 블록이면 부모 블록의 배열 인덱스 */
  parentIndex: number | null;
}

const QUOTED_CALLOUT = /^>\s*\[!([\w-]+)\]([+-]?)[ \t]*(.*)/;
const LIST_ITEM_LINE = /^([ \t]*)(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?/;
const FENCE_LINE = /^[ \t]*(`{3,}|~{3,})/;

/** 이 길이를 넘는 문서는 안전한 최상위 빈 줄 경계에서 청크로 나눠 Marked의 O(N²) 스캔을 피한다 */
const CHUNK_THRESHOLD = 4000;
const CHUNK_TARGET = 2500;

type LexToken = MarkdownToken & {
  raw?: string;
  depth?: number;
  lang?: string;
  ordered?: boolean;
  items?: (LexToken & { raw: string; task?: boolean; checked?: boolean })[];
  attributes?: Record<string, unknown>;
  label?: string;
  title?: unknown;
};

const rulesOf = new WeakMap<readonly Contribution[], ReadonlyMap<string, BlockRule>>();
/** 등록한 기능의 블록 규칙. 기능 목록이 같으면 다시 모으지 않는다 */
export function documentBlockRules(extensions: readonly Contribution[]): ReadonlyMap<string, BlockRule> {
  let rules = rulesOf.get(extensions);
  if (!rules) rulesOf.set(extensions, (rules = blockRules([basicBlocks, ...extensions].flatMap(({ syntax = [] }) => syntax))));
  return rules;
}

/**
 * 편집기의 실제 Markdown 토크나이저(`DocumentMarkdown.split`)로 문서를 블록 단위로 나눈다.
 * - 최상위 블록과 컨테이너·중첩 목록 내부 자식 블록(`parentIndex`)을 모두 문서 순서대로 반환한다.
 * - HTML `<table>`과 `<details>` 토글을 쪼개지 않고 단일 블록으로 유지한다.
 * - CRLF(`\r\n`) 파일에서도 `markdown.slice(block.start, block.end) === block.text`를 보장한다.
 */
export function readDocumentBlocks(markdown: string, extensions: readonly Contribution[] = []): MarkdownBlock[] {
  return readBlocksOf(markdown, extensions, true);
}

/** 문서가 아니라 블록 안의 글이면 맨 앞의 `---`를 문서 속성으로 보지 않는다 */
export function readBlocksOf(markdown: string, extensions: readonly Contribution[], isDocument: boolean): MarkdownBlock[] {
  const { norm, toOrig } = normalizeOffsets(markdown);
  const blocks: MarkdownBlock[] = [];
  const converter = documentMarkdown(extensions);
  const rules = documentBlockRules(extensions);
  const lex = (source: string) => converter.split(source) as unknown as LexToken[];

  const { frontmatter, body } = isDocument ? splitFrontmatter(norm) : { frontmatter: '', body: norm };
  let baseOffset = 0;
  if (frontmatter) {
    const trimmed = trimTrailingNewlines(frontmatter);
    if (trimmed.length > 0) {
      const start = toOrig(0);
      const end = toOrig(trimmed.length);
      blocks.push({ type: 'properties', start, end, text: markdown.slice(start, end), options: {}, parentIndex: null });
    }
    baseOffset = frontmatter.length;
  }

  const pushBlock = (
    type: string,
    normStart: number,
    normEnd: number,
    options: Record<string, unknown>,
    parentIndex: number | null,
  ): number => {
    const start = toOrig(normStart);
    const end = toOrig(normEnd);
    blocks.push({ type, start, end, text: markdown.slice(start, end), options, parentIndex });
    return blocks.length - 1;
  };

  /** 중첩된 하위 목록 항목을 재귀적으로 추출해 `parentIndex` 계층으로 등록한다 */
  const pushNestedListItems = (itemStart: number, itemEnd: number, parentIndex: number): void => {
    const slice = norm.slice(itemStart, itemEnd);
    const lines = splitLineSpans(slice, itemStart);
    if (lines.length <= 1) return;

    const baseIndent = indentWidth(lines[0]!.text);
    let fence: string | null = null;
    let i = 1;

    while (i < lines.length) {
      const line = lines[i]!;
      const fenceMatch = FENCE_LINE.exec(line.text);
      if (fenceMatch) {
        if (!fence) fence = fenceMatch[1]!;
        else if (line.text.trim().startsWith(fence) && line.text.trim().replaceAll(fence[0]!, '') === '') fence = null;
        i += 1;
        continue;
      }
      if (fence) {
        i += 1;
        continue;
      }

      const listMatch = LIST_ITEM_LINE.exec(line.text);
      const indent = listMatch ? indentWidth(listMatch[1]!) : -1;
      if (!listMatch || indent <= baseIndent) {
        i += 1;
        continue;
      }

      // 같은 들여쓰기 단계의 형제 하위 항목들을 차례로 수집한다
      const childIndent = indent;
      while (i < lines.length) {
        const cur = lines[i]!;
        const curMatch = LIST_ITEM_LINE.exec(cur.text);
        if (!curMatch || indentWidth(curMatch[1]!) !== childIndent) break;

        const childStart = cur.start;
        let lastNonBlank = i;
        let innerFence: string | null = null;
        i += 1;
        while (i < lines.length) {
          const next = lines[i]!;
          const fm = FENCE_LINE.exec(next.text);
          if (fm) {
            if (!innerFence) innerFence = fm[1]!;
            else if (next.text.trim().startsWith(innerFence) && next.text.trim().replaceAll(innerFence[0]!, '') === '') innerFence = null;
            lastNonBlank = i;
            i += 1;
            continue;
          }
          if (innerFence) {
            lastNonBlank = i;
            i += 1;
            continue;
          }
          if (next.text.trim() === '') {
            i += 1;
            continue;
          }
          const nextIndent = indentWidth(next.text);
          const nextList = LIST_ITEM_LINE.exec(next.text);
          if (nextIndent < childIndent) break;
          if (nextIndent === childIndent && nextList) break;
          lastNonBlank = i;
          i += 1;
        }

        const childEnd = lines[lastNonBlank]!.end;
        const options: Record<string, unknown> = {};
        if (curMatch[3]) options.ordered = true;
        if (curMatch[4] !== undefined) {
          options.task = true;
          options.checked = curMatch[4].toLowerCase() === 'x';
        }
        const childIdx = pushBlock('listItem', childStart, childEnd, options, parentIndex);
        pushNestedListItems(childStart, childEnd, childIdx);
      }
    }
  };

  const walkRegion = (regionStart: number, regionEnd: number, parentIndex: number | null): void => {
    const source = norm.slice(regionStart, regionEnd);
    for (const { token, start, end } of placeTokens(source, lex(source))) {
      // 앞의 빈 줄까지 가져가는 토큰이 있다. 빈 줄은 블록에 넣지 않는다
      const blank = /^\n*/.exec(source.slice(start, end))![0].length;
      const raw = source.slice(start + blank, end);
      const tokenStart = regionStart + start + blank;
      if (raw.trim() === '') continue;

      const trimmed = trimTrailingNewlines(raw);
      const blockStart = tokenStart;
      const blockEnd = tokenStart + trimmed.length;

      // 목록은 각 최상위 항목을 개별 listItem 블록으로 내고, 안쪽 중첩 목록은 parentIndex 자식으로 푼다
      if ((token.type === 'list' || token.type === 'taskList') && Array.isArray(token.items) && token.items.length > 0) {
        const task = token.type === 'taskList';
        const starts = task ? taskStarts(trimmed, token.items.length) : itemStarts(trimmed, token.items);
        // 항목의 자리를 모르면 나누지 않는다. 잘못 나누면 고칠 때 글이 깨진다
        if (starts) {
          token.items.forEach((item, index) => {
            const itemText = trimTrailingNewlines(trimmed.slice(starts[index]!, starts[index + 1] ?? trimmed.length));
            const options: Record<string, unknown> = {};
            if (token.ordered) options.ordered = true;
            if (task || item.task) {
              options.task = true;
              options.checked = Boolean(item.checked);
            }
            const itemStart = tokenStart + starts[index]!;
            const itemEnd = itemStart + itemText.length;
            const itemIdx = pushBlock('listItem', itemStart, itemEnd, options, parentIndex);
            pushNestedListItems(itemStart, itemEnd, itemIdx);
          });
          continue;
        }
      }

      // 토글 (<details><summary>...</summary>...</details>)
      if (token.type === 'toggle') {
        const openMatch = /^<details>\n<summary>([^\n]*)<\/summary>\n\n/.exec(trimmed);
        const closeMatch = /\n\n<\/details>$/.exec(trimmed) ?? /<\/details>$/.exec(trimmed);
        const title = openMatch?.[1] ?? '';
        const myIndex = pushBlock('toggle', blockStart, blockEnd, { title }, parentIndex);
        if (openMatch && closeMatch) {
          const innerStart = blockStart + openMatch[0].length;
          const innerEnd = blockEnd - closeMatch[0].length;
          if (innerEnd > innerStart) walkRegion(innerStart, innerEnd, myIndex);
        }
        continue;
      }

      const tokenType = token.type ?? 'paragraph';
      // ::: 컨테이너 블록. 새 블록도 약속에 적기만 하면 여기로 온다
      if (rules.get(tokenType)?.holdsBlocks && trimmed.startsWith(':::')) {
        const options: Record<string, unknown> = { ...(token.attributes ?? {}) };
        const myIndex = pushBlock(tokenType, blockStart, blockEnd, options, parentIndex);
        const openMatch = /^:{3,}[^\n]*\n/.exec(trimmed);
        const closeMatch = /\n:{3,}[ \t]*$/.exec(trimmed);
        if (openMatch && closeMatch) {
          const innerStart = blockStart + openMatch[0].length;
          const innerEnd = blockEnd - closeMatch[0].length;
          if (innerEnd > innerStart) walkRegion(innerStart, innerEnd, myIndex);
        }
        continue;
      }

      const { type, options } = classifyToken(token, trimmed);
      pushBlock(type, blockStart, blockEnd, options, parentIndex);
    }
  };

  if (body.length > 0) {
    if (body.length <= CHUNK_THRESHOLD) {
      walkRegion(baseOffset, norm.length, null);
    } else {
      for (const chunk of splitSafeChunks(body)) {
        walkRegion(baseOffset + chunk.start, baseOffset + chunk.end, null);
      }
    }
  }
  return blocks;
}

/**
 * 긴 문서를 코드 울타리·`:::` 컨테이너·`<details>`·`<table>` 바깥의 안전한 빈 줄 경계에서 청크로 나눈다.
 * 각 청크를 따로 lex해도 최상위 블록 토큰이 동일하면서 전체 시간 복잡도가 O(N²) → O(N)으로 줄어든다.
 */
function splitSafeChunks(body: string): { start: number; end: number }[] {
  const chunks: { start: number; end: number }[] = [];
  const lines = splitLineSpans(body, 0);
  let chunkStart = 0;
  let fence: string | null = null;
  let containerDepth = 0;
  let detailsDepth = 0;
  let tableDepth = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const trimmed = line.text.trim();

    const fenceMatch = FENCE_LINE.exec(line.text);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1]!;
      else if (trimmed.startsWith(fence) && trimmed.replaceAll(fence[0]!, '') === '') fence = null;
      continue;
    }
    if (fence) continue;

    if (/^:{3,}\s*$/.test(trimmed)) containerDepth = Math.max(0, containerDepth - 1);
    else if (/^:{3,}\s*\S/.test(trimmed) && !/:{3,}\s*$/.test(trimmed)) containerDepth += 1;

    if (/^<details>$/.test(trimmed)) detailsDepth += 1;
    else if (/^<\/details>$/.test(trimmed)) detailsDepth = Math.max(0, detailsDepth - 1);

    if (/^<table>$/.test(trimmed)) tableDepth += 1;
    else if (/^<\/table>$/.test(trimmed)) tableDepth = Math.max(0, tableDepth - 1);

    if (
      trimmed === '' &&
      containerDepth === 0 &&
      detailsDepth === 0 &&
      tableDepth === 0 &&
      line.end - chunkStart >= CHUNK_TARGET
    ) {
      const nextLine = lines[i + 1];
      // 다음 줄이 들여쓰기된 연속 줄(목록/각주 본문)이면 자르지 않는다
      if (nextLine && !/^[ \t]+/.test(nextLine.text)) {
        const cut = nextLine.start;
        chunks.push({ start: chunkStart, end: cut });
        chunkStart = cut;
      }
    }
  }
  if (chunkStart < body.length) chunks.push({ start: chunkStart, end: body.length });
  return chunks;
}

/**
 * 토큰마다 원문의 자리를 찾는다. 이어 붙이면 언제나 원문 전체가 된다.
 * 토크나이저가 버리거나(되풀이된 링크 정의) 줄바꿈을 바꿔 적는 글이 있어, `raw`의 길이만 더하면 그 뒤가 모두 밀린다.
 */
function placeTokens(source: string, tokens: readonly LexToken[]): { token: LexToken; start: number; end: number }[] {
  const placed: { token: LexToken; start: number; end: number }[] = [];
  let cursor = 0;
  /** 어느 토큰에도 없는 글도 블록으로 남긴다 */
  const keep = (end: number) => {
    const text = source.slice(cursor, end);
    const start = cursor + /^\n*/.exec(text)![0].length;
    if (text.trim() !== '') placed.push({ token: { type: /^ {0,3}\[[^\]\n]+\]:/.test(source.slice(start, end)) ? 'def' : 'paragraph' }, start, end });
    cursor = end;
  };
  for (const token of tokens) {
    const raw = token.raw ?? '';
    if (raw.trim() === '') {
      if (source.startsWith(raw, cursor)) cursor += raw.length;
      continue;
    }
    let end = source.startsWith(raw, cursor) ? cursor + raw.length : endIgnoringSpace(source, raw, cursor);
    if (end === null) {
      const at = source.indexOf(raw, cursor);
      if (at < 0) break;
      keep(at);
      end = at + raw.length;
    }
    const start = source.startsWith(raw, cursor) ? cursor : cursor + /^\n*/.exec(source.slice(cursor))![0].length;
    placed.push({ token, start, end });
    cursor = end;
  }
  keep(source.length);
  return placed;
}

/** 빈칸과 줄바꿈만 다른 글이면 그 끝. 아니면 null */
function endIgnoringSpace(source: string, raw: string, from: number): number | null {
  let at = from;
  for (const char of raw.replace(/\s+/g, '').split('')) {
    while (/\s/.test(source[at] ?? '')) at += 1;
    if (source[at] !== char) return null;
    at += 1;
  }
  return at;
}

/**
 * 목록의 글에서 항목마다 시작하는 자리. 찾지 못하면 null.
 * 번호 목록의 `item.raw`에는 항목 사이의 줄바꿈과 안쪽 번호 항목이 빠져 있어, 길이를 더해서는 자리를 알 수 없다.
 */
function itemStarts(list: string, items: readonly { raw: string }[]): number[] | null {
  const starts: number[] = [];
  let cursor = 0;
  for (const { raw } of items) {
    const line = raw.split('\n', 1)[0]!;
    let at = line === '' ? -1 : list.indexOf(line, cursor);
    while (at > 0 && list[at - 1] !== '\n') at = list.indexOf(line, at + 1);
    if (at < 0) return null;
    starts.push(at);
    cursor = at + (list.startsWith(raw, at) ? raw.length : line.length);
  }
  return starts[0] === 0 ? starts : null;
}

/** 체크 목록의 토큰에는 항목의 원문이 없다. 맨 바깥 들여쓰기의 네모 줄이 항목의 처음이다. 수가 다르면 null */
function taskStarts(list: string, count: number): number[] | null {
  const lines = splitLineSpans(list, 0).flatMap(({ start, text }) => {
    const match = LIST_ITEM_LINE.exec(text);
    return match?.[4] === undefined ? [] : [{ start, indent: indentWidth(match[1]!) }];
  });
  const starts = lines.filter(({ indent }) => indent === lines[0]!.indent).map(({ start }) => start);
  return starts.length === count && starts[0] === 0 ? starts : null;
}

function splitLineSpans(text: string, baseOffset: number): { start: number; end: number; text: string }[] {
  const lines: { start: number; end: number; text: string }[] = [];
  let cursor = 0;
  while (cursor <= text.length) {
    const next = text.indexOf('\n', cursor);
    const end = next < 0 ? text.length : next;
    lines.push({ start: baseOffset + cursor, end: baseOffset + end, text: text.slice(cursor, end) });
    if (next < 0) break;
    cursor = next + 1;
  }
  return lines;
}

function indentWidth(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ' ') width += 1;
    else if (text[i] === '\t') width += 2;
    else break;
  }
  return width;
}

function classifyToken(token: LexToken, trimmed: string): { type: string; options: Record<string, unknown> } {
  switch (token.type) {
    case 'heading':
      return { type: 'heading', options: { level: token.depth ?? 1 } };
    case 'paragraph':
      if (/^!\[[^\n]*\]\([^\n]+\)$/.test(trimmed.trim())) return { type: 'image', options: {} };
      return { type: 'paragraph', options: {} };
    case 'blockquote': {
      const match = QUOTED_CALLOUT.exec(trimmed);
      if (match) return { type: 'callout', options: { type: match[1]!, title: match[3]!.trim(), quoted: true } };
      return { type: 'quote', options: {} };
    }
    case 'code':
      return { type: 'code', options: token.lang ? { language: token.lang } : {} };
    case 'hr':
      return { type: 'divider', options: {} };
    case 'table':
      return { type: 'table', options: { format: 'pipe' } };
    case 'htmlTable':
      return { type: 'table', options: { format: 'html' } };
    case 'footnote':
      return { type: 'footnote', options: token.label ? { label: token.label } : {} };
    case 'def':
      return { type: 'linkDefinition', options: {} };
    case 'taskList':
      return { type: 'list', options: { task: true } };
    case 'typedDocumentEmbed':
      return { type: 'documentEmbed', options: { ...(token.attributes ?? {}) } };
    case 'rawBlock':
      if (trimmed.startsWith('$$')) return { type: 'mathBlock', options: {} };
      return { type: 'html', options: {} };
    case 'html':
      return { type: 'html', options: {} };
    default:
      return { type: token.type ?? 'paragraph', options: { ...(token.attributes ?? {}) } };
  }
}

function trimTrailingNewlines(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === '\n') end -= 1;
  return text.slice(0, end);
}

/** `\r\n` / `\r`를 `\n`으로 정규화하되, 모든 오프셋을 원본 인덱스로 정확히 되돌릴 수 있는 맵을 만든다 */
export function normalizeOffsets(source: string): { norm: string; toOrig: (index: number) => number } {
  if (!source.includes('\r')) return { norm: source, toOrig: (index) => index };
  const chars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < source.length; i += 1) {
    map.push(i);
    if (source[i] === '\r') {
      chars.push('\n');
      if (source[i + 1] === '\n') i += 1;
    } else {
      chars.push(source[i]!);
    }
  }
  map.push(source.length);
  return { norm: chars.join(''), toOrig: (index) => map[index] ?? source.length };
}
