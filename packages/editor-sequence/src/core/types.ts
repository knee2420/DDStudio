/** 아웃라인의 줄 하나. editor-outline의 OutlineNode를 그대로 넣을 수 있다. */
export interface SequenceNode {
  id: string;
  text: string;
  children: SequenceNode[];
  note?: string;
  /** 묶음에서는 「빼고 보기」를 뜻한다 */
  isCompleted?: boolean;
  /** history에 베껴 둔 줄이거나 지웠다가 되살린 줄이면, 원래 줄의 id */
  versionOf?: string;
  createdAt?: number;
}

export interface NewNode {
  text: string;
  note?: string;
  isCompleted?: boolean;
  versionOf?: string;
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
  /** 고른 줄을 정한다. 얽힌 줄도 함께 정해진다. nodes는 거절한 것을 되돌린 모습 */
  decide: (ids: readonly string[] | 'all', decision: Decision) => { ids: string[]; nodes: SequenceNode[] };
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

export type Item = Arrow | Group | Comment;

export interface Sequence {
  lanesId: string;
  stepsId: string;
  lanes: Lane[];
  items: Item[];
}
