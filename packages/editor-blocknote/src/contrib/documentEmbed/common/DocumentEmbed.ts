import { createExtension, type BlockConfig } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import { parseTypedLink, readTypedLink, writeTypedLink } from '../../../common/documentLink';
import { atomBlock } from '../../../common/markdown/tiptapNotation';

/** 다른 문서나 그 안의 한 부분, 파일을 보여 준다. label은 그림의 크기, short는 파일에 `![[ ]]`로 적혀 있던 것이다 */
export const documentEmbedConfig = { type: 'documentEmbed', propSchema: { target: { default: '' }, heading: { default: '' }, label: { default: '' }, short: { default: false } }, content: 'none' } as const satisfies BlockConfig;

/** 빈 줄에서 `![[문서]]`를 끝까지 치면 넣는다 */
export const documentEmbedInput = createExtension({
  key: 'documentEmbedInput',
  inputRules: [
    {
      find: /^!\[\[([^[\]\n]+)\]\]$/,
      replace: ({ match }) => {
        const { target, heading, label } = parseTypedLink(match[1]);
        return { type: 'documentEmbed', props: { target, heading: heading ?? '', label: label ?? '' } };
      },
    },
  ],
});

const stored = atomBlock('documentEmbed', ['target', 'heading', 'label']);
/** `:::documentEmbed {target="문서" heading="제목"} :::`. 파일에 `![[ ]]`로 적혀 있던 것은 그 모양 그대로 */
export const StoredDocumentEmbed = Node.create({
  name: 'documentEmbed',
  ...stored,
  renderMarkdown: (node) => {
    const { short, target = '', heading, label } = node.attrs ?? {};
    const typed = short ? writeTypedLink({ target, heading, label }) : null;
    return typed ? `!${typed}` : stored.renderMarkdown(node);
  },
});

/** 다른 편집기가 한 줄에 따로 적은 `![[문서]]`. 글 사이에 낀 것은 문서 링크가 읽는다 */
export const TypedDocumentEmbed = Extension.create({
  name: 'typedDocumentEmbed',
  markdownTokenizer: {
    name: 'typedDocumentEmbed',
    level: 'block',
    // 문단을 끊지 않는다. 앞뒤가 빈 줄일 때만 블록이다
    start: () => -1,
    tokenize: (src) => {
      const match = /^!\[\[([^[\]\n]+)\]\][ \t]*(?:\n[ \t]*(?:\n+|$)|$)/.exec(src);
      const link = match && readTypedLink(match[1]);
      return link ? { type: 'typedDocumentEmbed', raw: match[0], attributes: { ...link, short: true } } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'documentEmbed', attrs: token.attributes }),
});
