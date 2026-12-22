import { createExtension, type BlockConfig } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { parseTypedLink } from '../../../common/documentLink';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 다른 문서나 그 안의 한 부분을 읽기 전용으로 보여 준다 */
export const documentEmbedConfig = { type: 'documentEmbed', propSchema: { target: { default: '' }, heading: { default: '' } }, content: 'none' } as const satisfies BlockConfig;

/** 빈 줄에서 `![[문서]]`를 끝까지 치면 넣는다 */
export const documentEmbedInput = createExtension({
  key: 'documentEmbedInput',
  inputRules: [
    {
      find: /^!\[\[([^[\]\n]+)\]\]$/,
      replace: ({ match }) => {
        const { target, heading } = parseTypedLink(match[1]);
        return { type: 'documentEmbed', props: { target, heading: heading ?? '' } };
      },
    },
  ],
});

/** `:::documentEmbed {target="문서" heading="제목"} :::` */
export const StoredDocumentEmbed = Node.create({ name: 'documentEmbed', ...atomBlock('documentEmbed', ['target', 'heading']) });
