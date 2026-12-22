import { createExtension, createInlineContentSpec } from '@blocknote/core';
import { Node } from '@tiptap/core';
import { openOnClick } from '../../../common/openOnClick';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';

/** `#글자`와 띄어쓰기를 치면 태그가 된다. 숫자만으로는 되지 않는다 */
const hashtagInput = createExtension({
  key: 'hashtagInput',
  inputRules: [{ find: /(?<=^|\s)#(?=[\p{N}_/-]*\p{L})([\p{L}\p{N}_/-]+)\s$/u, replace: ({ match }) => [{ type: 'hashtag', props: { name: match[1] } }, ' '] }],
});

/** 태그 */
export const hashtagContent = createInlineContentSpec(
  { type: 'hashtag', propSchema: { name: { default: '' } }, content: 'none' } as const,
  {
    render: ({ props }) => {
      const dom = document.createElement('span');
      dom.className = 'dd-hashtag';
      dom.dataset.tag = props.name;
      dom.textContent = `#${props.name}`;
      return { dom };
    },
  },
  [hashtagInput, openOnClick('hashtag', ({ openTag }, { name }) => openTag && (() => openTag(name)))],
);

/** `[tag name="여행/일본"]` */
export const StoredHashtag = Node.create({ name: 'hashtag', ...inlineAtom('hashtag', 'tag', ['name']) });
