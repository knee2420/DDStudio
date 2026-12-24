import { openLocalStore, type LocalStore } from 'local-store/node';
import type { IEnvironmentService } from '../../environment/common/environment';

/** DB를 열고 표를 최신 모양으로 바꾼다. 앱이 켜질 때 가장 먼저 한 번 부른다 */
export const openDatabase = (environment: IEnvironmentService): Promise<LocalStore> => openLocalStore({ dbPath: environment.databasePath, backupDir: environment.backupsPath });
