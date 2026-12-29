import type { ViewContribution } from '../../../browser/viewContribution';
import { copySyncedBlock, syncedBlockWithView, syncedSourceWithView, wrapSelected } from './SyncedBlockView';

/** 동기화 블록 */
export const syncedBlockView: ViewContribution = {
  name: 'syncedBlock',
  blocks: { syncedSource: syncedSourceWithView, syncedBlock: syncedBlockWithView },
  // 클립보드가 있어야 해서 화면 쪽에 둔다
  menuItems: [
    { id: 'syncedSource', group: 'layout', label: 'block.syncedSource', icon: '⇄', keywords: ['sync', 'synced'], turnInto: (editor) => void wrapSelected(editor), run: (editor) => void wrapSelected(editor) },
    { id: 'copySynced', group: 'action', label: 'action.copySynced', icon: '⇄', keywords: ['sync', '동기화'], onBlock: true, run: copySyncedBlock },
  ],
};
