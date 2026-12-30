import { COLORS_DEFAULT } from '@blocknote/core';
import { createTableBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { readTable, tableStorage, writeTable } from './Table';
import { TableCommands } from './tableCommands';

/** 셀에 칠할 수 있는 색 (BlockNote의 색) */
const CELL_COLORS = Object.keys(COLORS_DEFAULT);

/** 표 */
export const table: Contribution = {
  name: 'table',
  syntax: [
    {
      name: 'table',
      title: '합치거나 색을 넣은 표',
      kind: 'block',
      block: { title: '표', role: 'table' },
      summary: '셀 병합·정렬·배경색이 들어간 표는 HTML <table>로 저장합니다. 표 블록 전체 글자색(textColor)은 저장되지 않습니다.',
      example: '<table>\n<tr>\n<th colspan="2" align="center" data-color="yellow">\n\n합친 칸\n\n</th>\n</tr>\n<tr>\n<td rowspan="2">\n\n하나\n\n</td>\n<td>\n\n둘\n\n</td>\n</tr>\n<tr>\n<td>\n\n셋\n\n</td>\n</tr>\n</table>',
      attributes: { colspan: {}, rowspan: {}, align: { values: ['left', 'center', 'right'] }, 'data-color': { values: CELL_COLORS } },
      capabilities: [
        { menu: 'selection', label: '인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '셀 안 글자에 왕복 저장' },
        { menu: 'selection', label: '셀 좌 · 중 · 우 정렬', prop: 'align', markdown: 'align="center" / :---:', status: 'saved', note: '표 셀 정렬은 Markdown 표 또는 HTML align으로 저장' },
        { menu: 'block', label: '머리글 행 · 머리글 열', markdown: '<th>', status: 'saved', note: '표 핸들 메뉴에서 전환 시 <th>로 저장' },
        { menu: 'block', label: '셀 병합 · 분할 · 셀 배경색 (셀 핸들)', prop: 'colspan · rowspan · data-color', markdown: 'colspan="2" data-color="yellow"', status: 'saved', note: '병합·배경색이 있으면 HTML <table>로 저장' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '표 블록 전체 조작 반영' },
        { menu: 'block', label: '표 글자색', prop: 'textColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 저장 안 됨' },
      ],
      unsaved: ['textColor'],
    },
  ],
  blocks: { table: createTableBlockSpec() },
  extensions: [tiptapExtension(TableCommands)],
  storage: tableStorage,
  storageRules: { read: { table: readTable }, write: { table: writeTable } },
};
