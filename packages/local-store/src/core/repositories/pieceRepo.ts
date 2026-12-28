import { sql, type Kysely } from 'kysely';
import type { PieceInput, PieceRepo } from '../contracts';
import type { LocalStoreDatabase } from '../schemaTypes';

const DEFAULT_LIMIT = 200;
const parse = (rows: readonly { body_json: string }[]) => rows.map((row) => JSON.parse(row.body_json) as unknown);
const toRow = ({ id, sourceId, page, text, body }: PieceInput) => ({ id, source_id: sourceId, page, text, body_json: JSON.stringify(body) });
const like = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

export function createPieceRepo(db: Kysely<LocalStoreDatabase>): PieceRepo {
  return {
    async replace(sourceId, pieces, pages) {
      await db.transaction().execute(async (trx) => {
        let gone = trx.deleteFrom('pieces').where('source_id', '=', sourceId);
        if (pages) gone = gone.where('page', 'in', [...pages]);
        await gone.execute();
        // SQLite가 한 번에 받는 값의 수에 한도가 있다
        for (let at = 0; at < pieces.length; at += 200) await trx.insertInto('pieces').values(pieces.slice(at, at + 200).map(toRow)).execute();
      });
    },
    async put(piece) {
      const { id, ...changed } = toRow(piece);
      await db.insertInto('pieces').values({ id, ...changed }).onConflict((c) => c.column('id').doUpdateSet(changed)).execute();
    },
    async get(ids) {
      if (ids.length === 0) return [];
      return parse(await db.selectFrom('pieces').select('body_json').where('id', 'in', [...ids]).orderBy('row').execute());
    },
    async list(sourceId, { page } = {}) {
      let query = db.selectFrom('pieces').select('body_json').where('source_id', '=', sourceId);
      if (page !== undefined) query = query.where('page', '=', page);
      return parse(await query.orderBy('page').orderBy('row').execute());
    },
    async search({ terms, sourceIds, limit = DEFAULT_LIMIT }) {
      const wanted = terms.map((term) => term.trim()).filter(Boolean);
      if (wanted.length === 0 || sourceIds.length === 0) return { pieces: [], total: 0 };
      // 세 글자부터는 색인을 쓴다. 짧은 말과 특별한 글자가 든 말은 모두 훑는다
      const matched = sql<boolean>`row in (select rowid from pieces_fts where ${sql.join(
        wanted.map((term) => (term.length >= 3 && !/[\\%_]/.test(term) ? sql`text like ${like(term)}` : sql`text like ${like(term)} escape '\\'`)),
        sql` or `,
      )})`;
      const base = db.selectFrom('pieces').where('source_id', 'in', [...sourceIds]).where(matched);
      const { total } = await base.select((e) => e.fn.countAll<number>().as('total')).executeTakeFirstOrThrow();
      return { total, pieces: parse(await base.select('body_json').orderBy('row').limit(limit).execute()) };
    },
  };
}
