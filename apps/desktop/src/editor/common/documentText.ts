import type { CompactDocumentBlock, DocumentBlock, Uri } from 'contracts';
import { parseOutline, type OutlineNode } from 'editor-outline';
import { hashText } from '../../base/common/ids';
import { AppError } from '../../platform/ipc/common/appError';
import { isMarkdown, isOutline } from './editorRegistry';
import { requireMarkdownEngine } from './markdownEngine';

/** 글 한 덩이. 이어 붙이면 원래 글이 되도록 처음과 끝을 함께 적는다 */
export interface TextBlock {
  /** 같은 글이면 어느 프로세스에서 세든 같은 번호가 된다. 글이 바뀌면 번호도 바뀐다 */
  nodeId: string;
  type: string;
  start: number;
  /** 줄바꿈 앞까지 */
  end: number;
  text: string;
  /** 최상위 블록이면 null, 컨테이너·중첩 목록 안이면 부모 nodeId */
  parentId: string | null;
  /** 블록 메타 정보 (제목 level, 콜아웃 type/title, 토글 title, 표 format 등) */
  options: Record<string, unknown>;
}

/** 같은 문서 문자열에 대한 반복 파싱을 피하는 소형 LRU 캐시 */
const TREE_CACHE_LIMIT = 16;
const treeCache = new Map<string, { tree: TextBlock[]; top: TextBlock[] }>();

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

function cachedMarkdown(text: string): { tree: TextBlock[]; top: TextBlock[] } {
  const hit = treeCache.get(text);
  if (hit) {
    // LRU 갱신
    treeCache.delete(text);
    treeCache.set(text, hit);
    return hit;
  }
  const raw = requireMarkdownEngine().readBlocks(text);
  const seen = new Map<string, number>();
  const tree: TextBlock[] = [];
  for (const block of raw) {
    const hash = hashText(block.text);
    const nth = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, nth);
    const nodeId = nth === 1 ? hash : `${hash}-${nth}`;
    const parentId = block.parentIndex === null ? null : (tree[block.parentIndex]?.nodeId ?? null);
    tree.push({
      nodeId,
      type: block.type,
      start: block.start,
      end: block.end,
      text: block.text,
      parentId,
      options: block.options,
    });
  }
  const entry = { tree, top: tree.filter((block) => block.parentId === null) };
  if (treeCache.size >= TREE_CACHE_LIMIT) {
    const oldest = treeCache.keys().next().value;
    if (oldest !== undefined) treeCache.delete(oldest);
  }
  treeCache.set(text, entry);
  return entry;
}

/**
 * `editor-blocknote`의 실제 토크나이저로 Markdown을 최상위 + 컨테이너·중첩 목록 자식 블록까지 계층 구조로 읽는다.
 * 모든 블록에서 `text.slice(block.start, block.end) === block.text`가 성립한다.
 */
export function readMarkdownTree(text: string): TextBlock[] {
  return cachedMarkdown(text).tree;
}

/** Markdown의 최상위 블록만 겹치지 않는 덩이로 나눈다 (diff·anchor·hunk용) */
export function splitMarkdown(text: string): TextBlock[] {
  return cachedMarkdown(text).top;
}

function splitLines(text: string): TextBlock[] {
  const seen = new Map<string, number>();
  return linesOf(text)
    .filter((line) => line.text.trim() !== '')
    .map((line) => {
      const hash = hashText(line.text);
      const nth = (seen.get(hash) ?? 0) + 1;
      seen.set(hash, nth);
      return {
        nodeId: nth === 1 ? hash : `${hash}-${nth}`,
        type: 'line',
        start: line.start,
        end: line.end,
        text: line.text,
        parentId: null,
        options: {},
      };
    });
}

/** 글로 된 문서의 최상위 덩이. 아웃라인은 불릿마다 번호가 있으므로 여기서 다루지 않는다 */
export const splitText = (uri: Uri, text: string): TextBlock[] => (isMarkdown(uri) ? splitMarkdown(text) : splitLines(text));

/** 글로 된 문서의 전체 블록(Markdown이면 컨테이너·중첩 목록 자식 포함) */
export const readTextTree = (uri: Uri, text: string): TextBlock[] => (isMarkdown(uri) ? readMarkdownTree(text) : splitLines(text));

/**
 * 컨테이너 블록이 자식 블록을 갖고 있을 때 `DocumentBlock.text`에 노출할 간결한 머리글.
 * 자식 텍스트를 중복 노출하지 않아 에이전트 토큰과 찾기/가드 중복을 막는다.
 */
function containerHeaderText(block: TextBlock, firstChildStart: number | undefined): string {
  if (block.type === 'listItem' && firstChildStart !== undefined && firstChildStart > block.start) {
    return block.text.slice(0, firstChildStart - block.start).replace(/(?:\r?\n)+$/, '');
  }
  const title = typeof block.options['title'] === 'string' ? block.options['title'] : '';
  const type = typeof block.options['type'] === 'string' ? block.options['type'] : '';
  const id = typeof block.options['id'] === 'string' ? block.options['id'] : '';
  const width = typeof block.options['width'] === 'string' ? block.options['width'] : '';
  switch (block.type) {
    case 'callout':
      return title || type;
    case 'column':
      return width ? `${width}%` : '';
    case 'syncedSource':
      return id;
    default:
      return title;
  }
}

/** 문서를 에이전트와 주고받는 모양으로. 어느 편집기의 것이든 같다 */
export function readBlocks(uri: Uri, text: string): DocumentBlock[] {
  if (!isOutline(uri)) {
    const blocks = readTextTree(uri, text);
    const firstChildStart = new Map<string, number>();
    for (const block of blocks) {
      if (block.parentId !== null && !firstChildStart.has(block.parentId)) {
        firstChildStart.set(block.parentId, block.start);
      }
    }
    return blocks.map((block) => {
      const childStart = firstChildStart.get(block.nodeId);
      const hasChildren = childStart !== undefined;
      return {
        nodeId: block.nodeId,
        type: block.type,
        parentId: block.parentId,
        options: block.options,
        text: hasChildren ? containerHeaderText(block, childStart) : block.text,
        inView: true,
      };
    });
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

/** 긴 원문 텍스트를 줄 경계 기준으로 나누어 준다 */
export function pageText(text: string, next: string | null = null): { text: string; next: string | null } {
  const from = next === null ? 0 : Number(/^char:(\d+)$/.exec(next)?.[1] ?? Number.NaN);
  if (Number.isNaN(from) || from < 0 || from > text.length) throw new AppError('invalid', '이어 읽을 자리가 맞지 않습니다');
  if (text.length - from <= PAGE_LETTERS) return { text: text.slice(from), next: null };
  let cut = text.lastIndexOf('\n', from + PAGE_LETTERS);
  if (cut <= from) cut = from + PAGE_LETTERS;
  else cut += 1;
  return { text: text.slice(from, cut), next: cut < text.length ? `char:${cut}` : null };
}

/** 기본값(parentId=null, options={}, inView=true)을 생략해 토큰을 줄인 블록 모양 */
export function compactBlock(block: DocumentBlock, includeText = true): CompactDocumentBlock {
  const out: CompactDocumentBlock = { nodeId: block.nodeId, type: block.type };
  if (block.parentId !== null) out.parentId = block.parentId;
  if (Object.keys(block.options).length > 0) out.options = block.options;
  if (block.text !== '') {
    out.text = includeText ? block.text : block.text.replace(/\s+/g, ' ').slice(0, 40);
  }
  if (!block.inView) out.inView = false;
  return out;
}

/** 아웃라인 블록들을 사람이 읽기 쉬운 들여쓰기 목록 텍스트로 바꾼다 */
export function formatOutlineText(blocks: readonly DocumentBlock[]): string {
  const depths = new Map<string, number>();
  const lines: string[] = [];
  for (const block of blocks) {
    const depth = block.parentId === null ? 0 : (depths.get(block.parentId) ?? -1) + 1;
    depths.set(block.nodeId, depth);
    const done = block.options['done'];
    const prefix = typeof done === 'boolean' ? (done ? '- [x] ' : '- [ ] ') : '- ';
    lines.push(`${'  '.repeat(depth)}${prefix}${block.text}`);
  }
  return lines.join('\n');
}

/** 제목을 가리키면 그 아래의 글까지, 컨테이너나 아웃라인 줄이면 딸린 자식 블록까지 */
export function sectionOf(uri: Uri, blocks: readonly DocumentBlock[], ids: ReadonlySet<string>): DocumentBlock[] {
  if (isOutline(uri)) {
    const kept = new Set(ids);
    return blocks.filter((block) => kept.has(block.nodeId) || (block.parentId !== null && kept.has(block.parentId) && kept.add(block.nodeId)));
  }
  const kept = new Set(ids);
  let level = Infinity;
  return blocks.filter((block) => {
    if (block.parentId !== null && kept.has(block.parentId)) {
      kept.add(block.nodeId);
      return true;
    }
    const own = block.type === 'heading' ? Number(block.options['level']) : Infinity;
    if (own <= level) level = Infinity;
    if (ids.has(block.nodeId)) {
      if (own < level) level = own;
      return true;
    }
    return level !== Infinity;
  });
}

/** 내용 파악 전용: 블록 JSON 포장 없이 원문 텍스트(아웃라인이면 들여쓰기 목록)를 반환한다 */
export function readDocumentText(
  uri: Uri,
  content: string,
  sectionIds: ReadonlySet<string> | null = null,
  next: string | null = null,
): { text: string; next: string | null } {
  if (isOutline(uri)) {
    const all = readBlocks(uri, content);
    const selected = sectionIds ? sectionOf(uri, all, sectionIds) : all;
    return pageText(formatOutlineText(selected), next);
  }
  if (!sectionIds) return pageText(content, next);
  const selected = sectionOf(uri, readBlocks(uri, content), sectionIds);
  if (selected.length === 0) return { text: '', next: null };
  const selectedIds = new Set(selected.map((block) => block.nodeId));
  const spans = readTextTree(uri, content).filter((block) => selectedIds.has(block.nodeId));
  if (spans.length === 0) return { text: '', next: null };
  const start = Math.min(...spans.map((span) => span.start));
  const end = Math.max(...spans.map((span) => span.end));
  return pageText(content.slice(start, end), next);
}

export interface InspectBlocksOptions {
  sectionIds?: ReadonlySet<string> | null;
  types?: readonly string[];
  parentId?: string | null;
  query?: string | null;
  includeText?: boolean;
  next?: string | null;
}

/** 수정·구조 확인 전용: 필요한 블록만 필터링하고 기본값 필드를 생략해 경량 반환한다 */
export function inspectDocumentBlocks(
  uri: Uri,
  content: string,
  options: InspectBlocksOptions = {},
): { totalBlocks: number; blocks: CompactDocumentBlock[]; next: string | null } {
  const { sectionIds = null, types = [], parentId = null, query = null, includeText = true, next = null } = options;
  const all = readBlocks(uri, content);
  let list = sectionIds ? sectionOf(uri, all, sectionIds) : all;
  if (parentId !== null) {
    list = list.filter((block) => (parentId === '' ? block.parentId === null : block.parentId === parentId));
  }
  if (types.length > 0) {
    const wanted = new Set(types);
    list = list.filter((block) => wanted.has(block.type));
  }
  if (query !== null && query !== '') {
    const needle = query.toLowerCase();
    list = list.filter(
      (block) =>
        block.text.toLowerCase().includes(needle) ||
        Object.values(block.options).some((value) => String(value).toLowerCase().includes(needle)),
    );
  }
  const paged = pageBlocks(list, next);
  return {
    totalBlocks: all.length,
    blocks: paged.blocks.map((block) => compactBlock(block, includeText)),
    next: paged.next,
  };
}

/** 문서의 제목들. 어디쯤인지 말할 때 쓴다 */
export function headingBefore(blocks: readonly DocumentBlock[], nodeId: string): string | null {
  const at = blocks.findIndex((block) => block.nodeId === nodeId);
  const heading = blocks.slice(0, at + 1).findLast((block) => block.type === 'heading' || /^h[1-3]$/.test(block.type));
  return heading ? heading.text.replace(/^\s*#+\s*/, '') : null;
}
