import type { LocalStore } from 'local-store';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import type { RECORD_TABLES } from './recordTables';

export type AppStore = LocalStore<typeof RECORD_TABLES>;

/** 앱의 DB. 표마다의 저장소는 기능 폴더의 `…Store.ts`가 이것으로 만든다 */
export const IDatabase = createServiceIdentifier<IDatabase>('database');
export type IDatabase = Pick<AppStore, 'conversations' | 'tasks' | 'workspaces' | 'records' | 'pieces'>;
