import type { Around, AroundInfo, Denial, Handle, Outcome, Pipeline, RunOptions, RunStage, Stage, StageDescription, StageTools, WrapStage } from '../contract/types';
import { throwIfAborted, withRetry, withTimeout } from './attempt';
import { DeniedError } from './denied';
import { names, orderStages } from './order';

export interface PipelineOptions<C, R = void> {
  name: string;
  stages?: readonly Stage<C, R>[];
  around?: readonly Around<C>[];
  /**
   * 꼭 지나야 하는 단계의 이름. 없으면 돌지 않고, 이어서 할 때도 다시 하며, 지나지 않았으면 응답을 내보내지 않는다.
   * 만든 뒤에는 바꿀 수 없다
   */
  required?: readonly string[];
  /** 모든 단계를 지난 뒤에 하는 실제 일 */
  handle?: Handle<C, R>;
}

/** 실제 일이 실패하거나 막았을 때 `stage`에 들어가는 이름. `from`에도 쓸 수 있다 */
export const HANDLE = 'handle';
const NEVER = new AbortController().signal;
let runs = 0;

/** 한 번 시작하면 바뀌지 않는 것 */
interface Plan<C, R> {
  name: string;
  stages: readonly Stage<C, R>[];
  arounds: readonly Around<C>[];
  required: ReadonlySet<string>;
  handle: Handle<C, R> | undefined;
}

export function createPipeline<C, R = void>({ name, stages: given = [], around: givenArounds = [], required: givenRequired = [], handle }: PipelineOptions<C, R>): Pipeline<C, R> {
  const required: ReadonlySet<string> = new Set(givenRequired);
  // 바꿀 때마다 새 배열을 만든다. 이미 시작한 실행은 시작할 때의 것을 쓴다
  let stages: readonly Stage<C, R>[] = [];
  let arounds: readonly Around<C>[] = [...givenArounds];
  let ordered: readonly Stage<C, R>[] | null = null;
  const inOrder = () => (ordered ??= orderStages(name, stages));

  const use = (stage: Stage<C, R>) => {
    if (stage.name === HANDLE) throw new Error(`${name}: 「${HANDLE}」은(는) 실제 일을 부르는 이름이라 단계에 쓸 수 없습니다`);
    if (stages.some((other) => other.name === stage.name)) throw new Error(`${name}: 같은 이름의 단계가 있습니다: ${stage.name}`);
    if (required.has(stage.name) && stage.when) throw new Error(`${name}: 꼭 지나야 하는 단계 「${stage.name}」에는 when을 둘 수 없습니다`);
    stages = [...stages, stage];
    ordered = null;
    return () => {
      stages = stages.filter((other) => other !== stage);
      ordered = null;
    };
  };
  given.forEach(use);

  const run = async (context: C, options: RunOptions<C, R> = {}): Promise<Outcome<C, R>> =>
    new Execution({ name, stages: inOrder(), arounds, required, handle: options.handle ?? handle }, context, options).start();
  return {
    name,
    use,
    around(around) {
      arounds = [...arounds, around];
      return () => void (arounds = arounds.filter((other) => other !== around));
    },
    stages: () =>
      inOrder().map(
        (stage): StageDescription => ({ name: stage.name, kind: 'wrap' in stage ? 'wrap' : 'run', before: names(stage.before), after: names(stage.after), required: required.has(stage.name) }),
      ),
    run,
    async runOrThrow(context, options) {
      const outcome = await run(context, options);
      if (outcome.status === 'failed' || outcome.status === 'cancelled') throw outcome.error;
      if (outcome.status === 'denied') throw new DeniedError(outcome.denial);
      return outcome.status === 'done' ? outcome.response : undefined;
    },
  };
}

/** 한 번의 실행 */
class Execution<C, R> {
  private readonly id = `run-${(runs += 1)}`;
  private readonly signal: AbortSignal;
  private readonly startAt: number;
  private readonly completed: string[] = [];
  private readonly skipped: string[] = [];
  /** 지난 단계. 감싸는 단계는 `next()`를 부른 때 지난 것으로 본다 */
  private readonly passed = new Set<string>();
  private steps = 0;
  private stopped: { stage: string; reason: string } | null = null;
  private denied: { stage: string; error: DeniedError } | null = null;
  private failure: { stage: string; error: unknown } | null = null;

  constructor(
    private readonly plan: Plan<C, R>,
    private readonly context: C,
    private readonly options: RunOptions<C, R>,
  ) {
    const { from } = options;
    this.signal = options.signal ?? NEVER;
    this.startAt = from === undefined ? 0 : from === HANDLE && plan.handle ? plan.stages.length : plan.stages.findIndex((stage) => stage.name === from);
    if (this.startAt < 0) throw new Error(`${plan.name}: 다시 시작할 단계 「${from}」이(가) 없습니다`);
  }

  async start(): Promise<Outcome<C, R>> {
    const { context, completed, skipped } = this;
    const base = { context, completed, skipped };
    try {
      const response = await this.surround({ id: this.id, parentId: null, kind: 'pipeline', stage: null, attempt: 1 }, async () => {
        this.checkRequired();
        const inner = await this.goOn(0, this.id);
        if (!this.stopped) this.checkPassed();
        return inner;
      });
      return this.stopped ? { ...base, status: 'stopped', ...this.stopped } : { ...base, status: 'done', response };
    } catch (error) {
      const stage = this.failure?.error === error ? this.failure!.stage : null;
      // 멈추라고 한 뒤의 실패는 멈춘 탓으로 본다
      if (this.signal.aborted) return { ...base, status: 'cancelled', stage, error: this.signal.reason };
      if (this.denied && error === this.denied.error) return { ...base, status: 'denied', stage: this.denied.stage, denial: this.denied.error.denial };
      return { ...base, status: 'failed', stage: stage ?? '', error };
    }
  }

  private checkRequired(): void {
    for (const name of this.plan.required) {
      if (!this.plan.stages.some((stage) => stage.name === name)) throw this.failedAt(name, new Error(`${this.plan.name}: 꼭 지나야 하는 단계 「${name}」이(가) 없습니다`));
    }
  }
  /** 감싸는 단계가 검사의 실패를 삼키거나, 검사 앞에서 응답을 돌려줘 지나쳐 버린 것을 잡는다 */
  private checkPassed(): void {
    for (const name of this.plan.required) {
      if (this.passed.has(name)) continue;
      if (this.failure?.stage === name) throw this.failure.error;
      throw this.failedAt(name, new Error(`${this.plan.name}: 꼭 지나야 하는 단계 「${name}」을(를) 지나지 않았습니다`));
    }
  }

  /** index번째부터 실제 일까지. 감싸는 단계를 만나면 나머지를 그 안에서 한다 */
  private async goOn(index: number, parentId: string): Promise<R | undefined> {
    const { stages, required } = this.plan;
    for (let i = index; i < stages.length && !this.stopped; i += 1) {
      const stage = stages[i]!;
      throwIfAborted(this.signal);
      const isPassed = !('wrap' in stage) && i < this.startAt && !required.has(stage.name);
      if (isPassed || (stage.when && !this.blame(stage.name, () => stage.when!(this.context)))) {
        this.skipped.push(stage.name);
        continue;
      }
      if ('wrap' in stage) return this.wrap(stage, i, parentId);
      await this.step(stage, parentId);
    }
    if (this.stopped || !this.plan.handle) return undefined;
    throwIfAborted(this.signal);
    return this.handle(this.plan.handle, parentId);
  }

  private async step(stage: RunStage<C>, parentId: string): Promise<void> {
    try {
      await withRetry(stage.retry, this.signal, (attempt) => {
        const id = this.nextId();
        return this.surround({ id, parentId, kind: 'run', stage: stage.name, attempt }, () =>
          withTimeout(stage.name, stage.timeoutMs, this.signal, async (signal) => {
            await stage.run(this.context, this.tools(stage.name, id, signal));
            this.throwIfDenied();
          }),
        );
      });
    } catch (error) {
      throw this.failedAt(stage.name, error);
    }
    this.completed.push(stage.name);
    this.passed.add(stage.name);
  }

  private async handle(handle: Handle<C, R>, parentId: string): Promise<R> {
    const id = this.nextId();
    try {
      return await this.surround({ id, parentId, kind: 'handle', stage: HANDLE, attempt: 1 }, async () => {
        const response = await handle(this.context, this.tools(HANDLE, id, this.signal));
        this.throwIfDenied();
        return response;
      });
    } catch (error) {
      throw this.failedAt(HANDLE, error);
    }
  }

  private async wrap(stage: WrapStage<C, R>, index: number, parentId: string): Promise<R | undefined> {
    const id = this.nextId();
    let inner: 'not called' | 'running' | 'ended' = 'not called';
    let response: R | undefined;
    const next = async () => {
      if (inner !== 'not called') throw new Error(`${this.plan.name}: 「${stage.name}」이(가) next()를 두 번 불렀습니다`);
      inner = 'running';
      this.passed.add(stage.name);
      try {
        return (response = await this.goOn(index + 1, id));
      } finally {
        inner = 'ended';
      }
    };
    try {
      return await this.surround({ id, parentId, kind: 'wrap', stage: stage.name, attempt: 1 }, async () => {
        let called: Promise<unknown> | undefined;
        const returned = (await stage.wrap(this.context, () => {
          const promise = next();
          called ??= promise;
          // 기다리지 않은 실패가 앱 밖으로 새지 않게 한다. 아래에서 잘못으로 알린다
          promise.catch(() => undefined);
          return promise;
        }, this.tools(stage.name, id, this.signal))) as R | undefined;
        if ((inner as string) === 'running') {
          await called!.catch(() => undefined);
          throw new Error(`${this.plan.name}: 「${stage.name}」이(가) next()를 기다리지 않았습니다. await next()로 부르세요`);
        }
        this.throwIfDenied();
        if (inner === 'not called' && returned === undefined) this.stopped ??= { stage: stage.name, reason: '' };
        return returned === undefined ? response : returned;
      });
    } catch (error) {
      throw this.failedAt(stage.name, error);
    }
  }

  /** 지켜보는 것들로 감싸 실행한다. 지켜보는 쪽이 틀려도 하는 일과 결과는 그대로다 */
  private async surround<T>(info: Pick<AroundInfo<C>, 'id' | 'parentId' | 'kind' | 'stage' | 'attempt'>, work: () => Promise<T>): Promise<T> {
    let working: Promise<T> | undefined;
    const doWork = () => (working ??= work());
    // 막힌 것은 고장이 아니다. 지켜보는 쪽에는 실패로 알리지 않는다
    const watched = async () => {
      try {
        await doWork();
      } catch (error) {
        if (!(error instanceof DeniedError)) throw error;
      }
    };
    const full: AroundInfo<C> = { ...info, pipeline: this.plan.name, origin: this.options.origin, context: this.context };
    const outermost = this.plan.arounds.reduceRight<() => Promise<unknown>>(
      (inner, around) => () =>
        around(full, async () => {
          await inner();
          // 안쪽의 지켜보는 것이 실패를 삼켰어도 바깥에는 알린다
          await watched();
          return { stopped: this.denied?.error.denial.code ?? this.stopped?.reason ?? null };
        }),
      watched,
    );
    await outermost().catch(() => undefined);
    return doWork();
  }

  private tools(stage: string, id: string, signal: AbortSignal): StageTools {
    return {
      signal,
      id,
      stop: (reason = '') => void (this.stopped ??= { stage, reason }),
      deny: (denial: Denial) => {
        this.denied ??= { stage, error: new DeniedError(denial) };
        throw this.denied.error;
      },
    };
  }
  private throwIfDenied(): void {
    if (this.denied) throw this.denied.error;
  }
  private nextId(): string {
    return `${this.id}.${(this.steps += 1)}`;
  }
  /** 가장 안쪽에서 처음 던진 단계를 기억한다. 단계 안에서 돌린 다른 pipeline이 막은 것도 막힌 것이다 */
  private failedAt(stage: string, error: unknown): unknown {
    if (error instanceof DeniedError) this.denied ??= { stage, error };
    if (this.failure?.error !== error) this.failure = { stage, error };
    return error;
  }
  private blame<T>(stage: string, work: () => T): T {
    try {
      return work();
    } catch (error) {
      throw this.failedAt(stage, error);
    }
  }
}
