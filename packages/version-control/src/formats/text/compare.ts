import type { ReadDocumentBlocks } from '../../contract/document';
import type { Comparison } from '../../contract/format';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { similarity } from '../../lib/similarity';
import { documentTree, type TreeBlock } from './documentTree';
import { makeBlock, splitLines, type RawBlock, type RawLine } from './lines';
import { readFrontmatter, reviewProperties } from './properties';
import type { TextBlock, TextBody, TextRow } from './types';

interface Row extends TextRow {
  before: RawBlock | null;
  after: RawBlock | null;
}

/** 문단을 이만큼 고쳤으면 같은 문단으로 본다 */
const SAME_BLOCK = 0.4;
const label = (block: RawBlock) => block.text.trim().replace(/\s+/g, ' ').slice(0, 80);
const mainEol = (text: string) => ((text.match(/\r\n/g)?.length ?? 0) * 2 > (text.match(/\n/g)?.length ?? 0) ? '\r\n' : '\n');
const join = (blocks: RawBlock[]) =>
  makeBlock({ kind: blocks[0]!.kind, label: blocks[0]!.label, role: blocks[0]!.role }, blocks.flatMap((block, i) => (i < blocks.length - 1 ? [...block.lines, ...block.gap] : block.lines)), blocks[0]!.startLine, blocks.at(-1)!.gap);

export interface TextReviewOptions {
  /** 문서를 블록으로 나누는 법. null이면 이어진 줄 단위로 본다 */
  readBlocks: ReadDocumentBlocks | null;
  ignoreWhitespace?: boolean;
}

export function reviewText(before: string, after: string, options: TextReviewOptions, tools: DiffTools): Comparison<TextBody> {
  const { readBlocks } = options;
  const isDocument = readBlocks !== null;
  const read = (text: string): { lead: RawLine[]; blocks: TreeBlock[] } =>
    readBlocks ? documentTree(text, readBlocks(text)) : { lead: [], blocks: splitLines(text).map((line, i) => makeBlock({ kind: 'line' }, [line], i + 1)) };
  let left = read(before);
  let right = before === after ? left : read(after);
  const frontmatterOf = ({ blocks: [first] }: typeof left) => (first?.role === 'properties' ? readFrontmatter(first.lines.map((line) => line.text + line.end).join(''), tools) : null);
  let [old, now] = [frontmatterOf(left), frontmatterOf(right)];
  // 한쪽이라도 읽을 수 없는 속성이면 글로 견준다
  if (old === undefined || now === undefined) [old, now] = [null, null];
  else {
    const body = (side: typeof left, frontmatter: typeof old) => (frontmatter ? { lead: side.blocks[0]!.gap, blocks: side.blocks.slice(1) } : side);
    [left, right] = [body(left, old), body(right, now)];
  }
  const properties = reviewProperties(old ?? null, now ?? null);
  const key = (block: RawBlock) => (options.ignoreWhitespace ? block.text.replace(/\s+/g, ' ').trim() : block.text);

  const rows: Row[] = [];
  const changes: ReviewChange[] = [];
  const add = (kind: ReviewChange['kind'], from: RawBlock | null, to: RawBlock | null) => {
    const id = `block:${changes.length}`;
    changes.push({ id, kind, target: 'block', label: label(to ?? from!), requires: [] });
    rows.push({ change: id, before: from, after: to });
  };

  /** 짝이 정해진 두 덩어리 */
  const addPair = (from: RawBlock, to: RawBlock) => (key(from) === key(to) ? void rows.push({ change: null, before: from, after: to }) : add('modified', from, to));
  const compareBlocks = (olds: TreeBlock[], news: TreeBlock[]): void => {
    let [i, j] = [0, 0];
    for (const [nextI, nextJ] of [...tools.align(olds.map(key), news.map(key)), [olds.length, news.length] as const]) {
      const removed = olds.slice(i, nextI);
      const added = news.slice(j, nextJ);
      if (!isDocument) {
        if (removed.length || added.length) add(!removed.length ? 'added' : !added.length ? 'removed' : 'modified', removed.length ? join(removed) : null, added.length ? join(added) : null);
      } else for (const [kind, from, to] of pairBlocks(removed, added)) {
        if (kind !== 'modified' || !opensAlike(from!, to!)) add(kind, from, to);
        else {
          // 양쪽에 다 있는 블록이면 안에서 달라진 것마다 따로 정한다
          addPair(from!.inside!.open, to!.inside!.open);
          compareBlocks(from!.inside!.children, to!.inside!.children);
          if (from!.inside!.close) addPair(from!.inside!.close, to!.inside!.close!);
        }
      }
      if (nextI < olds.length) rows.push({ change: null, before: olds[nextI]!, after: news[nextJ]! });
      [i, j] = [nextI + 1, nextJ + 1];
    }
  };
  compareBlocks(left.blocks, right.blocks);
  joinMoves(rows, changes, key);

  const eol = { before: mainEol(before), after: mainEol(after) };
  const tail = (text: string) => (isDocument ? /(?:\r?\n)*$/ : /(?:\r?\n)?$/).exec(text)![0].replaceAll('\r', '');
  const gapChanged = rows.some((row, at) => row.change === null && rows[at + 1]?.change === null && row.before!.gap.length !== row.after!.gap.length);
  const leadChanged = left.lead.length !== right.lead.length;
  const formatChanged = eol.before !== eol.after || tail(before) !== tail(after) || gapChanged || leadChanged;
  if (formatChanged && !options.ignoreWhitespace) changes.push({ id: 'format', kind: 'format', target: 'format', label: eol.before !== eol.after ? `${eol.before === '\n' ? 'LF' : 'CRLF'} → ${eol.after === '\n' ? 'LF' : 'CRLF'}` : '', requires: [] });

  const compose = (rejected: ReadonlySet<string>): string => {
    const oldFormat = rejected.has('format');
    const chosen: Array<{ block: RawBlock; row: Row }> = [];
    for (const row of rows) {
      const block = row.change === null || !rejected.has(row.change) ? row.after : row.before;
      if (block) chosen.push({ block, row });
    }
    const lines: RawLine[] = [...properties.compose(rejected), ...(oldFormat ? left : right).lead];
    chosen.forEach(({ block, row }, at) => {
      lines.push(...block.lines);
      const next = chosen[at + 1];
      if (!isDocument || !next) return;
      // 두 문단이 이웃이던 쪽의 간격을 쓴다
      const side = (oldFormat ? (['before', 'after'] as const) : (['after', 'before'] as const)).find((name) => {
        const [here, there] = [row[name], next.row[name]];
        const shown = (row.change === null || here === block) && (next.row.change === null || there === next.block);
        return shown && here && there && there.startLine === here.endLine + here.gap.length + 1;
      });
      const gap = side ? row[side]!.gap : block.gap;
      const listed = block.role === 'listItem' && next.block.role === 'listItem';
      // 앞뒤 모두 빈 줄 없이 이어져 있던 둘은 한쪽만 되돌려도 그대로 잇는다
      const tight = (['before', 'after'] as const).every((name) => {
        const [here, there] = [row[name], next.row[name]];
        return here && there && here.kind === block.kind && there.kind === next.block.kind && there.startLine === here.endLine + 1;
      });
      // 이웃이 아니던 두 문단이 만나면 빈 줄이 없을 때 하나로 붙어 버린다
      lines.push(...(gap.length === 0 && !side && !listed && !tight ? [{ text: '', end: '\n' }] : gap));
    });
    const target = oldFormat ? eol.before : eol.after;
    const text = lines.map((line, at) => line.text + (at === lines.length - 1 ? line.end : eol.before === eol.after && line.end ? line.end : target)).join('');
    const end = (oldFormat ? tail(before) : tail(after)).replaceAll('\n', target);
    return lines.length === 0 ? '' : text.replace(isDocument ? /(?:\r?\n)*$/ : /(?:\r?\n)?$/, '') + end;
  };

  const view = ({ kind, label, title, role, part, text, startLine, endLine }: RawBlock): TextBlock => ({
    kind, text, startLine, endLine, ...(label !== undefined && { label }), ...(title && { title }), ...(role && { role }), ...(part && { part }),
  });
  const body: TextBody = {
    type: isDocument ? 'document' : 'text',
    before,
    after,
    properties: properties.rows,
    rows: rows.map((row) => ({ change: row.change, before: row.before && view(row.before), after: row.after && view(row.after) })),
    inline: tools.inline,
  };
  const kinds = new Map(changes.map((change) => [change.id, change.kind]));
  return {
    body,
    changes: [...properties.changes, ...changes],
    compose,
    shown: [...new Set([...properties.rows, ...rows].flatMap((row) => row.change ?? []))],
    // 옮긴 것은 옮겨 간 자리에서만 정한다
    lines: [...properties.lines, ...rows.flatMap((row): SourceLine[] => {
      if (row.change === null || (!row.after && kinds.get(row.change) === 'moved')) return [];
      return [{ change: row.change, side: row.after ? 'after' : 'before', line: (row.after ?? row.before)!.endLine }];
    })],
    isAt: (anchor, change) => change.id === `property:${anchor}` || rows.some((row) => row.change === change.id && [row.before, row.after].some((block) => block?.text.includes(anchor))),
  };
}

/** 여는 줄, 안의 블록, 닫는 줄로 나란히 나눌 수 있는지 */
const opensAlike = (a: TreeBlock, b: TreeBlock) => a.kind === b.kind && !!a.inside && !!b.inside && !a.inside.close === !b.inside.close;

/** 같은 자리의 것으로 볼 만큼 비슷한지. 안의 글이 많이 바뀌어도 여는 줄이 그대로면 같은 블록이다 */
function likeness(a: TreeBlock, b: TreeBlock): number {
  const whole = similarity(a.text, b.text);
  if (whole >= SAME_BLOCK || !opensAlike(a, b)) return whole;
  const [from, to] = [a.inside!.open, b.inside!.open];
  return from.text === to.text ? SAME_BLOCK : a.role === 'listItem' ? Math.max(whole, similarity(from.text, to.text)) : whole;
}

/** 사라진 문단과 생긴 문단을 짝짓는다. 나누거나 합친 문단은 하나로 묶는다 */
function pairBlocks(removed: TreeBlock[], added: TreeBlock[]): Array<[ReviewChange['kind'], TreeBlock | null, TreeBlock | null]> {
  const result: Array<[ReviewChange['kind'], TreeBlock | null, TreeBlock | null]> = [];
  const flat = (blocks: RawBlock[]) => blocks.map((block) => block.text).join(' ').replace(/\s+/g, ' ').trim();
  /** one을 나눈 것이 many의 앞에서 몇 개인지 */
  const pieces = (one: RawBlock, many: RawBlock[]) => {
    if (one.role !== 'paragraph') return 0;
    for (let n = 2; n <= Math.min(5, many.length); n += 1) {
      const part = many.slice(0, n);
      if (part.every((block) => block.role === 'paragraph') && similarity(flat([one]), flat(part)) >= 0.92) return n;
    }
    return 0;
  };
  // 견줄 것이 너무 많으면 순서대로 짝짓는다
  const small = removed.length * added.length <= 40_000;
  const score = removed.map((from) => added.map((to) => (from.kind !== to.kind && (from.role === 'table' || to.role === 'table') ? 0 : small ? likeness(from, to) : 0)));
  // 순서를 지키며 비슷한 정도의 합이 가장 큰 짝을 고른다
  const best = Array.from({ length: removed.length + 1 }, () => new Float64Array(added.length + 1));
  for (let i = removed.length - 1; i >= 0; i -= 1) {
    for (let j = added.length - 1; j >= 0; j -= 1) {
      const paired = score[i]![j]! >= SAME_BLOCK ? score[i]![j]! + best[i + 1]![j + 1]! : -1;
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, paired);
    }
  }
  let [i, j] = [0, 0];
  while (i < removed.length || j < added.length) {
    const split = i < removed.length ? pieces(removed[i]!, added.slice(j)) : 0;
    const merged = j < added.length ? pieces(added[j]!, removed.slice(i)) : 0;
    if (split) {
      result.push(['split', removed[i]!, join(added.slice(j, j + split))]);
      [i, j] = [i + 1, j + split];
    } else if (merged) {
      result.push(['merged', join(removed.slice(i, i + merged)), added[j]!]);
      [i, j] = [i + merged, j + 1];
    } else if (i < removed.length && j < added.length && score[i]![j]! >= SAME_BLOCK && best[i]![j] === score[i]![j]! + best[i + 1]![j + 1]!) {
      result.push(['modified', removed[i++]!, added[j++]!]);
    } else if (i < removed.length && (j >= added.length || best[i + 1]![j]! >= best[i]![j + 1]!)) result.push(['removed', removed[i++]!, null]);
    else result.push(['added', null, added[j++]!]);
  }
  return result;
}

/** 한 곳에서 사라져 다른 곳에 생긴 같은 글을 이동 하나로 묶는다 */
function joinMoves(rows: Row[], changes: ReviewChange[], key: (block: RawBlock) => string): void {
  const byId = new Map(changes.map((change) => [change.id, change]));
  const lone = (kind: ReviewChange['kind']) => rows.filter((row) => row.change !== null && byId.get(row.change)?.kind === kind);
  const targets = lone('added');
  const taken = new Set<Row>();
  for (const from of lone('removed')) {
    const text = key(from.before!);
    if (text.replace(/[\s#>*\-|]/g, '').length < 2) continue;
    const free = targets.filter((to) => !taken.has(to));
    const to = free.find((row) => key(row.after!) === text) ?? (text.length >= 20 && targets.length <= 200 ? free.find((row) => similarity(key(row.after!), text) >= 0.8) : undefined);
    if (!to) continue;
    taken.add(to);
    changes.splice(changes.findIndex((change) => change.id === from.change), 1);
    byId.get(to.change!)!.kind = 'moved';
    from.change = to.change;
  }
}
