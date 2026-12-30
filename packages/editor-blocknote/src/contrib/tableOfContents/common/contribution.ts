import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { StoredToc, tocConfig } from './TableOfContents';

/** 목차 */
export const tableOfContents: Contribution = {
  name: 'tableOfContents',
  syntax: [
    {
      name: 'toc',
      title: '목차',
      kind: 'block',
      summary: '문서 안의 제목(#~######)을 모아 자동으로 목차를 그립니다.',
      example: ':::toc :::',
      capabilities: [
        { menu: 'selection', label: '별도 선택 툴바 없음', status: 'saved', note: '문서 제목에서 자동 계산되는 읽기 전용 블록' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '목차 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { toc: blockWithoutView(tocConfig) },
  storage: [StoredToc],
  menuItems: [{ id: 'toc', group: 'layout', label: 'block.toc', icon: '☰', keywords: ['toc', 'contents'], run: (editor) => insertBlock(editor, { type: 'toc' }) }],
};
