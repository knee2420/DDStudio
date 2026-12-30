import { insertBlock } from '../../../common/blockActions';
import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { CALLOUT_TYPES, calloutConfig, calloutInput, calloutRules, readQuotedCallout, StoredCallout, writeQuotedCallout } from './Callout';

/** 콜아웃 */
export const callout: Contribution = {
  name: 'callout',
  syntax: [
    {
      name: 'callout', title: '콜아웃', kind: 'block', block: { holdsBlocks: true },
      summary: '강조 상자 블록입니다. 종류(type), 제목(title), 안쪽 하위 블록까지 모두 저장됩니다.',
      example: ':::callout {type="tip" title="제목"}\n\n내용\n\n:::',
      attributes: { type: { values: CALLOUT_TYPES }, title: { words: true } },
      alternates: ['> [!tip] 제목\n> 내용'],
      capabilities: [
        { menu: 'selection', label: '블록 전환 · 인라인 서식 5종 · 링크 · 형광펜 · 마커', status: 'saved', note: '콜아웃 안 본문에 그대로 저장' },
        { menu: 'selection', label: '들여쓰기 · 내어쓰기', status: 'saved', note: '콜아웃 내부 하위 블록으로 유지됨' },
        { menu: 'block', label: '전환 · 복제 · 삭제 · 형광펜 · 마커', status: 'saved', note: '종류·제목은 블록 헤더에서 변경·저장' },
      ],
    },
  ],
  blocks: { callout: blockWithoutView(calloutConfig, calloutRules) },
  extensions: [calloutInput],
  storage: [StoredCallout],
  storageRules: {
    read: { callout: ({ attrs, content }, to) => [{ type: 'callout', props: attrs, ...to.body(content) }], blockquote: readQuotedCallout },
    write: { callout: (block, to) => block.props?.short ? writeQuotedCallout(block, to) : ({ type: 'callout', attrs: block.props, content: to.body(block) }) },
  },
  menuItems: [{ id: 'callout', group: 'text', label: 'block.callout', icon: '!', keywords: ['callout', 'note'], turnInto: 'callout', run: (editor) => insertBlock(editor, { type: 'callout' }) }],
};
