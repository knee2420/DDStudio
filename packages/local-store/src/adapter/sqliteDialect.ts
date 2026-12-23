import type Database from 'better-sqlite3';
import { SqliteAdapter, SqliteDialect } from 'kysely';
import { LocalStoreError } from '../core/errors';

/**
 * Kysely의 기본 SqliteAdapter는 false라서 Migrator가 트랜잭션 없이 돈다(중간에 실패하면 반쯤 바뀐 채 남는다).
 * SQLite는 DDL도 트랜잭션으로 되돌릴 수 있으므로 켠다.
 */
class TransactionalSqliteAdapter extends SqliteAdapter {
  override get supportsTransactionalDdl(): boolean {
    return true;
  }
}

export class TransactionalSqliteDialect extends SqliteDialect {
  constructor(database: Database.Database) {
    super({ database });
  }

  override createAdapter(): SqliteAdapter {
    return new TransactionalSqliteAdapter();
  }
}

export function toStoreError(error: unknown): LocalStoreError {
  if (error instanceof LocalStoreError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const sqliteCode = (error as { code?: unknown } | null)?.code;
  const code =
    typeof sqliteCode === 'string' && sqliteCode.startsWith('SQLITE_CONSTRAINT') ? 'CONSTRAINT_VIOLATION' : 'IO_ERROR';
  return new LocalStoreError(code, message, { cause: error });
}
