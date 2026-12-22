import type { ViewContribution } from '../../../browser/viewContribution';
import { copySyncedBlock, SyncedBlockWithView } from './SyncedBlockView';

/** 동기화 블록 */
export const syncedBlockView: ViewContribution = {
  name: 'syncedBlock',
  extensions: [SyncedBlockWithView],
  // 클립보드가 있어야 해서 화면 쪽에 둔다
  menuItems: [{ id: 'copySynced', group: 'action', label: 'action.copySynced', icon: '⇄', keywords: ['sync', '동기화'], run: copySyncedBlock }],
};
