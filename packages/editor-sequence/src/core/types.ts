/** 아웃라인의 줄 하나. editor-outline의 OutlineNode를 그대로 넣을 수 있다. */
export interface SequenceNode {
  id: string;
  text: string;
  children: SequenceNode[];
  note?: string;
  /** 묶음에서는 「빼고 보기」를 뜻한다 */
  isCompleted?: boolean;
  /** 지웠다가 되살린 줄이면, 원래 줄의 id */
  versionOf?: string;
  createdAt?: number;
  updatedAt?: number;
  /** history의 지금 버전 줄에만. 이 버전을 시작할 때의 세로줄과 순서 */
  base?: SequenceNode[];
  /** history의 끝난 버전 줄에만. 앞 버전으로 되돌리는 데 드는 것 */
  undo?: Undo;
  /** history의 끝난 버전 줄에만. 그 버전을 시작한 때 */
  startedAt?: number;
}

export interface Undo {
  /** 줄 id마다 앞 버전의 내용 */
  nodes: Record<string, Pick<SequenceNode, 'text' | 'note' | 'isCompleted'>>;
  /** 줄 id마다 앞 버전의 하위 줄 id. 맨 위는 '' */
  children: Record<string, string[]>;
}

export interface NewNode {
  text: string;
  note?: string;
  isCompleted?: boolean;
  versionOf?: string;
  base?: SequenceNode[];
  undo?: Undo;
  startedAt?: number;
  children?: NewNode[];
}

/** 줄을 고치는 요청. editor-outline의 TreePatchRequest 가운데 쓰는 것만 적었다. */
export type SequenceRequest =
  | { op: 'replace'; id: string; text: string }
  | { op: 'complete' | 'uncomplete'; id: string }
  /** inside면 맨 앞 자식으로 */
  | { op: 'insert_after'; targetId: string; items: NewNode[]; inside?: boolean }
  /** 맨 앞 자식으로. inside: false면 바로 뒤 형제로 */
  | { op: 'move'; ids: string[]; under: string; inside?: boolean }
  | { op: 'delete'; id: string; recursively?: boolean }
  | { op: 'set_note'; id: string; note?: string };

/** 그림판이 문서를 읽고 고치는 창구. 앱이 채운다. */
export interface SequencePort {
  /** 바뀌지 않았으면 같은 배열을 돌려준다 */
  getRoots: () => SequenceNode[];
  subscribe: (listener: () => void) => () => void;
  /** 새로 생긴 맨 위 줄의 id를 돌려준다. 한 번 부른 것은 한 번에 되돌아간다 */
  apply: (requests: SequenceRequest[]) => string[];
  /** 안에서 여러 번 고쳐도 한 번에 되돌아간다 */
  batch: (change: () => void) => void;
  undo: () => void;
  redo: () => void;
}

export type Decision = 'accepted' | 'rejected';

/** 두 모습을 견준 결과. 줄은 id로 잇는다 */
export interface Review {
  changes: { id: string; kind: 'added' | 'removed' | 'modified' | 'moved' }[];
  /** 고른 줄을 앞의 모습으로 되돌린 것. 하나만 되돌릴 수 없으면 얽힌 줄도 함께 되돌린다 */
  undo: (ids: readonly string[] | 'all') => SequenceNode[];
}

/** 버전을 견주고 정하는 창구. 앱이 version-control을 이어 채운다 */
export interface ReviewPort {
  /** 견줄 수 없으면 null */
  compare: (before: SequenceNode[], after: SequenceNode[]) => Review | null;
  /** 수락한 변경의 표. 앱이 기억해 둔다 */
  loadAccepted: () => string[];
  saveAccepted: (marks: string[]) => void;
}

export interface Lane {
  /** 「세로줄」에 적지 않고 화살표에만 나온 이름이면 null */
  id: string | null;
  name: string;
  /** 펼친 원문에만 나온다. 이 그림의 것이 아니다 */
  isBorrowed?: boolean;
}

interface Base {
  id: string;
  note: string;
}

export interface Arrow extends Base {
  kind: 'arrow';
  from: string;
  to: string;
  label: string;
  /** contract나 command의 이름 */
  name: string;
  /** 아래에 달린 줄. 그림에는 그리지 않는다 */
  details: string[];
}

export interface Group extends Base {
  kind: 'group';
  label: string;
  off: boolean;
  items: Item[];
}

export interface Comment extends Base {
  kind: 'comment';
  label: string;
}

/** 원문을 부르며 주고받는 것과, 부르는 곳에서만 다른 것 */
export interface Line {
  id: string;
  field: 'give' | 'take' | 'only';
  text: string;
}

/** 다른 파일에 적은 흐름을 불러 쓰는 자리 */
export interface Call extends Base {
  kind: 'call';
  /** 적을 때의 원문 이름 */
  label: string;
  /** 원문 문서의 id. 아직 잇지 않았으면 '' */
  ref: string;
  lines: Line[];
}

export type Item = Arrow | Group | Comment | Call;

export interface Sequence {
  lanesId: string;
  stepsId: string;
  lanes: Lane[];
  items: Item[];
  /** 「부르는 법」. 있으면 다른 그림이 불러 쓰는 공통 원문이다 */
  uses: { id: string; lines: Line[] } | null;
}

export interface LibraryFile {
  /** 문서의 id */
  id: string;
  name: string;
  folder: string;
  /** 시퀀스 다이어그램이 아니면 null */
  sequence: Sequence | null;
}

/** 서로 불러 쓸 수 있는 파일들. 앱이 채운다 */
export interface LibraryPort {
  /** 지금 그림의 문서 id */
  own: string;
  /** 바뀌지 않았으면 같은 배열을 돌려준다 */
  getFiles: () => readonly LibraryFile[];
  subscribe: (listener: () => void) => () => void;
  /** 그 파일을 연다. rowId는 거기서 보일 줄, from은 이 그림에서 누른 줄. 돌아올 때 그 줄을 보인다 */
  open: (id: string, at?: { rowId?: string; from?: string }) => void;
}
