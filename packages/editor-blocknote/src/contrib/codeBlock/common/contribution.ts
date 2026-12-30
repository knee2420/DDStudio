import { insertBlock } from '../../../common/blockActions';
import type { Contribution } from '../../../common/DocumentEditor';
import { codeColors, createCodeBlock, StoredCodeBlock } from './CodeBlock';

/** 코드 블록 */
export const codeBlock: Contribution = {
  name: 'codeBlock',
  syntax: [
    {
      name: 'codeBlock', title: '코드 블록', kind: 'block', block: { type: 'code', title: '코드', role: 'code' },
      summary: '코드와 언어를 저장합니다. 서식·정렬·색깔 버튼은 뜨지 않습니다.',
      example: '```ts\nconst a = 1;\n```',
      capabilities: [
        { menu: 'block', label: '언어 고르기', prop: 'language', markdown: '```ts', status: 'saved', note: '코드 블록 위의 목록에서 고른다' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 마커 달기', status: 'saved', note: '코드 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { codeBlock: createCodeBlock() },
  extensions: [codeColors],
  storage: [StoredCodeBlock],
  menuItems: [{ id: 'codeBlock', group: 'text', label: 'block.codeBlock', icon: '</>', keywords: ['code'], turnInto: 'codeBlock', isInSlashMenu: true, run: (editor) => insertBlock(editor, { type: 'codeBlock' }) }],
};
