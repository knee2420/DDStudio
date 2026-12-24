import { sql, type Kysely } from 'kysely';
import type { RecordFilter, RecordRepo } from '../contracts';
import type { LocalStoreDatabase, RecordTable } from '../schemaTypes';

export function createRecordRepo<T extends RecordTable>(db: Kysely<LocalStoreDatabase>, table: T, now: () => number): RecordRepo<T> {
  // 표마다 칸이 달라 이름으로 다룬다. 칸 이름은 RECORD_TABLES에서만 온다
  const loose = db as unknown as Kysely<Record<string, Record<string, unknown>>>;
  const where = ({ ids, workspaceId, keys }: RecordFilter<T>) => {
    const conditions = [];
    if (ids) conditions.push(ids.length > 0 ? sql<boolean>`id in (${sql.join(ids)})` : sql<boolean>`0`);
    if (workspaceId !== undefined) conditions.push(sql<boolean>`workspace_id = ${workspaceId}`);
    for (const [key, value] of Object.entries(keys ?? {})) if (value !== undefined) conditions.push(sql<boolean>`${sql.ref(key)} = ${value}`);
    return conditions.length > 0 ? sql<boolean>`${sql.join(conditions, sql` and `)}` : null;
  };

  return {
    async put(...records) {
      if (records.length === 0) return;
      await loose.transaction().execute(async (trx) => {
        for (const { id, workspaceId, keys, body } of records) {
          const at = now();
          const changed = { workspace_id: workspaceId, ...keys, body_json: JSON.stringify(body ?? null), updated_at: at };
          await trx
            .insertInto(table as string)
            .values({ id, created_at: at, ...changed })
            .onConflict((c) => c.column('id').doUpdateSet(changed))
            .execute();
        }
      });
    },
    async get(id) {
      const row = await loose.selectFrom(table as string).select('body_json').where('id', '=', id).executeTakeFirst();
      return row ? JSON.parse(row.body_json as string) : null;
    },
    async list(filter = {}) {
      const condition = where(filter);
      let query = loose.selectFrom(table as string).select('body_json');
      if (condition) query = query.where(condition);
      const rows = await query
        .orderBy(sql`rowid`, filter.latest ? 'desc' : 'asc')
        .$if(filter.latest !== undefined, (q) => q.limit(filter.latest!))
        .execute();
      return (filter.latest ? rows.reverse() : rows).map((row) => JSON.parse(row.body_json as string) as unknown);
    },
    async remove(filter) {
      const condition = where(filter);
      if (!condition) return 0;
      const result = await loose.deleteFrom(table as string).where(condition).executeTakeFirst();
      return Number(result.numDeletedRows);
    },
  };
}
