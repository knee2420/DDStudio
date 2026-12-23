import type Database from 'better-sqlite3';
import type { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
import { LocalStoreError } from '../core/errors';
import type { StoreMigration, StoreMigrations } from '../core/migrations/types';
import { MIGRATION_LOCK_TABLE, MIGRATION_TABLE } from '../core/schemaTypes';

export function readAppliedMigrations(raw: Database.Database): string[] {
  const exists = raw.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(MIGRATION_TABLE);
  if (!exists) return [];
  return raw.prepare(`select name from ${MIGRATION_TABLE} order by name`).pluck().all() as string[];
}

/** 이 앱이 모르는 마이그레이션이 적용된 DB(더 새로운 앱이 만든 DB)면 아무것도 바꾸지 않고 멈춘다. */
export function assertKnownSchema(applied: string[], migrations: StoreMigrations): void {
  const unknown = applied.find((name) => !Object.hasOwn(migrations, name));
  if (unknown !== undefined) {
    throw new LocalStoreError('SCHEMA_MISMATCH', `더 새로운 버전의 앱이 만든 데이터입니다 (${unknown}). 앱을 업데이트하세요.`, {
      migration: unknown,
    });
  }
}

/** 외래 키를 끈 채로 돌기 때문에, 각 단계 끝에 같은 트랜잭션 안에서 검사해 깨졌으면 되돌린다. */
function withForeignKeyCheck(name: string, migration: StoreMigration, raw: Database.Database): StoreMigration {
  return {
    async up(db) {
      await migration.up(db);
      const broken = raw.pragma('foreign_key_check') as { table: string }[];
      if (broken.length > 0) {
        const tables = [...new Set(broken.map((row) => row.table))].join(', ');
        throw new Error(`${name}: 외래 키가 깨진 행 ${broken.length}개 (${tables})`);
      }
    },
    down: (db) => migration.down(db),
  };
}

/** 밀린 마이그레이션 전체를 한 트랜잭션으로 실행한다. 하나라도 실패하면 전부 실행 전으로 돌아간다. */
export async function migrateToLatest<T>(
  db: Kysely<T>,
  raw: Database.Database,
  migrations: StoreMigrations,
): Promise<void> {
  const guarded = Object.fromEntries(
    Object.entries(migrations).map(([name, migration]) => [name, withForeignKeyCheck(name, migration, raw)]),
  );
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => guarded },
    migrationTableName: MIGRATION_TABLE,
    migrationLockTableName: MIGRATION_LOCK_TABLE,
  });

  // foreign_keys는 트랜잭션 안에서 바꿔도 무시되므로 밖에서 끄고 켠다
  raw.pragma('foreign_keys = OFF');
  try {
    const { error, results } = await migrator.migrateToLatest();
    if (error !== undefined) {
      const failed = results?.find((r) => r.status === 'Error')?.migrationName;
      const message = error instanceof Error ? error.message : String(error);
      throw new LocalStoreError('MIGRATION_FAILED', `데이터 이전에 실패해 이전 상태로 되돌렸습니다: ${message}`, {
        migration: failed,
        cause: error,
      });
    }
  } finally {
    raw.pragma('foreign_keys = ON');
  }
}
