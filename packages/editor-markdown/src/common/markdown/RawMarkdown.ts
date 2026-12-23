import { Extension, Mark, Node, type MarkdownToken } from '@tiptap/core';

/**
 * 원문 보존. 편집기가 모르는 표기를 버리거나 바꾸지 않고, 적힌 글자 그대로 보여 주고 그대로 저장한다.
 * HTML, 링크 정의가 여기에 해당한다. 수식은 contrib(math)를 켜지 않았을 때만 여기로 온다.
 */

const text = (token: MarkdownToken) => (token.raw ?? '').replace(/\n+$/, '');
const rawBlock = (token: MarkdownToken) => ({ type: 'rawBlock', content: [{ type: 'text', text: text(token) }] });

/** 줄 전체가 모르는 표기인 블록 */
export const RawBlock = Node.create({
  name: 'rawBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  parseHTML: () => [{ tag: 'pre[data-raw-markdown]', preserveWhitespace: 'full' }],
  renderHTML: () => ['pre', { 'data-raw-markdown': '', class: 'dd-raw-block' }, 0],
  // 수식 블록
  markdownTokenizer: {
    name: 'rawBlock',
    level: 'block',
    start: (src) => src.search(/(?<=\n)\$\$/),
    tokenize: (src) => {
      const match = /^\$\$[\s\S]+?\$\$[ \t]*(?:\n+|$)/.exec(src);
      return match ? { type: 'rawBlock', raw: match[0] } : undefined;
    },
  },
  parseMarkdown: rawBlock,
  renderMarkdown: (node) => node.content?.map((child) => child.text).join('') ?? '',
});

/** 링크 정의 `[이름]: 주소` */
export const LinkDefinition = Extension.create({
  name: 'linkDefinition',
  markdownTokenName: 'def',
  parseMarkdown: rawBlock,
});

/** 문장 안의 모르는 표기 */
export const RawInline = Mark.create({
  name: 'rawInline',
  code: true,
  inclusive: false,
  parseHTML: () => [{ tag: 'span[data-raw-markdown]' }],
  renderHTML: () => ['span', { 'data-raw-markdown': '', class: 'dd-raw-inline' }, 0],
  markdownTokenizer: {
    name: 'rawInline',
    level: 'inline',
    start: (src) => src.search(/\[!\[|\$/),
    tokenize: (src) => {
      const match =
        // 링크가 걸린 이미지 (README의 뱃지)
        /^\[!\[[^\]\n]*\]\([^)\n]*\)\]\([^)\n]*\)/.exec(src) ??
        /^\$(?=\S)(?:\\.|[^\\$\n])*?[^\s\\$]\$(?!\d)/.exec(src);
      return match ? { type: 'rawInline', raw: match[0], text: match[0] } : undefined;
    },
  },
  parseMarkdown: (token, helpers) =>
    helpers.applyMark('rawInline', [{ type: 'text', text: token.raw ?? '' }]),
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});

/** 원본에 있던 역슬래시. `\#글자`가 저장한 뒤에 태그가 되지 않게 기억해 둔다 */
export const Escape = Mark.create({
  name: 'escape',
  inclusive: false,
  parseHTML: () => [{ tag: 'span[data-escape]' }],
  renderHTML: () => ['span', { 'data-escape': '' }, 0],
  markdownTokenName: 'escaped',
  parseMarkdown: (token, helpers) => helpers.applyMark('escape', [{ type: 'text', text: token.text ?? '' }]),
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});
