import { createExtension } from '@blocknote/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { BLOCK_NAME } from '../../../common/markdown/markdown';
import type { EditorServices } from '../../../common/services';

/** 글자로 적힌 표기 하나와 그 자리 */
export interface Notation {
  kind: 'math' | 'mathBlock' | 'comment' | 'blockId' | 'diagram';
  from: number;
  to: number;
  /** 그릴 내용 */
  source: string;
}

/** 글자로 적힌 표기들을 찾는다 */
export function findNotations(doc: Node): Notation[] {
  const found: Notation[] = [];
  doc.descendants((node, at) => {
    if (node.isText) {
      const text = node.text!;
      if (!node.marks.some(({ type }) => type.name === 'rawInline')) return;
      const math = /^\$([^$]+)\$$/.exec(text);
      if (math) found.push({ kind: 'math', from: at, to: at + text.length, source: math[1] });
      if (text.startsWith('%%')) found.push({ kind: 'comment', from: at, to: at + text.length, source: text });
      return;
    }
    if (!node.isTextblock) return;
    const text = node.textContent;
    if (node.type.name === 'rawBlock') {
      const math = /^\$\$([\s\S]+?)\$\$\s*$/.exec(text);
      if (math) found.push({ kind: 'mathBlock', from: at, to: at + node.nodeSize, source: math[1].trim() });
      if (text.startsWith('%%')) found.push({ kind: 'comment', from: at, to: at + node.nodeSize, source: text });
    } else if (node.type.name === 'codeBlock') {
      if (node.attrs.language === 'mermaid' && text.trim()) found.push({ kind: 'diagram', from: at, to: at + node.nodeSize, source: text });
    } else {
      const id = BLOCK_NAME.exec(text);
      if (id) found.push({ kind: 'blockId', from: at + 1 + node.content.size - id[0].length, to: at + 1 + node.content.size, source: id[1] });
    }
  });
  return found;
}

const key = new PluginKey<DecorationSet>('notation');

/** 표기를 그린 모양으로 보여 준다. 커서가 닿으면 원문을 보여 줘서 고칠 수 있게 한다. 문서는 바꾸지 않는다 */
export const notationDecorations = createExtension(({ editor }) => ({
  key: 'notation',
  prosemirrorPlugins: [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: (_config, state) => decorate(state, (editor as DocumentEditor).services),
        apply: (tr, before, _old, state) => (tr.docChanged || tr.selectionSet ? decorate(state, (editor as DocumentEditor).services) : before),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
}));

function decorate({ doc, selection }: EditorState, services: EditorServices): DecorationSet {
  const decorations = findNotations(doc).flatMap(({ kind, from, to, source }): Decoration[] => {
    const isTouched = selection.from <= to && selection.to >= from;
    const isBlock = kind === 'mathBlock' || kind === 'diagram' || (kind === 'comment' && doc.nodeAt(from)?.isBlock);
    const mark = (className: string) => (isBlock ? Decoration.node(from, to, { class: className }) : Decoration.inline(from, to, { class: className }));
    if (kind === 'comment' || kind === 'blockId') return [mark(kind === 'comment' ? 'dd-comment' : 'dd-block-id')];
    const render = kind === 'diagram' ? services.renderDiagram : services.renderMath;
    if (!render) return [];
    const widget = Decoration.widget(
      isBlock ? to - 1 : to,
      () => {
        const element = document.createElement(isBlock ? 'div' : 'span');
        element.className = `dd-rendered dd-rendered-${kind}`;
        element.contentEditable = 'false';
        void Promise.resolve(render(source, element, isBlock === true)).catch((error: unknown) => {
          element.dataset.failed = '';
          element.textContent = error instanceof Error ? error.message.split('\n')[0] : String(error);
        });
        return element;
      },
      { key: `${kind}:${source}`, side: 1, ignoreSelection: true },
    );
    // 다이어그램은 코드와 그림을 함께 보여 준다
    return [widget, ...(isTouched || kind === 'diagram' ? [] : [mark('dd-notation-source')])];
  });
  return DecorationSet.create(doc, decorations);
}
