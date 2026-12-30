import { COLORS_DEFAULT } from '@blocknote/core';
import { Extension, findParentNodeClosestToPos } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { addColumn, addRow, CellSelection, mergeCells, removeColumn, removeRow, splitCell, TableMap } from '@tiptap/pm/tables';
import { contentNode } from '../../../common/blocks';
import { createEditor } from '../../../common/createEditor';
import type { Contribution, DocumentEditor } from '../../../common/DocumentEditor';
import { EditorError } from '../../../common/editorError';
import { readBlocks } from '../../../common/markdownEditing';
import { documentEditorOf } from '../../../common/tiptapExtension';

export type TableCellAlign = 'left' | 'center' | 'right' | null;

export type TableChange =
  | { action: 'setCell'; row: number; col: number; content: string }
  | { action: 'addRow'; at?: number; cells?: readonly string[] }
  | { action: 'deleteRow'; row: number }
  | { action: 'addColumn'; at?: number; header?: string; cells?: readonly string[] }
  | { action: 'deleteColumn'; col: number }
  | { action: 'mergeCells'; fromRow: number; fromCol: number; toRow: number; toCol: number }
  | { action: 'splitCell'; row: number; col: number }
  | { action: 'setCellStyle'; row: number; col: number; align?: TableCellAlign; backgroundColor?: string | null }
  | { action: 'setHeader'; headerRows?: number; headerCols?: number };

export interface EditTableOptions {
  /** 표 노드의 ProseMirror 위치. 비우면 커서가 든 표를 대상으로 한다 */
  pos?: number;
  /** 차례대로 적용할 구조 변경 목록 */
  changes: readonly TableChange[];
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tableOperations: {
      /** 표의 셀·행·열·병합·정렬·배경색·헤더를 구조 단위로 고친다 */
      editTable: (options: EditTableOptions) => ReturnType;
    };
  }
}

export const TableCommands = Extension.create({
  name: 'tableCommands',
  addCommands: () => ({
    editTable: ({ pos, changes }) => ({ tr, state, dispatch, editor: tiptap }) => {
      if (changes.length === 0) return false;
      const editor = documentEditorOf(tiptap);
      // Tiptap의 chainable state.tr 프록시와 분리된 독립 EditorState에서 검증·적용한다
      let working = EditorState.create({ doc: tr.doc, schema: state.schema, selection: tr.selection });
      const found = findTableNode(working, pos);
      if (!found) return false;

      // 각 변경을 순차 적용하며 중간 상태가 모두 유효한지 검증한다
      let tablePos = found.pos;
      const steps: Transaction[] = [];

      for (const change of changes) {
        const nextTr = applyOneChange(working, editor, tablePos, change);
        if (!nextTr) return false;
        steps.push(nextTr);
        working = working.apply(nextTr);
        tablePos = nextTr.mapping.map(tablePos);
      }

      if (!dispatch) return true;
      // Tiptap이 넘긴 tr에 합쳐 chain()과 되돌리기(undo) 단위를 1회로 유지한다
      for (const stepTr of steps) {
        for (const step of stepTr.steps) tr.step(step);
      }
      return true;
    },
  }),
});

function findTableNode(state: EditorState, pos?: number): { node: ProseMirrorNode; pos: number } | null {
  if (pos !== undefined) {
    const node = state.doc.nodeAt(pos);
    return node?.type.name === 'table' ? { node, pos } : null;
  }
  const found = findParentNodeClosestToPos(state.selection.$from, (node) => node.type.name === 'table');
  return found ? { node: found.node, pos: found.pos } : null;
}

function applyOneChange(state: EditorState, editor: DocumentEditor, tablePos: number, change: TableChange): Transaction | null {
  const table = state.doc.nodeAt(tablePos);
  if (!table || table.type.name !== 'table') return null;
  const map = TableMap.get(table);
  const tableStart = tablePos + 1;
  const rect = { map, tableStart, table, top: 0, left: 0, bottom: map.height, right: map.width };

  switch (change.action) {
    case 'setCell': {
      const cellPos = cellPosAt(map, tableStart, change.row, change.col);
      if (cellPos === null) return null;
      const tr = state.tr;
      replaceCellContent(tr, editor, cellPos, change.content);
      return tr;
    }

    case 'addRow': {
      const at = change.at ?? map.height;
      if (at < 0 || at > map.height) return null;
      const tr = state.tr;
      addRow(tr, rect, at);
      const afterTable = tr.doc.nodeAt(tablePos)!;
      const afterMap = TableMap.get(afterTable);
      // 헤더 1행뿐인 표 아래에 행을 붙이면 복제된 tableHeader를 본문 tableCell로 바꾼다
      if (at > 0 && map.height === 1) {
        const { tableCell } = state.schema.nodes;
        const seen = new Set<number>();
        for (let col = 0; col < afterMap.width; col += 1) {
          const rel = afterMap.map[at * afterMap.width + col]!;
          if (seen.has(rel)) continue;
          seen.add(rel);
          const pos = tableStart + rel;
          const cell = tr.doc.nodeAt(pos);
          if (cell?.type.name === 'tableHeader') tr.setNodeMarkup(pos, tableCell, cell.attrs);
        }
      }
      // 같은 열의 정렬(textAlignment, leftAligned)을 이어받아 파이프 표가 HTML 표로 바뀌지 않게 한다
      const refRow = at === 0 ? (afterMap.height > 1 ? 1 : -1) : 0;
      if (refRow >= 0) {
        const alignedTable = tr.doc.nodeAt(tablePos)!;
        const alignedMap = TableMap.get(alignedTable);
        const seen = new Set<number>();
        for (let col = 0; col < alignedMap.width; col += 1) {
          const rel = alignedMap.map[at * alignedMap.width + col]!;
          if (seen.has(rel)) continue;
          seen.add(rel);
          const refCell = alignedTable.nodeAt(alignedMap.map[refRow * alignedMap.width + col]!);
          if (!refCell) continue;
          const pos = tableStart + rel;
          if (refCell.attrs.textAlignment !== undefined) tr.setNodeAttribute(pos, 'textAlignment', refCell.attrs.textAlignment);
          if (refCell.attrs.leftAligned !== undefined) tr.setNodeAttribute(pos, 'leftAligned', refCell.attrs.leftAligned);
        }
      }
      if (change.cells && change.cells.length > 0) {
        const seen = new Set<number>();
        for (let col = 0; col < Math.min(change.cells.length, afterMap.width); col += 1) {
          const rel = afterMap.map[at * afterMap.width + col]!;
          if (seen.has(rel)) continue;
          seen.add(rel);
          // 이전 셀 교체로 위치가 이동하므로 현재 tr 기준으로 재계산한다
          const liveTable = tr.doc.nodeAt(tablePos)!;
          const liveMap = TableMap.get(liveTable);
          const livePos = tableStart + liveMap.map[at * liveMap.width + col]!;
          replaceCellContent(tr, editor, livePos, change.cells[col]!);
        }
      }
      return tr;
    }

    case 'deleteRow': {
      if (map.height <= 1 || change.row < 0 || change.row >= map.height) return null;
      const tr = state.tr;
      removeRow(tr, rect, change.row);
      return tr;
    }

    case 'addColumn': {
      const at = change.at ?? map.width;
      if (at < 0 || at > map.width) return null;
      const tr = state.tr;
      addColumn(tr, rect, at);
      if (change.header !== undefined) {
        const liveTable = tr.doc.nodeAt(tablePos)!;
        const liveMap = TableMap.get(liveTable);
        replaceCellContent(tr, editor, tableStart + liveMap.map[at]!, change.header);
      }
      if (change.cells && change.cells.length > 0) {
        const startRow = change.header !== undefined ? 1 : 0;
        for (let i = 0; i < change.cells.length; i += 1) {
          const row = startRow + i;
          const liveTable = tr.doc.nodeAt(tablePos)!;
          const liveMap = TableMap.get(liveTable);
          if (row >= liveMap.height) break;
          replaceCellContent(tr, editor, tableStart + liveMap.map[row * liveMap.width + at]!, change.cells[i]!);
        }
      }
      return tr;
    }

    case 'deleteColumn': {
      if (map.width <= 1 || change.col < 0 || change.col >= map.width) return null;
      const tr = state.tr;
      removeColumn(tr, rect, change.col);
      return tr;
    }

    case 'mergeCells': {
      const anchor = cellPosAt(map, tableStart, change.fromRow, change.fromCol);
      const head = cellPosAt(map, tableStart, change.toRow, change.toCol);
      if (anchor === null || head === null || anchor === head) return null;
      const selected = state.apply(state.tr.setSelection(CellSelection.create(state.doc, anchor, head)));
      let result: Transaction | null = null;
      const ok = mergeCells(selected, (tr) => {
        result = tr;
      });
      return ok ? result : null;
    }

    case 'splitCell': {
      const pos = cellPosAt(map, tableStart, change.row, change.col);
      if (pos === null) return null;
      const selected = state.apply(state.tr.setSelection(CellSelection.create(state.doc, pos, pos)));
      let result: Transaction | null = null;
      const ok = splitCell(selected, (tr) => {
        result = tr;
      });
      return ok ? result : null;
    }

    case 'setCellStyle': {
      const pos = cellPosAt(map, tableStart, change.row, change.col);
      if (pos === null) return null;
      const tr = state.tr;
      if (change.backgroundColor !== undefined) {
        if (change.backgroundColor !== null && change.backgroundColor !== 'default' && !(change.backgroundColor in COLORS_DEFAULT)) {
          return null;
        }
        tr.setNodeAttribute(pos, 'backgroundColor', change.backgroundColor ?? 'default');
      }
      if (change.align !== undefined) {
        tr.setNodeAttribute(pos, 'textAlignment', change.align ?? 'left');
        tr.setNodeAttribute(pos, 'leftAligned', change.align === 'left');
      }
      return tr;
    }

    case 'setHeader': {
      if (change.headerRows !== undefined && (change.headerRows < 0 || change.headerRows > map.height)) return null;
      if (change.headerCols !== undefined && (change.headerCols < 0 || change.headerCols > map.width)) return null;
      const { tableHeader, tableCell } = state.schema.nodes;
      const currentRows = countHeaderRows(table, map);
      const currentCols = countHeaderCols(table, map);
      const headerRows = change.headerRows ?? currentRows;
      const headerCols = change.headerCols ?? currentCols;
      const tr = state.tr;
      const seen = new Set<number>();
      for (const rel of map.map) {
        if (seen.has(rel)) continue;
        seen.add(rel);
        const box = map.findCell(rel);
        const isHeader = box.top < headerRows || box.left < headerCols;
        const pos = tableStart + rel;
        const cell = tr.doc.nodeAt(pos);
        if (!cell) continue;
        const desired = isHeader ? tableHeader : tableCell;
        if (cell.type !== desired) tr.setNodeMarkup(pos, desired, cell.attrs);
      }
      return tr;
    }
  }
}

function cellPosAt(map: TableMap, tableStart: number, row: number, col: number): number | null {
  if (row < 0 || row >= map.height || col < 0 || col >= map.width) return null;
  const rel = map.map[row * map.width + col];
  return rel === undefined ? null : tableStart + rel;
}

function countHeaderRows(table: ProseMirrorNode, map: TableMap): number {
  let rows = 0;
  for (let r = 0; r < map.height; r += 1) {
    const allHeaders = Array.from({ length: map.width }, (_, c) => table.nodeAt(map.map[r * map.width + c]!)?.type.name === 'tableHeader').every(Boolean);
    if (!allHeaders) break;
    rows += 1;
  }
  return rows;
}

function countHeaderCols(table: ProseMirrorNode, map: TableMap): number {
  let cols = 0;
  for (let c = 0; c < map.width; c += 1) {
    const allHeaders = Array.from({ length: map.height }, (_, r) => table.nodeAt(map.map[r * map.width + c]!)?.type.name === 'tableHeader').every(Boolean);
    if (!allHeaders) break;
    cols += 1;
  }
  return cols;
}

function replaceCellContent(tr: Transaction, editor: DocumentEditor, cellPos: number, markdown: string): void {
  const cell = tr.doc.nodeAt(cellPos);
  if (!cell) return;
  const { tableParagraph } = tr.doc.type.schema.nodes;
  const inline = parseCellInline(editor, markdown);
  tr.replaceWith(cellPos + 1, cellPos + cell.nodeSize - 1, tableParagraph.create(null, inline));
}

function parseCellInline(editor: DocumentEditor, markdown: string): Fragment {
  if (!markdown) return Fragment.empty;
  const { blocks } = readBlocks(editor, markdown);
  if (blocks.length === 0) return Fragment.empty;
  const first = contentNode(blocks[0]!);
  if (first.inlineContent) return first.content;
  return Fragment.from(editor.pmSchema.text(markdown));
}

/**
 * 단일 표 Markdown(파이프 표 또는 HTML `<table>`)에 구조 변경을 적용하고 결과를 직렬화한다.
 * 단순 표 ↔ HTML `<table>` 전환은 `Table.ts`의 `renderTable`이 자동 결정한다.
 */
export function editTableInMarkdown(
  tableMarkdown: string,
  changes: readonly TableChange[],
  extensions: readonly Contribution[] = [],
): string {
  const newline = tableMarkdown.includes('\r\n') ? '\r\n' : '\n';
  const editor = createEditor({ markdown: tableMarkdown, extensions });
  try {
    let tablePos: number | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (tablePos === null && node.type.name === 'table') {
        tablePos = pos;
        return false;
      }
      return tablePos === null;
    });
    if (tablePos === null) throw new EditorError('invalidTable');
    const ok = editor.commands.editTable({ pos: tablePos, changes });
    if (!ok) throw new EditorError('invalidTableChange');
    return editor.getMarkdown().trimEnd().replaceAll(/\r?\n/g, newline);
  } finally {
    editor.destroy();
  }
}
