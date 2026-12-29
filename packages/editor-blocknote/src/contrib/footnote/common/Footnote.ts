import { createInlineContentSpec, type BlockConfig } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { bodyKeyboard } from '../../../common/blockSpec';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnote: {
      /** 커서 자리에 번호를 넣고, 문서 끝에 내용을 만든 뒤 그리로 간다 */
      addFootnote: () => ReturnType;
    };
  }
}

/** 각주 내용 */
export const footnoteConfig = { type: 'footnote', propSchema: { label: { default: '1' } }, content: 'inline' } as const satisfies BlockConfig;
export const footnoteRules = { meta: { defining: true, isolating: true }, experimental_keyboard: bodyKeyboard };

/** 본문의 각주 번호 */
export const footnoteReference = createInlineContentSpec(
  { type: 'footnoteReference', propSchema: { label: { default: '1' } }, content: 'none' } as const,
  {
    render: ({ props }) => {
      const dom = document.createElement('sup');
      dom.className = 'dd-footnote-reference';
      dom.dataset.footnote = props.label;
      dom.textContent = props.label;
      return { dom };
    },
  },
);

export const FootnoteCommands = Extension.create({
  name: 'footnoteCommands',
  addCommands: () => ({
    addFootnote: () => ({ tr, state, dispatch }) => {
      if (!tr.selection.$from.parent.inlineContent || tr.selection.$from.parent.type.spec.code) return false;
      if (!dispatch) return true;
      const { blockContainer, footnote, footnoteReference } = state.schema.nodes;
      const label = nextLabel(tr.doc);
      tr.replaceSelectionWith(footnoteReference.create({ label }), false);
      const at = tr.doc.content.size - 1;
      tr.insert(at, blockContainer.create(null, footnote.create({ label })));
      tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView();
      return true;
    },
  }),
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClickOn: (view, _pos, node, _nodePos, _event, direct) => {
            if (!direct || node.type.name !== 'footnoteReference') return false;
            const target = findFootnotePos(view.state.doc, String(node.attrs.label ?? ''));
            if (target === null) return false;
            if (view.editable) {
              view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(target))).scrollIntoView());
              view.focus();
            }
            if (typeof Element !== 'undefined') {
              const dom = view.domAtPos(target).node;
              (dom instanceof Element ? dom : dom.parentElement)?.closest('.dd-footnote')?.scrollIntoView({ block: 'nearest' });
            }
            return true;
          },
        },
      }),
    ];
  },
});

function findFootnotePos(doc: ProseMirrorNode, label: string): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found === null && node.type.name === 'footnote' && String(node.attrs.label ?? '') === label) found = pos + 1;
  });
  return found;
}

/** 비어 있는 가장 작은 번호 */
function nextLabel(doc: ProseMirrorNode): string {
  const used = new Set<string>();
  doc.descendants((node) => void (node.type.name.startsWith('footnote') && used.add(node.attrs.label)));
  let label = 1;
  while (used.has(String(label))) label += 1;
  return String(label);
}

/** 번호의 저장 표기 `[^1]` */
export const StoredFootnoteReference = Node.create({
  name: 'footnoteReference',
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

/** 내용의 저장 표기 `[^1]: 내용` */
export const StoredFootnote = Node.create({
  name: 'footnote',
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
  parseMarkdown: (token, helpers) => ({ type: 'footnote', attrs: { label: token.label }, content: helpers.parseChildren(token.tokens ?? []) }),
  renderMarkdown: (node, helpers) => `[^${node.attrs?.label}]: ${helpers.renderChildren(node.content ?? [], '\n\n').replace(/\n(?=[^\n])/g, '\n    ')}`,
});
