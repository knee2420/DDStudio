import type { EditorEvents } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import type { DocumentEditor } from '../../common/DocumentEditor';
import { hasBlock, insertBlockNodes, nodesOf, takeBlocks, type DropPlace } from '../../common/moveBlocks';

/** 되돌리거나 다시 한 것인지. 함께 고치는 문서는 yjs가 한다 */
const isUndoOrRedo = (transaction: Transaction): boolean => transaction.getMeta('history$') !== undefined || transaction.getMeta('y-sync$')?.isUndoRedoOperation === true;

/** 뺀 블록을 되돌려 놓을 자리 */
function homeOf(editor: DocumentEditor, ids: readonly string[]): DropPlace | null {
  const before = editor.getPrevBlock(ids[0]!);
  if (before) return { blockId: before.id, side: 'after' };
  const after = editor.getNextBlock(ids.at(-1)!);
  if (after) return { blockId: after.id, side: 'before' };
  const parent = editor.getParentBlock(ids[0]!);
  return parent ? { blockId: parent.id, side: 'first' } : null;
}

/**
 * 다른 문서로 옮긴다. 되돌리기는 문서마다 따로라서, 한쪽에서만 되돌리면 블록이 둘 다에서 사라지거나 둘 다에 남는다.
 * 그래서 한쪽에서 되돌리거나 다시 하면 다른 쪽도 맞춘다. put은 놓은 블록들의 id다
 */
export function takeLinked(source: DocumentEditor, ids: readonly string[], target: DocumentEditor, put: readonly string[]): void {
  const nodes = nodesOf(source, ids);
  const home = homeOf(source, ids);
  takeBlocks(source, ids);
  const taken = source.state.doc;

  let isBusy = false;
  const inTarget = () => put.some((id) => hasBlock(target, id));
  const inSource = () => ids.some((id) => hasBlock(source, id));
  const restore = () => {
    if (source.state.doc.eq(taken)) source.undo();
    if (inSource()) return;
    const last = source.document.at(-1)!.id;
    if (!home || !hasBlock(source, home.blockId) || !insertBlockNodes(source, home, nodes)) insertBlockNodes(source, { blockId: last, side: 'after' }, nodes);
  };
  const follow = (change: () => void) => ({ transaction }: EditorEvents['update']) => {
    if (isBusy || !isUndoOrRedo(transaction)) return;
    isBusy = true;
    // 지금의 변경이 끝난 뒤에 한다
    queueMicrotask(() => {
      try {
        change();
      } finally {
        isBusy = false;
      }
    });
  };
  const onTarget = follow(() => {
    if (source._tiptapEditor.isDestroyed) {
      // 원래 문서를 닫았으면 돌려놓을 곳이 없다. 사라지지 않게 여기에 둔다
      if (!inTarget()) target.redo();
    } else if (!inTarget() && !inSource()) restore();
    else if (inTarget() && inSource()) takeBlocks(source, ids);
  });
  const onSource = follow(() => {
    if (target._tiptapEditor.isDestroyed) return;
    if (inSource() && inTarget()) takeBlocks(target, put);
    else if (!inSource() && !inTarget()) target.undo();
  });
  target._tiptapEditor.on('update', onTarget);
  source._tiptapEditor.on('update', onSource);
}
