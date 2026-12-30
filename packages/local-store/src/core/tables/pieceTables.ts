import { sql, type Kysely } from 'kysely';
import type { StoreMigration } from '../migrations';

// 이미 이 모양으로 만든 DB가 있으므로 고치지 않는다. 바꿀 것이 있으면 새 조각을 더한다.
/** 자료의 글 조각과 찾기 색인. `pieces`가 쓴다 */
export const pieceTables: StoreMigration = {
  async up(db: Kysely<unknown>) {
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
    for (const table of ['pieces_fts', 'pieces']) await db.schema.dropTable(table).execute();
  },
};
