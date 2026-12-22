import { mergeAttributes, Node } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import { contentOf } from '../../../common/blocks';
import { selectedBlocks } from '../../../common/blockSelection';
import { deleteBlocks, mapBlock, placeBlock } from '../../../common/editBlocks';
import { atomBlock, containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    syncedBlock: {
      /** 고른 블록을 동기화 블록의 원본으로 감싼다. 이미 원본이거나 id가 문서에 있으면 하지 않는다 */
      wrapInSyncedSource: (id: string) => ReturnType;
    };
  }
}

/** 고른 블록이 원본이거나 원본 안에 있으면 그 id */
export function selectedSourceId(selection: Selection): string | null {
  const block = selectedBlocks(selection)[0];
  if (!block) return null;
  const $from = selection.$from.doc.resolve(block.from);
  const around = Array.from({ length: $from.depth + 1 }, (_, depth) => $from.node(depth));
  return [block.node, ...around].find((node) => node.type.name === 'syncedSource')?.attrs.id ?? null;
}

/** 동기화 블록의 원본. 안의 블록을 다른 문서에서도 보고 고친다. `:::syncedSource {#id}` … `:::` */
export const SyncedSource = Node.create({
  name: 'syncedSource',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ id: { default: null, parseHTML: (element) => element.dataset.syncedSource ?? null, renderHTML: ({ id }) => ({ 'data-synced-source': id }) } }),
  parseHTML: () => [{ tag: 'div[data-synced-source]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ class: 'dd-synced-source' }, HTMLAttributes), 0],
  ...containerBlock('syncedSource', ['id']),
  addCommands: () => ({
    wrapInSyncedSource: (id) => ({ tr, state, dispatch }) => {
      let used = selectedSourceId(tr.selection) !== null;
      tr.doc.descendants((node) => void (used ||= node.type.name === 'syncedSource' && node.attrs.id === id));
      const blocks = selectedBlocks(tr.selection);
      if (used || blocks.length === 0) return false;
      if (!dispatch) return true;
      const source = state.schema.nodes.syncedSource.create({ id }, contentOf(tr.doc, blocks));
      const steps = tr.steps.length;
      const at = placeBlock(tr, blocks[0].from, source, null);
      deleteBlocks(tr, blocks.map((block) => mapBlock(block, tr, steps)));
      tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
      return true;
    },
  }),
});

/** 다른 문서의 원본을 여기서도 보고 고친다. `:::syncedBlock {target="문서" block="id"} :::` */
export const SyncedBlock = Node.create({
  name: 'syncedBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ target: { default: '' }, block: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-synced-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-synced-block': '' }, HTMLAttributes)],
  ...atomBlock('syncedBlock', ['target', 'block']),
});
