import { openStore } from './adapter/openStore';
import type { LocalStore, OpenLocalStoreOptions } from './core/contracts';
import type { RecordTables } from './core/schemaTypes';

export * from './index';
export { deleteIndexStore, openIndexStore } from './adapter/indexStore';
export { joinMigrations } from './core/migrations';
export { baseTables } from './core/tables/baseTables';
export { pieceTables } from './core/tables/pieceTables';
export { recordTables } from './core/tables/recordTables';
export { sessionMetaTables } from './core/tables/sessionMetaTables';
/** 앱이 자기 마이그레이션에 쓸 것 */
export { sql } from 'kysely';

/** DB를 열고 밀린 마이그레이션까지 마친 스토어를 돌려준다. 한 프로세스(Electron main)에서만 연다. */
export function openLocalStore<R extends RecordTables>(options: OpenLocalStoreOptions<R>): Promise<LocalStore<R>> {
  return openStore(options);
}
