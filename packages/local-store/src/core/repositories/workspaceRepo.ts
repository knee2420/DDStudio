import type { Kysely, Updateable } from 'kysely';
import type { WorkspaceRepo } from '../contracts';
import type { LocalStoreDatabase, WorkspaceSnapshotsTable } from '../schemaTypes';

export function createWorkspaceRepo(db: Kysely<LocalStoreDatabase>, now: () => number): WorkspaceRepo {
  const save = async (workspaceId: string, patch: Updateable<WorkspaceSnapshotsTable>) => {
    const changed = { ...patch, updated_at: now() };
    await db
      .insertInto('workspace_snapshots')
      .values({ workspace_id: workspaceId, layout_json: '', recent_documents_json: '[]', ...changed })
      .onConflict((c) => c.column('workspace_id').doUpdateSet(changed))
      .execute();
  };

  return {
    async get(workspaceId) {
      const row = await db.selectFrom('workspace_snapshots').selectAll().where('workspace_id', '=', workspaceId).executeTakeFirst();
      if (!row) return null;
      return {
        workspaceId: row.workspace_id,
        // 레이아웃보다 최근 문서가 먼저 저장되면 레이아웃 칸은 비어 있다
        layoutJson: row.layout_json || null,
        recentDocuments: JSON.parse(row.recent_documents_json) as string[],
        updatedAt: row.updated_at,
      };
    },
    saveLayout: (workspaceId, layoutJson) => save(workspaceId, { layout_json: layoutJson }),
    saveRecentDocuments: (workspaceId, documentIds) => save(workspaceId, { recent_documents_json: JSON.stringify(documentIds) }),
  };
}
