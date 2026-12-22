import { Extension } from '@tiptap/core';
import { isList, isListItem } from './blocks';
import { unwrapItem } from './editBlocks';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockDelete: {
      /** 글 끝에 있는 커서 뒤로 다음 블록의 글을 이어 붙인다. 이미지나 구분선이면 지우고, 코드는 그대로 둔다 */
      joinNextBlock: () => ReturnType;
    };
  }
}

/** 글 끝에서 Delete */
export const BlockDelete = Extension.create({
  name: 'blockDelete',
  // 목록과 엔진의 기본 Delete보다 먼저 본다
  priority: 200,
  addCommands: () => ({
    joinNextBlock:
      () =>
      ({ tr, dispatch, commands }) => {
        const { $from, empty } = tr.selection;
        if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.parentOffset < $from.parent.content.size) return false;
        let { depth } = $from;
        while (depth > 0 && $from.indexAfter(depth - 1) === $from.node(depth - 1).childCount) {
          // 표의 칸처럼 닫힌 곳의 밖은 건드리지 않는다
          if (depth === 1 || $from.node(depth - 1).type.spec.isolating) return false;
          depth -= 1;
        }
        const at = $from.after(depth);
        const next = tr.doc.nodeAt(at)!;
        if (next.type.spec.code) return true;
        if (next.isAtom || (next.childCount === 1 && next.firstChild!.type.name === 'image')) {
          if (dispatch) tr.delete(at, at + next.nodeSize);
          return true;
        }
        if (!next.isTextblock && !isList(next) && !isListItem(next)) return false;
        // 하위가 있는 첫 항목은 먼저 풀어야 하위가 한 단계 밖으로 나온다
        if (isList(next) && next.firstChild!.childCount > 1) {
          if (dispatch) {
            unwrapItem(tr, at + 1);
            tr.delete($from.pos, at + 1);
          }
          return true;
        }
        return commands.joinTextblockForward();
      },
  }),
  addKeyboardShortcuts() {
    return { Delete: () => this.editor.commands.joinNextBlock() };
  },
});
