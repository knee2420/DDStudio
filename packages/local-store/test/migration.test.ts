import Database from 'better-sqlite3';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAB_V1, labV2 } from '../dev/fixtures/labMigrations';
import { runMigrationLab } from '../dev/migrationLab';
import { SCHEMA } from '../dev/schema';
import { openLocalStore } from '../src/node';
import { useTempStore } from './tempStore';

const temp = useTempStore();

describe('마이그레이션', () => {
  it('빈 DB를 최신 스키마로 만든다', async () => {
    const store = await temp.open(await temp.createDir());
    const overview = store.diagnostics.overview();
    expect(overview.appliedMigrations).toEqual(['v001_initial', 'v002_records', 'v003_comments', 'v004_session_meta']);
    expect(Object.keys(overview.rowCounts)).toEqual(['sessions', 'session_meta', 'messages', 'approvals', 'tasks', 'task_runs', 'workspace_snapshots', 'pieces', 'claims', 'comments', 'settings']);
    expect(overview.journalMode).toBe('wal');
    expect(overview.foreignKeys).toBe(true);
    expect(store.preMigrationBackup).toBeNull();
  });

  it('v1 데이터를 잃지 않고 v2로 올리고, 실행 전 백업을 남긴다', async () => {
    const report = await runMigrationLab(await temp.createDir(), 'success');
    expect(report.error).toBeNull();
    expect(report.after.appliedMigrations).toEqual(['v001_initial', 'v002_lab']);
    expect(report.after.sessions).toEqual(report.before.sessions.map((s) => ({ ...s, pinned: 0 })));
    expect(report.after.messageCount).toBe(2);

    const backup = new Database(report.backupFile!, { readonly: true });
    expect(backup.prepare('select count(*) from messages').pluck().get()).toBe(2);
    expect(backup.prepare('select name from meta_migrations').pluck().all()).toEqual(['v001_initial']);
    backup.close();
  });

  it.each(['throws', 'breaks-foreign-key'] as const)('%s: 실패하면 스키마와 데이터가 실행 전과 같다', async (scenario) => {
    const report = await runMigrationLab(await temp.createDir(), scenario);
    expect(report.error?.code).toBe('MIGRATION_FAILED');
    expect(report.before.messageCount).toBe(2);
    expect(report.after).toEqual(report.before);
  });

  it('실패한 뒤에도 이전 버전으로 다시 열 수 있다', async () => {
    const dir = await temp.createDir();
    await (await temp.open(dir, LAB_V1)).close();
    await expect(temp.open(dir, labV2('throws'))).rejects.toMatchObject({ code: 'MIGRATION_FAILED', migration: 'v002_lab' });
    const store = await temp.open(dir, LAB_V1);
    expect(store.diagnostics.checkIntegrity()).toEqual([]);
  });

  it('더 새로운 앱이 만든 DB는 바꾸지 않고 SCHEMA_MISMATCH로 멈춘다', async () => {
    const dir = await temp.createDir();
    await (await temp.open(dir, labV2('success'))).close();
    await expect(temp.open(dir, LAB_V1)).rejects.toMatchObject({ code: 'SCHEMA_MISMATCH', migration: 'v002_lab' });
    expect(existsSync(join(dir, 'backups'))).toBe(false);
    const again = await temp.open(dir, labV2('success'));
    expect(again.diagnostics.overview().appliedMigrations).toEqual(['v001_initial', 'v002_lab']);
  });

  it('최신 DB를 다시 열 때는 백업을 만들지 않는다', async () => {
    const dir = await temp.createDir();
    await (await temp.open(dir)).close();
    await temp.open(dir);
    expect(readdirSync(dir)).not.toContain('backups');
  });

  it('SQLite가 아닌 파일은 IO_ERROR', async () => {
    const dir = await temp.createDir();
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(dir, 'store.db'), 'not a database '.repeat(100));
    await expect(temp.open(dir)).rejects.toMatchObject({ code: 'IO_ERROR' });
  });

  it('파일 DB인데 backupDir이 없으면 열지 않는다', async () => {
    const dbPath = join(await temp.createDir(), 'store.db');
    await expect(openLocalStore({ dbPath, ...SCHEMA })).rejects.toMatchObject({ code: 'IO_ERROR' });
    expect(existsSync(dbPath)).toBe(false);
  });
});
