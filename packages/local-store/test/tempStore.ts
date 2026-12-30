import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { MIGRATIONS, RECORDS } from '../dev/schema';
import { openStore } from '../src/adapter/openStore';
import type { LocalStore, StoreMigrations } from '../src/node';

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
    async open(dir: string, migrations: StoreMigrations = MIGRATIONS, now?: () => number): Promise<LocalStore<typeof RECORDS>> {
      const store = await openStore({ dbPath: join(dir, 'store.db'), backupDir: join(dir, 'backups'), migrations, records: RECORDS }, now);
      opened.push(store);
      return store;
    },
  };
}
