import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { insertMath, mathConfig, mathInput, mathRules, readMath, writeMath } from './Math';

/** 수식 블록. 문장 안의 `$…$`는 notation이 그린다 */
export const math: Contribution = {
  name: 'math',
  syntax: [
    {
      name: 'mathBlock',
      title: '수식 블록',
      kind: 'block',
      block: { title: '수식', role: 'code' },
      summary: 'LaTeX 수식을 블록으로 표시합니다. 클릭 시 원문 팝업에서 직접 편집합니다.',
      example: '$$\nE = mc^2\n$$',
      alternates: ['$$E = mc^2$$'],
      inline: { shows: 'inside' },
      capabilities: [
        { menu: 'selection', label: '수식 원문 팝업', markdown: '$$ ... $$', status: 'saved', note: '일반 서식 툴바 대신 블록 클릭 시 뜨는 수식 입력창으로 편집·저장' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '수식 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { mathBlock: blockWithoutView(mathConfig, mathRules) },
  extensions: [mathInput],
  storageRules: { read: { rawBlock: readMath }, write: { mathBlock: writeMath } },
  menuItems: [{ id: 'math', group: 'text', label: 'block.math', icon: '∑', keywords: ['math', 'equation', 'latex', '공식'], turnInto: 'mathBlock', run: insertMath }],
};
