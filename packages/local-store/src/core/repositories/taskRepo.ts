import { sql, type Kysely, type Selectable, type Transaction } from 'kysely';
import type { Task, TaskClaim, TaskRepo, TaskRun } from '../contracts';
import type { LocalStoreDatabase, TaskRunsTable, TaskRunStatus, TasksTable } from '../schemaTypes';

const DEFAULT_LIMIT = 100;
const DEFAULT_MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 5 * 60_000;

/** 1번째 실패 뒤 1초, 그다음 2초, 4초 … 최대 5분 */
export function retryDelayMs(attempt: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
}

const toTask = (row: Selectable<TasksTable>): Task => ({
  id: row.id,
  kind: row.kind,
  payload: JSON.parse(row.payload_json) as unknown,
  status: row.status,
  attempts: row.attempts,
  maxAttempts: row.max_attempts,
  idempotencyKey: row.idempotency_key,
  runAt: row.run_at,
  leaseExpiresAt: row.lease_expires_at,
  error: row.error,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toRun = (row: Selectable<TaskRunsTable>): TaskRun => ({
  id: row.id,
  taskId: row.task_id,
  attempt: row.attempt,
  status: row.status,
  error: row.error,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
});

// 한 작업의 attempt는 겹치지 않으므로 그대로 id로 쓴다
const runId = (taskId: string, attempt: number) => `${taskId}#${attempt}`;

export function createTaskRepo(db: Kysely<LocalStoreDatabase>, now: () => number): TaskRepo {
  type Trx = Transaction<LocalStoreDatabase>;

  /**
   * 선점이 아직 유효한 작업만 고친다. attempts는 선점할 때마다 늘기 때문에,
   * 선점을 빼앗긴 예전 처리기가 뒤늦게 부르면 맞는 행이 없다.
   */
  const updateClaimed = (trx: Kysely<LocalStoreDatabase>, claim: TaskClaim) =>
    trx
      .updateTable('tasks')
      .where('id', '=', claim.id)
      .where('attempts', '=', claim.attempts)
      .where('status', '=', 'running');

  const finishRun = (trx: Trx, claim: TaskClaim, status: TaskRunStatus, at: number, error: string | null = null) =>
    trx
      .updateTable('task_runs')
      .set({ status, error, finished_at: at })
      .where('id', '=', runId(claim.id, claim.attempts))
      .execute();

  return {
    async enqueue({ id, kind, payload, runAt, maxAttempts = DEFAULT_MAX_ATTEMPTS, idempotencyKey }) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        const inserted = await trx
          .insertInto('tasks')
          .values({
            id,
            kind,
            payload_json: JSON.stringify(payload ?? null),
            status: 'queued',
            attempts: 0,
            max_attempts: maxAttempts,
            idempotency_key: idempotencyKey ?? null,
            run_at: runAt ?? at,
            lease_expires_at: null,
            error: null,
            created_at: at,
            updated_at: at,
          })
          .onConflict((c) => c.column('idempotency_key').doNothing())
          .returningAll()
          .executeTakeFirst();
        if (inserted) return { task: toTask(inserted), created: true };
        const existing = await trx
          .selectFrom('tasks')
          .selectAll()
          .where('idempotency_key', '=', idempotencyKey!)
          .executeTakeFirstOrThrow();
        return { task: toTask(existing), created: false };
      });
    },

    async claimNext({ leaseMs, kinds }) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        // 고르기와 바꾸기를 한 문장으로 해서 두 곳이 같은 작업을 집을 수 없다
        const row = await trx
          .updateTable('tasks')
          .set((eb) => ({
            status: 'running' as const,
            attempts: eb('attempts', '+', 1),
            lease_expires_at: at + leaseMs,
            updated_at: at,
          }))
          .where('id', '=', (eb) => {
            const next = eb
              .selectFrom('tasks')
              .select('id')
              .where('status', '=', 'queued')
              .where('run_at', '<=', at)
              .orderBy('run_at')
              .orderBy(sql`rowid`)
              .limit(1);
            return kinds ? next.where('kind', 'in', kinds) : next;
          })
          .returningAll()
          .executeTakeFirst();
        if (!row) return null;
        await trx
          .insertInto('task_runs')
          .values({
            id: runId(row.id, row.attempts),
            task_id: row.id,
            attempt: row.attempts,
            status: 'running',
            error: null,
            started_at: at,
            finished_at: null,
          })
          .execute();
        return toTask(row);
      });
    },

    async extendLease(claim, leaseMs) {
      const at = now();
      const result = await updateClaimed(db, claim)
        .set({ lease_expires_at: at + leaseMs, updated_at: at })
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async complete(claim) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        const result = await updateClaimed(trx, claim)
          .set({ status: 'succeeded', lease_expires_at: null, error: null, updated_at: at })
          .executeTakeFirst();
        if (result.numUpdatedRows === 0n) return false;
        await finishRun(trx, claim, 'succeeded', at);
        return true;
      });
    },

    async fail(claim, error, { retry = true, retryAt } = {}) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        const current = await trx
          .selectFrom('tasks')
          .select(['max_attempts', 'run_at'])
          .where('id', '=', claim.id)
          .executeTakeFirst();
        if (!current) return null;
        const canRetry = retry && claim.attempts < current.max_attempts;
        const row = await updateClaimed(trx, claim)
          .set({
            status: canRetry ? 'queued' : 'failed',
            run_at: canRetry ? (retryAt ?? at + retryDelayMs(claim.attempts)) : current.run_at,
            lease_expires_at: null,
            error,
            updated_at: at,
          })
          .returningAll()
          .executeTakeFirst();
        if (!row) return null;
        await finishRun(trx, claim, 'failed', at, error);
        return toTask(row);
      });
    },

    async cancel(id) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        const row = await trx
          .updateTable('tasks')
          .set({ status: 'cancelled', lease_expires_at: null, updated_at: at })
          .where('id', '=', id)
          .where('status', 'in', ['queued', 'running'])
          .returning('id')
          .executeTakeFirst();
        if (!row) return false;
        await trx
          .updateTable('task_runs')
          .set({ status: 'cancelled', finished_at: at })
          .where('task_id', '=', id)
          .where('status', '=', 'running')
          .execute();
        return true;
      });
    },

    async recover(scope) {
      const at = now();
      return db.transaction().execute(async (trx) => {
        let stuck = trx.selectFrom('tasks').select(['id', 'attempts', 'max_attempts']).where('status', '=', 'running');
        if (scope === 'expired') stuck = stuck.where('lease_expires_at', '<=', at);

        const counts = { requeued: 0, failed: 0 };
        const reason = scope === 'all' ? '실행 도중 앱이 종료되었습니다' : '선점 시간이 지나도록 끝나지 않았습니다';
        for (const row of await stuck.execute()) {
          const canRetry = row.attempts < row.max_attempts;
          // 원래 순서를 지키도록 run_at은 그대로 둔다
          await updateClaimed(trx, row)
            .set({
              status: canRetry ? 'queued' : 'failed',
              lease_expires_at: null,
              error: reason,
              updated_at: at,
            })
            .execute();
          await finishRun(trx, row, 'interrupted', at, reason);
          counts[canRetry ? 'requeued' : 'failed'] += 1;
        }
        return counts;
      });
    },

    async get(id) {
      const row = await db.selectFrom('tasks').selectAll().where('id', '=', id).executeTakeFirst();
      return row ? toTask(row) : null;
    },

    async list({ status, limit = DEFAULT_LIMIT, offset = 0 } = {}) {
      let query = db.selectFrom('tasks').selectAll();
      if (status) query = query.where('status', '=', status);
      const rows = await query.orderBy(sql`rowid`, 'desc').limit(limit).offset(offset).execute();
      return rows.map(toTask);
    },

    async listRuns(taskId) {
      const rows = await db
        .selectFrom('task_runs')
        .selectAll()
        .where('task_id', '=', taskId)
        .orderBy('attempt')
        .execute();
      return rows.map(toRun);
    },
  };
}
