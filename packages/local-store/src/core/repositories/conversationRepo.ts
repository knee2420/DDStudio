import type { Kysely, Selectable } from 'kysely';
import type { ConversationRepo, Message, Session } from '../contracts';
import type { LocalStoreDatabase, MessagesTable, SessionsTable } from '../schemaTypes';

const DEFAULT_LIMIT = 100;

const toSession = (row: Selectable<SessionsTable>): Session => ({
  id: row.id,
  title: row.title,
  workspacePath: row.workspace_path,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toMessage = (row: Selectable<MessagesTable>): Message => ({
  id: row.id,
  sessionId: row.session_id,
  role: row.role,
  payload: JSON.parse(row.payload_json) as unknown,
  createdAt: row.created_at,
});

export function createConversationRepo(db: Kysely<LocalStoreDatabase>, now: () => number): ConversationRepo {
  return {
    async createSession({ id, title, workspacePath = null }) {
      const at = now();
      const row = { id, title, workspace_path: workspacePath, created_at: at, updated_at: at };
      await db.insertInto('sessions').values(row).execute();
      return toSession(row);
    },

    async listSessions({ limit = DEFAULT_LIMIT, offset = 0, workspacePath } = {}) {
      const rows = await db
        .selectFrom('sessions')
        .selectAll()
        .$if(workspacePath !== undefined, (query) => query.where('workspace_path', '=', workspacePath!))
        .orderBy('updated_at', 'desc')
        .orderBy('id')
        .limit(limit)
        .offset(offset)
        .execute();
      return rows.map(toSession);
    },

    async renameSession(id, title) {
      const result = await db.updateTable('sessions').set({ title }).where('id', '=', id).executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async deleteSession(id) {
      const result = await db.deleteFrom('sessions').where('id', '=', id).executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    async appendMessage({ id, sessionId, role, payload }) {
      const at = now();
      const row = { id, session_id: sessionId, role, payload_json: JSON.stringify(payload ?? null), created_at: at };
      await db.transaction().execute(async (trx) => {
        await trx.insertInto('messages').values(row).execute();
        await trx.updateTable('sessions').set({ updated_at: at }).where('id', '=', sessionId).execute();
      });
      return toMessage(row);
    },

    async listMessages(sessionId, { limit = DEFAULT_LIMIT, offset = 0 } = {}) {
      const rows = await db
        .selectFrom('messages')
        .selectAll()
        .where('session_id', '=', sessionId)
        .orderBy('created_at')
        .orderBy('id')
        .limit(limit)
        .offset(offset)
        .execute();
      return rows.map(toMessage);
    },
  };
}
