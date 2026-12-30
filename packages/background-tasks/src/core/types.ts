/** 할 것 하나의 상태. 뒤의 다섯은 끝난 상태다 */
export type ItemStatus =
  | 'waiting'
  | 'running'
  /** 자리를 내놓고 다른 일이 끝나기를 기다린다 */
  | 'paused'
  /** 자리를 내놓고 사람의 답을 기다린다 */
  | 'asking'
  /** 잠깐 실패해서 조금 뒤 저절로 다시 한다 */
  | 'retrying'
  /** 멈추라고 했고, 아직 실제로 멈추지는 않았다 */
  | 'stopping'
  | 'done'
  /** 되기는 했는데 빠진 것이 있다 */
  | 'partial'
  | 'failed'
  | 'stopped'
  /** 앱이 꺼지면서 끊겼다. 됐는지 알 수 없다 */
  | 'interrupted';

export type JobStatus = 'waiting' | 'running' | 'stopping' | 'done' | 'partial' | 'failed' | 'stopped' | 'interrupted';

export interface Failure {
  code: string;
  message: string;
  /** 다시 하면 될 수도 있는 실패 */
  temporary: boolean;
  /** 맡긴 쪽이 다음 일을 고를 때 쓸 값. JSON으로 바꿀 수 있어야 한다 */
  detail?: unknown;
}

export interface ItemRecord {
  id: string;
  /** 작업 안에서 겹치지 않는 이름. 안 된 것만 다시 맡길 때 쓴다 */
  key: string;
  label: string;
  input: unknown;
  /** 함께 천천히 해야 하는 묶음 (사이트, 모델 연결) */
  group: string | null;
  /** 똑같은 것이 몇 번 들어왔는지. 한 번만 한다 */
  copies: number;
  status: ItemStatus;
  attempts: number;
  /** 하던 도중 앱이 갑자기 죽은 횟수. 되풀이되면 저절로 이어 하지 않는다 */
  cuts: number;
  /** 지금 하는 일을 사람에게 보여 줄 말 */
  doing: string | null;
  progress: { done: number; total: number } | null;
  startedAt: number | null;
  finishedAt: number | null;
  retryAt: number | null;
  question: string | null;
  /** 물음에 딸린 값. 화면이 알맞은 답 단추를 그릴 때 쓴다 */
  questionDetail: unknown;
  /** 멈추라고 했는데 정한 시간이 지나도 멈추지 않는다 */
  overdue: boolean;
  /** 결과를 짧게 줄인 말. 큰 결과는 result(id)로 따로 읽는다 */
  summary: string | null;
  /** partial일 때 무엇이 빠졌는지 */
  missing: string | null;
  failure: Failure | null;
}

/** 디스크에 적는 모양 */
export interface JobRecord {
  v: 1;
  id: string;
  kind: string;
  title: string;
  /** 맡긴 대화. 자리를 고르게 나누는 단위다 */
  owner: string;
  /** 어느 항목이 낳은 작업인지 */
  parent: { jobId: string; itemId: string; as: string | null } | null;
  createdAt: number;
  /** 모든 항목이 끝난 때. 다시 맡기면 비운다 */
  finishedAt: number | null;
  /** 안 된 것을 다시 맡긴 횟수 */
  reruns: number;
  /** 끝난 것을 맡긴 쪽이 확인했는지. 앱이 꺼졌다 켜져도 못 본 결과를 찾을 수 있다 */
  seen: boolean;
  items: ItemRecord[];
}

export type ItemView = Omit<ItemRecord, 'input'>;
export interface JobView extends Omit<JobRecord, 'v' | 'items'> {
  status: JobStatus;
  /** 종류가 등록되어 있는지. 아니면 다시 맡길 수 없다 */
  known: boolean;
  label: string;
  counts: Record<ItemStatus, number>;
  items: ItemView[];
}

export interface Output {
  /** 화면과 에이전트에게 바로 줄 짧은 말 */
  summary: string;
  /** 따로 저장할 결과. JSON으로 바꿀 수 있어야 한다 */
  result?: unknown;
  /** 빠진 것이 있으면 무엇이 빠졌는지. 적으면 partial이 된다 */
  missing?: string;
}

/** 격리된 곳에서 돌릴 때 풀어 줄 것. 적지 않은 것은 막는다 */
export interface SandboxRules {
  read: string[];
  write: string[];
  network: string[];
  env: string[];
  memoryMb: number;
  /** 넘친 출력은 버리고 알린다 */
  outputBytes: number;
  processes: number;
}

export interface PlaceCall {
  method: string;
  params: unknown;
  signal: AbortSignal;
  onProgress: (value: unknown) => void;
  /** sandbox를 적은 종류일 때만 있다 */
  rules: SandboxRules | null;
}

/** 일을 실제로 돌리는 곳. 앱이 process-host 풀이나 격리된 실행기를 이어 준다 */
export interface Place {
  /** SandboxRules를 정말로 지키는 곳인지 */
  isolated: boolean;
  /** signal이 울리면 실제로 멈춘 뒤에 끝나야 한다 */
  call: (call: PlaceCall) => Promise<unknown>;
}

export interface RunContext {
  jobId: string;
  itemId: string;
  owner: string;
  /** 1부터 */
  attempt: number;
  /** 멈춤과 시간 초과. 울리면 하던 일을 멈추고 끝나야 한다 */
  signal: AbortSignal;
  report: (progress: { doing?: string; done?: number; total?: number }) => void;
  /** 종류에 적은 place에 맡긴다 */
  call: <T = unknown>(method: string, params?: unknown, onProgress?: (value: unknown) => void) => Promise<T>;
  /**
   * 딸린 작업을 맡긴다. 이 항목이 멈추면 함께 멈춘다.
   * as를 적으면, 이 항목을 다시 할 때 전에 맡긴 같은 작업을 이어서 한다. 됐거나 일부라도 된 것은 그대로 쓴다.
   */
  submit: (request: { kind: string; input: unknown; title?: string; as?: string }) => Promise<JobView>;
  /** 자리를 내놓고 딸린 작업을 기다린다 */
  wait: (jobId: string) => Promise<JobView>;
  /** 자리를 내놓고 다른 것이 끝나기를 기다린다. 엔진 밖에서 도는 일을 기다릴 때 쓴다 */
  rest: <T>(work: () => Promise<T>, doing?: string) => Promise<T>;
  /** 자리를 내놓고 사람의 답을 기다린다 */
  ask: (question: string, detail?: unknown) => Promise<unknown>;
  /** 앞서 끝난 항목의 결과 */
  result: (itemId: string) => Promise<unknown>;
}

export interface TaskPart<T> {
  key: string;
  label?: string;
  input: T;
  group?: string;
}

/** 오래 걸리는 도구 하나. 등록하면 누구나 같은 방법으로 맡길 수 있다 */
export interface TaskKind<Input = any, Item = any> {
  name: string;
  /** 화면에 보일 이름 */
  label: string;
  /** 받은 값을 검사해 쓸 모양으로 바꾼다. 틀리면 던진다 */
  parse: (input: unknown) => Input;
  /** 할 것으로 나눈다. key가 같은 것은 한 번만 한다 */
  split: (input: Input) => TaskPart<Item>[];
  /** 도는 동안 쓰는 자원. 이름과 한도는 createBackgroundTasks의 resources에 적는다 */
  uses: string[];
  /** 같은 묶음끼리의 한도. 사이트 하나에 몰리지 않게 한다 */
  group?: { limit: number; /** 함수면 시작할 때마다 묻는다. 사이트가 정한 간격처럼 나중에 알게 되는 것에 쓴다 */ gapMs?: number | ((group: string) => number) };
  /** 두 번 해도 되는 일에만 적는다. 없으면 저절로 다시 하지 않는다 */
  retry?: { times: number; baseDelayMs: number; /** 이보다 오래 기다리라고 하면 실패로 끝낸다 */ maxDelayMs?: number };
  /** 앱이 꺼졌다 켜졌을 때. continue: 남은 것을 이어서, mark: 끊겼다고 표시만 */
  afterRestart: 'continue' | 'mark';
  /** 한 번 하는 데 걸려도 되는 시간. 자리를 내놓고 기다린 시간은 빼고 센다 */
  timeoutMs?: number;
  /** ctx.call이 갈 곳 */
  place?: string;
  /** 믿을 수 없는 코드를 돌린다. 격리된 place가 없으면 맡기기를 거절한다 */
  sandbox?: (item: Item) => Partial<SandboxRules>;
  maxItems?: number;
  /** 요금제와 권한을 묻는 이름표. admit에 그대로 전달된다 */
  feature?: string;
  run: (item: Item, context: RunContext) => Promise<Output>;
}

export interface TaskStore {
  /** 적어 둔 것을 모두. 모양은 이 패키지가 검사한다 */
  load: () => Promise<unknown[]>;
  save: (job: JobRecord) => Promise<void>;
  saveResult: (jobId: string, itemId: string, result: unknown) => Promise<void>;
  readResult: (jobId: string, itemId: string) => Promise<unknown>;
  /** 작업과 그 결과를 지운다 */
  remove: (jobId: string) => Promise<void>;
}

export interface AdmitRequest {
  kind: string;
  feature: string | null;
  owner: string;
  items: number;
}

export interface BackgroundTasksOptions {
  /** 자원마다 동시에 쓸 수 있는 수 */
  resources: Record<string, number>;
  store?: TaskStore;
  places?: Record<string, Place>;
  /** 요금제·권한 확인. 안 되면 이유를 돌려준다 */
  admit?: (request: AdmitRequest) => Promise<string | null> | string | null;
  /** 멈추라고 한 뒤 이만큼 지나면 overdue로 알린다. 기본값 5초 */
  stopGraceMs?: number;
  /** 한 작업을 다시 맡길 수 있는 횟수. 기본값 5 */
  maxReruns?: number;
  onError?: (error: unknown, what: string) => void;
}

export interface SeatStatus {
  name: string;
  limit: number;
  running: number;
  waiting: number;
  /** 이때까지 새로 시작하지 않는다 */
  coolingUntil: number | null;
}

/** 항목의 상태가 한 번 바뀐 것. 재거나 적어 둘 때 쓴다 */
export interface ItemMove {
  jobId: string;
  itemId: string;
  kind: string;
  owner: string;
  /** 어느 작업이 낳은 것인지 */
  parentJobId: string | null;
  /** 이 앱에서 처음 본 것이면 null */
  from: ItemStatus | null;
  to: ItemStatus;
  /** 지금까지 시작한 횟수 */
  attempts: number;
  /** 실패했거나 다시 할 때의 까닭 */
  code: string | null;
  at: number;
}

export interface SubmitRequest {
  kind: string;
  input: unknown;
  owner: string;
  title?: string;
}

export interface BackgroundTasks {
  register: (kind: TaskKind) => () => void;
  kinds: () => TaskKind[];
  /** 적어 둔 것을 되살리고 남은 것을 이어서 한다. 종류를 등록한 뒤 한 번 부른다 */
  open: () => Promise<{ continued: number; interrupted: number; unreadable: number }>;
  /** 디스크에 적은 뒤 바로 돌려준다. 받을 수 없으면 TaskError로 거절한다 */
  submit: (request: SubmitRequest) => Promise<JobView>;
  /** 모든 항목이 끝날 때까지 기다린다 */
  wait: (jobId: string, signal?: AbortSignal) => Promise<JobView>;
  /** 안 된 것만 다시 한다. keys를 주면 그 가운데서만 */
  rerun: (jobId: string, keys?: string[]) => Promise<JobView>;
  /** 작업이나 항목 하나를 멈춘다. 딸린 작업도 멈춘다. 실제로 멈춘 뒤에 끝난다 */
  stop: (id: string) => Promise<void>;
  /** 물음에 답한다. 기다리는 물음이 없으면 false */
  answer: (itemId: string, value: unknown) => boolean;
  /** 최근 것부터 */
  list: () => JobView[];
  get: (jobId: string) => JobView | null;
  /** 맡길 때 준 값. 없는 항목이면 undefined */
  input: (itemId: string) => unknown;
  result: (itemId: string) => Promise<unknown>;
  markSeen: (jobId: string) => Promise<void>;
  /** 끝난 작업을 딸린 것까지 지운다 */
  forget: (jobId: string) => Promise<void>;
  seats: () => SeatStatus[];
  onChange: (listener: (jobId: string) => void) => () => void;
  /** 항목의 상태가 바뀔 때마다 한 번. 하나도 거르지 않고 일어난 차례대로 알린다. 진행만 바뀐 것은 알리지 않는다 */
  onMove: (listener: (move: ItemMove) => void) => () => void;
  /** 멈추라고 했는데 정한 시간이 지나도 멈추지 않는다 */
  onOverdue: (listener: (move: ItemMove) => void) => () => void;
  /** 다 끝났을 때 한 번. 다시 맡긴 것이 끝나면 또 한 번 */
  onFinished: (listener: (job: JobView) => void) => () => void;
  onAsk: (listener: (job: JobView, item: ItemView) => void) => () => void;
  /** 하던 것을 멈추고 닫는다. 남은 것은 다음 open에서 이어진다 */
  close: () => Promise<void>;
}
