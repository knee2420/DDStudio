export type AuthorType = 'human' | 'agent';
/** 글은 string, 그림처럼 글이 아닌 파일은 Uint8Array */
export type FileContent = string | Uint8Array;

export interface WorkspaceFile {
  /** 작업 폴더 기준 상대 경로. 구분 글자는 / */
  path: string;
  content: FileContent;
}

/* ── 라이브러리로 하는 계산. adapter가 채워 core에 넣어 준다 ── */

export interface InlineSpan {
  kind: 'same' | 'added' | 'removed';
  text: string;
}
/** 순서를 지키며 같은 것끼리 이은 [앞 번호, 뒤 번호] */
export type AlignedPairs = Array<[number, number]>;
export interface DiffTools {
  align(before: readonly string[], after: readonly string[]): AlignedPairs;
  inline(before: string, after: string): InlineSpan[];
  /** 읽을 수 없으면 null */
  parseYaml(text: string): Record<string, unknown> | null;
  hash(content: FileContent): string;
  merge(local: string[], base: string[], external: string[]): Array<{ same: string[] } | { local: string[]; base: string[]; external: string[] }>;
}

/* ── 체크포인트 ── */

export interface FileMeta {
  path: string;
  kind: 'text' | 'binary';
  hash: string;
  /** 바이트 */
  size: number;
}

/** 무엇을 왜 바꿨는지. 지운 파일에도 남는다 */
export interface Annotation {
  path: string;
  reason: string;
  /** 파일 안의 어디인지: 바뀐 글의 일부, 속성 이름, 아웃라인 노드 id. 없으면 파일 전체 */
  anchor?: string;
}

export interface Checkpoint {
  id: string;
  label: string;
  parentId?: string;
  authorType: AuthorType;
  authorId?: string;
  agentRunId?: string;
  createdAt: number;
  files: Record<string, FileMeta>;
  annotations: Annotation[];
}

/** 체크포인트를 남겨 두는 곳. 앱이 정한다 (메모리, 디스크) */
export interface CheckpointStorage {
  /** 오래된 순서 */
  list(): Promise<Checkpoint[]>;
  save(checkpoint: Checkpoint): Promise<void>;
  remove(id: string): Promise<void>;
  hasContent(hash: string): Promise<boolean>;
  readContent(hash: string): Promise<Uint8Array | null>;
  writeContent(hash: string, bytes: Uint8Array): Promise<void>;
  /** 이 목록에 없는 내용을 지운다 */
  keepContents(hashes: ReadonlySet<string>): Promise<void>;
}

/* ── 파일 단위 비교 ── */

export type FileChangeKind = 'added' | 'modified' | 'deleted' | 'renamed' | 'moved';

export interface FileDiffEntry {
  kind: FileChangeKind;
  path: string;
  /** 이름이 바뀌거나 옮겨진 파일의 옛 경로 */
  oldPath?: string;
  /** 내용도 바뀌었는지. 옮기면서 고칠 수 있다 */
  contentChanged: boolean;
}

export type WorkspaceDiffStats = Record<FileChangeKind, number>;

/* ── 파일 안의 변경 ── */

/**
 * 따로따로 받거나 되돌릴 수 있는 변경 하나.
 * 받는다 = 뒤의 내용을 둔다, 되돌린다 = 앞의 내용으로 돌린다.
 */
export interface ReviewChange {
  /** 파일 안에서 하나뿐이다 */
  id: string;
  kind: 'added' | 'removed' | 'modified' | 'moved' | 'split' | 'merged' | 'format';
  target: 'file' | 'path' | 'property' | 'block' | 'node' | 'value' | 'format';
  /** 목록에 보일 짧은 글 */
  label: string;
  /** 이것을 받으려면 함께 받아야 하는 변경 (새 항목 안에 들어간 새 항목 등) */
  requires: string[];
  /** 고친 쪽이 이 변경에 적어 둔 이유 */
  reason?: string;
}

export interface TextBlock {
  kind: 'paragraph' | 'heading' | 'listItem' | 'quote' | 'code' | 'table' | 'container' | 'html' | 'rule' | 'line';
  /** 줄바꿈을 \n으로 맞춘 글. 뒤의 빈 줄은 빠져 있다 */
  text: string;
  /** 1부터 센 첫 줄과 마지막 줄 */
  startLine: number;
  endLine: number;
}

/** 앞뒤를 나란히 놓은 한 줄. change가 null이면 그대로인 곳 */
export interface TextRow {
  change: string | null;
  before: TextBlock | null;
  after: TextBlock | null;
}

export interface PropertyRow {
  change: string | null;
  key: string;
  before?: unknown;
  after?: unknown;
}

export interface OutlineNode {
  id: string;
  text: string;
  children?: OutlineNode[];
  nodeType?: string;
  isCompleted?: boolean;
  [field: string]: unknown;
}

export interface OutlineRow {
  change: string | null;
  id: string;
  depth: number;
  before: OutlineNode | null;
  after: OutlineNode | null;
  /** 자리가 바뀌었으면 원래 부모의 글. 맨 위였으면 '' */
  movedFrom?: string;
}

export interface JsonRow {
  change: string;
  path: Array<string | number>;
  /** 없던 값이면 빠져 있다 */
  before?: { value: unknown };
  after?: { value: unknown };
}

export type ReviewBody =
  | { type: 'document' | 'text'; before: string; after: string; rows: TextRow[]; properties: PropertyRow[]; inline: DiffTools['inline'] }
  | { type: 'outline'; rows: OutlineRow[]; inline: DiffTools['inline'] }
  | { type: 'json'; rows: JsonRow[] }
  | { type: 'binary'; before: Uint8Array | null; after: Uint8Array | null };

export interface FileReview {
  entry: FileDiffEntry;
  before: FileContent | null;
  after: FileContent | null;
  changes: ReviewChange[];
  body: ReviewBody;
  /** 파일 전체에 적힌 이유 */
  reason?: string;
  /** 이번 변경으로 새로 끊어진 링크 */
  brokenLinks: string[];
  /** 되돌릴 변경을 빼고 만든 최종 내용. 파일 자체의 추가·삭제는 여기서 다루지 않는다 */
  compose(rejected: ReadonlySet<string>): FileContent;
}

/* ── 병합 ── */

export type MergeRegion = { type: 'merged'; lines: string[] } | { type: 'conflict'; id: string; base: string[]; local: string[]; external: string[] };
export interface MergeResult {
  path: string;
  regions: MergeRegion[];
  /** 충돌이 없으면 합친 글, 있으면 null */
  text: string | null;
  eol: string;
}
export type MergeChoice = 'local' | 'external' | 'both' | 'base' | { text: string };

/* ── 파일에 반영 ── */

/** 작업 폴더. 앱이 filesystem 등으로 이어 준다 */
export interface WorkspaceHost {
  list(): Promise<string[]>;
  /** 없으면 null */
  read(path: string): Promise<FileContent | null>;
  /** 지금 내용이 expected와 다르면 쓰지 말고 던져야 한다. null은 아직 없어야 한다는 뜻 */
  write(path: string, content: FileContent, expected: FileContent | null): Promise<void>;
  remove(path: string): Promise<void>;
  /** 받는 자리는 비어 있다 */
  move(from: string, to: string): Promise<void>;
}

/** expected는 고치기 전에 있어야 할 내용. 다르면 그사이 누가 고친 것이다 */
export type FileOperation =
  | { type: 'write'; path: string; content: FileContent; expected: FileContent | null }
  | { type: 'delete'; path: string; expected: FileContent }
  | { type: 'move'; from: string; to: string; content: FileContent; expected: FileContent };

export interface OperationConflict {
  operation: FileOperation;
  path: string;
  /** changed: 그사이 내용이 바뀜, missing: 그사이 없어짐, occupied: 쓸 자리에 다른 파일이 생김 */
  reason: 'changed' | 'missing' | 'occupied';
  current: FileContent | null;
  /** 글이면 줄마다 골라 풀 수 있다 */
  merge?: MergeResult;
}

export interface PreparedOperations {
  operations: FileOperation[];
  conflicts: OperationConflict[];
  /** 그사이 바뀐 내용과 저절로 합쳐진 파일 */
  mergedPaths: string[];
}

export type ApplyResult = { ok: true; changedPaths: string[] } | { ok: false; error: string; /** 원래대로 돌려놓지 못한 파일 */ notRolledBack: string[] };
