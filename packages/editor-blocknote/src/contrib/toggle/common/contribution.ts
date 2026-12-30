import { createToggleListItemBlockSpec } from '@blocknote/core';
import type { Contribution } from '../../../common/DocumentEditor';
import { readToggle, StoredToggle, writeToggle } from './Toggle';

/** 토글. 블록과 화면, 메뉴 항목은 BlockNote의 것이고 저장 표기만 더한다 */
export const toggle: Contribution = {
  name: 'toggle',
  syntax: [
    {
      name: 'toggleListItem',
      title: '토글',
      kind: 'block',
      block: { type: 'toggle', holdsBlocks: true },
      summary: '접고 펼치는 토글 블록입니다. 제목과 하위 블록은 <details>로 저장되지만 정렬·블록 색상은 저장되지 않습니다.',
      example: '<details>\n<summary>제목</summary>\n\n내용\n\n</details>',
      capabilities: [
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '<summary> 제목과 안쪽 본문에 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기', status: 'saved', note: '<details> 내부 하위 블록으로 유지됨' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '상단 툴바에 켜져 있지만 저장 시 왼쪽 정렬로 초기화' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '토글 블록 전체 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '블록 핸들 「색깔」 메뉴에서 바꿀 수 있지만 저장 안 됨' },
      ],
      unsaved: ['textColor', 'backgroundColor', 'textAlignment'],
    },
  ],
  blocks: { toggleListItem: createToggleListItemBlockSpec() },
  storage: [StoredToggle],
  storageRules: { read: { toggle: readToggle }, write: { toggleListItem: writeToggle } },
};
