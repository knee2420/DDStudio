import { sql, type Kysely } from 'kysely';
import type { StoreMigration } from './types';

// 출시한 뒤에는 이 파일을 고치지 않는다. 바꿀 것이 있으면 새 버전을 더한다.
/** 작업 폴더의 파일에서 뽑아 둔 색인. 파일에서 다시 만들 수 있어 지워도 잃는 것이 없다 */
export const v003Index: StoreMigration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('index_files')
      .addColumn('row', 'integer', (c) => c.primaryKey().autoIncrement())
      .addColumn('workspace_id', 'text', (c) => c.notNull())
      .addColumn('path', 'text', (c) => c.notNull())
      .addColumn('body_json', 'text', (c) => c.notNull())
      .addUniqueConstraint('uq_index_files_workspace_path', ['workspace_id', 'path'])
      .execute();
    // 조각만 담고 본문은 담지 않는다. 자르는 일은 넣는 쪽이 하므로 여기서는 빈칸으로만 나눈다
    await sql`create virtual table index_terms using fts5(terms, content='', contentless_delete=1, detail='none', tokenize='ascii')`.execute(db);
  },

  async down(db: Kysely<unknown>) {
    for (const table of ['index_terms', 'index_files']) await db.schema.dropTable(table).execute();
  },
};
