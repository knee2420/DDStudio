import { mergeAttributes, Node } from '@tiptap/core';
import type { Selection } from '@tiptap/pm/state';
import { atomBlock, containerBlock } from '../../../common/markdown/tiptapNotation';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    syncedBlock: {
      /** 고른 블록을 동기화 블록의 원본으로 감싼다. 이미 원본이거나 id가 문서에 있으면 하지 않는다 */
      wrapInSyncedSource: (id: string) => ReturnType;
    };
  }
}

/** 고른 블록. 문서 바로 아래의 블록 단위다 */
const topBlocks = ({ $from, $to }: Selection) => ({ from: $from.depth > 0 ? $from.before(1) : $from.pos, to: $to.depth > 0 ? $to.after(1) : $to.pos });

/** 고른 블록이 이미 원본이면 그 id */
export function selectedSourceId(selection: Selection): string | null {
  const block = selection.$from.doc.nodeAt(topBlocks(selection).from);
  return block?.type.name === 'syncedSource' ? block.attrs.id : null;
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
      if (used) return false;
      if (!dispatch) return true;
      const { from, to } = topBlocks(tr.selection);
      tr.replaceWith(from, to, state.schema.nodes.syncedSource.create({ id }, tr.doc.slice(from, to).content));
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
