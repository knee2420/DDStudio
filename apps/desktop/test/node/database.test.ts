import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { RECORD_TABLES } from '../../src/platform/storage/common/recordTables';
import { openDatabase } from '../../src/platform/storage/node/databaseService';
import released from './fixtures/storeSchema.json';

it('새로 만든 DB가 전에 내보낸 DB와 한 글자도 다르지 않고, 새 표는 그 뒤에만 붙는다. 기록 표의 칸도 맞다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-store-'));
  try {
    const store = await openDatabase({ databasePath: join(dir, 'store.db'), backupsPath: join(dir, 'backups') });
    const { appliedMigrations, rowCounts } = store.diagnostics.overview();
    await store.close();
    expect(appliedMigrations).toEqual(['v001_initial', 'v002_workbench', 'v003_index', 'v004_split_index', 'v005_writing', 'v006_ratings', 'v007_background', 'v008_web_grants', 'v009_session_meta', 'v010_job_outcomes', 'v011_screen_marks', 'v012_staged_images', 'v013_pending_changes']);
    const db = new DatabaseSync(join(dir, 'store.db'), { readOnly: true });
    const made = db.prepare("select type, name, sql from sqlite_master where sql is not null order by rowid").all().map((row) => ({ ...row }));
    const columns = Object.keys(RECORD_TABLES).map((table) => [table, db.prepare(`pragma table_info(${table})`).all().map(({ name }) => name)]);
    db.close();
    expect(made.slice(0, released.length)).toEqual(released);
    expect(made.slice(released.length).filter(({ type }) => type === 'table').map(({ name }) => name)).toEqual(['background_jobs', 'background_results', 'web_grants', 'session_meta', 'job_outcomes', 'screen_marks', 'staged_images', 'pending_changes']);
    expect(columns).toEqual(Object.entries(RECORD_TABLES).map(([table, keys]) => [table, ['id', 'workspace_id', ...keys, 'body_json', 'created_at', 'updated_at']]));
    expect(Object.keys(rowCounts)).toEqual(expect.arrayContaining(Object.keys(RECORD_TABLES)));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
