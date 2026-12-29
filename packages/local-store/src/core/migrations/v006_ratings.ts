import type { Kysely } from 'kysely';
import type { StoreMigration } from './types';

// 출시한 뒤에는 이 파일을 고치지 않는다. 바꿀 것이 있으면 새 버전을 더한다.
/** 답에 매긴 좋아요와 아쉬움 */
export const v006Ratings: StoreMigration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('ratings')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('workspace_id', 'text', (c) => c.notNull())
      .addColumn('conversation_id', 'text')
      .addColumn('body_json', 'text', (c) => c.notNull())
      .addColumn('created_at', 'integer', (c) => c.notNull())
      .addColumn('updated_at', 'integer', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('idx_ratings_conversation_id').on('ratings').column('conversation_id').execute();
  },
  async down(db: Kysely<unknown>) {
    await db.schema.dropTable('ratings').execute();
  },
};
