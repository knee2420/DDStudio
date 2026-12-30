import type { Kysely } from 'kysely';
import type { StoreMigration } from '../migrations';
import type { RecordTables } from '../schemaTypes';

// 이미 이 모양으로 만든 DB가 있으므로 고치지 않는다. 바꿀 것이 있으면 새 조각을 더한다.
/** 기록 표들을 만든다. 표 이름과 찾을 때 쓰는 칸을 받고, 나머지 내용은 body_json에 통째로 담는다 */
export const recordTables = (tables: RecordTables): StoreMigration => ({
  async up(db: Kysely<unknown>) {
    for (const [table, keys] of Object.entries(tables)) {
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
    for (const table of Object.keys(tables)) await db.schema.dropTable(table).execute();
  },
});
