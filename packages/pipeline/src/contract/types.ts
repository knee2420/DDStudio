/** 단계가 놓일 자리. 번호가 아니라 이름으로 정한다 */
interface Place {
  /** 이 이름의 단계 바로 앞. 여러 개면 모두의 앞 */
  before?: string | readonly string[];
  /** 이 이름의 단계 바로 뒤. 여러 개면 모두의 뒤 */
  after?: string | readonly string[];
}

/** 막은 까닭. 화면은 `code`를 보고 로그인이나 업그레이드로 안내한다 */
export interface Denial {
  /** 기계가 읽는 이름. 예: `login.required`, `plan.required`, `quota.exceeded` */
  code: string;
  message?: string;
  /** 안내에 쓸 것. 예: 필요한 등급, 남은 양 */
  data?: Readonly<Record<string, unknown>>;
}

export interface StageTools {
  /** 그만두라는 신호. 오래 걸리는 단계는 이것을 보고 멈춘다. 시간 제한을 넘겨도 켜진다 */
  signal: AbortSignal;
  /** 이 단계의 이번 실행. `Around`가 받는 `id`와 같다 */
  id: string;
  /** 이 단계까지만 하고 끝낸다. 실패가 아니다 */
  stop(reason?: string): void;
  /** 통과시키지 않는다. 바로 던지므로 아래 줄은 하지 않는다. 다시 하지 않고, 누가 삼켜도 막힌 채로 끝난다 */
  deny(denial: Denial): never;
}

export interface RetryOptions {
  /** 처음 한 번을 뺀, 다시 해 볼 횟수 */
  times: number;
  /** 다시 하기 전에 쉬는 시간. 함수는 방금 실패한 것이 몇 번째인지(1부터) 받는다 */
  delayMs?: number | ((attempt: number) => number);
  /** 다시 해도 되는 실패인지. 비우면 모두 다시 한다 */
  when?: (error: unknown) => boolean;
}

/** 차례대로 하는 단계. 끝나야 다음으로 넘어간다 */
export interface RunStage<C> extends Place {
  name: string;
  /** 아니면 건너뛴다. 차례가 왔을 때 묻는다 */
  when?: (context: C) => boolean;
  run(context: C, tools: StageTools): unknown;
  /** 넘기면 `TimeoutError`로 실패한다. 다시 할 때마다 새로 잰다 */
  timeoutMs?: number;
  retry?: RetryOptions;
}

/**
 * 뒤의 단계와 실제 일을 모두 감싸는 단계. 요청이 들어갈 때와 응답이 나올 때 일한다.
 * `next()`는 응답을 준다. 안에서 도중에 마쳤으면 undefined이고, 막혔거나 실패했으면 던진다.
 * 돌려준 값이 새 응답이 된다. 아무것도 돌려주지 않으면 안의 응답이 그대로 나간다
 */
export interface WrapStage<C, R = void> extends Place {
  name: string;
  when?: (context: C) => boolean;
  /** `next()`는 한 번만 부르고 꼭 기다린다. 부르지 않고 값을 돌려주면 그것이 응답이 되고, 값도 없으면 도중에 마친 것이 된다 */
  wrap(context: C, next: () => Promise<R | undefined>, tools: StageTools): R | undefined | void | Promise<R | undefined | void>;
}

export type Stage<C, R = void> = RunStage<C> | WrapStage<C, R>;

/** 모든 단계를 지난 뒤에 하는 실제 일. 돌려준 것이 응답이다 */
export type Handle<C, R> = (context: C, tools: StageTools) => R | Promise<R>;

export interface AroundInfo<C> {
  pipeline: string;
  /** 이번 실행에서 하나뿐인 이름 */
  id: string;
  /** 이것을 감싼 것의 id. 맨 바깥이면 null */
  parentId: string | null;
  kind: 'pipeline' | 'run' | 'wrap' | 'handle';
  /** kind가 pipeline이면 null, 실제 일이면 `handle` */
  stage: string | null;
  /** 몇 번째 해 보는지. 1부터 */
  attempt: number;
  /** `run`을 부른 쪽이 넘긴 것 그대로 */
  origin: unknown;
  context: C;
}

/**
 * 모든 단계를 하나씩, 그리고 실행 전체를 한 번 감싼다. 재기, 기록하기처럼 단계를 가리지 않는 일에 쓴다.
 * 실패하면 `next()`가 던진다. 삼켜도 실행 결과는 바뀌지 않는다. 막힌 것은 고장이 아니므로 던지지 않고 `stopped`에 `code`를 준다
 */
export type Around<C> = (info: AroundInfo<C>, next: () => Promise<{ stopped: string | null }>) => Promise<unknown>;

export interface RunOptions<C = unknown, R = void> {
  signal?: AbortSignal;
  /** 이 단계부터 한다. 앞의 `run` 단계는 건너뛰되 꼭 지나야 하는 단계(`required`)는 다시 한다. 감싸는 단계는 그대로 감싼다 */
  from?: string;
  /** 이번에 할 실제 일. 적으면 pipeline의 `handle` 대신 한다 */
  handle?: Handle<C, R>;
  /** `Around`에 그대로 넘길 것. 부른 쪽의 측정을 이을 때 쓴다 */
  origin?: unknown;
}

/** 실행 결과. `run`은 던지지 않고 이것을 돌려준다 */
export type Outcome<C, R = void> = {
  context: C;
  /** 끝난 `run` 단계. 한 순서대로 */
  completed: string[];
  /** `when`이나 `from` 때문에 하지 않은 단계 */
  skipped: string[];
} & (
  /** 끝까지 갔다. `handle`이 없거나 감싸는 단계가 실패를 삼켰으면 응답이 없다 */
  | { status: 'done'; response: R | undefined }
  | { status: 'stopped'; stage: string; reason: string }
  /** 검사가 막았다. 까닭이 풀리면 `run(context, { from: stage })` */
  | { status: 'denied'; stage: string; denial: Denial }
  /** 다시 하려면 `run(context, { from: stage })` */
  | { status: 'failed'; stage: string; error: unknown }
  | { status: 'cancelled'; stage: string | null; error: unknown }
);

export interface StageDescription {
  name: string;
  kind: 'run' | 'wrap';
  before: string[];
  after: string[];
  /** 꼭 지나야 하는 단계 */
  required: boolean;
}

export interface Pipeline<C, R = void> {
  readonly name: string;
  /** 단계를 더한다. 돌려준 함수로 뺀다. 이미 시작한 실행에는 영향이 없다 */
  use(stage: Stage<C, R>): () => void;
  /** 모든 단계를 감싸는 것을 더한다. 먼저 더한 것이 바깥 */
  around(around: Around<C>): () => void;
  /** 실제로 도는 순서. 자리가 어긋나면 던진다 */
  stages(): StageDescription[];
  run(context: C, options?: RunOptions<C, R>): Promise<Outcome<C, R>>;
  /** 응답을 돌려준다. 실패와 취소는 원래 오류 그대로, 막힌 것은 `DeniedError`로 던진다. 도중에 마친 것(`stop`)은 던지지 않고 undefined */
  runOrThrow(context: C, options?: RunOptions<C, R>): Promise<R | undefined>;
}
