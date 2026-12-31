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
  /** 앞 체크포인트에서 달라진 파일. 앞이 없으면 null */
  changes?: FileDiffEntry[] | null;
}

/** 목록에 보일 만큼만. 파일이 수천 개여도 가볍다 */
export interface CheckpointSummary extends Omit<Checkpoint, 'files'> {
  fileCount: number;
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
  /** 지난번에 읽은 작업 폴더의 지문. 없거나 읽을 수 없으면 null. 둘 다 없는 저장소면 켤 때마다 모두 읽는다 */
  readIndex?(): Promise<IndexedFile[] | null>;
  writeIndex?(files: readonly IndexedFile[]): Promise<void>;
  /** 목록만 가볍게, 오래된 순서. 없으면 list로 대신한다 */
  summaries?(): Promise<CheckpointSummary[]>;
  /** 하나만 읽는다. 없으면 list로 대신한다 */
  get?(id: string): Promise<Checkpoint | null>;
}

/* ── 문서 하나의 버전 ── */

/** 문서 하나의 어느 때 모습 */
export interface DocumentVersion {
  /** 그 문서 안에서 하나뿐이다 */
  id: string;
  label: string;
  createdAt: number;
  /** 그때의 경로 */
  path: string;
  kind: FileMeta['kind'];
  hash: string;
  size: number;
}
export interface DocumentHistory {
  id: string;
  /** 지금의 경로. 그 자리를 다른 문서에 내주었으면 null */
  path: string | null;
  /** 오래된 순서 */
  versions: DocumentVersion[];
}
export interface DocumentStorage {
  list(): Promise<DocumentHistory[]>;
  save(history: DocumentHistory): Promise<void>;
  hasContent(hash: string): Promise<boolean>;
  readContent(hash: string): Promise<Uint8Array | null>;
  writeContent(hash: string, bytes: Uint8Array): Promise<void>;
}

/** 파일의 지문과, 그것을 읽었을 때의 표시 */
export interface IndexedFile extends FileMeta {
  stamp: string;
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
  /** 무엇이 바뀌었는지. file, path, format은 모든 형식이 같이 쓰고 나머지는 형식이 정한다 */
  target: 'file' | 'path' | 'format' | (string & {});
  /** 목록에 보일 짧은 글 */
  label: string;
  /** 이것을 받으려면 함께 받아야 하는 변경 (새 항목 안에 들어간 새 항목 등) */
  requires: string[];
  /** 고친 쪽이 이 변경에 적어 둔 이유 */
  reason?: string;
}

/** 화면에 그릴 자료. 모양은 형식마다 다르고, 화면은 type이 같은 FormatView가 그린다 */
export interface ReviewBody {
  readonly type: string;
}

/** 원문 화면에서 변경의 단추를 붙일 줄. 1부터 센다 */
export interface SourceLine {
  change: string;
  side: 'before' | 'after';
  line: number;
}

export interface FileReview {
  entry: FileDiffEntry;
  before: FileContent | null;
  after: FileContent | null;
  changes: ReviewChange[];
  body: ReviewBody;
  /** 형식의 화면이 스스로 보여 주는 변경을 화면 순서대로 */
  shown: readonly string[];
  /** 원문 화면에서 단추를 붙일 줄 */
  lines: readonly SourceLine[];
  /** 형식이 견준 내용은 같은데 파일은 다르다 (보기 상태, 숨긴 공백) */
  onlyHidden: boolean;
  /** 파일 전체에 적힌 이유 */
  reason?: string;
  /** 이번 변경으로 새로 끊어진 링크 */
  brokenLinks: string[];
  /** 되돌릴 변경을 빼고 만든 최종 내용. 파일 자체의 추가·삭제는 여기서 다루지 않는다 */
  compose(rejected: ReadonlySet<string>): FileContent;
}

/* ── 병합 ── */

export type MergeRegion = { type: 'merged'; lines: string[] } | { type: 'conflict'; id: string; /** 무엇이 겹쳤는지. 형식이 알 때만 */ label?: string; base: string[]; local: string[]; external: string[] };
export interface MergeResult {
  /** 고른 결과가 그 파일 형식으로 읽히는지 */
  isValid(text: string): boolean;
  path: string;
  regions: MergeRegion[];
  /** 충돌이 없으면 합친 글, 있으면 null */
  text: string | null;
  eol: string;
  /** 한쪽은 지웠지만 다른 쪽이 고쳐서 남긴 것 */
  kept?: readonly string[];
}
export type MergeChoice = 'local' | 'external' | 'both' | 'base' | { text: string };

/* ── 파일에 반영 ── */

/** 작업 폴더. 앱이 filesystem 등으로 이어 준다 */
export interface WorkspaceHost {
  list(): Promise<string[]>;
  /** 목록과 함께 주는 파일마다의 표시(크기와 고친 시각). 읽지 않고 알 수 있어야 한다. 표시가 그대로면 다시 읽지 않는다. 없으면 볼 때마다 모두 읽는다. within을 주면 그 파일이나 폴더 아래의 것만 있으면 된다. 더 주어도 된다 */
  stamps?(within?: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /** 없으면 null */
  read(path: string): Promise<FileContent | null>;
  /** 지금 내용이 expected와 다르면 쓰지 말고 던져야 한다. null은 아직 없어야 한다는 뜻 */
  write(path: string, content: FileContent, expected: FileContent | null): Promise<void>;
  remove(path: string): Promise<void>;
  /** 받는 자리는 비어 있다 */
  move(from: string, to: string): Promise<void>;
  /** 폴더째 옮긴다. 목록에 없는 파일과 빈 폴더도 함께 간다. 받는 자리가 있거나 옮길 폴더가 없으면 아무것도 하지 않고 false. 없으면 파일마다 옮기고 옛 폴더는 빈 채로 남는다 */
  moveFolder?(from: string, to: string): Promise<boolean>;
}

/** expected는 고치기 전에 있어야 할 내용. 다르면 그사이 누가 고친 것이다 */
export type FileOperation =
  | { type: 'write'; path: string; content: FileContent; expected: FileContent | null }
  | { type: 'delete'; path: string; expected: FileContent }
  | { type: 'move'; from: string; to: string; content: FileContent; expected: FileContent };

export interface OperationConflict {
  operation: FileOperation;
  path: string;
  /** changed: 그사이 내용이 바뀜, missing: 그사이 없어짐, occupied: 쓸 자리에 다른 파일이 생김, moved: 그사이 다른 곳으로 옮겨짐 */
  reason: 'changed' | 'missing' | 'occupied' | 'moved';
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

export interface FolderMove {
  from: string;
  to: string;
}

/** 원본에서 갈라져 따로 고친 폴더 */
export interface WorkspaceBranch {
  /** 갈라질 때 원본에 있던 모든 파일의 지문 (scan이 준 것) */
  base: ReadonlyMap<string, FileMeta>;
  /** 갈라질 때 담아 간 파일. base의 일부여도 된다 */
  before: readonly WorkspaceFile[];
  /** 그 파일들의 지금 모습 */
  after: readonly WorkspaceFile[];
  /** 지금 있는 폴더. 주면, 비었어도 남아 있는 폴더는 폴더째 옮긴 것으로 보지 않는다 */
  folders?: readonly string[];
}

export interface PreparedMerge extends PreparedOperations {
  /** 폴더째 옮길 수 있는 것. apply에 함께 준다 */
  folders: FolderMove[];
  /** 다른 쪽이 폴더를 옮겨서 따라간 파일 */
  followed: FolderMove[];
}

export type RecoverResult = { ok: true; changedPaths: string[] } | { ok: false; error: string; /** 그사이 고쳐져 손대지 않은 파일 */ conflicts: string[] };

export type ApplyResult = { ok: true; changedPaths: string[] } | { ok: false; error: string; /** 원래대로 돌려놓지 못한 파일 */ notRolledBack: string[] };
