import { Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnote: {
      /** 커서 자리에 번호를 넣고, 문서 끝에 내용을 만든 뒤 그리로 간다 */
      addFootnote: () => ReturnType;
    };
  }
}

/** 본문의 각주 번호 `[^1]` */
export const FootnoteReference = Node.create({
  name: 'footnoteReference',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ label: { default: '1', parseHTML: (element) => element.dataset.footnote } }),
  parseHTML: () => [{ tag: 'sup[data-footnote]' }],
  renderHTML: ({ node }) => ['sup', { 'data-footnote': node.attrs.label, class: 'dd-footnote-reference' }, node.attrs.label],
  renderText: ({ node }) => `[^${node.attrs.label}]`,
  markdownTokenizer: {
    name: 'footnoteReference',
    level: 'inline',
    start: (src) => src.indexOf('[^'),
    tokenize: (src) => {
      const match = /^\[\^([^\]\s]+)\]/.exec(src);
      return match ? { type: 'footnoteReference', raw: match[0], label: match[1] } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'footnoteReference', attrs: { label: token.label } }),
  renderMarkdown: (node) => `[^${node.attrs?.label}]`,
});

/** 각주 내용 `[^1]: 내용` */
export const Footnote = Node.create({
  name: 'footnote',
  group: 'block',
  content: 'block+',
  defining: true,
  isolating: true,
  addAttributes: () => ({
    label: { default: '1', parseHTML: (element) => element.dataset.footnoteText, renderHTML: ({ label }) => ({ 'data-footnote-text': label }) },
  }),
  parseHTML: () => [{ tag: 'div[data-footnote-text]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', { ...HTMLAttributes, class: 'dd-footnote' }, 0],
  markdownTokenizer: {
    name: 'footnote',
    level: 'block',
    start: (src) => src.search(/(?<=\n)\[\^[^\]\s]+\]:/),
    tokenize: (src, _tokens, lexer) => {
      // 이어지는 줄은 네 칸(또는 두 칸) 들여 쓴다
      const match = /^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n+(?: {2,}|\t)[^\n]+)*)(?:\n+|$)/.exec(src);
      if (!match) return undefined;
      return { type: 'footnote', raw: match[0], label: match[1], tokens: lexer.blockTokens(match[2].replace(/^(?: {1,4}|\t)/gm, '')) };
    },
  },
  parseMarkdown: (token, helpers) => {
    const content = helpers.parseChildren(token.tokens ?? []);
    return { type: 'footnote', attrs: { label: token.label }, content: content.length ? content : [{ type: 'paragraph' }] };
  },
  renderMarkdown: (node, helpers) =>
    `[^${node.attrs?.label}]: ${helpers.renderChildren(node.content ?? [], '\n\n').replace(/\n(?=[^\n])/g, '\n    ')}`,
  addCommands: () => ({
    addFootnote: () => ({ tr, state, dispatch }) => {
      if (!dispatch) return true;
      const { footnote, footnoteReference, paragraph } = state.schema.nodes;
      const label = nextLabel(tr.doc);
      tr.replaceSelectionWith(footnoteReference.create({ label }), false);
      // 편집기가 문서 끝에 두는 빈 문단보다 앞에 넣는다
      const last = tr.doc.lastChild!;
      const trailing = tr.doc.childCount > 1 && last.type === paragraph && last.content.size === 0;
      const at = tr.doc.content.size - (trailing ? last.nodeSize : 0);
      tr.insert(at, footnote.create({ label }, paragraph.create()));
      tr.setSelection(TextSelection.create(tr.doc, at + 2));
      return true;
    },
  }),
});

/** 비어 있는 가장 작은 번호 */
function nextLabel(doc: ProseMirrorNode): string {
  const used = new Set<string>();
  doc.descendants((node) => void (node.type.name.startsWith('footnote') && used.add(node.attrs.label)));
  let label = 1;
  while (used.has(String(label))) label += 1;
  return String(label);
}
