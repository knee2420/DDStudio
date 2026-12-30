import { createCheckListItemBlockSpec } from '@blocknote/core';
import { itemBody, LIST_ITEM } from '../../../common/basicBlocks';
import type { Contribution } from '../../../common/DocumentEditor';
import { taskListStorage } from './TaskList';

/** 할 일 */
export const taskList: Contribution = {
  name: 'taskList',
  syntax: [
    {
      name: 'checkListItem', title: '체크 목록', kind: 'block', block: LIST_ITEM,
      summary: '글과 체크 여부, 하위 항목은 저장되지만 정렬과 색깔은 저장되지 않습니다.',
      example: '- [x] 끝난 일\n- [ ] 남은 일',
      capabilities: [
        { menu: 'block', label: '체크하기', prop: 'checked', markdown: '- [x]', status: 'saved', note: '항목 앞의 네모를 눌러 바꾼다' },
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '항목 글자에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기 (버튼 · Tab)', markdown: '들여 쓴 - [ ]', status: 'saved', note: '하위 항목으로 유지됨' },
        { menu: 'selection', label: '좌 · 중 · 우 정렬', prop: 'textAlignment', status: 'unsaved-ui', note: '화면은 바뀌지만 .md는 그대로라 다시 열면 왼쪽 정렬' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '항목 단위 조작 반영' },
        { menu: 'block', label: '색깔', prop: 'textColor · backgroundColor', status: 'unsaved-ui', note: '글자색·배경색이 화면에서만 바뀌고 저장 안 됨' },
      ],
      unsaved: ['textAlignment', 'textColor', 'backgroundColor'],
    },
  ],
  blocks: { checkListItem: createCheckListItemBlockSpec() },
  storage: taskListStorage,
  storageRules: {
    read: { taskList: ({ content = [] }, to) => content.map((item) => ({ type: 'checkListItem', props: { checked: item.attrs?.checked ?? false }, ...to.body(item.content) })) },
    write: { checkListItem: (block, to) => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: block.props?.checked }, content: itemBody(block, to) }] }) },
  },
};
