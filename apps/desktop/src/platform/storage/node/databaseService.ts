import { openLocalStore } from 'local-store/node';
import type { IEnvironmentService } from '../../environment/common/environment';
import { RECORD_TABLES } from '../common/recordTables';
import type { AppStore } from '../common/storage';
import { MIGRATIONS } from './migrations';

/** DB를 열고 표를 최신 모양으로 바꾼다. 앱이 켜질 때 가장 먼저 한 번 부른다 */
export const openDatabase = ({ databasePath, backupsPath }: Pick<IEnvironmentService, 'databasePath' | 'backupsPath'>): Promise<AppStore> =>
  openLocalStore({ dbPath: databasePath, backupDir: backupsPath, records: RECORD_TABLES, migrations: MIGRATIONS });
