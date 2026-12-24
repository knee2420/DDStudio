import { sql, type Kysely } from 'kysely';
import type { StoreMigration } from './types';

// 출시한 뒤에는 이 파일을 고치지 않는다. 바꿀 것이 있으면 새 버전을 더한다.
/** 표 이름 → 찾을 때 쓰는 칸. 나머지 내용은 body_json에 통째로 담는다 */
const TABLES: Readonly<Record<string, readonly string[]>> = {
  runs: ['conversation_id', 'status'],
  asks: ['task_id', 'kind'],
  activities: ['task_id'],
  snapshots: ['task_id', 'uri'],
  reviews: ['uri'],
  evaluations: ['task_id'],
  sources: ['uri', 'content_hash'],
  searches: ['task_id', 'claim_id'],
  viewings: ['task_id', 'source_id'],
  mark_sets: ['task_id'],
  marks: ['mark_set_id', 'source_id'],
  links: ['from_id', 'to_id'],
  cards: ['source_id'],
  claims: ['task_id', 'uri'],
  verdicts: ['claim_id'],
  settings: [],
};

export const v002Workbench: StoreMigration = {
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

    await db.schema
      .createTable('pieces')
      .addColumn('row', 'integer', (c) => c.primaryKey().autoIncrement())
      .addColumn('id', 'text', (c) => c.notNull().unique())
      .addColumn('source_id', 'text', (c) => c.notNull())
      .addColumn('page', 'integer')
      .addColumn('text', 'text', (c) => c.notNull())
      .addColumn('body_json', 'text', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('idx_pieces_source_page').on('pieces').columns(['source_id', 'page']).execute();
    // 조사가 붙는 한글도 걸리도록 낱말이 아니라 세 글자씩 색인한다
    await sql`create virtual table pieces_fts using fts5(text, content='pieces', content_rowid='row', tokenize='trigram')`.execute(db);
    await sql`create trigger pieces_ai after insert on pieces begin insert into pieces_fts(rowid, text) values (new.row, new.text); end`.execute(db);
    await sql`create trigger pieces_ad after delete on pieces begin insert into pieces_fts(pieces_fts, rowid, text) values ('delete', old.row, old.text); end`.execute(db);
    await sql`create trigger pieces_au after update on pieces begin insert into pieces_fts(pieces_fts, rowid, text) values ('delete', old.row, old.text); insert into pieces_fts(rowid, text) values (new.row, new.text); end`.execute(db);
  },

  async down(db: Kysely<unknown>) {
    for (const table of ['pieces_fts', 'pieces', ...Object.keys(TABLES)]) await db.schema.dropTable(table).execute();
  },
};
