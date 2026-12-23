import Database from 'better-sqlite3';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readAppliedMigrations } from '../src/adapter/migrationAdapter';
import { openStoreWithMigrations } from '../src/adapter/openStore';
import { LocalStoreError } from '../src/node';
import { LAB_V1, labV2 } from './fixtures/labMigrations';
import type { LabReport, LabScenario, LabState } from './sandboxContract';

function readState(dbPath: string): LabState {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    return {
      appliedMigrations: readAppliedMigrations(db),
      sessionColumns: (db.pragma('table_info(sessions)') as { name: string }[]).map((c) => c.name),
      sessions: db.prepare('select * from sessions order by id').all() as Record<string, unknown>[],
      messageCount: db.prepare('select count(*) from messages').pluck().get() as number,
    };
  } finally {
    db.close();
  }
}

/** labDir을 비우고 v1 DB를 만들어 채운 뒤, v2로 올리면서 앞뒤 상태를 비교한다. */
export async function runMigrationLab(labDir: string, scenario: LabScenario): Promise<LabReport> {
  await rm(labDir, { recursive: true, force: true });
  await mkdir(labDir, { recursive: true });
  const options = { dbPath: join(labDir, 'lab.db'), backupDir: join(labDir, 'backups') };

  const v1 = await openStoreWithMigrations(options, LAB_V1);
  for (const n of [1, 2]) {
    await v1.conversations.createSession({ id: `s${n}`, title: `v1 대화 ${n}` });
    await v1.conversations.appendMessage({ id: `m${n}`, sessionId: `s${n}`, role: 'user', payload: { text: `안녕 ${n}` } });
  }
  await v1.close();
  const before = readState(options.dbPath);

  let error: LabReport['error'] = null;
  let backupFile: string | null = null;
  try {
    const v2 = await openStoreWithMigrations(options, labV2(scenario));
    backupFile = v2.preMigrationBackup;
    await v2.close();
  } catch (e) {
    if (!(e instanceof LocalStoreError)) throw e;
    error = { code: e.code, message: e.message };
  }
  return { scenario, before, after: readState(options.dbPath), backupFile, error };
}
