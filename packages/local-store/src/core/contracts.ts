import type { MessageRole, StoreTable, TaskRunStatus, TaskStatus } from './schemaTypes';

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
  listSessions(options?: { limit?: number; offset?: number }): Promise<Session[]>;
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
  readonly diagnostics: StoreDiagnostics;
  /** 이번에 열면서 만든 마이그레이션 전 백업 파일. 없으면 null */
  readonly preMigrationBackup: string | null;
  /** 검사까지 마친 백업 파일의 경로를 돌려준다 */
  backup(): Promise<string>;
  close(): Promise<void>;
}
