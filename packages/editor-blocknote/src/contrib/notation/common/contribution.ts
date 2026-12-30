import type { Contribution } from '../../../common/DocumentEditor';
import { BLOCK_NAME } from '../../../common/markdown/markdown';
import { notationDecorations } from './Notation';

/** 글자로 적힌 표기(수식, 다이어그램, 주석, 블록의 이름)를 보여 주는 법 */
export const notation: Contribution = {
  name: 'notation',
  syntax: [
    { name: 'inlineMath', title: '문장 안 수식', kind: 'text', example: '식은 $E = mc^2$ 이다', inline: { tokens: ['rawInline'], pattern: /^\$/, shows: 'raw' } },
    { name: 'comment', title: '숨은 주석', kind: 'text', example: '본문 %%주석%% 이어지는 글', inline: { tokens: ['rawInline'], pattern: /^%%/, shows: 'raw' } },
    { name: 'blockId', title: '블록 이름', kind: 'text', example: '가리킬 문단 ^intro', inline: { tokens: ['text'], pattern: BLOCK_NAME, shows: 'raw' } },
    { name: 'mermaid', title: '다이어그램', kind: 'text', example: '```mermaid\ngraph TD\n  A --> B\n```' },
  ],
  extensions: [notationDecorations()],
};
