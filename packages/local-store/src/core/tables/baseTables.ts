import { sql, type Kysely } from 'kysely';
import type { StoreMigration } from '../migrations';

// 이미 이 모양으로 만든 DB가 있으므로 고치지 않는다. 바꿀 것이 있으면 새 조각을 더한다.
/** 대화, 승인, 작업 대기열, 화면 상태의 표. `conversations`, `tasks`, `workspaces`가 쓴다 */
export const baseTables: StoreMigration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('sessions')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('workspace_path', 'text')
      .addColumn('created_at', 'integer', (c) => c.notNull())
      .addColumn('updated_at', 'integer', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('idx_sessions_updated').on('sessions').column('updated_at').execute();

    await db.schema
      .createTable('messages')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('session_id', 'text', (c) => c.notNull().references('sessions.id').onDelete('cascade'))
      .addColumn('role', 'text', (c) => c.notNull().check(sql`role in ('user', 'assistant', 'system', 'tool')`))
      .addColumn('payload_json', 'text', (c) => c.notNull())
      .addColumn('created_at', 'integer', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('idx_messages_session_created')
      .on('messages')
      .columns(['session_id', 'created_at'])
      .execute();

    // 승인 기록은 세션을 지워도 남긴다
    await db.schema
      .createTable('approvals')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('session_id', 'text', (c) => c.references('sessions.id').onDelete('set null'))
      .addColumn('requester', 'text', (c) => c.notNull())
      .addColumn('target', 'text', (c) => c.notNull())
      .addColumn('decision', 'text', (c) => c.notNull().check(sql`decision in ('approved', 'rejected')`))
      .addColumn('reason', 'text')
      .addColumn('created_at', 'integer', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('idx_approvals_session').on('approvals').column('session_id').execute();

    await db.schema
      .createTable('tasks')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('payload_json', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) =>
        c.notNull().check(sql`status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')`),
      )
      .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('max_attempts', 'integer', (c) => c.notNull().defaultTo(3))
      .addColumn('idempotency_key', 'text', (c) => c.unique())
      .addColumn('run_at', 'integer', (c) => c.notNull())
      .addColumn('lease_expires_at', 'integer')
      .addColumn('error', 'text')
      .addColumn('created_at', 'integer', (c) => c.notNull())
      .addColumn('updated_at', 'integer', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('idx_tasks_status_run_at').on('tasks').columns(['status', 'run_at']).execute();

    await db.schema
      .createTable('task_runs')
      .addColumn('id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('task_id', 'text', (c) => c.notNull().references('tasks.id').onDelete('cascade'))
      .addColumn('attempt', 'integer', (c) => c.notNull())
      .addColumn('status', 'text', (c) =>
        c.notNull().check(sql`status in ('running', 'succeeded', 'failed', 'cancelled', 'interrupted')`),
      )
      .addColumn('error', 'text')
      .addColumn('started_at', 'integer', (c) => c.notNull())
      .addColumn('finished_at', 'integer')
      .execute();
    await db.schema.createIndex('idx_task_runs_task').on('task_runs').column('task_id').execute();

    await db.schema
      .createTable('workspace_snapshots')
      .addColumn('workspace_id', 'text', (c) => c.primaryKey().notNull())
      .addColumn('layout_json', 'text', (c) => c.notNull())
      .addColumn('recent_documents_json', 'text', (c) => c.notNull().defaultTo('[]'))
      .addColumn('updated_at', 'integer', (c) => c.notNull())
      .execute();
  },

  async down(db: Kysely<unknown>) {
    for (const table of ['workspace_snapshots', 'task_runs', 'tasks', 'approvals', 'messages', 'sessions']) {
      await db.schema.dropTable(table).execute();
    }
  },
};
