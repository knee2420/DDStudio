import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { StoredSyncedBlock, StoredSyncedSource, SyncedBlockCommands, syncedBlockConfig, syncedSourceConfig } from './SyncedBlock';

/** 동기화 블록 */
export const syncedBlock: Contribution = {
  name: 'syncedBlock',
  blocks: { syncedSource: blockWithoutView(syncedSourceConfig), syncedBlock: blockWithoutView(syncedBlockConfig) },
  extensions: [tiptapExtension(SyncedBlockCommands)],
  storage: [StoredSyncedSource, StoredSyncedBlock],
  storageRules: {
    read: { syncedSource: ({ attrs, content }, to) => [{ type: 'syncedSource', props: { sourceId: attrs?.id }, children: to.blocks(content) }] },
    write: { syncedSource: ({ props, children }, to) => ({ type: 'syncedSource', attrs: { id: props?.sourceId }, content: to.blocks(children) }) },
  },
};
