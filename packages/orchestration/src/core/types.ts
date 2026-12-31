/**
 * 맡은 자리. 폴더나 파일의 경로이고, 폴더면 그 아래를 모두 맡는다. 빈 글은 전체다.
 * edit은 안의 것을 고친다. 자리가 겹쳐도 함께 돌고, 겹친 곳은 합칠 때 본다.
 * whole은 폴더째 옮기거나 지운다. 겹치는 일과는 함께 돌지 않는다.
 */
export interface Area {
  path: string;
  mode: 'edit' | 'whole';
}

export interface Limits {
  /** 실제로 일한 시간. 자리를 내놓고 기다린 시간은 세지 않는다 */
  timeMs?: number;
  /** 이름마다의 양 (토큰, 비용, 부른 횟수). context.spend로 알린 것을 더한다 */
  spend?: Record<string, number>;
}

/** 할 일 하나. 저장하고 다른 프로세스로 보낼 수 있게 함수를 담지 않는다 */
export interface StepSpec {
  id: string;
  title?: string;
  /** 어떤 일인지. 뜻은 run이 안다 */
  kind: string;
  input?: unknown;
  /** 이것들이 끝나야 시작한다. 결과를 받는다 */
  after?: string[];
  /** 앞의 것이 실패해도 시작한다. 된 것만 모아 정리하는 일에 쓴다 */
  evenIfFailed?: boolean;
  /** 앞의 결과를 보고 갈라진다. 맞지 않으면 하지 않고 지나간다. step은 after에 있어야 한다 */
  when?: { step: string; /** 결과 안의 칸. 없으면 결과 전체 */ field?: string; is: unknown } | { step: string; field?: string; isNot: unknown };
  /** 읽는 자리 */
  reads?: string[];
  /** 고치는 자리. 적으면 작업 공간을 따로 받는다 */
  writes?: Area[];
  limits?: Limits;
  /** 두 번 하면 안 되는 일. 하던 도중 앱이 꺼지면 다시 하지 않고 실패로 남긴다 */
  once?: boolean;
}

export interface Plan {
  steps: StepSpec[];
  /** 한꺼번에 도는 수. 기본값 4 */
  maxRunning?: number;
  /** 모두 더한 한도 */
  limits?: Limits;
}

export interface PlanIssue {
  code: 'bad_id' | 'duplicate_id' | 'unknown_step' | 'cycle' | 'bad_condition' | 'bad_area' | 'bad_limit' | 'over_run_limit' | 'not_json' | 'no_workspaces' | 'too_many' | 'already_started';
  stepId: string | null;
  message: string;
}

export type StepStatus =
  | 'waiting'
  | 'running'
  /** 고친 것을 합치는 중 */
  | 'merging'
  /** 겹친 곳이 있어 어떻게 할지 기다린다 */
  | 'conflict'
  | 'done'
  /** 조건에 맞지 않아 하지 않았다 */
  | 'bypassed'
  | 'failed'
  /** 앞의 것이 안 되어 하지 못했다 */
  | 'blocked'
  | 'cancelled';

/** stopped: 새 일을 시작하지 않고 멈췄다. 남은 것을 이어서 할 수 있다 */
export type RunStatus = 'running' | 'done' | 'partial' | 'failed' | 'stopped' | 'cancelled';

export interface StepFailure {
  /** 이 패키지가 쓰는 것: cancelled, over_limit, out_of_area, conflict, interrupted, bad_result, not_saved, failed */
  code: string;
  message: string;
  detail?: unknown;
}

export interface Conflict {
  path: string;
  /** 무엇이 겹쳤는지. 이름은 작업 공간이 정한다 (같은 줄, 같은 이름, 지운 것을 고침) */
  kind: string;
  message: string;
  detail?: unknown;
}

export interface StepState {
  id: string;
  status: StepStatus;
  /** 왜 아직 시작하지 않는지 */
  waitingFor: { what: 'steps' | 'seat' | 'area'; steps: string[] } | null;
  /** 시작한 횟수. 겹쳐서 다시 하면 늘어난다 */
  attempts: number;
  /** 지금 맡은 자리. 도중에 넓히면 늘어난다 */
  writes: Area[];
  workspaceId: string | null;
  result?: unknown;
  failure: StepFailure | null;
  conflicts: Conflict[];
  /** 합쳐서 실제로 바뀐 것 */
  changed: Change[];
  spent: Record<string, number>;
  timeMs: number;
  /** 도중에 더한 일이면 누가 더했는지 */
  addedBy: string | null;
  startedAt: number | null;
  finishedAt: number | null;
}

/** 디스크에 적는 모양. 이것만 있으면 이어서 할 수 있다 */
export interface RunState {
  v: 1;
  id: string;
  status: RunStatus;
  /** 멈추거나 끝난 까닭 */
  failure: StepFailure | null;
  plan: Plan;
  steps: StepState[];
  spent: Record<string, number>;
  timeMs: number;
}

/** 일을 맡길 때 건네는 것. 그대로 다른 프로세스로 보낼 수 있다 */
export interface StepOrder {
  runId: string;
  stepId: string;
  title: string;
  kind: string;
  input: unknown;
  /** after에 적은 것들의 결과. 적은 차례대로 */
  before: { stepId: string; title: string; status: StepStatus; result?: unknown; failure: StepFailure | null }[];
  reads: string[];
  writes: Area[];
  /** 고치는 일만 받는다. 여기에만 써야 한다 */
  workspaceId: string | null;
  /** 1부터 */
  attempt: number;
  /** 겹쳐서 다시 하는 것이면 지난번에 겹친 곳 */
  conflicts: Conflict[];
}

export interface StepContext {
  /** 멈춤, 한도, 취소. 울리면 하던 일을 멈추고 끝나야 한다 */
  signal: AbortSignal;
  /** 쓴 양을 알린다. 한도를 넘으면 signal이 울린다 */
  spend: (amounts: Record<string, number>) => void;
  report: (detail: unknown) => void;
  /** 자리를 내놓고 기다린다. 사람의 답이나 딸린 일을 기다릴 때 쓴다 */
  rest: <T>(work: () => Promise<T>) => Promise<T>;
  /** 맡은 자리를 넓혀 달라고 한다. 겹치는 일이 있으면 끝날 때까지 기다린다 */
  widen: (areas: Area[]) => Promise<{ ok: true } | { ok: false; /** deadlock: 서로 기다리게 된다 */ reason: 'read_only' | 'denied' | 'deadlock' }>;
  /** 도중에 알게 된 일을 더한다. before에 적은, 아직 시작하지 않은 일은 더한 것이 끝날 때까지 기다린다. 틀리면 PlanError */
  add: (steps: StepSpec[], options?: { before?: string[] }) => void;
}

export type Change =
  | { type: 'write' | 'delete'; path: string; /** 폴더째인지 */ folder?: boolean }
  | { type: 'move'; path: string; to: string; folder?: boolean };

export type MergeResult = { status: 'merged'; changed?: Change[] } | { status: 'conflict'; conflicts: Conflict[] };

/** 고치는 일이 받는 따로 된 자리. 문서 사본이든 Git worktree든 앱이 이어 준다 */
export interface Workspaces {
  /** 지금 모습에서 갈라진 자리를 만들고 번호를 준다 */
  open: (request: { runId: string; stepId: string; attempt: number; reads: string[]; writes: Area[] }) => Promise<string>;
  /** 맡은 자리가 넓어졌다 */
  widen?: (id: string, writes: Area[]) => Promise<void>;
  /** 열었을 때와 달라진 것 모두 */
  changes: (id: string) => Promise<Change[]>;
  /**
   * 원본에 합친다. 모두 되거나 하나도 되지 않아야 한다. 겹친 곳은 한쪽으로 정하지 말고 돌려준다.
   * 앱이 꺼졌다 켜지면 같은 것을 다시 부른다. 이미 합쳤으면 그대로 merged를 준다.
   */
  merge: (id: string) => Promise<MergeResult>;
  /** 없는 번호여도 실패하지 않는다 */
  discard: (id: string) => Promise<void>;
  /** 이 실행이 열어 둔 것. 앱이 꺼지며 남은 것을 치울 때 쓴다 */
  list: (runId: string) => Promise<string[]>;
}

/** again: 새 모습에서 다시 한다. merge: 작업 공간에서 풀었으니 다시 합친다. drop: 버리고 실패로 둔다 */
export type ConflictDecision = 'again' | 'merge' | 'drop';

type Told =
  | { type: 'run'; status: RunStatus; failure: StepFailure | null }
  | { type: 'step'; stepId: string; from: StepStatus; to: StepStatus; failure: StepFailure | null }
  | { type: 'waiting'; stepId: string; for: 'steps' | 'seat' | 'area'; steps: string[] }
  | { type: 'conflict'; stepId: string; conflicts: Conflict[] }
  | { type: 'widened'; stepId: string; writes: Area[] }
  | { type: 'added'; stepId: string | null; steps: string[] }
  | { type: 'spent'; stepId: string; amounts: Record<string, number> }
  | { type: 'report'; stepId: string; detail: unknown }
  /** 멈추라고 했는데 정한 시간이 지나도 멈추지 않는다. 더 기다리지 않고 자리를 비웠다 */
  | { type: 'overdue'; stepId: string }
  /** 결과에는 영향이 없지만 알아야 하는 것 (작업 공간을 치우지 못함) */
  | { type: 'problem'; stepId: string | null; message: string };
/** 일어난 차례대로 하나도 거르지 않고 알린다 */
export type RunEvent = Told & { at: number; runId: string };

export interface OrchestrationOptions {
  /** 일 하나를 한다. 결과는 JSON으로 바꿀 수 있어야 한다. 안 되면 던진다 */
  run: (order: StepOrder, context: StepContext) => Promise<unknown>;
  /** 없으면 고치는 일이 있는 계획을 거절한다 */
  workspaces?: Workspaces;
  /** 다 적은 뒤에 다음으로 간다. 던지면 실행을 멈춘다 */
  save?: (state: RunState) => Promise<void>;
  /** 겹쳤을 때 어떻게 할지. 없으면 한 번 다시 해 보고 그래도 겹치면 버린다 */
  decideConflict?: (info: { runId: string; stepId: string; title: string; workspaceId: string; attempt: number; conflicts: Conflict[] }, signal: AbortSignal) => Promise<ConflictDecision>;
  /** 자리를 넓혀도 되는지. 없으면 모두 거절한다 */
  allowWiden?: (request: { runId: string; stepId: string; title: string; areas: Area[] }, signal: AbortSignal) => Promise<boolean>;
  onEvent?: (event: RunEvent) => void;
  /** 멈추라고 한 뒤 이만큼 기다린다. 기본값 5초 */
  stopGraceMs?: number;
  /** 도중에 더한 것까지 한 실행에 담을 수 있는 일의 수. 기본값 200 */
  maxSteps?: number;
}

export interface RunHandle {
  id: string;
  /** 저장하지 못했을 때만 던진다. 일이 실패한 것은 상태로 알린다 */
  done: Promise<RunState>;
  state: () => RunState;
  /** 새 일을 시작하지 않는다. 하던 것은 끝낸다 */
  stop: () => void;
  /** 모두 그만둔다 */
  cancel: () => void;
  /** 하나만 그만둔다. 이미 끝났거나 합치는 중이면 false */
  cancelStep: (stepId: string) => boolean;
  add: (steps: StepSpec[], options?: { before?: string[] }) => void;
}

export interface Orchestration {
  /** 시작할 수 있는 계획인지. 비어 있으면 된다 */
  check: (plan: Plan) => PlanIssue[];
  /** 틀린 계획이면 PlanError를 던지고 아무것도 시작하지 않는다 */
  start: (plan: Plan, options: { id: string }) => RunHandle;
  /** 저장해 둔 것을 이어서 한다. 끝난 일은 다시 하지 않는다. again에 적은 안 된 일과 그것 때문에 못 한 일은 다시 한다 */
  resume: (state: RunState, options?: { again?: string[]; limits?: Limits }) => RunHandle;
}
