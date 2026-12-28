import { sql, type Kysely } from 'kysely';
import type { IndexRepo } from '../contracts';
import type { LocalStoreDatabase } from '../schemaTypes';

/** SQLite가 한 번에 받는 값의 수에 한도가 있다 */
const CHUNK = 500;

export function createIndexRepo(db: Kysely<LocalStoreDatabase>): IndexRepo {
  const removeRows = async (trx: Kysely<LocalStoreDatabase>, workspaceId: string, paths: readonly string[]) => {
    for (let at = 0; at < paths.length; at += CHUNK) {
      const rows = await trx.deleteFrom('index_files').where('workspace_id', '=', workspaceId).where('path', 'in', paths.slice(at, at + CHUNK)).returning('row').execute();
      for (const { row } of rows) await sql`delete from index_terms where rowid = ${row}`.execute(trx);
    }
  };
  return {
    async load(workspaceId) {
      const rows = await db.selectFrom('index_files').select('body_json').where('workspace_id', '=', workspaceId).orderBy('path').execute();
      return rows.map((row) => JSON.parse(row.body_json) as unknown);
    },
    async put(workspaceId, entries) {
      await db.transaction().execute(async (trx) => {
        await removeRows(trx, workspaceId, entries.map((entry) => entry.path));
        for (const { path, terms, body } of entries) {
          const { row } = await trx.insertInto('index_files').values({ workspace_id: workspaceId, path, body_json: JSON.stringify(body) }).returning('row').executeTakeFirstOrThrow();
          await sql`insert into index_terms(rowid, terms) values (${row}, ${terms.join(' ')})`.execute(trx);
        }
      });
    },
    async remove(workspaceId, paths) {
      if (paths.length > 0) await db.transaction().execute((trx) => removeRows(trx, workspaceId, paths));
    },
    async find(workspaceId, terms) {
      const query = db.selectFrom('index_files').select('path').where('workspace_id', '=', workspaceId);
      // 조각마다 따옴표로 묶어 찾기 문법(AND, NEAR …)으로 읽히지 않게 한다
      const wanted = terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(' AND ');
      const rows = await (wanted ? query.where(sql<boolean>`row in (select rowid from index_terms where index_terms match ${wanted})`) : query).orderBy('path').execute();
      return rows.map((row) => row.path);
    },
    async clear(workspaceId) {
      await db.transaction().execute(async (trx) => {
        await sql`delete from index_terms where rowid in (select row from index_files where workspace_id = ${workspaceId})`.execute(trx);
        await trx.deleteFrom('index_files').where('workspace_id', '=', workspaceId).execute();
      });
    },
  };
}
