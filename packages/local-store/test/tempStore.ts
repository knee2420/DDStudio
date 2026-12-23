import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { openStoreWithMigrations } from '../src/adapter/openStore';
import { MIGRATIONS } from '../src/core/migrations';
import type { StoreMigrations } from '../src/core/migrations/types';
import type { LocalStore } from '../src/node';

/**
 * 테스트마다 새 폴더에 DB를 열고, 끝나면 닫은 뒤 지운다.
 * Windows는 열린 파일을 지울 수 없으므로 닫기를 빼먹지 않도록 여기서만 연다.
 */
export function useTempStore() {
  const opened: LocalStore[] = [];
  const dirs: string[] = [];

  afterEach(async () => {
    for (const store of opened.splice(0)) await store.close();
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  return {
    async createDir(): Promise<string> {
      const dir = await mkdtemp(join(tmpdir(), 'local-store-test-'));
      dirs.push(dir);
      return dir;
    },
    async open(dir: string, migrations: StoreMigrations = MIGRATIONS, now?: () => number): Promise<LocalStore> {
      const store = await openStoreWithMigrations(
        { dbPath: join(dir, 'store.db'), backupDir: join(dir, 'backups') },
        migrations,
        now,
      );
      opened.push(store);
      return store;
    },
  };
}
