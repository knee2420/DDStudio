import { Extension, Mark, Node, type MarkdownToken } from '@tiptap/core';

/**
 * 원문 보존. 편집기가 모르는 표기를 버리거나 바꾸지 않고, 적힌 글자 그대로 보여 주고 그대로 저장한다.
 * HTML, 수식, 주석, 링크 정의가 여기에 해당한다. 화면에 보일 블록과 서식은 rawBlocks.ts에 있다.
 */

const text = (token: MarkdownToken) => (token.raw ?? '').replace(/\n+$/, '');
const rawBlock = (token: MarkdownToken) => ({ type: 'rawBlock', content: [{ type: 'text', text: text(token) }] });

/** 줄 전체가 모르는 표기인 블록 */
export const RawBlock = Node.create({
  name: 'rawBlock',
  code: true,
  // 수식 블록과 주석 블록
  markdownTokenizer: {
    name: 'rawBlock',
    level: 'block',
    start: (src) => src.search(/(?<=\n)(?:\$\$|%%)/),
    tokenize: (src) => {
      const match = /^(\$\$|%%)[\s\S]+?\1[ \t]*(?:\n+|$)/.exec(src);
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
  markdownTokenizer: {
    name: 'rawInline',
    level: 'inline',
    start: (src) => src.search(/\[!\[|\$|%%/),
    tokenize: (src) => {
      const match =
        // 링크가 걸린 이미지 (README의 뱃지)
        /^\[!\[[^\]\n]*\]\([^)\n]*\)\]\([^)\n]*\)/.exec(src) ??
        /^%%[^\n]+?%%/.exec(src) ??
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
  markdownTokenName: 'escaped',
  parseMarkdown: (token, helpers) => helpers.applyMark('escape', [{ type: 'text', text: token.text ?? '' }]),
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});
