import type { MessageRole, RecordKey, RecordTable, StoreTable, TaskRunStatus, TaskStatus } from './schemaTypes';

export interface Session {
  id: string;
  title: string;
  workspacePath: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Message {
  id: string;
  sessionId: string;
  role: MessageRole;
  payload: unknown;
  createdAt: number;
}

export interface ConversationRepo {
  createSession(input: { id: string; title: string; workspacePath?: string | null }): Promise<Session>;
  /** 최근에 바뀐 순서 */
  listSessions(options?: { limit?: number; offset?: number; /** 이 작업 폴더의 것만 */ workspacePath?: string }): Promise<Session[]>;
  /** 목록 순서(최근에 바뀐 순서)는 그대로 둔다. 없는 세션이면 false */
  renameSession(id: string, title: string): Promise<boolean>;
  /** 메시지도 함께 지워진다. 없는 세션이면 false */
  deleteSession(id: string): Promise<boolean>;
  appendMessage(input: { id: string; sessionId: string; role: MessageRole; payload: unknown }): Promise<Message>;
  /** 오래된 순서 */
  listMessages(sessionId: string, options?: { limit?: number; offset?: number }): Promise<Message[]>;
}

export interface Task {
  id: string;
  kind: string;
  payload: unknown;
  status: TaskStatus;
  /** 지금까지 선점된 횟수 */
  attempts: number;
  maxAttempts: number;
  idempotencyKey: string | null;
  runAt: number;
  leaseExpiresAt: number | null;
  /** 마지막 실패 이유 */
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface TaskRun {
  id: string;
  taskId: string;
  attempt: number;
  status: TaskRunStatus;
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
}

/** 선점한 작업을 가리키는 표. claimNext가 준 Task를 그대로 넘기면 된다 */
export type TaskClaim = Pick<Task, 'id' | 'attempts'>;

/**
 * 영속 작업 대기열. 작업은 최소 한 번 실행된다: 앱이 실행 도중 꺼지면 다시 실행될 수 있으므로
 * 처리기는 같은 작업을 두 번 받아도 괜찮아야 한다.
 */
export interface TaskRepo {
  /** 같은 idempotencyKey가 이미 있으면(끝난 작업이라도) 새로 넣지 않고 기존 작업을 준다 */
  enqueue(input: {
    id: string;
    kind: string;
    payload: unknown;
    /** 이 시각 전에는 실행하지 않는다. 기본값은 지금 */
    runAt?: number;
    /** 기본값 3 */
    maxAttempts?: number;
    idempotencyKey?: string;
  }): Promise<{ task: Task; created: boolean }>;
  /** 실행할 때가 된 작업 하나를 선점한다. 없으면 null */
  claimNext(options: { leaseMs: number; kinds?: readonly string[] }): Promise<Task | null>;
  /** 오래 걸리는 작업의 선점을 늘린다. 선점을 잃었으면 false이고, 처리기는 멈춰야 한다 */
  extendLease(claim: TaskClaim, leaseMs: number): Promise<boolean>;
  /** 선점을 잃었으면(만료 회수·취소) 아무것도 바꾸지 않고 false */
  complete(claim: TaskClaim): Promise<boolean>;
  /** 횟수가 남았으면 간격을 늘려 가며 다시 대기시키고, 아니면 failed로 끝낸다. 선점을 잃었으면 null */
  fail(claim: TaskClaim, error: string, options?: { retry?: boolean; retryAt?: number }): Promise<Task | null>;
  /** 대기·실행 중인 작업을 취소한다. 이미 끝났거나 없으면 false */
  cancel(id: string): Promise<boolean>;
  /**
   * 결과 없이 멈춘 running 작업을 거둬들여 다시 대기시키거나, 횟수를 다 썼으면 failed로 끝낸다.
   * - all: 앱을 시작할 때, 작업을 돌리기 전에 한 번
   * - expired: 실행 중에 주기적으로. 선점이 만료된 것만
   */
  recover(scope: 'all' | 'expired'): Promise<{ requeued: number; failed: number }>;
  get(id: string): Promise<Task | null>;
  /** 최근에 넣은 순서 */
  list(options?: { status?: TaskStatus; limit?: number; offset?: number }): Promise<Task[]>;
  /** 실행한 순서 */
  listRuns(taskId: string): Promise<TaskRun[]>;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  /** 아직 저장한 배치가 없으면 null */
  layoutJson: string | null;
  recentDocuments: string[];
  updatedAt: number;
}

/** 앱을 다시 켰을 때 되살릴 화면 상태. 내용은 해석하지 않으며, 검증과 복구는 화면 쪽이 한다. */
export interface WorkspaceRepo {
  get(workspaceId: string): Promise<WorkspaceSnapshot | null>;
  /** 최근 문서는 건드리지 않는다 */
  saveLayout(workspaceId: string, layoutJson: string): Promise<void>;
  /** 최근 순서대로 통째로 바꾼다. 배치는 건드리지 않는다 */
  saveRecentDocuments(workspaceId: string, documentIds: readonly string[]): Promise<void>;
}

export interface RecordFilter<T extends RecordTable> {
  ids?: readonly string[];
  workspaceId?: string;
  keys?: Partial<Record<RecordKey<T>, string>>;
  /** 최근에 넣은 것부터 이만큼. 돌려주는 차례는 넣은 순서 그대로 */
  latest?: number;
}

export interface RecordInput<T extends RecordTable> {
  id: string;
  workspaceId: string;
  keys: Record<RecordKey<T>, string | null>;
  body: unknown;
}

/** 번호 하나에 내용 하나. 모든 기록 표가 같은 모양이라 표를 더해도 코드가 늘지 않는다 */
export interface RecordRepo<T extends RecordTable> {
  /** 있으면 바꾸고 없으면 넣는다. 여럿이면 모두 되거나 모두 안 된다 */
  put(...records: readonly RecordInput<T>[]): Promise<void>;
  get(id: string): Promise<unknown | null>;
  /** 넣은 순서 */
  list(filter?: RecordFilter<T>): Promise<unknown[]>;
  /** 지운 수. 아무 조건도 주지 않으면 지우지 않는다 */
  remove(filter: RecordFilter<T>): Promise<number>;
}
export type RecordRepos = { readonly [T in RecordTable]: RecordRepo<T> };

export interface PieceInput {
  id: string;
  sourceId: string;
  page: number | null;
  text: string;
  body: unknown;
}

/** 자료의 글 조각과 찾기 색인 */
export interface PieceRepo {
  /** 그 자료의 조각을 바꾼다. pages를 주면 그 쪽의 것만 */
  replace(sourceId: string, pieces: readonly PieceInput[], pages?: readonly number[]): Promise<void>;
  put(piece: PieceInput): Promise<void>;
  get(ids: readonly string[]): Promise<unknown[]>;
  /** 문서에 나온 순서 */
  list(sourceId: string, options?: { page?: number }): Promise<unknown[]>;
  /** 낱말 가운데 하나라도 든 조각 */
  search(options: { terms: readonly string[]; sourceIds: readonly string[]; limit?: number }): Promise<{ pieces: unknown[]; total: number }>;
}

export interface IndexEntry {
  path: string;
  /** 찾을 때 쓰는 조각. 넣는 쪽이 자른다. 빈칸이 들면 안 된다 */
  terms: readonly string[];
  /** 그대로 돌려줄 내용 */
  body: unknown;
}

/** 작업 폴더의 파일에서 뽑아 둔 색인. 본문은 담지 않는다 */
export interface IndexRepo {
  load(workspaceId: string): Promise<unknown[]>;
  /** 같은 경로의 것은 바꾼다 */
  put(workspaceId: string, entries: readonly IndexEntry[]): Promise<void>;
  remove(workspaceId: string, paths: readonly string[]): Promise<void>;
  /** 조각이 모두 든 파일의 경로 */
  find(workspaceId: string, terms: readonly string[]): Promise<string[]>;
  /** 그 작업 폴더의 것을 모두 지운다 */
  clear(workspaceId: string): Promise<void>;
}

export interface StoreOverview {
  dbPath: string;
  sqliteVersion: string;
  journalMode: string;
  foreignKeys: boolean;
  sizeBytes: number;
  appliedMigrations: string[];
  rowCounts: Record<StoreTable, number>;
}

/** 개발·진단 화면용 읽기 전용 조회 */
export interface StoreDiagnostics {
  overview(): StoreOverview;
  readTable(table: StoreTable, limit?: number): Record<string, unknown>[];
  /** 문제가 없으면 빈 배열 */
  checkIntegrity(): string[];
}

export interface OpenLocalStoreOptions {
  /** 파일 경로 또는 ":memory:" */
  dbPath: string;
  /** 마이그레이션 전 자동 백업과 backup()이 쓰는 폴더. 파일 DB에는 꼭 필요하다 */
  backupDir?: string;
  /** 기본값 true. ":memory:"에는 적용되지 않는다 */
  pragmaWal?: boolean;
}

export interface LocalStore {
  readonly conversations: ConversationRepo;
  readonly tasks: TaskRepo;
  readonly workspaces: WorkspaceRepo;
  readonly records: RecordRepos;
  readonly pieces: PieceRepo;
  readonly index: IndexRepo;
  readonly diagnostics: StoreDiagnostics;
  /** 이번에 열면서 만든 마이그레이션 전 백업 파일. 없으면 null */
  readonly preMigrationBackup: string | null;
  /** 검사까지 마친 백업 파일의 경로를 돌려준다 */
  backup(): Promise<string>;
  close(): Promise<void>;
}
