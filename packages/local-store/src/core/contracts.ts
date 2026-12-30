import type { StoreMigrations } from './migrations';
import type { MessageRole, RecordTables, TaskRunStatus, TaskStatus } from './schemaTypes';

/** 소유자를 적지 않은 세션의 소유자 */
export const LOCAL_SESSION_OWNER = 'local';

export interface Session {
  id: string;
  title: string;
  workspacePath: string | null;
  ownerId: string;
  kind: string;
  parentSessionId: string;
  targetUri: string;
  archived: boolean;
  pinned: boolean;
  unread: boolean;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface SessionPatch {
  title?: string;
  archived?: boolean;
  pinned?: boolean;
  unread?: boolean;
  targetUri?: string;
  metadata?: Record<string, unknown>;
}

export interface Message {
  id: string;
  sessionId: string;
  role: MessageRole;
  payload: unknown;
  createdAt: number;
}

export interface ConversationRepo {
  createSession(input: {
    id: string;
    title: string;
    workspacePath?: string | null;
    ownerId?: string;
    kind?: string;
    parentSessionId?: string;
    targetUri?: string;
    archived?: boolean;
    pinned?: boolean;
    unread?: boolean;
    metadata?: Record<string, unknown>;
  }): Promise<Session>;
  /** 없으면 null */
  getSession(id: string): Promise<Session | null>;
  /** 고정 우선 + 최근에 바뀐 순서 */
  listSessions(options?: {
    limit?: number;
    offset?: number;
    /** 이 작업 폴더의 것만 */
    workspacePath?: string;
    /** 이 소유자의 것만 (적지 않은 것은 'local') */
    ownerId?: string;
    /** 특정 세션 유형만 */
    kind?: string;
    /** 부모 세션에 딸린 하위 세션만 */
    parentSessionId?: string;
  }): Promise<Session[]>;
  /** 제목 또는 메시지 본문에서 대소문자 구분 없이 찾는다 */
  searchSessions(options: {
    query: string;
    workspacePath?: string;
    ownerId?: string;
    kind?: string;
    limit?: number;
  }): Promise<Session[]>;
  /** 목록 순서(최근에 바뀐 순서)는 그대로 둔다. 없는 세션이면 false */
  renameSession(id: string, title: string): Promise<boolean>;
  /** 상태·메타(보관·고정·미확인·제목·메타데이터)를 갱신한다. 없는 세션이면 false */
  updateSession(id: string, patch: SessionPatch): Promise<boolean>;
  /** 한 소유자의 세션을 모두 다른 소유자에게 넘긴다. 넘긴 수를 돌려준다 */
  changeOwner(from: string, to: string): Promise<number>;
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
  /** 아직 저장한 레이아웃이 없으면 null */
  layoutJson: string | null;
  recentDocuments: string[];
  updatedAt: number;
}

/** 앱을 다시 켰을 때 되살릴 화면 상태. 내용은 해석하지 않으며, 검증과 복구는 화면 쪽이 한다. */
export interface WorkspaceRepo {
  get(workspaceId: string): Promise<WorkspaceSnapshot | null>;
  /** 최근 문서는 건드리지 않는다 */
  saveLayout(workspaceId: string, layoutJson: string): Promise<void>;
  /** 최근 순서대로 통째로 바꾼다. 레이아웃은 건드리지 않는다 */
  saveRecentDocuments(workspaceId: string, documentIds: readonly string[]): Promise<void>;
}

/** K는 그 표에서 찾을 때 쓰는 칸의 이름 */
export interface RecordFilter<K extends string> {
  ids?: readonly string[];
  workspaceId?: string;
  keys?: Partial<Record<K, string>>;
  /** 최근에 넣은 것부터 이만큼. 돌려주는 차례는 넣은 순서 그대로 */
  latest?: number;
}

export interface RecordInput<K extends string> {
  id: string;
  workspaceId: string;
  keys: Record<K, string | null>;
  body: unknown;
}

/** 번호 하나에 내용 하나. 모든 기록 표가 같은 모양이라 표를 더해도 코드가 늘지 않는다 */
export interface RecordRepo<K extends string> {
  /** 있으면 바꾸고 없으면 넣는다. 여럿이면 모두 되거나 모두 안 된다 */
  put(...records: readonly RecordInput<K>[]): Promise<void>;
  get(id: string): Promise<unknown | null>;
  /** 넣은 순서 */
  list(filter?: RecordFilter<K>): Promise<unknown[]>;
  /** 지운 수. 아무 조건도 주지 않으면 지우지 않는다 */
  remove(filter: RecordFilter<K>): Promise<number>;
}
export type RecordRepos<R extends RecordTables> = { readonly [T in keyof R]: RecordRepo<R[T][number]> };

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

/** 작업 폴더 하나에서 뽑아 둔 색인. 폴더마다 파일이 따로다. 본문은 담지 않는다 */
export interface IndexStore {
  load(): Promise<unknown[]>;
  /** 같은 경로의 것은 바꾼다 */
  put(entries: readonly IndexEntry[]): Promise<void>;
  remove(paths: readonly string[]): Promise<void>;
  /** 조각이 모두 든 파일의 경로 */
  find(terms: readonly string[]): Promise<string[]>;
  close(): void;
}

export interface StoreOverview {
  dbPath: string;
  sqliteVersion: string;
  journalMode: string;
  foreignKeys: boolean;
  sizeBytes: number;
  appliedMigrations: string[];
  rowCounts: Record<string, number>;
}

/** 개발·진단 화면용 읽기 전용 조회 */
export interface StoreDiagnostics {
  overview(): StoreOverview;
  /** `overview`의 rowCounts에 있는 표만 */
  readTable(table: string, limit?: number): Record<string, unknown>[];
  /** 문제가 없으면 빈 배열 */
  checkIntegrity(): string[];
}

export interface OpenLocalStoreOptions<R extends RecordTables = RecordTables> {
  /** 파일 경로 또는 ":memory:" */
  dbPath: string;
  /** 표를 만드는 차례. `baseTables`와 `pieceTables`가 들어 있어야 한다. 한 번 내보낸 이름과 내용은 바꾸지 않는다 */
  migrations: StoreMigrations;
  /** 앱의 기록 표. migrations가 만드는 것과 맞아야 한다 */
  records: R;
  /** 마이그레이션 전 자동 백업과 backup()이 쓰는 폴더. 파일 DB에는 꼭 필요하다 */
  backupDir?: string;
  /** 기본값 true. ":memory:"에는 적용되지 않는다 */
  pragmaWal?: boolean;
}

export interface LocalStore<R extends RecordTables = RecordTables> {
  readonly conversations: ConversationRepo;
  readonly tasks: TaskRepo;
  readonly workspaces: WorkspaceRepo;
  readonly records: RecordRepos<R>;
  readonly pieces: PieceRepo;
  readonly diagnostics: StoreDiagnostics;
  /** 이번에 열면서 만든 마이그레이션 전 백업 파일. 없으면 null */
  readonly preMigrationBackup: string | null;
  /** 검사까지 마친 백업 파일의 경로를 돌려준다 */
  backup(): Promise<string>;
  close(): Promise<void>;
}
