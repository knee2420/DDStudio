import { createExtension, createInlineContentSpec } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import { openOnClick } from '../../../common/openOnClick';
import { inlineAtom } from '../../../common/markdown/tiptapNotation';

/** `#글자`와 띄어쓰기를 치면 태그가 된다. 숫자만으로는 되지 않는다 */
const hashtagInput = createExtension({
  key: 'hashtagInput',
  inputRules: [{ find: /(?<=^|\s)#(?=[\p{N}_/-]*\p{L})([\p{L}\p{N}_/-]+)\s$/u, replace: ({ match }) => [{ type: 'hashtag', props: { name: match[1] } }, ' '] }],
});

/** 태그 */
export const hashtagContent = createInlineContentSpec(
  { type: 'hashtag', propSchema: { name: { default: '' }, short: { default: false } }, content: 'none' } as const,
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

const stored = inlineAtom('hashtag', 'tag', ['name']);
/** `[tag name="여행/일본"]`. 파일에 `#여행/일본`으로 적혀 있던 것은 그 모양 그대로 */
export const StoredHashtag = Node.create({
  name: 'hashtag',
  ...stored,
  renderMarkdown: (node) => (node.attrs?.short ? `#${node.attrs.name}` : stored.renderMarkdown(node)),
});

/** 글로 적은 태그. 숫자만으로는 되지 않는다 */
export const TYPED_TAG = String.raw`#(?=[\p{N}_/-]*\p{L})(?<tag>[\p{L}\p{N}_/-]+)`;
const typedTag = new RegExp(`^${TYPED_TAG}`, 'u');

/** 다른 편집기가 적은 `#태그`. 앞이 빈칸이나 줄의 처음일 때만이다 */
export const TypedHashtag = Extension.create({
  name: 'typedHashtag',
  markdownTokenizer: {
    name: 'typedHashtag',
    level: 'inline',
    start: (src) => src.search(/(?<=^|\s)#(?=[\p{N}_/-]*\p{L})/u),
    tokenize: (src, tokens) => {
      const before = tokens.at(-1)?.raw;
      const match = before === undefined || /\s$/.test(before) ? typedTag.exec(src) : null;
      return match ? { type: 'typedHashtag', raw: match[0], attributes: { name: match[1], short: true } } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'hashtag', attrs: token.attributes }),
});
