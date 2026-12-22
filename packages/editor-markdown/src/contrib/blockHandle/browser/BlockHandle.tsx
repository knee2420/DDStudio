import { Extension, type Editor } from '@tiptap/core';
import { DragHandlePlugin, normalizeNestedOptions, type DragHandleRule } from '@tiptap/extension-drag-handle';
import { NodeRangeSelection } from '@tiptap/extension-node-range';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import { useState } from 'react';
import type { MenuItem } from '../../../common/menuItem';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { BlockMenu } from './BlockMenu';

/** 목록 기호가 차지하는 너비 */
const MARKER = 24;

const ITEMS = ['listItem', 'taskItem'];
const LAYOUT = ['columns', 'column', 'tabs', 'tab'];

/** 잡지 않는 것: 열과 탭의 틀, 목록 항목 안의 문단, 표 안의 내용(표 전체를 잡는다) */
const skipParts: DragHandleRule = {
  id: 'skipParts',
  evaluate: ({ node, parent, $pos, depth }) => {
    const inTable = Array.from({ length: depth }, (_, index) => $pos.node(index).type.name).includes('table');
    return inTable || LAYOUT.includes(node.type.name) || ITEMS.includes(parent?.type.name ?? '') ? 1000 : 0;
  },
};

interface HandleProps {
  editor: Editor;
  pos: number;
  items: MenuItem[];
}

function Handle({ editor, pos, items }: HandleProps) {
  const services = servicesOf(editor);
  const [open, setOpen] = useState(false);
  const toggle = (next: boolean) => {
    setOpen(next);
    // 메뉴가 열려 있는 동안 손잡이를 그 자리에 묶어 둔다
    editor.view.dispatch(editor.state.tr.setMeta('lockDragHandle', next));
  };

  /** 이미 여러 블록을 골랐고 이 블록이 그 안에 있으면 그대로 둔다 */
  const select = () => {
    const { selection, doc, tr } = editor.state;
    const covered = selection instanceof NodeRangeSelection && selection.from <= pos && selection.to > pos;
    if (!covered && doc.nodeAt(pos)) editor.view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)));
  };
  const add = () => {
    const node = editor.state.doc.nodeAt(pos);
    if (!node) return;
    const empty = node.type.name === 'paragraph' && node.content.size === 0;
    const at = empty ? pos : pos + node.nodeSize;
    const item = ITEMS.includes(node.type.name);
    const chain = editor.chain().focus();
    if (!empty) chain.insertContentAt(at, item ? { type: node.type.name, content: [{ type: 'paragraph' }] } : { type: 'paragraph' });
    // 빈 줄에서 /를 치면 뜨는 메뉴를 그대로 연다
    chain.setTextSelection(at + (item ? 2 : 1)).insertContent('/').run();
  };
  return (
    <>
      <button type="button" title={message(services, 'handle.add')} aria-label={message(services, 'handle.add')} onClick={add}>
        +
      </button>
      <button
        type="button"
        title={message(services, 'handle.menu')}
        aria-label={message(services, 'handle.menu')}
        aria-expanded={open}
        onClick={() => {
          select();
          editor.view.focus();
          toggle(!open);
        }}
      >
        ⋮⋮
      </button>
      {open && <BlockMenu editor={editor} items={items} onClose={() => toggle(false)} />}
    </>
  );
}

/** 블록 왼쪽에 뜨는 + 버튼과 ⋮⋮ 손잡이 (Tiptap의 끌기 손잡이). 메뉴 항목은 조립하는 곳에서 받는다 */
export const blockHandle = (items: MenuItem[]) =>
  Extension.create({
    name: 'blockHandle',
    addProseMirrorPlugins() {
      const { editor } = this;
      const element = document.createElement('div');
      element.className = 'dd-block-handle';
      element.style.visibility = 'hidden';
      let pos = -1;
      let handle: ReactRenderer | null = null;

      /** 첫 줄의 왼쪽. 목록이면 기호를 비켜 간다 */
      const firstLine = () => {
        const dom = editor.view.nodeDOM(pos);
        if (!(dom instanceof HTMLElement)) return null;
        const { left, top, height } = dom.getBoundingClientRect();
        const marker = ITEMS.includes(editor.state.doc.nodeAt(pos)!.type.name) ? MARKER : 0;
        const line = Math.min(parseFloat(getComputedStyle(dom).lineHeight) || 26, height);
        return { getBoundingClientRect: () => new DOMRect(left - marker - 4, top, 0, line) };
      };
      return [
        DragHandlePlugin({
          editor,
          element,
          nestedOptions: normalizeNestedOptions({ rules: [skipParts], edgeDetection: 'none' }),
          computePositionConfig: { placement: 'left' },
          getReferencedVirtualElement: firstLine,
          onNodeChange: (change) => {
            pos = change.pos;
            if (pos >= 0) handle?.updateProps({ pos });
          },
        }).plugin,
        new Plugin({
          props: { dragCopies: (event) => event.altKey || event.ctrlKey },
          view: () => {
            handle = new ReactRenderer(Handle, { editor, props: { editor, pos, items } });
            element.append(handle.element);
            return { destroy: () => handle?.destroy() };
          },
        }),
      ];
    },
  });
