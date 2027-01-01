import { Extension, type Editor } from '@tiptap/core';
import { DragHandlePlugin, normalizeNestedOptions, type DragHandleRule } from '@tiptap/extension-drag-handle';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { ReactRenderer } from '@tiptap/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useState } from 'react';
import { isBlock, isListItem } from '../../../common/blocks';
import { BlockSelection } from '../../../common/blockSelection';
import type { MenuItem } from '../../../common/menuItem';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { BlockMenu } from './BlockMenu';
import './blockHandle.css';

/** 목록 기호가 차지하는 너비 */
const MARKER = 24;

/** 블록만 잡는다 */
const onlyBlocks: DragHandleRule = {
  id: 'onlyBlocks',
  evaluate: ({ node, $pos, depth }) => (isBlock($pos, depth, node) ? 0 : 1000),
};

/** 이 블록이 이미 골라 둔 여러 블록 안에 있으면 그 선택 */
const selectionAround = ({ state: { selection } }: Editor, pos: number) =>
  selection instanceof BlockSelection && selection.from <= pos && selection.to > pos ? selection : null;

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
    const { doc, tr } = editor.state;
    if (!selectionAround(editor, pos) && doc.nodeAt(pos)) editor.view.dispatch(tr.setSelection(BlockSelection.create(doc, pos, pos + 1)));
  };
  const add = () => {
    const node = editor.state.doc.nodeAt(pos);
    if (!node) return;
    const text = isListItem(node) ? node.firstChild! : node;
    const empty = text.isTextblock && !text.type.spec.code && text.content.size === 0;
    const inside = pos + (isListItem(node) ? 2 : 1);
    const chain = editor.chain().focus();
    // 빈 블록이면 그 자리에서, 아니면 아래에 새 블록을 만들어 / 메뉴를 연다
    (empty ? chain.setTextSelection(inside) : chain.insertBlockBelow(inside)).insertContent('/').run();
  };
  return (
    <>
      <Pressable title={message(services, 'handle.add')} aria-label={message(services, 'handle.add')} onClick={add}>
        +
      </Pressable>
      <Pressable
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
      </Pressable>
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
      element.className = 'dd-controls dd-block-handle';
      element.style.visibility = 'hidden';
      let pos = -1;
      let handle: ReactRenderer | null = null;
      let dragged: BlockSelection | null = null;

      /** 첫 줄의 왼쪽. 목록이면 기호를 비켜 간다 */
      const firstLine = () => {
        const dom = editor.view.nodeDOM(pos);
        if (!(dom instanceof HTMLElement)) return null;
        const { left, top, height } = dom.getBoundingClientRect();
        const marker = isListItem(editor.state.doc.nodeAt(pos)!) ? MARKER : 0;
        const line = Math.min(parseFloat(getComputedStyle(dom).lineHeight) || 26, height);
        return { getBoundingClientRect: () => new DOMRect(left - marker - 4, top, 0, line) };
      };

      /** Tiptap의 손잡이는 잡은 블록 하나만 끈다. 여러 블록을 골라 두었으면 모두 끌게 바꾼다 */
      const dragSelected = (event: DragEvent) => {
        if (!dragged || dragged.blocks.length < 2) return;
        const { view } = editor;
        const { doc, tr } = view.state;
        const { $from, $to, from, to } = dragged;
        // 같은 목록의 항목들은 항목째 끌어야 목록 사이에 놓인다
        const slice = $from.parent === $to.parent ? doc.slice(from, to) : dragged.content();
        view.dispatch(tr.setSelection(dragged));
        view.dragging = { slice, move: true, node: dragged } as unknown as typeof view.dragging;
        showDragged(view, dragged, event);
      };
      /** 놓은 뒤에도 옮긴 블록들이 골라진 채로 둔다 */
      const selectDropped = () => {
        const { doc, selection, tr } = editor.state;
        if (dragged && dragged.blocks.length > 1 && !(selection instanceof BlockSelection)) {
          editor.view.dispatch(tr.setSelection(BlockSelection.create(doc, selection.from, selection.to)));
        }
        dragged = null;
      };
      return [
        DragHandlePlugin({
          editor,
          element,
          nestedOptions: normalizeNestedOptions({ rules: [onlyBlocks], edgeDetection: 'none' }),
          computePositionConfig: { placement: 'left' },
          getReferencedVirtualElement: firstLine,
          onElementDragStart: () => (dragged = selectionAround(editor, pos)),
          onElementDragEnd: selectDropped,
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
            // 손잡이 플러그인이 먼저 등록한 것 다음에 불린다
            element.addEventListener('dragstart', dragSelected);
            return {
              destroy: () => {
                element.removeEventListener('dragstart', dragSelected);
                handle?.destroy();
              },
            };
          },
        }),
      ];
    },
  });

/** 끄는 동안 마우스 옆에 보일 모습 */
function showDragged(view: EditorView, { blocks }: BlockSelection, event: DragEvent): void {
  const image = view.dom.cloneNode() as HTMLElement;
  image.append(...blocks.flatMap(({ from }) => view.nodeDOM(from)?.cloneNode(true) ?? []));
  Object.assign(image.style, { position: 'absolute', top: '-10000px' });
  view.dom.parentElement!.append(image);
  event.dataTransfer?.setDragImage(image, 0, 0);
  setTimeout(() => image.remove());
}
