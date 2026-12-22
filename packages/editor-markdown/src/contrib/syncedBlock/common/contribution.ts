import type { Contribution } from '../../../common/contribution';
import { SyncedSource, SyncedBlock } from './SyncedBlock';

/** 동기화 블록 */
export const syncedBlock: Contribution = {
  name: 'syncedBlock',
  extensions: [SyncedSource, SyncedBlock],
};
