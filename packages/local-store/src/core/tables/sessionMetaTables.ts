import { sql, type Kysely } from 'kysely';
import type { StoreMigration } from '../migrations';

/**
 * 세션 소유자(owner_id), 유형(kind), 계층(parent_session_id), 대상 문서(target_uri),
 * 대시보드 상태(archived/pinned/unread), 확장 메타(metadata_json)를 보관하는 보조 표.
 * 기존 sessions 표의 스키마를 건드리지 않고, 모든 컬럼에 NOT NULL + 명시적 기본값을 강제한다(미로그인 로컬 소유자는 'local').
 */
export const sessionMetaTables: StoreMigration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('session_meta')
      .addColumn('session_id', 'text', (c) => c.primaryKey().notNull().references('sessions.id').onDelete('cascade'))
      .addColumn('owner_id', 'text', (c) => c.notNull().defaultTo('local'))
      .addColumn('kind', 'text', (c) => c.notNull().defaultTo('chat'))
      .addColumn('parent_session_id', 'text', (c) => c.notNull().defaultTo(''))
      .addColumn('target_uri', 'text', (c) => c.notNull().defaultTo(''))
      .addColumn('archived', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('pinned', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('unread', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('metadata_json', 'text', (c) => c.notNull().defaultTo('{}'))
      .execute();

    await db.schema
      .createIndex('idx_session_meta_owner_kind')
      .on('session_meta')
      .columns(['owner_id', 'kind'])
      .execute();
    await db.schema
      .createIndex('idx_session_meta_parent')
      .on('session_meta')
      .column('parent_session_id')
      .execute();

    // 업그레이드 이전부터 있던 sessions 행에도 NULL 없이 기본 메타('local')를 채운다
    await sql`insert or ignore into session_meta (session_id) select id from sessions`.execute(db);
  },

  async down(db: Kysely<unknown>) {
    await db.schema.dropIndex('idx_session_meta_parent').ifExists().execute();
    await db.schema.dropIndex('idx_session_meta_owner_kind').ifExists().execute();
    await db.schema.dropTable('session_meta').ifExists().execute();
  },
};
