import type { ViewContribution } from '../../../browser/viewContribution';
import { copySyncedBlock, syncedBlockWithView, syncedSourceWithView } from './SyncedBlockView';

/** 동기화 블록 */
export const syncedBlockView: ViewContribution = {
  name: 'syncedBlock',
  blocks: { syncedSource: syncedSourceWithView, syncedBlock: syncedBlockWithView },
  // 클립보드가 있어야 해서 화면 쪽에 둔다
  menuItems: [{ id: 'copySynced', group: 'action', label: 'action.copySynced', icon: '⇄', keywords: ['sync', '동기화'], onBlock: true, run: copySyncedBlock }],
};
