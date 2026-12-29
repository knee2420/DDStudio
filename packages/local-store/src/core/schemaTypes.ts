import type { Generated } from 'kysely';

// 테이블의 Kysely 타입. 시각은 모두 epoch ms, *_json은 JSON 문자열이다.

export interface SessionsTable {
  id: string;
  title: string;
  workspace_path: string | null;
  created_at: number;
  updated_at: number;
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

/** 표 이름 → 찾을 때 쓰는 칸. 나머지 내용은 body_json에 통째로 담고, 모양은 앱이 검사한다 */
export const RECORD_TABLES = {
  runs: ['conversation_id', 'status'],
  asks: ['task_id', 'kind'],
  activities: ['task_id'],
  snapshots: ['task_id', 'uri'],
  reviews: ['uri'],
  evaluations: ['task_id'],
  sources: ['uri', 'content_hash'],
  searches: ['task_id', 'claim_id'],
  viewings: ['task_id', 'source_id'],
  mark_sets: ['task_id'],
  marks: ['mark_set_id', 'source_id'],
  links: ['from_id', 'to_id'],
  cards: ['source_id'],
  claims: ['task_id', 'uri'],
  verdicts: ['claim_id'],
  settings: [],
  comments: ['uri'],
  citations: ['source_id'],
  document_sources: ['uri', 'source_id'],
  notes: ['uri'],
  mirrors: ['outline_uri', 'document_uri'],
  checks: ['uri'],
  summaries: ['source_id'],
  ratings: ['conversation_id'],
} as const satisfies Record<string, readonly string[]>;
export type RecordTable = keyof typeof RECORD_TABLES;
export type RecordKey<T extends RecordTable> = (typeof RECORD_TABLES)[T][number];

export type RecordRow = {
  id: string;
  /** 어느 작업 폴더의 것인지. 폴더와 상관없으면 빈 글 */
  workspace_id: string;
  body_json: string;
  created_at: number;
  updated_at: number;
} & Partial<Record<string, string | number | null>>;

export interface PiecesTable {
  row: Generated<number>;
  id: string;
  source_id: string;
  page: number | null;
  text: string;
  body_json: string;
}

export interface LocalStoreDatabase extends Record<RecordTable, RecordRow> {
  pieces: PiecesTable;
  sessions: SessionsTable;
  messages: MessagesTable;
  approvals: ApprovalsTable;
  tasks: TasksTable;
  task_runs: TaskRunsTable;
  workspace_snapshots: WorkspaceSnapshotsTable;
}

export const STORE_TABLES = [
  'sessions',
  'messages',
  'approvals',
  'tasks',
  'task_runs',
  'workspace_snapshots',
  'pieces',
  ...(Object.keys(RECORD_TABLES) as RecordTable[]),
] as const satisfies readonly (keyof LocalStoreDatabase)[];

export type StoreTable = (typeof STORE_TABLES)[number];

export const MIGRATION_TABLE = 'meta_migrations';
export const MIGRATION_LOCK_TABLE = 'meta_migrations_lock';
