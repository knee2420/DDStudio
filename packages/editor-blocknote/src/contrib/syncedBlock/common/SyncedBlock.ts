import type { BlockConfig } from '@blocknote/core';
import { Extension, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import { childBlocks, contentOf, selectedBlocks } from '../../../common/blocks';
import { atomBlock, containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    syncedBlock: {
      /** 고른 블록을 동기화 블록의 원본으로 감싼다. 이미 원본이거나 id가 문서에 있으면 하지 않는다 */
      wrapInSyncedSource: (id: string) => ReturnType;
      /** 원본의 틀을 벗긴다. 안의 블록은 그대로 남는다 */
      unwrapSyncedSource: (id: string) => ReturnType;
    };
  }
}

/** 동기화 블록의 원본. 안의 블록을 다른 문서에서도 보고 고친다. id는 BlockNote가 블록마다 쓰는 이름이라 sourceId라고 한다 */
export const syncedSourceConfig = {
  type: 'syncedSource',
  propSchema: { sourceId: { default: '' } },
  content: 'none',
  layoutOnly: true,
  children: { allow: 'blocks' },
} as const satisfies BlockConfig;

/** 다른 문서의 원본을 여기서도 보고 고친다 */
export const syncedBlockConfig = { type: 'syncedBlock', propSchema: { target: { default: '' }, block: { default: '' } }, content: 'none' } as const satisfies BlockConfig;

/** 고른 블록이 원본이거나 원본 안에 있으면 그 id */
export function selectedSourceId(selection: Selection): string | null {
  const block = selectedBlocks(selection)[0];
  if (!block) return null;
  const $from = selection.$from.doc.resolve(block.from);
  const around = Array.from({ length: $from.depth + 1 }, (_, depth) => $from.node(depth));
  return [block.node, ...around].find((node) => node.type.name === 'syncedSource')?.attrs.sourceId ?? null;
}

export const SyncedBlockCommands = Extension.create({
  name: 'syncedBlockCommands',
  addCommands: () => ({
    wrapInSyncedSource: (id) => ({ tr, state, dispatch }) => {
      let used = selectedSourceId(tr.selection) !== null;
      tr.doc.descendants((node) => void (used ||= node.type.name === 'syncedSource' && node.attrs.sourceId === id));
      const blocks = selectedBlocks(tr.selection);
      // 단계가 다른 블록은 한 상자에 담을 수 없다
      const together = blocks.every((block, index) => index === 0 || block.from === blocks[index - 1].to);
      if (used || blocks.length === 0 || !together) return false;
      if (!dispatch) return true;
      tr.replaceWith(blocks[0].from, blocks.at(-1)!.to, state.schema.nodes.syncedSource.create({ sourceId: id }, contentOf(blocks)));
      tr.setSelection(Selection.near(tr.doc.resolve(blocks[0].from + 1)));
      return true;
    },
    unwrapSyncedSource: (id) => ({ tr, dispatch }) => {
      let found: { node: ProseMirrorNode; pos: number } | null = null;
      tr.doc.descendants((node, pos) => void (node.type.name === 'syncedSource' && node.attrs.sourceId === id && (found ??= { node, pos })));
      if (!found) return false;
      if (!dispatch) return true;
      const { node, pos } = found as { node: ProseMirrorNode; pos: number };
      tr.replaceWith(pos, pos + node.nodeSize, contentOf(childBlocks(node, pos + 1)));
      tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
      return true;
    },
  }),
});

/** `:::syncedSource {#id}` … `:::` */
export const StoredSyncedSource = Node.create({ name: 'syncedSource', ...containerBlock('syncedSource', ['id']) });
/** `:::syncedBlock {target="문서" block="id"} :::` */
export const StoredSyncedBlock = Node.create({ name: 'syncedBlock', ...atomBlock('syncedBlock', ['target', 'block']) });
