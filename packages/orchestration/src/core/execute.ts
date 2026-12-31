import { clashes, isWithin, outside, partsOf, type Claim } from './areas';
import { createClock, type Clock } from './clock';
import { isJson, PlanError, StepError, toFailure } from './errors';
import { checkPlan } from './plan';
import { createSaver } from './saver';
import { finalStatus, isFine, isSettled, newStep } from './state';
import type { Area, ConflictDecision, OrchestrationOptions, RunEvent, PlanIssue, RunHandle, RunState, StepContext, StepFailure, StepOrder, StepSpec, StepState, StepStatus } from './types';

/** 지금 맡아서 하고 있는 일 하나 */
interface Live {
  step: StepState;
  spec: StepSpec;
  abort: AbortController;
  /** 멈추라고 한 까닭. 먼저 온 것이 남는다 */
  cause: StepFailure | null;
  seated: boolean;
  resting: number;
  /** 원본에 쓰고 있다. 이제는 그만둘 수 없다 */
  committing: boolean;
  /** 합치던 도중 꺼졌다. 이미 합쳐졌을 수 있어, 물어보기 전에는 그만둘 수 없다 */
  unsure: boolean;
  /** 이번에 켠 뒤로 겹쳐서 다시 한 횟수 */
  redone: number;
  clock: Clock;
  /** 넓혀 달라고 하고 기다리는 자리 */
  wanted: Area[];
  /** 자리는 한 번에 하나씩 넓힌다 */
  widening: Promise<unknown>;
  ended: boolean;
}
type Unstamped<T> = T extends unknown ? Omit<T, 'at' | 'runId'> : never;

const CANCELLED: StepFailure = { code: 'cancelled', message: '그만두었습니다' };
const nothing = () => {};

export function execute(state: RunState, options: OrchestrationOptions, resumed: boolean): RunHandle {
  const { plan } = state;
  const { workspaces, stopGraceMs = 5_000 } = options;
  const maxRunning = plan.maxRunning ?? 4;
  const specs = new Map(plan.steps.map((spec) => [spec.id, spec]));
  const steps = new Map(state.steps.map((step) => [step.id, step]));
  const lives = new Map<string, Live>();
  /** 할 수 있게 된 차례. 먼저 온 것이 뒤에 온 것 때문에 밀리지 않는다 */
  const queue: StepState[] = [];
  let seatsTaken = 0;
  let seatWaiters: { live: Live; take: () => void }[] = [];
  let widenWaiters: { live: Live; take: () => void }[] = [];
  let halt: 'stop' | 'cancel' | 'limit' | null = null;
  let brokenSave: { error: unknown } | null = null;
  let finished = false;
  /** 남은 것을 치우기 전에는 시작도 끝내기도 하지 않는다 */
  let opened = false;
  let mergeLine: Promise<unknown> = Promise.resolve();
  let finish: (result: Promise<RunState>) => void = nothing;
  const done = new Promise<RunState>((resolve) => (finish = resolve));

  const tell = (event: Unstamped<RunEvent>) => {
    try {
      options.onEvent?.({ ...structuredClone(event), at: Date.now(), runId: state.id } as RunEvent);
    } catch {
      // 듣는 쪽이 틀려도 일은 계속한다
    }
  };
  const runClock = createClock(plan.limits?.timeMs, state.timeMs, () => endByLimit('시간'));
  const syncTime = () => {
    state.timeMs = runClock.total();
    for (const { step, clock } of lives.values()) step.timeMs = clock.total();
  };
  const save = createSaver(
    options.save,
    () => (syncTime(), state),
    (error) => {
      brokenSave = { error };
      for (const live of lives.values()) stopLive(live, { code: 'not_saved', message: '진행 상황을 저장하지 못했습니다' });
    },
  );

  // ── 상태 ──────────────────────────────────────────

  function move(step: StepState, to: StepStatus, failure: StepFailure | null = null) {
    const from = step.status;
    if (from === to) return;
    Object.assign(step, { status: to, failure, waitingFor: null });
    if (isSettled(step)) step.finishedAt = Date.now();
    tell({ type: 'step', stepId: step.id, from, to, failure });
  }

  function wait(step: StepState, what: 'steps' | 'seat' | 'area', ids: string[]) {
    const now = step.waitingFor;
    if (now?.what === what && now.steps.join('\n') === ids.join('\n')) return;
    step.waitingFor = { what, steps: ids };
    tell({ type: 'waiting', stepId: step.id, for: what, steps: ids });
  }

  function stopLive(live: Live, cause: StepFailure) {
    if (live.ended || live.cause) return;
    live.cause = cause;
    live.abort.abort();
  }

  const spentUp = () => {
    const { timeMs, spend = {} } = plan.limits ?? {};
    if (timeMs !== undefined && runClock.total() >= timeMs) return '시간';
    return Object.keys(spend).find((name) => (state.spent[name] ?? 0) >= spend[name]!) ?? null;
  };

  function endByLimit(name: string) {
    if (finished || halt === 'cancel') return;
    halt = 'limit';
    state.failure = { code: 'over_limit', message: `전체 한도를 넘었습니다: ${name}` };
    for (const live of lives.values()) stopLive(live, state.failure);
    pump();
  }

  // ── 자리 ──────────────────────────────────────────

  function sit(live: Live) {
    live.seated = true;
    seatsTaken += 1;
    live.clock.run();
    runClock.run();
  }

  function leave(live: Live) {
    if (!live.seated) return;
    live.seated = false;
    seatsTaken -= 1;
    live.clock.pause();
    if (seatsTaken === 0) runClock.pause();
    pump();
  }

  /** 멈추라고 하면 기다리던 것도 그만둔다 */
  function untilTold<T>(live: Live, begin: (resolve: (value: T) => void, reject: (error: unknown) => void) => () => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const { signal } = live.abort;
      let stopWaiting = nothing;
      const onAbort = () => {
        stopWaiting();
        reject(causeOf(live));
      };
      const settle = <V>(end: (value: V) => void) => (value: V) => {
        signal.removeEventListener('abort', onAbort);
        end(value);
      };
      if (signal.aborted || live.ended) return reject(causeOf(live));
      signal.addEventListener('abort', onAbort, { once: true });
      stopWaiting = begin(settle(resolve), settle(reject));
    });
  }

  const seat = (live: Live) =>
    live.seated
      ? Promise.resolve()
      : untilTold<void>(live, (resolve) => {
          const waiter = { live, take: () => resolve() };
          seatWaiters.push(waiter);
          pump();
          return () => void (seatWaiters = seatWaiters.filter((other) => other !== waiter));
        });

  const claimOf = (step: StepState, wanted: readonly Area[] = []): Claim => ({ reads: specs.get(step.id)!.reads ?? [], writes: [...step.writes, ...wanted] });
  const holdersAgainst = (claim: Claim, except?: Live) => [...lives.values()].filter((live) => live !== except && clashes(claim, claimOf(live.step)));

  /** 기다리기 시작하면 서로 물리는지 */
  function wouldLock(live: Live, claim: Claim): boolean {
    const seen = new Set<Live>();
    const left = holdersAgainst(claim, live);
    for (let next = left.pop(); next; next = left.pop()) {
      if (next === live) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      if (next.wanted.length > 0) left.push(...holdersAgainst({ reads: [], writes: next.wanted }, next));
    }
    return false;
  }

  // ── 다음에 할 것 고르기 ──────────────────────────────

  function matches({ when }: StepSpec): boolean {
    if (!when) return true;
    const { status, result } = steps.get(when.step)!;
    if (status !== 'done') return false;
    const value = when.field === undefined ? result : typeof result === 'object' && result !== null && Object.hasOwn(result, when.field) ? (result as Record<string, unknown>)[when.field] : undefined;
    return 'is' in when ? isSame(value, when.is) : !isSame(value, when.isNot);
  }

  /** 기다리던 일을 살펴 할 수 있는 것은 줄에 세우고, 할 수 없는 것은 까닭을 적는다 */
  function judge() {
    for (let moved = true; moved; ) {
      moved = false;
      for (const step of state.steps) {
        if (step.status !== 'waiting' || lives.has(step.id) || queue.includes(step)) continue;
        const spec = specs.get(step.id)!;
        const before = (spec.after ?? []).map((id) => steps.get(id)!);
        const left = before.filter((other) => !isSettled(other));
        if (left.length > 0) {
          wait(step, 'steps', left.map(({ id }) => id));
          continue;
        }
        const bad = before.filter((other) => !isFine(other));
        if (bad.length > 0 && !spec.evenIfFailed) move(step, 'blocked', { code: 'blocked', message: `앞의 일이 되지 않았습니다: ${bad.map(({ id }) => id).join(', ')}` });
        else if (!matches(spec) || (before.length > 0 && before.every(({ status }) => status === 'bypassed'))) move(step, 'bypassed');
        else queue.push(step);
        moved = true;
      }
    }
  }

  let pumping = false;
  let pumpAgain = false;
  function pump() {
    if (finished || !opened) return;
    pumpAgain = true;
    if (pumping) return;
    pumping = true;
    while (pumpAgain && !finished) {
      pumpAgain = false;
      turn();
    }
    pumping = false;
  }

  function turn() {
    widenWaiters = widenWaiters.filter(({ live, take }) => {
      if (live.ended) return false;
      if (holdersAgainst({ reads: [], writes: live.wanted }, live).length > 0) return true;
      take();
      return false;
    });
    while (seatsTaken < maxRunning && seatWaiters.length > 0) {
      const { live, take } = seatWaiters.shift()!;
      if (live.ended) continue;
      if (!live.seated) sit(live);
      take();
    }
    if (!brokenSave && halt !== 'cancel') judge();
    const usedUp = spentUp();
    const mayStart = !halt && !brokenSave && usedUp === null;
    // 먼저 기다리던 것의 자리도 비켜 둔다. 큰 자리를 원하는 일이 끝없이 밀리지 않는다
    const earlier: { id: string; claim: Claim }[] = widenWaiters.map(({ live }) => ({ id: live.step.id, claim: { reads: [], writes: live.wanted } }));
    for (const step of mayStart ? [...queue] : []) {
      const claim = claimOf(step);
      const inWay = [...holdersAgainst(claim).map(({ step: { id } }) => id), ...earlier.filter((other) => clashes(claim, other.claim)).map(({ id }) => id)];
      if (inWay.length > 0) wait(step, 'area', [...new Set(inWay)]);
      else if (seatsTaken >= maxRunning) wait(step, 'seat', []);
      else {
        unqueue(step);
        begin(step);
        continue;
      }
      earlier.push({ id: step.id, claim });
    }
    if (lives.size > 0) return;
    if (!halt && usedUp !== null && queue.length > 0) {
      halt = 'limit';
      state.failure = { code: 'over_limit', message: `전체 한도를 다 썼습니다: ${usedUp}` };
    }
    end();
  }

  function end() {
    finished = true;
    runClock.pause();
    state.timeMs = runClock.total();
    // 멈추라고 했어도 남은 것이 없으면 끝난 것이다
    const left = state.steps.some((step) => !isSettled(step));
    state.status = halt === 'cancel' ? 'cancelled' : left || halt === 'limit' ? 'stopped' : finalStatus(state.steps);
    if (halt === 'cancel') state.failure = CANCELLED;
    tell({ type: 'run', status: state.status, failure: state.failure });
    finish(
      save().then(() => {
        if (brokenSave) throw brokenSave.error;
        return structuredClone(state);
      }),
    );
  }

  // ── 일 하나 ────────────────────────────────────────

  const causeOf = (live: Live) => {
    const { code, message, detail } = live.cause ?? CANCELLED;
    return new StepError(code, message, detail);
  };
  const check = (live: Live) => {
    if (live.cause) throw causeOf(live);
  };

  function begin(step: StepState, how: 'work' | 'merge' = 'work') {
    const spec = specs.get(step.id)!;
    const live: Live = {
      step,
      spec,
      abort: new AbortController(),
      cause: null,
      seated: false,
      resting: 0,
      committing: false,
      unsure: how === 'merge' && step.status === 'merging',
      redone: 0,
      clock: createClock(spec.limits?.timeMs, step.timeMs, () => stopLive(live, { code: 'over_limit', message: '한도를 넘었습니다: 시간' })),
      wanted: [],
      widening: Promise.resolve(),
      ended: false,
    };
    lives.set(step.id, live);
    step.startedAt ??= Date.now();
    if (how === 'work') {
      sit(live);
      move(step, 'running');
    }
    void perform(live, how);
  }

  async function perform(live: Live, how: 'work' | 'merge') {
    const { step } = live;
    let failure: StepFailure | null = null;
    try {
      if (how === 'work') await work(live);
      while (step.workspaceId !== null && !(await merge(live))) {
        const next = await decide(live);
        if (next === 'drop') throw new StepError('conflict', `다른 일과 겹쳤습니다: ${step.conflicts.map(({ path }) => path).join(', ')}`);
        if (next === 'merge') continue;
        // 버렸다고 먼저 적는다. 치운 뒤에 적으면, 그 사이에 꺼졌을 때 없는 것을 합치려 한다
        const old = step.workspaceId;
        step.workspaceId = null;
        await save();
        await discard(step.id, old);
        check(live);
        await seat(live);
        move(step, 'running');
        live.redone += 1;
        await work(live);
      }
      step.conflicts = [];
    } catch (error) {
      failure = toFailure(error);
    }
    live.ended = true;
    step.timeMs = live.clock.total();
    if (failure) {
      delete step.result;
      move(step, failure.code === 'cancelled' ? 'cancelled' : 'failed', failure);
    } else move(step, 'done');
    // 됐다고 적은 뒤에 치운다. 그 사이에 꺼지면 다음에 켤 때 치운다
    await save();
    await dropWorkspace(step);
    lives.delete(step.id);
    leave(live);
    pump();
  }

  async function work(live: Live) {
    const { step, spec } = live;
    step.attempts += 1;
    await save();
    check(live);
    if (step.writes.length > 0) {
      step.workspaceId = await workspaces!.open({ runId: state.id, stepId: step.id, attempt: step.attempts, reads: spec.reads ?? [], writes: structuredClone(step.writes) });
      await save();
      check(live);
    }
    const order: StepOrder = {
      runId: state.id,
      stepId: step.id,
      title: spec.title ?? step.id,
      kind: spec.kind,
      input: spec.input ?? null,
      before: (spec.after ?? []).map((id) => {
        const { status, result, failure } = steps.get(id)!;
        return { stepId: id, title: specs.get(id)!.title ?? id, status, ...(result === undefined ? {} : { result }), failure };
      }),
      reads: spec.reads ?? [],
      writes: step.writes,
      workspaceId: step.workspaceId,
      attempt: step.attempts,
      conflicts: step.conflicts,
    };
    const job = (async () => options.run(structuredClone(order), contextOf(live)))();
    const result = await untilStopped(live, job);
    check(live);
    if (result !== undefined && !isJson(result)) throw new StepError('bad_result', '결과를 저장할 수 없는 모양으로 주었습니다');
    if (result === undefined) delete step.result;
    else step.result = structuredClone(result);
  }

  /** 멈추라고 했으면 정한 시간까지만 기다린다 */
  function untilStopped<T>(live: Live, job: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const { step, abort } = live;
      const onAbort = () => {
        timer = setTimeout(() => {
          tell({ type: 'overdue', stepId: step.id });
          // 아직 쓰고 있을 수 있으니 정말 끝난 뒤에 치운다
          const id = step.workspaceId;
          step.workspaceId = null;
          const clean = () => void (id !== null && discard(step.id, id));
          job.then(clean, clean);
          reject(causeOf(live));
        }, stopGraceMs);
      };
      const settled = () => {
        clearTimeout(timer);
        abort.signal.removeEventListener('abort', onAbort);
      };
      if (abort.signal.aborted) onAbort();
      else abort.signal.addEventListener('abort', onAbort, { once: true });
      job.then(
        (value) => (settled(), resolve(value)),
        // 멈추라고 해서 던진 것이면 멈춘 까닭을 남긴다
        (error: unknown) => (settled(), reject(live.cause ? causeOf(live) : error)),
      );
    });
  }

  async function discard(stepId: string, id: string) {
    try {
      await workspaces!.discard(id);
    } catch (error) {
      tell({ type: 'problem', stepId, message: `작업 공간을 치우지 못했습니다: ${toFailure(error).message}` });
    }
  }

  async function dropWorkspace(step: StepState) {
    if (step.workspaceId === null) return;
    await discard(step.id, step.workspaceId);
    step.workspaceId = null;
  }

  /** 한 번에 하나씩 합친다. 겹쳤으면 false */
  async function merge(live: Live): Promise<boolean> {
    const { step } = live;
    const id = step.workspaceId!;
    // 합치는 동안은 자리를 쓰지 않는다
    move(step, 'merging');
    leave(live);
    await save();
    const checkUnlessUnsure = () => {
      if (!live.unsure || brokenSave) check(live);
    };
    checkUnlessUnsure();
    const mine = mergeLine.then(async () => {
      checkUnlessUnsure();
      const changes = await workspaces!.changes(id);
      const wrong = outside(changes, step.writes);
      if (wrong.length > 0) throw new StepError('out_of_area', `맡지 않은 곳을 고쳤습니다: ${wrong.map((change) => (change.type === 'move' ? `${change.path} → ${change.to}` : change.path)).join(', ')}`);
      checkUnlessUnsure();
      live.committing = true;
      try {
        return { changes, result: await workspaces!.merge(id) };
      } finally {
        live.committing = false;
      }
    });
    mergeLine = mine.catch(nothing);
    const { changes, result } = await mine;
    if (result.status === 'merged') {
      // 합쳐진 뒤에는 멈추라고 했어도 된 것이다
      step.changed = structuredClone(result.changed ?? changes);
      return true;
    }
    live.unsure = false;
    if (halt === 'cancel') stopLive(live, CANCELLED);
    step.conflicts = structuredClone(result.conflicts);
    move(step, 'conflict');
    tell({ type: 'conflict', stepId: step.id, conflicts: step.conflicts });
    await save();
    check(live);
    return false;
  }

  function decide(live: Live): Promise<ConflictDecision> | ConflictDecision {
    const { step, spec } = live;
    if (!options.decideConflict) return live.redone === 0 ? 'again' : 'drop';
    const info = structuredClone({ runId: state.id, stepId: step.id, title: spec.title ?? step.id, workspaceId: step.workspaceId!, attempt: step.attempts, conflicts: step.conflicts });
    return ask(live, () => options.decideConflict!(info, live.abort.signal));
  }

  const ask = <T>(live: Live, question: () => Promise<T>) =>
    untilTold<T>(live, (resolve, reject) => {
      (async () => question())().then(resolve, reject);
      return nothing;
    });

  // ── 일하는 쪽이 부르는 것 ───────────────────────────────

  function contextOf(live: Live): StepContext {
    const { step, spec } = live;
    const attempt = step.attempts;
    /** 끝난 일이나 지난번 시도가 뒤늦게 부른 것 */
    const isLate = () => live.ended || step.attempts !== attempt || step.status !== 'running';

    const rest = async <T>(job: () => Promise<T>): Promise<T> => {
      if (isLate()) throw causeOf(live);
      live.resting += 1;
      leave(live);
      try {
        return await job();
      } finally {
        live.resting -= 1;
        if (live.resting === 0 && !live.cause && !isLate()) await seat(live);
      }
    };

    return {
      signal: live.abort.signal,
      rest,
      report: (detail) => {
        if (!isLate() && isJson(detail)) tell({ type: 'report', stepId: step.id, detail });
      },
      spend(amounts) {
        if (finished) return;
        for (const [name, amount] of Object.entries(amounts)) {
          if (!Number.isFinite(amount) || amount < 0) throw new TypeError(`쓴 양은 0 이상의 수여야 합니다: ${name} ${amount}`);
        }
        // 멈춘 뒤에 알린 것도 이미 쓴 것이니 더한다
        for (const [name, amount] of Object.entries(amounts)) {
          step.spent[name] = (step.spent[name] ?? 0) + amount;
          state.spent[name] = (state.spent[name] ?? 0) + amount;
        }
        tell({ type: 'spent', stepId: step.id, amounts });
        void save();
        const over = (spent: Record<string, number>, limits: Record<string, number> = {}) => Object.keys(limits).find((name) => (spent[name] ?? 0) > limits[name]!);
        const mine = over(step.spent, spec.limits?.spend);
        if (mine !== undefined) stopLive(live, { code: 'over_limit', message: `한도를 넘었습니다: ${mine}` });
        const whole = over(state.spent, plan.limits?.spend);
        if (whole !== undefined) endByLimit(whole);
      },
      widen(areas) {
        const mine = live.widening.then(() => widen(areas));
        live.widening = mine.catch(nothing);
        return mine;
      },
      add(added, addOptions) {
        if (isLate()) throw causeOf(live);
        add(added, addOptions?.before, step.id);
      },
    };

    async function widen(areas: Area[]): ReturnType<StepContext['widen']> {
      if (isLate()) throw causeOf(live);
      for (const { path } of areas) if (partsOf(path) === null) throw new TypeError(`바르지 않은 경로: ${path}`);
      const more = areas.filter((area) => !isWithin(step.writes, area));
      if (more.length === 0) return { ok: true };
      // 작업 공간 없이 시작한 일은 고칠 곳이 없다
      if (step.workspaceId === null) return { ok: false, reason: 'read_only' };
      const { allowWiden } = options;
      const info = structuredClone({ runId: state.id, stepId: step.id, title: spec.title ?? step.id, areas: more });
      if (!allowWiden || !(await rest(() => ask(live, () => allowWiden(info, live.abort.signal))))) return { ok: false, reason: 'denied' };
      const claim = { reads: [], writes: more };
      if (wouldLock(live, claim)) return { ok: false, reason: 'deadlock' };
      const grant = () => {
        live.wanted = [];
        step.writes = [...step.writes, ...structuredClone(more)];
      };
      if (holdersAgainst(claim, live).length === 0) grant();
      else {
        live.wanted = more;
        await rest(() =>
          untilTold<void>(live, (resolve) => {
            const waiter = { live, take: () => (grant(), resolve()) };
            widenWaiters.push(waiter);
            return () => {
              live.wanted = [];
              widenWaiters = widenWaiters.filter((other) => other !== waiter);
            };
          }),
        );
      }
      tell({ type: 'widened', stepId: step.id, writes: step.writes });
      await workspaces!.widen?.(step.workspaceId, structuredClone(step.writes));
      await save();
      return { ok: true };
    }
  }

  // ── 밖에서 부르는 것 ──────────────────────────────────

  function add(added: readonly StepSpec[], before: readonly string[] = [], addedBy: string | null = null) {
    if (finished || halt) throw new Error('이미 끝나거나 멈춘 실행입니다');
    // 이어서 다시 하는 일이 전에 더한 것을 또 더할 수 있다. 똑같으면 넘어간다
    const fresh = added.filter((spec) => steps.get(spec.id)?.addedBy !== addedBy || !isRepeat(specs.get(spec.id)!, spec));
    const issues: PlanIssue[] = [];
    for (const id of before) {
      const step = steps.get(id);
      if (!step) issues.push({ code: 'unknown_step', stepId: id, message: `뒤로 미룰 「${id}」이 없습니다` });
      else if ((step.status !== 'waiting' || lives.has(id)) && !added.every((spec) => specs.get(id)!.after?.includes(spec.id))) issues.push({ code: 'already_started', stepId: id, message: `「${id}」은 이미 시작했습니다` });
    }
    const later = new Set(before);
    const next = {
      ...plan,
      steps: [...plan.steps.map((spec) => (later.has(spec.id) ? { ...spec, after: [...new Set([...(spec.after ?? []), ...added.map(({ id }) => id)])] } : spec)), ...fresh],
    };
    issues.push(...checkPlan(next, { hasWorkspaces: workspaces !== undefined, maxSteps: options.maxSteps }));
    if (issues.length > 0) throw new PlanError(issues);

    plan.steps = structuredClone(next.steps);
    for (const spec of plan.steps) specs.set(spec.id, spec);
    for (const { id } of fresh) {
      const step = newStep(specs.get(id)!, addedBy);
      state.steps.push(step);
      steps.set(id, step);
    }
    // 줄에 서 있던 것이 다시 기다려야 할 수 있다
    for (const id of before) unqueue(steps.get(id)!);
    if (fresh.length > 0) tell({ type: 'added', stepId: addedBy, steps: fresh.map(({ id }) => id) });
    void save();
    // 이어서 더하는 것까지 받은 뒤에 시작한다
    queueMicrotask(pump);
  }

  function unqueue(step: StepState) {
    const at = queue.indexOf(step);
    if (at >= 0) queue.splice(at, 1);
  }

  function cancelStep(id: string): boolean {
    const step = steps.get(id);
    if (!step || finished || isSettled(step)) return false;
    const live = lives.get(id);
    if (live) {
      if (live.committing || live.unsure || live.cause) return false;
      stopLive(live, CANCELLED);
    } else if (step.status === 'merging') return false;
    else {
      unqueue(step);
      move(step, 'cancelled', CANCELLED);
      void save();
    }
    pump();
    return true;
  }

  /** 앱이 꺼지며 남은 작업 공간을 치우고, 합치던 것부터 잇는다 */
  async function open() {
    const merging = state.steps.filter(({ status, workspaceId }) => (status === 'merging' || status === 'conflict') && workspaceId !== null);
    if (resumed && workspaces) {
      const kept = new Set(merging.map(({ workspaceId }) => workspaceId));
      try {
        for (const id of await workspaces.list(state.id)) if (!kept.has(id)) await discard(state.id, id);
      } catch (error) {
        tell({ type: 'problem', stepId: null, message: `남은 작업 공간을 찾지 못했습니다: ${toFailure(error).message}` });
      }
      for (const step of state.steps) if (!merging.includes(step)) step.workspaceId = null;
    }
    await save();
    for (const step of merging) {
      if (isSettled(step)) await dropWorkspace(step);
      else begin(step, 'merge');
    }
    opened = true;
    pump();
  }
  tell({ type: 'run', status: 'running', failure: null });
  void open();

  return {
    id: state.id,
    done,
    state: () => (syncTime(), structuredClone(state)),
    stop() {
      halt ??= 'stop';
      pump();
    },
    cancel() {
      if (finished) return;
      halt = 'cancel';
      queue.length = 0;
      for (const step of state.steps) if (!lives.has(step.id) && !isSettled(step) && step.status !== 'merging') move(step, 'cancelled', CANCELLED);
      for (const live of lives.values()) stopLive(live, CANCELLED);
      pump();
    },
    cancelStep,
    add: (added, addOptions) => add(added, addOptions?.before),
  };
}

/** 전에 더한 것과 같은지. 그 뒤에 다른 일을 더 기다리게 됐어도 같은 것으로 본다 */
function isRepeat(old: StepSpec, spec: StepSpec): boolean {
  if (!isJson(spec)) return false;
  const plain = ({ after: _, ...rest }: StepSpec): unknown => JSON.parse(JSON.stringify(rest));
  return isSame(plain(old), plain(spec)) && (spec.after ?? []).every((id) => old.after?.includes(id));
}

/** 저장할 수 있는 값끼리 같은지. 칸의 차례는 보지 않는다 */
function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && isSame((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
