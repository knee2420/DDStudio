import Database from 'better-sqlite3';
import { Kysely } from 'kysely';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { LocalStore, OpenLocalStoreOptions, RecordRepos, StoreDiagnostics } from '../core/contracts';
import { LocalStoreError } from '../core/errors';
import type { StoreMigrations } from '../core/migrations/types';
import { createConversationRepo } from '../core/repositories/conversationRepo';
import { createIndexRepo } from '../core/repositories/indexRepo';
import { createPieceRepo } from '../core/repositories/pieceRepo';
import { createRecordRepo } from '../core/repositories/recordRepo';
import { createTaskRepo } from '../core/repositories/taskRepo';
import { createWorkspaceRepo } from '../core/repositories/workspaceRepo';
import { RECORD_TABLES, STORE_TABLES, type LocalStoreDatabase, type RecordTable, type StoreTable } from '../core/schemaTypes';
import { checkIntegrity, createBackup } from './backupAdapter';
import { assertKnownSchema, migrateToLatest, readAppliedMigrations } from './migrationAdapter';
import { toStoreError, TransactionalSqliteDialect } from './sqliteDialect';

const BUSY_TIMEOUT_MS = 5000;

/** 리포지토리가 던지는 SQLite 에러를 LocalStoreError로 바꾼다. */
function withStoreErrors<T extends object>(repo: T): T {
  return Object.fromEntries(
    Object.entries(repo).map(([name, method]) => [
      name,
      async (...args: unknown[]) => {
        try {
          return await (method as (...a: unknown[]) => Promise<unknown>)(...args);
        } catch (error) {
          throw toStoreError(error);
        }
      },
    ]),
  ) as T;
}

function createDiagnostics(raw: Database.Database, dbPath: string): StoreDiagnostics {
  const assertTable = (table: StoreTable): StoreTable => {
    if (!STORE_TABLES.includes(table)) throw new LocalStoreError('IO_ERROR', `모르는 테이블입니다: ${String(table)}`);
    return table;
  };
  return {
    overview() {
      const pageCount = raw.pragma('page_count', { simple: true }) as number;
      const tables = new Set(raw.prepare("select name from sqlite_master where type = 'table'").pluck().all());
      const pageSize = raw.pragma('page_size', { simple: true }) as number;
      return {
        dbPath,
        sqliteVersion: raw.prepare('select sqlite_version()').pluck().get() as string,
        journalMode: raw.pragma('journal_mode', { simple: true }) as string,
        foreignKeys: raw.pragma('foreign_keys', { simple: true }) === 1,
        sizeBytes: pageCount * pageSize,
        appliedMigrations: readAppliedMigrations(raw),
        rowCounts: Object.fromEntries(
          // 다른 버전이 만든 DB에는 아직 없는 표가 있을 수 있다
          STORE_TABLES.map((t) => [t, tables.has(t) ? (raw.prepare(`select count(*) from ${t}`).pluck().get() as number) : 0]),
        ) as Record<StoreTable, number>,
      };
    },
    readTable(table, limit = 50) {
      return raw
        .prepare(`select * from ${assertTable(table)} order by rowid desc limit ?`)
        .all(limit) as Record<string, unknown>[];
    },
    checkIntegrity: () => checkIntegrity(raw),
  };
}

/** 마이그레이션 목록을 받는 내부 함수. 앱은 node.ts의 openLocalStore를 쓰고, 테스트와 시뮬레이터가 목록을 바꿔 부른다. */
export async function openStoreWithMigrations(
  options: OpenLocalStoreOptions,
  migrations: StoreMigrations,
  now: () => number = Date.now,
): Promise<LocalStore> {
  const { dbPath, backupDir, pragmaWal = true } = options;
  const inMemory = dbPath === ':memory:';
  if (!inMemory && !backupDir) {
    throw new LocalStoreError('IO_ERROR', '파일 DB를 열려면 backupDir이 필요합니다.');
  }

  let raw: Database.Database | null = null;
  try {
    if (!inMemory) mkdirSync(dirname(dbPath), { recursive: true });
    raw = new Database(dbPath, { timeout: BUSY_TIMEOUT_MS });
    const conn = raw;

    const applied = readAppliedMigrations(conn);
    assertKnownSchema(applied, migrations);

    if (pragmaWal && !inMemory) conn.pragma('journal_mode = WAL');
    conn.pragma('foreign_keys = ON');

    const db = new Kysely<LocalStoreDatabase>({ dialect: new TransactionalSqliteDialect(conn) });
    let preMigrationBackup: string | null = null;
    if (Object.keys(migrations).some((name) => !applied.includes(name))) {
      if (applied.length > 0 && backupDir && !inMemory) {
        preMigrationBackup = await createBackup(conn, backupDir, 'pre-migration');
      }
      await migrateToLatest(db, conn, migrations);
    }

    return {
      conversations: withStoreErrors(createConversationRepo(db, now)),
      tasks: withStoreErrors(createTaskRepo(db, now)),
      workspaces: withStoreErrors(createWorkspaceRepo(db, now)),
      records: Object.fromEntries(
        (Object.keys(RECORD_TABLES) as RecordTable[]).map((table) => [table, withStoreErrors(createRecordRepo(db, table, now))]),
      ) as unknown as RecordRepos,
      pieces: withStoreErrors(createPieceRepo(db)),
      index: withStoreErrors(createIndexRepo(db)),
      diagnostics: createDiagnostics(conn, dbPath),
      preMigrationBackup,
      async backup() {
        if (!backupDir) throw new LocalStoreError('BACKUP_FAILED', 'backupDir이 없어 백업할 수 없습니다.');
        return createBackup(conn, backupDir, 'manual');
      },
      async close() {
        await db.destroy();
        // 쿼리를 한 번도 하지 않은 Kysely는 드라이버를 닫지 않는다
        if (conn.open) conn.close();
      },
    };
  } catch (error) {
    raw?.close();
    throw toStoreError(error);
  }
}
