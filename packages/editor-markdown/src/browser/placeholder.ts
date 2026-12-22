import { Decoration, Extension, type DecorationRangeProps } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { MessageKey } from '../common/messageKey';
import { servicesOf } from '../common/services';
import { message } from './messages';
import './placeholder.css';

/** 비었을 때 흐리게 보일 글자. 없으면 null */
function placeholderOf(node: ProseMirrorNode, parent: ProseMirrorNode | null, isFirst: boolean): MessageKey | null {
  if (node.type.name === 'heading') return `block.heading${node.attrs.level as 1 | 2 | 3 | 4 | 5 | 6}`;
  return isFirst && parent?.type.name === 'listItem' ? 'placeholder.list' : null;
}

function placeholders({ editor, state, from, to }: DecorationRangeProps): Decoration[] {
  const found: Decoration[] = [];
  state.doc.nodesBetween(from, to, (node, pos, parent, index) => {
    if (!node.isTextblock) return true;
    const key = node.content.size === 0 && placeholderOf(node, parent, index === 0);
    if (key) found.push(Decoration.Node(pos, pos + node.nodeSize, { 'data-placeholder': message(servicesOf(editor), key) }));
    return false;
  });
  return found;
}

/**
 * 빈 블록의 안내 글자. 커서가 없어도 보인다.
 * Tiptap의 Placeholder는 어느 블록 안에 있는지 알려 주지 않아서 목록을 가릴 수 없다.
 */
export const BlockPlaceholder = Extension.create({
  name: 'blockPlaceholder',
  addDecorations: () => ({
    update: 'changedRanges',
    create: ({ state, ...props }) => placeholders({ ...props, state, from: 0, to: state.doc.content.size }),
    createInRange: placeholders,
  }),
});
