import type { Comparison } from '../../contract/format';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { similarity } from '../../lib/similarity';
import { makeBlock, markdownBlocks, splitLines, type RawBlock, type RawLine } from './markdownBlocks';
import { reviewProperties, splitFrontmatter } from './properties';
import type { TextBody, TextRow } from './types';

interface Row extends TextRow {
  before: RawBlock | null;
  after: RawBlock | null;
}

/** 문단을 이만큼 고쳤으면 같은 문단으로 본다 */
const SAME_BLOCK = 0.4;
const label = (block: RawBlock) => block.text.trim().replace(/\s+/g, ' ').slice(0, 80);
const mainEol = (text: string) => ((text.match(/\r\n/g)?.length ?? 0) * 2 > (text.match(/\n/g)?.length ?? 0) ? '\r\n' : '\n');
const join = (blocks: RawBlock[]) =>
  makeBlock(blocks[0]!.kind, blocks.flatMap((block, i) => (i < blocks.length - 1 ? [...block.lines, ...block.gap] : block.lines)), blocks[0]!.startLine, blocks.at(-1)!.gap);

export interface TextReviewOptions {
  /** 문단 단위로 본다 (Markdown). 아니면 이어진 줄 단위 */
  document: boolean;
  ignoreWhitespace?: boolean;
}

export function reviewText(before: string, after: string, options: TextReviewOptions, tools: DiffTools): Comparison<TextBody> {
  const plain = (text: string) => ({ frontmatter: null, body: text, bodyLine: 1 });
  let [old, now] = [before, after].map((text) => (options.document ? splitFrontmatter(text, tools) : plain(text))) as [ReturnType<typeof splitFrontmatter>, ReturnType<typeof splitFrontmatter>];
  // 한쪽이라도 읽을 수 없는 속성이면 글로 견준다
  if (old.frontmatter === undefined || now.frontmatter === undefined) [old, now] = [plain(before), plain(after)];
  const properties = reviewProperties(old.frontmatter ?? null, now.frontmatter ?? null);

  const read = (side: typeof old) => {
    const lines = splitLines(side.body);
    if (options.document) return markdownBlocks(lines, side.bodyLine);
    return { lead: [], blocks: lines.map((line, i) => makeBlock('line', [line], side.bodyLine + i)) };
  };
  const [left, right] = [read(old), read(now)];
  const key = (block: RawBlock) => (options.ignoreWhitespace ? block.text.replace(/\s+/g, ' ').trim() : block.text);

  const rows: Row[] = [];
  const changes: ReviewChange[] = [];
  const add = (kind: ReviewChange['kind'], from: RawBlock | null, to: RawBlock | null) => {
    const id = `block:${changes.length}`;
    changes.push({ id, kind, target: 'block', label: label(to ?? from!), requires: [] });
    rows.push({ change: id, before: from, after: to });
  };

  let [i, j] = [0, 0];
  for (const [nextI, nextJ] of [...tools.align(left.blocks.map(key), right.blocks.map(key)), [left.blocks.length, right.blocks.length] as const]) {
    const removed = left.blocks.slice(i, nextI);
    const added = right.blocks.slice(j, nextJ);
    if (!options.document) {
      if (removed.length || added.length) add(!removed.length ? 'added' : !added.length ? 'removed' : 'modified', removed.length ? join(removed) : null, added.length ? join(added) : null);
    } else for (const [kind, from, to] of pairBlocks(removed, added)) add(kind, from, to);
    if (nextI < left.blocks.length) rows.push({ change: null, before: left.blocks[nextI]!, after: right.blocks[nextJ]! });
    [i, j] = [nextI + 1, nextJ + 1];
  }
  joinMoves(rows, changes, key);

  const eol = { before: mainEol(before), after: mainEol(after) };
  const tail = (text: string) => (options.document ? /(?:\r?\n)*$/ : /(?:\r?\n)?$/).exec(text)![0].replaceAll('\r', '');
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
      if (!options.document || !next) return;
      // 두 문단이 이웃이던 쪽의 간격을 쓴다
      const side = (oldFormat ? (['before', 'after'] as const) : (['after', 'before'] as const)).find((name) => {
        const [here, there] = [row[name], next.row[name]];
        const shown = (row.change === null || here === block) && (next.row.change === null || there === next.block);
        return shown && here && there && there.startLine === here.endLine + here.gap.length + 1;
      });
      const gap = side ? row[side]!.gap : block.gap;
      const listed = block.kind === 'listItem' && next.block.kind === 'listItem';
      // 이웃이 아니던 두 문단이 만나면 빈 줄이 없을 때 하나로 붙어 버린다
      lines.push(...(gap.length === 0 && !side && !listed ? [{ text: '', end: '\n' }] : gap));
    });
    const target = oldFormat ? eol.before : eol.after;
    const text = lines.map((line, at) => line.text + (at === lines.length - 1 ? line.end : eol.before === eol.after && line.end ? line.end : target)).join('');
    const end = (oldFormat ? tail(before) : tail(after)).replaceAll('\n', target);
    return lines.length === 0 ? '' : text.replace(options.document ? /(?:\r?\n)*$/ : /(?:\r?\n)?$/, '') + end;
  };

  const view = ({ kind, text, startLine, endLine }: RawBlock) => ({ kind, text, startLine, endLine });
  const body: TextBody = {
    type: options.document ? 'document' : 'text',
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
    lines: rows.flatMap((row): SourceLine[] => {
      if (row.change === null || (!row.after && kinds.get(row.change) === 'moved')) return [];
      return [{ change: row.change, side: row.after ? 'after' : 'before', line: (row.after ?? row.before)!.endLine }];
    }),
    isAt: (anchor, change) => change.id === `property:${anchor}` || rows.some((row) => row.change === change.id && [row.before, row.after].some((block) => block?.text.includes(anchor))),
  };
}

/** 사라진 문단과 생긴 문단을 짝짓는다. 나누거나 합친 문단은 하나로 묶는다 */
function pairBlocks(removed: RawBlock[], added: RawBlock[]): Array<[ReviewChange['kind'], RawBlock | null, RawBlock | null]> {
  const result: Array<[ReviewChange['kind'], RawBlock | null, RawBlock | null]> = [];
  const flat = (blocks: RawBlock[]) => blocks.map((block) => block.text).join(' ').replace(/\s+/g, ' ').trim();
  /** one을 나눈 것이 many의 앞에서 몇 개인지 */
  const pieces = (one: RawBlock, many: RawBlock[]) => {
    if (one.kind !== 'paragraph') return 0;
    for (let n = 2; n <= Math.min(5, many.length); n += 1) {
      const part = many.slice(0, n);
      if (part.every((block) => block.kind === 'paragraph') && similarity(flat([one]), flat(part)) >= 0.92) return n;
    }
    return 0;
  };
  // 견줄 것이 너무 많으면 순서대로 짝짓는다
  const small = removed.length * added.length <= 40_000;
  const score = removed.map((from) => added.map((to) => (from.kind !== to.kind && (from.kind === 'table' || to.kind === 'table') ? 0 : small ? similarity(from.text, to.text) : 0)));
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
