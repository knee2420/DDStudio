import type { Kysely } from 'kysely';
import type { StoreMigration } from './types';

// 출시한 뒤에는 이 파일을 고치지 않는다. 바꿀 것이 있으면 새 버전을 더한다.
/** 댓글, 인용, 문서마다 모아 둔 자료, 메모, 문서와 이어진 아웃라인, 검토, 요약 */
const TABLES: Readonly<Record<string, readonly string[]>> = {
  comments: ['uri'],
  citations: ['source_id'],
  document_sources: ['uri', 'source_id'],
  notes: ['uri'],
  mirrors: ['outline_uri', 'document_uri'],
  checks: ['uri'],
  summaries: ['source_id'],
};

export const v005Writing: StoreMigration = {
  async up(db: Kysely<unknown>) {
    for (const [table, keys] of Object.entries(TABLES)) {
      let create = db.schema
        .createTable(table)
        .addColumn('id', 'text', (c) => c.primaryKey().notNull())
        .addColumn('workspace_id', 'text', (c) => c.notNull());
      for (const key of keys) create = create.addColumn(key, 'text');
      await create
        .addColumn('body_json', 'text', (c) => c.notNull())
        .addColumn('created_at', 'integer', (c) => c.notNull())
        .addColumn('updated_at', 'integer', (c) => c.notNull())
        .execute();
      for (const key of keys) await db.schema.createIndex(`idx_${table}_${key}`).on(table).column(key).execute();
    }
  },
  async down(db: Kysely<unknown>) {
    for (const table of Object.keys(TABLES)) await db.schema.dropTable(table).execute();
  },
};
