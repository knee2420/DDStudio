import type { FormatHandler } from '../../contract/format';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { extension } from '../../lib/paths';

export interface CsvCell {
  before?: string;
  after?: string;
}
export interface CsvColumn extends CsvCell {
  /** 그대로면 null */
  change: string | null;
}
export interface CsvRow {
  change: string | null;
  /** columns와 같은 순서. 그쪽에 없는 칸은 비어 있다 */
  cells: CsvCell[];
}
export interface CsvBody {
  type: 'csv';
  columns: CsvColumn[];
  rows: CsvRow[];
  inline: DiffTools['inline'];
}

interface Cell {
  value: string;
  /** 따옴표까지 적힌 그대로 */
  raw: string;
}
interface Line {
  cells: Cell[];
  end: string;
  /** 칸 안에 줄바꿈이 있으면 마지막 줄. 1부터 센다 */
  lastLine: number;
}
interface Table {
  bom: string;
  delimiter: string;
  head: Line;
  rows: Line[];
}
const EMPTY: Cell = { value: '', raw: '' };

/** 따옴표가 닫히지 않았거나 줄마다 칸 수가 다르면 null */
function readTable(text: string, tab: boolean): Table | null {
  const bom = text.startsWith('\ufeff') ? '\ufeff' : '';
  const firstLine = /^.*/.exec(text.slice(bom.length))![0].replace(/"[^"]*"/g, '');
  const delimiter = tab ? '\t' : firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const lines: Line[] = [];
  let cells: Cell[] = [];
  let line = 1;
  for (let at = bom.length; at < text.length; ) {
    let end = at;
    if (text[at] === '"') {
      do {
        end = text.indexOf('"', end + 1);
        if (end < 0) return null;
        end += 1;
      } while (text[end] === '"');
    } else while (end < text.length && text[end] !== delimiter && text[end] !== '\n' && text[end] !== '\r') end += 1;
    const raw = text.slice(at, end);
    cells.push({ raw, value: raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw });
    line += raw.split('\n').length - 1;
    if (text[end] === delimiter) {
      at = end + 1;
      if (at < text.length) continue;
      cells.push(EMPTY);
      end = at;
    }
    const lineEnd = /^(?:\r\n|\n|\r)?/.exec(text.slice(end, end + 2))![0];
    // 닫는 따옴표 뒤에 다른 글자가 있다
    if (!lineEnd && end < text.length) return null;
    lines.push({ cells, end: lineEnd, lastLine: line });
    cells = [];
    line += 1;
    at = end + lineEnd.length;
  }
  const [head, ...rows] = lines;
  return head && rows.every((row) => row.cells.length === head.cells.length) ? { bom, delimiter, head, rows } : null;
}

/** 앞뒤를 이은 자리. 없던 쪽은 -1 */
type Pair = [before: number, after: number];

type Join = (olds: number[], news: number[]) => Pair[];

/** 이름이 순서대로 이어지는 것을 짝짓고, 그 사이에 남은 것은 join으로 짝짓는다 */
function pairByName(olds: number[], news: number[], nameOf: (side: 0 | 1, index: number) => string, tools: DiffTools, join: Join): Pair[] {
  const [oldNames, newNames] = [olds.map((at) => nameOf(0, at)), news.map((at) => nameOf(1, at))];
  // 상대편에 없는 이름은 짝이 될 수 없다. 미리 빼야 거의 다 바뀐 큰 표도 빠르다
  const inBoth = (names: string[], others: ReadonlySet<string>) => [...names.keys()].filter((n) => others.has(names[n]!));
  const [left, right] = [inBoth(oldNames, new Set(newNames)), inBoth(newNames, new Set(oldNames))];
  const pairs: Pair[] = [];
  let [i, j] = [0, 0];
  for (const [l, r] of [...tools.align(left.map((n) => oldNames[n]!), right.map((n) => newNames[n]!)), [left.length, right.length] as const]) {
    const [nextI, nextJ] = [left[l] ?? olds.length, right[r] ?? news.length];
    pairs.push(...join(olds.slice(i, nextI), news.slice(j, nextJ)));
    if (nextI < olds.length && nextJ < news.length) pairs.push([olds[nextI]!, news[nextJ]!]);
    [i, j] = [nextI + 1, nextJ + 1];
  }
  return pairs;
}
const apart = (olds: number[], news: number[]): Pair[] => [...olds.map((i): Pair => [i, -1]), ...news.map((j): Pair => [-1, j])];

function compareTables(old: Table, now: Table, ignoreWhitespace: boolean, tools: DiffTools) {
  const key = (value: string) => (ignoreWhitespace ? value.replace(/\s+/g, ' ').trim() : value);
  const [oldNames, newNames] = [old, now].map((table) => table.head.cells.map((cell) => key(cell.value))) as [string[], string[]];
  // 같은 자리에서 수가 같으면 제목을 고친 것으로 본다
  const columns = pairByName([...oldNames.keys()], [...newNames.keys()], (side, at) => (side ? newNames : oldNames)[at]!, tools, (olds, news) => (olds.length === news.length ? olds.map((i, n): Pair => [i, news[n]!]) : apart(olds, news)));
  const shared = columns.filter(([i, j]) => i >= 0 && j >= 0);
  const values = (table: Table, side: 0 | 1) => table.rows.map((row) => shared.map((pair) => key(row.cells[pair[side]]!.value)));
  const [was, is] = [values(old, 0), values(now, 1)];
  /** 절반 넘게 같으면 같은 행을 고친 것이다 */
  const alike = (i: number, j: number) => was[i]!.filter((value, n) => value === is[j]![n]).length * 2 > shared.length;
  const joinAlike: Join = (olds, news) => {
    const pairs: Pair[] = [];
    let from = 0;
    for (const i of olds) {
      // 견줄 것이 너무 많으면 가까운 것만 본다
      const found = news.slice(from, from + 200).findIndex((j) => alike(i, j));
      if (found < 0) pairs.push([i, -1]);
      else {
        pairs.push(...apart([], news.slice(from, from + found)), [i, news[from + found]!]);
        from += found + 1;
      }
    }
    return [...pairs, ...apart([], news.slice(from))];
  };
  const rowOf = (side: 0 | 1, at: number) => (side ? is : was)[at]!;
  // 똑같은 행, 첫 칸(이름이나 번호일 때가 많다)이 같은 행, 비슷한 행의 차례로 잇는다
  const byFirst: Join = (olds, news) => pairByName(olds, news, (side, at) => rowOf(side, at)[0] || `\0${side}${at}`, tools, joinAlike);
  const rows = pairByName([...was.keys()], [...is.keys()], (side, at) => rowOf(side, at).join('\0'), tools, byFirst);

  const changes: ReviewChange[] = [];
  const add = (target: 'column' | 'row', [i, j]: Pair, label: string) => {
    const id = `${target}:${changes.length}`;
    changes.push({ id, kind: i < 0 ? 'added' : j < 0 ? 'removed' : 'modified', target, label: label.replace(/\s+/g, ' ').slice(0, 80), requires: [] });
    return id;
  };
  const cellAt = (line: Line | undefined, at: number) => (at < 0 ? undefined : line?.cells[at]);
  const shownColumns = columns.map((pair): CsvColumn => {
    const [before, after] = [cellAt(old.head, pair[0])?.value, cellAt(now.head, pair[1])?.value];
    const same = before !== undefined && after !== undefined && key(before) === key(after);
    return { change: same ? null : add('column', pair, after ?? before!), ...(before !== undefined && { before }), ...(after !== undefined && { after }) };
  });
  const shownRows = rows.map((pair): CsvRow => {
    const [i, j] = pair;
    const [from, to] = [i < 0 ? undefined : old.rows[i], j < 0 ? undefined : now.rows[j]];
    const cells = columns.map(([a, b]): CsvCell => {
      const [before, after] = [cellAt(from, a)?.value, cellAt(to, b)?.value];
      return { ...(before !== undefined && { before }), ...(after !== undefined && { after }) };
    });
    const same = from && to && was[i]!.every((value, n) => value === is[j]![n]);
    return { change: same ? null : add('row', pair, (to ?? from!).cells.map((cell) => cell.value).filter(Boolean).join(' · ')), cells };
  });

  const eol = (table: Table) => (table.head.end === '\r\n' ? 'CRLF' : 'LF');
  const tail = (table: Table) => (table.rows.at(-1) ?? table.head).end;
  const quoted = shared.some(([a, b]) => {
    const differs = (from: Line, to: Line) => from.cells[a]!.value === to.cells[b]!.value && from.cells[a]!.raw !== to.cells[b]!.raw;
    return differs(old.head, now.head) || rows.some(([i, j]) => i >= 0 && j >= 0 && differs(old.rows[i]!, now.rows[j]!));
  });
  if (!ignoreWhitespace && (eol(old) !== eol(now) || (tail(old) === '') !== (tail(now) === '') || old.bom !== now.bom || quoted)) {
    changes.push({ id: 'format', kind: 'format', target: 'format', label: eol(old) !== eol(now) ? `${eol(old)} → ${eol(now)}` : '', requires: [] });
  }

  const compose = (rejected: ReadonlySet<string>): string => {
    const undone = (change: string | null) => change !== null && rejected.has(change);
    const format = rejected.has('format') ? old : now;
    /** 고른 쪽에 없는 열은 남아 있는 쪽의 값으로 채운다 */
    const pick = (from: Line | undefined, to: Line | undefined, [a, b]: Pair, useOld: boolean): Cell => {
      const [before, after] = [cellAt(from, a), cellAt(to, b)];
      if (before && after && before.value === after.value) return format === old ? before : after;
      return (useOld ? (before ?? after) : (after ?? before)) ?? EMPTY;
    };
    const kept = (pairs: readonly Pair[], shown: ReadonlyArray<{ change: string | null }>) => pairs.flatMap((pair, n) => ((undone(shown[n]!.change) ? pair[0] : pair[1]) < 0 ? [] : [n]));
    const keptColumns = kept(columns, shownColumns);
    const lines = [
      keptColumns.map((n) => pick(old.head, now.head, columns[n]!, undone(shownColumns[n]!.change))),
      ...kept(rows, shownRows).map((n) => keptColumns.map((c) => pick(old.rows[rows[n]![0]], now.rows[rows[n]![1]], columns[c]!, undone(shownRows[n]!.change)))),
    ];
    const lineEnd = format.head.end || (old.head.end || now.head.end || '\n');
    return format.bom + lines.map((cells) => cells.map((cell) => cell.raw).join(format.delimiter)).join(lineEnd) + (tail(format) && lineEnd);
  };

  const at = (change: string | null, [i, j]: Pair, line: (table: Table, index: number) => Line): SourceLine[] =>
    change === null ? [] : [{ change, side: j < 0 ? 'before' : 'after', line: line(j < 0 ? old : now, j < 0 ? i : j).lastLine }];
  const body: CsvBody = { type: 'csv', columns: shownColumns, rows: shownRows, inline: tools.inline };
  const textOf = new Map<string | null, ReadonlyArray<string | undefined>>([...shownColumns.map((column) => [column.change, [column.before, column.after]] as const), ...shownRows.map((row) => [row.change, row.cells.flatMap((cell) => [cell.before, cell.after])] as const)]);
  return {
    body,
    changes,
    compose,
    shown: [...shownColumns, ...shownRows].flatMap((item) => item.change ?? []),
    lines: [...shownColumns.flatMap((column, n) => at(column.change, columns[n]!, (table) => table.head)), ...shownRows.flatMap((row, n) => at(row.change, rows[n]!, (table, index) => table.rows[index]!))],
    // 이유는 그 행의 어느 칸에 있는 글로든 가리킨다
    isAt: (anchor: string, change: ReviewChange) => textOf.get(change.id)?.includes(anchor) ?? false,
  };
}

/** CSV와 TSV. 행과 열마다 정한다. 첫 줄을 제목으로 본다. 칸 수가 어긋난 파일은 글에 맡긴다 */
export const csvFormat: FormatHandler<CsvBody> = {
  id: 'csv',
  accepts: (path) => ['csv', 'tsv'].includes(extension(path)),
  compare({ path, before, after, ignoreWhitespace }, tools) {
    if (typeof before !== 'string' || typeof after !== 'string') return null;
    const [old, now] = [before, after].map((text) => readTable(text, extension(path) === 'tsv'));
    return old && now && old.delimiter === now.delimiter ? compareTables(old, now, ignoreWhitespace, tools) : null;
  },
  oneSided(body, added) {
    const side = <T extends CsvCell>({ before, after, ...rest }: T) => ({ ...rest, ...(added ? { after } : { before }) });
    return { ...body, columns: body.columns.map(side), rows: body.rows.map((row) => ({ ...row, cells: row.cells.map(side) })) };
  },
  isValid: (text, path) => readTable(text, extension(path) === 'tsv') !== null,
};
