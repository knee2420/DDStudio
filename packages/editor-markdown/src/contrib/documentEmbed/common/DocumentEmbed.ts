import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { parseTypedLink } from '../../../common/documentLink';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 다른 문서나 그 안의 한 부분을 읽기 전용으로 보여 준다. `:::documentEmbed {target="문서" heading="제목"} :::` */
export const DocumentEmbed = Node.create({
  name: 'documentEmbed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ target: { default: '' }, heading: { default: null } }),
  parseHTML: () => [{ tag: 'div[data-document-embed]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-document-embed': '' }, HTMLAttributes)],
  addInputRules() {
    // 빈 줄에서 `![[문서]]`를 끝까지 치면 넣는다
    return [
      new InputRule({
        find: /^!\[\[([^[\]\n]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const { target, heading } = parseTypedLink(match[1]);
          state.tr.replaceRangeWith(range.from, range.to, this.type.create({ target, heading }));
        },
      }),
    ];
  },
  ...atomBlock('documentEmbed', ['target', 'heading']),
});
