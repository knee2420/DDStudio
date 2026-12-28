import { openStoreWithMigrations } from './adapter/openStore';
import type { LocalStore, OpenLocalStoreOptions } from './core/contracts';
import { MIGRATIONS } from './core/migrations';

export * from './index';
export { deleteIndexStore, openIndexStore } from './adapter/indexStore';

/** DB를 열고 밀린 마이그레이션까지 마친 스토어를 돌려준다. 한 프로세스(Electron main)에서만 연다. */
export function openLocalStore(options: OpenLocalStoreOptions): Promise<LocalStore> {
  return openStoreWithMigrations(options, MIGRATIONS);
}
