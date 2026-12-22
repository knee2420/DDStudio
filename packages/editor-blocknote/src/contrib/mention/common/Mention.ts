import { createInlineContentSpec } from '@blocknote/core';
import { Mention as TiptapMention } from '@tiptap/extension-mention';
import { requireAttribute } from '../../../common/markdown/tiptapNotation';

/** 사람이나 에이전트를 가리킨다 */
export const mentionContent = createInlineContentSpec(
  { type: 'mention', propSchema: { id: { default: '' }, label: { default: '' } }, content: 'none' } as const,
  {
    render: ({ props }) => {
      const dom = document.createElement('span');
      dom.className = 'dd-mention';
      dom.dataset.id = props.id;
      dom.textContent = `@${props.label || props.id}`;
      return { dom };
    },
  },
);

/** `[@ id="…" label="이름"]` (Tiptap의 멘션) */
export const StoredMention = TiptapMention.extend({ markdownTokenizer: requireAttribute(TiptapMention.config.markdownTokenizer!, ['id']) });
