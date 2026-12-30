import type { Generated } from 'kysely';

// 테이블의 Kysely 타입. 시각은 모두 epoch ms, *_json은 JSON 문자열이다.

export interface SessionsTable {
  id: string;
  title: string;
  workspace_path: string | null;
  created_at: number;
  updated_at: number;
}

export interface SessionMetaTable {
  session_id: string;
  owner_id: string;
  kind: string;
  parent_session_id: string;
  target_uri: string;
  archived: number;
  pinned: number;
  unread: number;
  metadata_json: string;
}

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export interface MessagesTable {
  id: string;
  session_id: string;
  role: MessageRole;
  payload_json: string;
  created_at: number;
}

export interface ApprovalsTable {
  id: string;
  session_id: string | null;
  requester: string;
  target: string;
  decision: 'approved' | 'rejected';
  reason: string | null;
  created_at: number;
}

export type TaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface TasksTable {
  id: string;
  kind: string;
  payload_json: string;
  status: TaskStatus;
  attempts: number;
  max_attempts: number;
  /** 같은 작업을 두 번 넣지 못하게 막는 키 */
  idempotency_key: string | null;
  run_at: number;
  /** running 작업의 선점 만료 시각 */
  lease_expires_at: number | null;
  error: string | null;
  created_at: number;
  updated_at: number;
}

/** interrupted: 앱이 꺼지거나 선점이 만료되어 결과를 모르는 실행 */
export type TaskRunStatus = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';

export interface TaskRunsTable {
  id: string;
  task_id: string;
  attempt: number;
  status: TaskRunStatus;
  error: string | null;
  started_at: number;
  finished_at: number | null;
}

export interface WorkspaceSnapshotsTable {
  workspace_id: string;
  /** workspace-layout이 만든 문자열 그대로. 검증·복구도 workspace-layout이 한다 */
  layout_json: string;
  recent_documents_json: string;
  updated_at: number;
}

/** 앱이 정하는 기록 표. 표 이름 → 찾을 때 쓰는 칸. 나머지 내용은 body_json에 통째로 담고, 모양은 앱이 검사한다 */
export type RecordTables = Readonly<Record<string, readonly string[]>>;

export interface PiecesTable {
  row: Generated<number>;
  id: string;
  source_id: string;
  page: number | null;
  text: string;
  body_json: string;
}

/** 패키지의 저장소가 직접 다루는 표. 기록 표는 앱이 정하므로 여기 없다 */
export interface LocalStoreDatabase {
  pieces: PiecesTable;
  sessions: SessionsTable;
  session_meta: SessionMetaTable;
  messages: MessagesTable;
  approvals: ApprovalsTable;
  tasks: TasksTable;
  task_runs: TaskRunsTable;
  workspace_snapshots: WorkspaceSnapshotsTable;
}

export const BASE_TABLES = [
  'sessions',
  'session_meta',
  'messages',
  'approvals',
  'tasks',
  'task_runs',
  'workspace_snapshots',
  'pieces',
] as const satisfies readonly (keyof LocalStoreDatabase)[];

export const MIGRATION_TABLE = 'meta_migrations';
export const MIGRATION_LOCK_TABLE = 'meta_migrations_lock';
