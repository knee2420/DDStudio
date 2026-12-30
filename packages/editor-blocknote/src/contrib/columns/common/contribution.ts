import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution, DocumentEditor } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { columnConfig, ColumnCommands, columnRules, columnsConfig, StoredColumn, StoredColumns } from './Columns';

const COLUMNS = ':::columns\n\n:::column {width="40"}\n\n왼쪽\n\n:::\n\n:::column {width="60"}\n\n오른쪽\n\n:::\n\n:::';

/** 열 나누기 */
export const columns: Contribution = {
  name: 'columns',
  syntax: [
    {
      name: 'columns',
      title: '단 묶음',
      kind: 'block',
      block: { holdsBlocks: true },
      summary: '2~5개 단(열)을 나란히 배치하는 레이아웃 틀입니다.',
      example: COLUMNS,
      capabilities: [
        { menu: 'selection', label: '안쪽 블록 툴바 사용', status: 'saved', note: '틀 자체에는 선택 툴바가 없고, 안쪽 각 블록의 SelectionMenu가 뜸' },
        { menu: 'block', label: '복제 · 삭제', status: 'saved', note: '레이아웃 틀이라 전환 메뉴는 숨기고 전체 복제·삭제만 제공' },
      ],
    },
    {
      name: 'column',
      title: '단',
      kind: 'block',
      block: { holdsBlocks: true },
      summary: '단 묶음 안의 개별 열입니다. 경계선을 끌어 너비 비율(%)을 조절할 수 있습니다.',
      example: COLUMNS,
      attributes: { width: { note: '너비의 비율(%). 비우면 똑같이 나눈다' } },
      capabilities: [
        { menu: 'selection', label: '안쪽 블록 툴바 사용', status: 'saved', note: '열 내부 블록의 SelectionMenu가 뜸' },
        { menu: 'block', label: '경계선 너비 조절 · 단 안 블록 조작', prop: 'width', markdown: 'width="40"', status: 'saved', note: '드래그로 바꾼 너비 비율이 width 속성으로 저장' },
      ],
    },
  ],
  blocks: { columns: blockWithoutView(columnsConfig), column: blockWithoutView(columnConfig, columnRules) },
  extensions: [tiptapExtension(ColumnCommands)],
  storage: [StoredColumn, StoredColumns],
  menuItems: ([2, 3, 4, 5] as const).map((count) => ({
    id: `columns${count}`,
    group: 'layout',
    label: `block.columns${count}`,
    icon: '▥',
    keywords: ['column', `${count}열`],
    turnInto: (editor: DocumentEditor) => void editor.commands.wrapInColumns(count),
    run: (editor: DocumentEditor) => insertBlock(editor, { type: 'columns', children: Array.from({ length: count }, () => ({ type: 'column', children: [{ type: 'paragraph' }] })) }),
  })),
};
