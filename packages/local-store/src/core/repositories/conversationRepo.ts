import { sql, type Kysely } from 'kysely';
import { LOCAL_SESSION_OWNER, type ConversationRepo, type Message, type Session } from '../contracts';
import type { LocalStoreDatabase, MessagesTable, SessionMetaTable, SessionsTable } from '../schemaTypes';

const DEFAULT_LIMIT = 100;

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface JoinedSessionRow {
  id: string;
  title: string;
  workspace_path: string | null;
  created_at: number;
  updated_at: number;
  owner_id?: string | null;
  kind?: string | null;
  parent_session_id?: string | null;
  target_uri?: string | null;
  archived?: number | null;
  pinned?: number | null;
  unread?: number | null;
  metadata_json?: string | null;
}

const toSession = (row: JoinedSessionRow): Session => ({
  id: row.id,
  title: row.title,
  workspacePath: row.workspace_path,
  ownerId: row.owner_id ?? LOCAL_SESSION_OWNER,
  kind: row.kind ?? 'chat',
  parentSessionId: row.parent_session_id ?? '',
  targetUri: row.target_uri ?? '',
  archived: Boolean(row.archived ?? 0),
  pinned: Boolean(row.pinned ?? 0),
  unread: Boolean(row.unread ?? 0),
  metadata: parseMetadata(row.metadata_json),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toMessage = (row: MessagesTable): Message => ({
  id: row.id,
  sessionId: row.session_id,
  role: row.role,
  payload: JSON.parse(row.payload_json) as unknown,
  createdAt: row.created_at,
});

export function createConversationRepo(
  db: Kysely<LocalStoreDatabase>,
  now: () => number,
  options: { hasMeta?: boolean } = {},
): ConversationRepo {
  const hasMeta = options.hasMeta ?? true;

  return {
    async createSession({
      id,
      title,
      workspacePath = null,
      ownerId = LOCAL_SESSION_OWNER,
      kind = 'chat',
      parentSessionId = '',
      targetUri = '',
      archived = false,
      pinned = false,
      unread = false,
      metadata = {},
    }) {
      const at = now();
      const baseRow: SessionsTable = { id, title, workspace_path: workspacePath, created_at: at, updated_at: at };
      if (!hasMeta) {
        await db.insertInto('sessions').values(baseRow).execute();
        return toSession(baseRow);
      }
      const metaRow: SessionMetaTable = {
        session_id: id,
        owner_id: ownerId || LOCAL_SESSION_OWNER,
        kind: kind || 'chat',
        parent_session_id: parentSessionId,
        target_uri: targetUri,
        archived: archived ? 1 : 0,
        pinned: pinned ? 1 : 0,
        unread: unread ? 1 : 0,
        metadata_json: JSON.stringify(metadata),
      };
      await db.transaction().execute(async (trx) => {
        await trx.insertInto('sessions').values(baseRow).execute();
        await trx.insertInto('session_meta').values(metaRow).execute();
      });
      return toSession({ ...baseRow, ...metaRow });
    },

    async getSession(id) {
      const row = await db.selectFrom('sessions').selectAll().where('id', '=', id).executeTakeFirst();
      if (!row) return null;
      const meta = hasMeta ? await db.selectFrom('session_meta').selectAll().where('session_id', '=', id).executeTakeFirst() : undefined;
      return toSession({ ...row, ...meta });
    },

    async listSessions({ limit = DEFAULT_LIMIT, offset = 0, workspacePath, ownerId, kind, parentSessionId } = {}) {
      if (!hasMeta) {
        const rows = await db
          .selectFrom('sessions')
          .selectAll()
          .$if(workspacePath !== undefined, (qb) => qb.where('workspace_path', '=', workspacePath!))
          .orderBy('updated_at', 'desc')
          .orderBy('id')
          .limit(limit)
          .offset(offset)
          .execute();
        return rows.map(toSession);
      }

      const rows = await db
        .selectFrom('sessions')
        .leftJoin('session_meta', 'session_meta.session_id', 'sessions.id')
        .select([
          'sessions.id',
          'sessions.title',
          'sessions.workspace_path',
          'sessions.created_at',
          'sessions.updated_at',
          'session_meta.owner_id',
          'session_meta.kind',
          'session_meta.parent_session_id',
          'session_meta.target_uri',
          'session_meta.archived',
          'session_meta.pinned',
          'session_meta.unread',
          'session_meta.metadata_json',
        ])
        .$if(workspacePath !== undefined, (qb) => qb.where('sessions.workspace_path', '=', workspacePath!))
        .$if(ownerId !== undefined, (qb) =>
          qb.where(sql<boolean>`coalesce(session_meta.owner_id, ${LOCAL_SESSION_OWNER}) = ${ownerId!}`),
        )
        .$if(kind !== undefined, (qb) => qb.where(sql<boolean>`coalesce(session_meta.kind, 'chat') = ${kind!}`))
        .$if(parentSessionId !== undefined, (qb) =>
          qb.where(sql<boolean>`coalesce(session_meta.parent_session_id, '') = ${parentSessionId!}`),
        )
        .orderBy(sql`coalesce(session_meta.pinned, 0)`, 'desc')
        .orderBy('sessions.updated_at', 'desc')
        .orderBy('sessions.id')
        .limit(limit)
        .offset(offset)
        .execute();
      return rows.map(toSession);
    },

    async searchSessions({ query, workspacePath, ownerId, kind, limit = DEFAULT_LIMIT }) {
      const trimmed = query.trim();
      if (!trimmed) return this.listSessions({ limit, workspacePath, ownerId, kind });
      const escaped = trimmed.replaceAll(/[\\%_]/g, (c) => `\\${c}`);
      const pattern = `%${escaped}%`;

      if (!hasMeta) {
        const rows = await db
          .selectFrom('sessions')
          .selectAll()
          .$if(workspacePath !== undefined, (q) => q.where('workspace_path', '=', workspacePath!))
          .where((eb) =>
            eb.or([
              sql<boolean>`sessions.title like ${pattern} escape '\\'`,
              eb.exists(
                eb
                  .selectFrom('messages')
                  .select('messages.id')
                  .whereRef('messages.session_id', '=', 'sessions.id')
                  .where(sql<boolean>`messages.payload_json like ${pattern} escape '\\'`),
              ),
            ]),
          )
          .orderBy('updated_at', 'desc')
          .orderBy('id')
          .limit(limit)
          .execute();
        return rows.map(toSession);
      }

      const rows = await db
        .selectFrom('sessions')
        .leftJoin('session_meta', 'session_meta.session_id', 'sessions.id')
        .select([
          'sessions.id',
          'sessions.title',
          'sessions.workspace_path',
          'sessions.created_at',
          'sessions.updated_at',
          'session_meta.owner_id',
          'session_meta.kind',
          'session_meta.parent_session_id',
          'session_meta.target_uri',
          'session_meta.archived',
          'session_meta.pinned',
          'session_meta.unread',
          'session_meta.metadata_json',
        ])
        .$if(workspacePath !== undefined, (q) => q.where('sessions.workspace_path', '=', workspacePath!))
        .$if(ownerId !== undefined, (q) =>
          q.where(sql<boolean>`coalesce(session_meta.owner_id, ${LOCAL_SESSION_OWNER}) = ${ownerId!}`),
        )
        .$if(kind !== undefined, (q) => q.where(sql<boolean>`coalesce(session_meta.kind, 'chat') = ${kind!}`))
        .where((eb) =>
          eb.or([
            sql<boolean>`sessions.title like ${pattern} escape '\\'`,
            eb.exists(
              eb
                .selectFrom('messages')
                .select('messages.id')
                .whereRef('messages.session_id', '=', 'sessions.id')
                .where(sql<boolean>`messages.payload_json like ${pattern} escape '\\'`),
            ),
          ]),
        )
        .orderBy(sql`coalesce(session_meta.pinned, 0)`, 'desc')
        .orderBy('sessions.updated_at', 'desc')
        .orderBy('sessions.id')
        .limit(limit)
        .execute();
      return rows.map(toSession);
    },

    async renameSession(id, title) {
      const result = await db.updateTable('sessions').set({ title }).where('id', '=', id).executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async updateSession(id, patch) {
      const hasTitle = patch.title !== undefined;
      const metaPatch: Partial<Omit<SessionMetaTable, 'session_id'>> = {};
      if (hasMeta) {
        if (patch.archived !== undefined) metaPatch.archived = patch.archived ? 1 : 0;
        if (patch.pinned !== undefined) metaPatch.pinned = patch.pinned ? 1 : 0;
        if (patch.unread !== undefined) metaPatch.unread = patch.unread ? 1 : 0;
        if (patch.targetUri !== undefined) metaPatch.target_uri = patch.targetUri;
        if (patch.metadata !== undefined) metaPatch.metadata_json = JSON.stringify(patch.metadata);
      }
      const hasMetaPatch = Object.keys(metaPatch).length > 0;
      if (!hasTitle && !hasMetaPatch) return false;

      return db.transaction().execute(async (trx) => {
        const exists = await trx.selectFrom('sessions').select('id').where('id', '=', id).executeTakeFirst();
        if (!exists) return false;
        if (hasTitle) {
          await trx.updateTable('sessions').set({ title: patch.title! }).where('id', '=', id).execute();
        }
        if (hasMetaPatch) {
          await trx
            .insertInto('session_meta')
            .values({
              session_id: id,
              owner_id: LOCAL_SESSION_OWNER,
              kind: 'chat',
              parent_session_id: '',
              target_uri: patch.targetUri ?? '',
              archived: patch.archived ? 1 : 0,
              pinned: patch.pinned ? 1 : 0,
              unread: patch.unread ? 1 : 0,
              metadata_json: patch.metadata !== undefined ? JSON.stringify(patch.metadata) : '{}',
            })
            .onConflict((oc) => oc.column('session_id').doUpdateSet(metaPatch))
            .execute();
        }
        return true;
      });
    },

    async changeOwner(from, to) {
      if (!hasMeta || from === to) return 0;
      const result = await db.updateTable('session_meta').set({ owner_id: to }).where('owner_id', '=', from).executeTakeFirst();
      return Number(result.numUpdatedRows);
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
