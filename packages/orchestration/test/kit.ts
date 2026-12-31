import { createOrchestration, type OrchestrationOptions, type Plan, type RunEvent, type RunState, type StepContext, type StepOrder, type StepSpec } from '../src/index';

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('멈춤'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('멈춤'))), { once: true });
  });

type Job = (order: StepOrder, context: StepContext) => Promise<unknown> | unknown;

/** 이름마다 할 일을 정해 두고 돌린다. 정하지 않은 일은 바로 끝난다 */
export function world(jobs: Record<string, Job> = {}, options: Partial<OrchestrationOptions> = {}) {
  const started: string[] = [];
  const events: RunEvent[] = [];
  let now = 0;
  let most = 0;
  const orchestration = createOrchestration({
    stopGraceMs: 200,
    onEvent: (event) => void events.push(event),
    ...options,
    async run(order, context) {
      started.push(order.stepId);
      most = Math.max(most, ++now);
      try {
        return await (jobs[order.stepId] ?? (() => order.stepId))(order, context);
      } finally {
        now -= 1;
      }
    },
  });
  return {
    orchestration,
    started,
    events,
    most: () => most,
    start: (steps: StepSpec[], plan: Omit<Plan, 'steps'> = {}) => orchestration.start({ steps, ...plan }, { id: 'run' }),
  };
}

export const step = (id: string, after: string[] = [], more: Partial<StepSpec> = {}): StepSpec => ({ id, kind: 'test', after, ...more });
export const statuses = (state: RunState) => Object.fromEntries(state.steps.map(({ id, status }) => [id, status]));
export const stepOf = (state: RunState, id: string) => state.steps.find((one) => one.id === id)!;
export const edit = (...paths: string[]) => paths.map((path) => ({ path, mode: 'edit' as const }));
export const whole = (...paths: string[]) => paths.map((path) => ({ path, mode: 'whole' as const }));
