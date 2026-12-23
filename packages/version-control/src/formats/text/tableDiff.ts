import { insertByNeighbor } from '../../lib/order';
import { similarity } from '../../lib/similarity';

export interface TableDiff {
  columns: Array<{ name: string; kind: 'same' | 'added' | 'removed' }>;
  rows: Array<{ kind: 'same' | 'added' | 'removed'; cells: Array<{ before?: string; after?: string }> }>;
}

const cellsOf = (line: string) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.trim());

function read(table: string) {
  const [head = '', , ...lines] = table.split('\n');
  const names = cellsOf(head);
  // 같은 제목이 둘이면 몇 번째인지 붙여 구분한다
  const keys = names.map((name, i) => `${name}\n${names.slice(0, i).filter((other) => other === name).length}`);
  return { keys, rows: lines.map((line) => ({ line, cells: new Map(cellsOf(line).map((cell, i) => [keys[i] ?? `\n${i}`, cell])) })) };
}

/** 표 두 개를 열은 제목으로, 행은 내용으로 이어 칸마다 견준다 */
export function diffTables(before: string, after: string): TableDiff {
  const [old, now] = [read(before), read(after)];
  const goneColumns = new Set(old.keys.filter((key) => !now.keys.includes(key)));
  const columns = insertByNeighbor(now.keys, old.keys, goneColumns);

  type Row = (typeof old.rows)[number];
  const partner = new Map<Row, Row>();
  const free = new Set(old.rows);
  const words = (row: Row) => [...row.cells.values()].join(' ');
  const first = (row: Row) => [...row.cells.values()][0];
  const rules: Array<(a: Row, b: Row) => boolean> = [(a, b) => a.line === b.line, (a, b) => first(a) !== '' && first(a) === first(b), (a, b) => similarity(words(a), words(b)) >= 0.5];
  for (const isSame of rules) {
    for (const row of now.rows) {
      if (partner.has(row)) continue;
      const from = [...free].find((candidate) => isSame(candidate, row));
      if (!from) continue;
      partner.set(row, from);
      free.delete(from);
    }
  }
  const twin = new Map([...partner].map(([row, from]) => [from, row]));
  const order = insertByNeighbor(now.rows, old.rows.map((row) => twin.get(row) ?? row), free);

  return {
    columns: columns.map((key) => ({ name: key.split('\n')[0]!, kind: goneColumns.has(key) ? 'removed' : old.keys.includes(key) ? 'same' : 'added' })),
    rows: order.map((row) => {
      const [from, to] = free.has(row) ? [row, undefined] : [partner.get(row), row];
      const cells = columns.map((key) => ({ ...(from?.cells.has(key) && { before: from.cells.get(key)! }), ...(to?.cells.has(key) && { after: to.cells.get(key)! }) }));
      return { kind: !from ? 'added' : !to ? 'removed' : 'same', cells };
    }),
  };
}
