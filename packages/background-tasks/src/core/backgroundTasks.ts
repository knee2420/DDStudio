import { TaskError } from './errors';
import { memoryStore } from './memoryStore';
import { FRESH, isSettled, readJob, toView } from './records';
import { createRegistry, sandboxRules } from './registry';
import { createSeats, type SeatNeed } from './seats';
import { delay, stopwatch } from './timers';
import type { BackgroundTasks, BackgroundTasksOptions, Failure, ItemMove, ItemRecord, ItemStatus, ItemView, JobRecord, JobView, RunContext, SubmitRequest, TaskKind } from './types';

interface LiveItem {
  stop: AbortController;
  /** 사람이나 위의 작업이 멈추라고 했다. 앱을 닫느라 끊은 것과 구별한다 */
  stopRequested: boolean;
  grace?: ReturnType<typeof setTimeout>;
  answer?: (value: unknown) => void;
  ended: Promise<void>;
}
interface LiveJob {
  record: JobRecord;
  live: Map<string, LiveItem>;
  waiters: Set<{ resolve: (job: JobView) => void; reject: (error: unknown) => void }>;
  writing?: Promise<void>;
  dirty: boolean;
}
interface Origin {
  job: LiveJob;
  item: ItemRecord;
  as: string | null;
  signal: AbortSignal;
}

const MAX_ITEMS = 1_000;
const MAX_DEPTH = 4;
const MAX_CUTS = 3;
const MAX_RETRY_WAIT_MS = 60_000;

const jobIdOf = (itemId: string) => itemId.slice(0, itemId.lastIndexOf('/'));
const toFailure = (error: unknown): Failure =>
  error instanceof TaskError
    ? { code: error.code, message: error.message, temporary: error.temporary, ...(error.detail !== undefined && { detail: error.detail }) }
    : { code: 'error', message: error instanceof Error ? error.message : String(error), temporary: false };

export function createBackgroundTasks(options: BackgroundTasksOptions): BackgroundTasks {
  const { resources, store = memoryStore(), places = {}, admit, stopGraceMs = 5_000, maxReruns = 5, onError = () => undefined } = options;
  const registry = createRegistry(resources, places);
  const seats = createSeats(resources);
  const jobs = new Map<string, LiveJob>();
  const listeners = {
    change: new Set<(jobId: string) => void>(),
    finished: new Set<(job: JobView) => void>(),
    ask: new Set<(job: JobView, item: ItemView) => void>(),
    move: new Set<(move: ItemMove) => void>(),
    overdue: new Set<(move: ItemMove) => void>(),
  };
  let phase: 'new' | 'open' | 'closing' | 'closed' = 'new';

  const view = ({ record }: LiveJob) => toView(record, registry.get(record.kind));
  function emit<A extends unknown[]>(targets: Set<(...args: A) => void>, ...args: A) {
    for (const listener of targets) {
      try {
        listener(...args);
      } catch (error) {
        onError(error, '듣는 쪽');
      }
    }
  }
  function mustGet(jobId: string) {
    const job = jobs.get(jobId);
    if (!job) throw new TaskError('unknown_job', '없는 작업입니다');
    return job;
  }
  const childrenOf = (jobId: string, itemId?: string) =>
    [...jobs.values()].filter(({ record: { parent } }) => parent?.jobId === jobId && (itemId === undefined || parent.itemId === itemId));
  const active = (job: LiveJob) => job.record.items.some((item) => !isSettled(item.status));

  // ── 적기 ──────────────────────────────────────────────

  /** 적는 동안 또 바뀌면 마지막 모양만 한 번 더 적는다 */
  function persist(job: LiveJob): Promise<void> {
    job.dirty = true;
    job.writing ??= (async () => {
      while (job.dirty && phase !== 'closed') {
        job.dirty = false;
        await store.save(structuredClone(job.record)).catch((error: unknown) => onError(error, '저장'));
      }
      job.writing = undefined;
    })();
    return job.writing;
  }
  function changed(job: LiveJob, save = true) {
    if (save) void persist(job);
    emit(listeners.change, job.record.id);
  }

  const moveOf = ({ record }: LiveJob, item: ItemRecord, from: ItemStatus | null): ItemMove => ({
    jobId: record.id,
    itemId: item.id,
    kind: record.kind,
    owner: record.owner,
    parentJobId: record.parent?.jobId ?? null,
    from,
    to: item.status,
    attempts: item.attempts,
    code: item.failure?.code ?? null,
    at: Date.now(),
  });
  /** 항목을 바꾸는 곳은 여기뿐이다. 상태가 달라졌으면 알린다 */
  function patchItem(job: LiveJob, item: ItemRecord, patch: Partial<ItemRecord>) {
    const from = item.status;
    Object.assign(item, patch);
    if (item.status !== from) emit(listeners.move, moveOf(job, item, from));
  }

  /** 모두 끝났으면 적은 뒤에 한 번 알린다 */
  async function settle(job: LiveJob) {
    const { record } = job;
    if (active(job) || record.finishedAt !== null) return;
    record.finishedAt = Date.now();
    record.seen = false;
    changed(job);
    await persist(job);
    // 적는 사이에 다시 맡겼거나 지웠다
    if (record.finishedAt === null || !jobs.has(record.id)) return;
    const result = view(job);
    for (const waiter of job.waiters) waiter.resolve(result);
    job.waiters.clear();
    emit(listeners.finished, result);
  }

  // ── 항목 하나 돌리기 ──────────────────────────────────

  function start(job: LiveJob, item: ItemRecord) {
    const live: LiveItem = { stop: new AbortController(), stopRequested: false, ended: Promise.resolve() };
    job.live.set(item.id, live);
    live.ended = (async () => {
      const outcome = await runItem(job, item, live).catch((error: unknown): Partial<ItemRecord> => ({ status: 'failed', failure: toFailure(error) }));
      clearTimeout(live.grace);
      job.live.delete(item.id);
      if (!outcome) return;
      patchItem(job, item, { doing: null, question: null, questionDetail: null, retryAt: null, overdue: false, finishedAt: Date.now(), ...outcome });
      changed(job);
      await settle(job);
    })();
  }

  function needsOf(kind: TaskKind, item: ItemRecord): SeatNeed[] {
    const needs: SeatNeed[] = [...new Set(kind.uses)].map((name) => ({ name, limit: resources[name]! }));
    const { group } = item;
    if (group !== null && kind.group) {
      const { limit, gapMs } = kind.group;
      needs.push({ name: `${kind.name}:${group}`, limit, gapMs: typeof gapMs === 'function' ? () => gapMs(group) : gapMs });
    }
    return needs;
  }

  /** 끝난 모양을 돌려준다. 앱을 닫느라 끊겼으면 null이고, 적힌 것은 그대로 둔다 */
  async function runItem(job: LiveJob, item: ItemRecord, live: LiveItem): Promise<Partial<ItemRecord> | null> {
    const kind = registry.get(job.record.kind);
    if (!kind) throw new TaskError('unknown_kind', `등록되지 않은 종류입니다: ${job.record.kind}`);
    for (let tries = 1; ; tries++) {
      let error: unknown;
      try {
        return await attempt(kind, job, item, live);
      } catch (caught) {
        error = caught;
      }
      if (live.stopRequested) return { status: 'stopped' };
      if (phase !== 'open') return null;

      const failure = toFailure(error);
      const asked = error instanceof TaskError ? error.retryAfterMs : undefined;
      const wait = asked ?? (kind.retry ? kind.retry.baseDelayMs * 2 ** (tries - 1) : 0);
      if (!failure.temporary || !kind.retry || tries > kind.retry.times || wait > (kind.retry.maxDelayMs ?? MAX_RETRY_WAIT_MS)) {
        return { status: 'failed', failure };
      }
      // 상대가 기다리라고 했으면 같은 묶음의 새 일도 늦춘다
      if (asked !== undefined && item.group !== null && kind.group) seats.coolDown(`${kind.name}:${item.group}`, asked);
      patchItem(job, item, { status: 'retrying', doing: null, overdue: false, failure, retryAt: Date.now() + wait });
      changed(job);
      // 기다리다 끊기면 다음 차례의 자리 잡기가 바로 거절된다
      await delay(wait, live.stop.signal).catch(() => undefined);
    }
  }

  async function attempt(kind: TaskKind, job: LiveJob, item: ItemRecord, live: LiveItem): Promise<Partial<ItemRecord>> {
    const needs = needsOf(kind, item);
    const abort = new AbortController();
    const onStop = () => abort.abort(live.stop.signal.reason);
    if (live.stop.signal.aborted) throw live.stop.signal.reason;
    live.stop.signal.addEventListener('abort', onStop, { once: true });

    let release = () => {};
    /** 자리를 내놓고 기다리는 까닭들. 여럿이면 맨 나중 것을 보인다 */
    const resting: Partial<ItemRecord>[] = [];
    let entering: Promise<void> | null = null;
    let over = false;
    let timedOut = false;
    const clock = stopwatch(kind.timeoutMs, () => {
      timedOut = true;
      markStopping(job, item, live, '시간이 지나 멈추는 중');
      abort.abort(new TaskError('timeout', `${kind.timeoutMs}ms 안에 끝나지 않았습니다`, { temporary: true }));
    });
    /** 다시 앉기를 기다리는 사이에 또 불러도 자리는 하나만 잡는다 */
    const enter = () =>
      (entering ??= (async () => {
        try {
          release = await seats.take(job.record.owner, needs, live.stop.signal);
          clock.run();
          // 기다리는 사이에 끝났거나 또 쉬기로 했다
          if (over || resting.length > 0) leave();
        } finally {
          entering = null;
        }
      })());
    const leave = () => {
      clock.pause();
      release();
    };
    const mark = (patch: Partial<ItemRecord>) => {
      if (abort.signal.aborted) return;
      patchItem(job, item, patch);
      changed(job);
    };

    /** 자리를 내놓고 기다린다. 여럿을 함께 기다리면 마지막 것이 끝난 뒤에 자리를 다시 잡는다 */
    async function rest<T>(patch: Partial<ItemRecord>, wait: () => Promise<T>): Promise<T> {
      if (resting.length === 0) leave();
      resting.push(patch);
      mark(patch);
      try {
        return await wait();
      } finally {
        resting.splice(resting.indexOf(patch), 1);
        if (resting.length === 0) await enter();
        // 다른 것을 아직 기다리면 그 모습으로 돌아간다
        mark({ question: null, questionDetail: null, doing: null, ...(resting.at(-1) ?? { status: 'running' }) });
      }
    }

    const context: RunContext = {
      jobId: job.record.id,
      itemId: item.id,
      owner: job.record.owner,
      attempt: 0,
      signal: abort.signal,
      report({ doing, done, total }) {
        if (doing !== undefined) item.doing = doing;
        if (done !== undefined) item.progress = { done, total: total ?? item.progress?.total ?? done };
        changed(job, false);
      },
      async call<T>(method: string, params: unknown = null, onProgress: (value: unknown) => void = () => undefined) {
        const place = registry.placeOf(kind);
        if (!place) throw new Error(`${kind.name}: place를 적지 않았습니다`);
        abort.signal.throwIfAborted();
        return (await place.call({ method, params, signal: abort.signal, onProgress, rules: sandboxRules(kind, item.input) })) as T;
      },
      submit: ({ as = null, ...request }) => submit({ ...request, owner: job.record.owner }, { job, item, as, signal: abort.signal }),
      rest: (work, doing) => rest({ status: 'paused', doing: doing ?? null }, work),
      wait: (jobId) => rest({ status: 'paused', doing: null }, () => wait(jobId)),
      ask: (question, detail = null) =>
        rest({ status: 'asking', question, questionDetail: detail, doing: null }, () => {
          if (live.answer) throw new Error('물음은 한 번에 하나만 할 수 있습니다');
          return new Promise((resolve, reject) => {
            const onAbort = () => finish(() => reject(abort.signal.reason));
            const finish = (then: () => void) => {
              abort.signal.removeEventListener('abort', onAbort);
              live.answer = undefined;
              then();
            };
            if (abort.signal.aborted) return reject(abort.signal.reason);
            abort.signal.addEventListener('abort', onAbort, { once: true });
            live.answer = (value) => finish(() => resolve(value));
            const seen = view(job);
            emit(listeners.ask, seen, seen.items.find(({ id }) => id === item.id)!);
          });
        }),
      result,
    };

    let ok = false;
    try {
      await enter();
      item.attempts += 1;
      context.attempt = item.attempts;
      mark({ status: 'running', startedAt: item.startedAt ?? Date.now(), retryAt: null, failure: null });
      const { summary, result: value, missing } = await kind.run(item.input, context);
      if (value !== undefined) await store.saveResult(job.record.id, item.id, value);
      ok = true;
      // 멈추라는 말보다 먼저 끝났으면 된 것이다
      return { status: missing ? 'partial' : 'done', summary, missing: missing ?? null, failure: null };
    } catch (error) {
      throw timedOut && !live.stopRequested ? abort.signal.reason : error;
    } finally {
      over = true;
      leave();
      clearTimeout(live.grace);
      live.stop.signal.removeEventListener('abort', onStop);
      if (!ok) {
        // 딸린 작업까지 실제로 멈춘 뒤에 끝났다고 한다
        abort.abort(new TaskError('stopped', '위의 일이 끝났습니다'));
        await Promise.all(childrenOf(job.record.id, item.id).filter(active).map((child) => wait(child.record.id).catch(() => undefined)));
      }
    }
  }

  // ── 멈추기 ────────────────────────────────────────────

  function markStopping(job: LiveJob, item: ItemRecord, live: LiveItem, doing: string | null = null) {
    patchItem(job, item, { status: 'stopping', question: null, questionDetail: null, retryAt: null, doing });
    clearTimeout(live.grace);
    live.grace = setTimeout(() => {
      item.overdue = true;
      emit(listeners.overdue, moveOf(job, item, item.status));
      changed(job);
    }, stopGraceMs);
    changed(job);
  }

  function stopItem(job: LiveJob, item: ItemRecord) {
    const live = job.live.get(item.id);
    if (!live || live.stopRequested) return;
    live.stopRequested = true;
    markStopping(job, item, live);
    live.stop.abort(new TaskError('stopped', '멈추라고 했습니다'));
  }

  async function stopAll(job: LiveJob, items: ItemRecord[]): Promise<void> {
    const ending = items.flatMap((item) => job.live.get(item.id)?.ended ?? []);
    const children = items.flatMap((item) => childrenOf(job.record.id, item.id));
    for (const item of items) stopItem(job, item);
    await Promise.all([...ending, ...children.map((child) => stopAll(child, child.record.items))]);
  }

  // ── 맡기기 ────────────────────────────────────────────

  function assertOpen() {
    if (phase !== 'open') throw new TaskError('closed', phase === 'new' ? 'open을 먼저 불러야 합니다' : '앱을 닫는 중이라 맡지 않습니다');
  }

  async function assertAllowed(kind: TaskKind, owner: string, items: number) {
    registry.placeOf(kind);
    const refusal = await admit?.({ kind: kind.name, feature: kind.feature ?? null, owner, items });
    if (refusal) throw new TaskError('not_allowed', refusal);
    assertOpen();
  }

  function linkToOrigin(job: LiveJob, { signal }: Origin) {
    const stop = () => {
      if (phase === 'open') void stopAll(job, job.record.items);
    };
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  }

  function restart(job: LiveJob, items: ItemRecord[]) {
    job.record.finishedAt = null;
    job.record.seen = false;
    for (const item of items) patchItem(job, item, FRESH);
    for (const item of items) start(job, item);
    changed(job);
  }

  const undone = (job: LiveJob) => job.record.items.filter(({ status }) => isSettled(status) && status !== 'done');
  /** 이어 할 때는 일부만 된 것도 그대로 쓴다. 다시 해도 빠지는 것은 또 빠진다 */
  const unusable = (job: LiveJob) => undone(job).filter(({ status }) => status !== 'partial');

  async function submit(request: SubmitRequest, origin?: Origin): Promise<JobView> {
    assertOpen();
    origin?.signal.throwIfAborted();
    const kind = registry.get(request.kind);
    if (!kind) throw new TaskError('unknown_kind', `등록되지 않은 종류입니다: ${request.kind}`);

    let parts;
    try {
      parts = kind.split(kind.parse(request.input));
    } catch (error) {
      throw error instanceof TaskError ? error : new TaskError('bad_input', error instanceof Error ? error.message : String(error), { cause: error });
    }
    const id = crypto.randomUUID();
    const items = new Map<string, ItemRecord>();
    for (const part of parts) {
      const same = items.get(part.key);
      if (same) same.copies += 1;
      else items.set(part.key, { id: `${id}/${items.size}`, key: part.key, label: part.label ?? part.key, input: part.input, group: part.group ?? null, copies: 1, ...FRESH });
    }
    const limit = kind.maxItems ?? MAX_ITEMS;
    if (items.size === 0) throw new TaskError('empty', `${kind.label}: 할 것이 없습니다`);
    if (items.size > limit) throw new TaskError('too_many', `${kind.label}: 한 번에 ${limit}개까지 맡길 수 있습니다 (${items.size}개)`);
    if (origin) {
      let depth = 1;
      for (let at = origin.job.record.parent; at; at = jobs.get(at.jobId)?.record.parent ?? null) depth += 1;
      if (depth >= MAX_DEPTH) throw new TaskError('too_deep', `작업이 작업을 낳는 것은 ${MAX_DEPTH}단계까지입니다`);
    }

    // 전에 맡긴 같은 작업이 있으면 쓸 수 있는 것은 두고 나머지만 이어서 한다
    const inputs = (list: Iterable<ItemRecord>) => JSON.stringify([...list].map((item) => [item.key, item.input]));
    const before = origin?.as
      ? childrenOf(origin.job.record.id, origin.item.id).find(({ record }) => record.parent?.as === origin.as && record.kind === kind.name && inputs(record.items) === inputs(items.values()))
      : undefined;
    await assertAllowed(kind, request.owner, before ? unusable(before).length : items.size);
    origin?.signal.throwIfAborted();
    if (before) {
      const left = unusable(before);
      if (left.length > 0) restart(before, left);
      linkToOrigin(before, origin!);
      return view(before);
    }

    const job: LiveJob = {
      record: {
        v: 1,
        id,
        kind: kind.name,
        title: request.title ?? kind.label,
        owner: request.owner,
        parent: origin ? { jobId: origin.job.record.id, itemId: origin.item.id, as: origin.as } : null,
        createdAt: Date.now(),
        finishedAt: null,
        reruns: 0,
        seen: false,
        items: [...items.values()],
      },
      live: new Map(),
      waiters: new Set(),
      dirty: false,
    };
    // 번호를 주기 전에 적는다. 적지 못하면 맡지 않는다
    await store.save(structuredClone(job.record));
    assertOpen();
    jobs.set(id, job);
    for (const item of job.record.items) emit(listeners.move, moveOf(job, item, null));
    for (const item of job.record.items) start(job, item);
    if (origin) linkToOrigin(job, origin);
    changed(job, false);
    return view(job);
  }

  async function wait(jobId: string, signal?: AbortSignal): Promise<JobView> {
    const job = mustGet(jobId);
    signal?.throwIfAborted();
    if (job.record.finishedAt !== null) return view(job);
    assertOpen();
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        job.waiters.delete(waiter);
        reject(signal!.reason);
      };
      const done = <T>(then: (value: T) => void) => (value: T) => {
        signal?.removeEventListener('abort', onAbort);
        then(value);
      };
      const waiter = { resolve: done(resolve), reject: done(reject) };
      signal?.addEventListener('abort', onAbort, { once: true });
      job.waiters.add(waiter);
    });
  }

  async function result(itemId: string) {
    mustGet(jobIdOf(itemId));
    return store.readResult(jobIdOf(itemId), itemId);
  }

  // ── 되살리기 ──────────────────────────────────────────

  /** 이어서 할 것이면 true. 아니면 끝난 모양으로 바꾼다 */
  function revive(job: LiveJob, item: ItemRecord): boolean {
    const wasRunning = item.status !== 'waiting' && item.status !== 'retrying';
    const end = (status: 'stopped' | 'interrupted', code: string, message: string) => {
      patchItem(job, item, { status, doing: null, question: null, questionDetail: null, retryAt: null, overdue: false, finishedAt: Date.now(), failure: status === 'stopped' ? null : { code, message, temporary: false } });
      return false;
    };
    const kind = registry.get(job.record.kind);
    if (item.status === 'stopping') return end('stopped', '', '');
    if (!kind) return end('interrupted', 'unknown_kind', `이 앱이 모르는 종류입니다: ${job.record.kind}`);
    if (kind.afterRestart === 'mark') return end('interrupted', 'app_closed', wasRunning ? '하던 도중 앱이 꺼졌습니다. 어디까지 됐는지 확인하세요' : '시작하기 전에 앱이 꺼졌습니다');
    const { parent } = job.record;
    const origin = parent && jobs.get(parent.jobId)?.record.items.find(({ id }) => id === parent.itemId);
    // 위의 일이 다시 돌면서 이어 맡긴다. 여기서도 이어 하면 두 번 돈다
    if (parent && origin?.status !== 'done' && origin?.status !== 'partial') return end('interrupted', 'app_closed', '앱이 꺼져 끊겼습니다');
    if (wasRunning) item.cuts += 1;
    if (item.cuts >= MAX_CUTS) return end('interrupted', 'keeps_crashing', `이 일을 하다 앱이 ${item.cuts}번 꺼져 더는 저절로 하지 않습니다`);
    // 이 앱에서는 처음 보는 것이다
    Object.assign(item, { ...FRESH, attempts: item.attempts, cuts: item.cuts });
    emit(listeners.move, moveOf(job, item, null));
    return true;
  }

  return {
    register: registry.register,
    kinds: registry.list,
    async open() {
      if (phase !== 'new') throw new Error('open은 한 번만 부릅니다');
      const saved = await store.load();
      let unreadable = 0;
      for (const value of saved) {
        const record = readJob(value);
        if (record) jobs.set(record.id, { record, live: new Map(), waiters: new Set(), dirty: false });
        else unreadable += 1;
      }
      phase = 'open';
      const cut = [...jobs.values()].filter(active);
      // 위의 상태를 보고 정하므로, 바꾸기 전에 모두 정해 둔다
      const plans = cut.map((job) => ({ job, items: job.record.items.filter((item) => !isSettled(item.status)) }));
      let continued = 0;
      let interrupted = 0;
      const going: [LiveJob, ItemRecord][] = [];
      for (const { job, items } of plans) {
        for (const item of items) {
          if (revive(job, item)) going.push([job, item]);
          else interrupted += 1;
        }
      }
      for (const [job, item] of going) {
        continued += 1;
        start(job, item);
      }
      for (const job of cut) changed(job);
      // 끝났다고 알리기 전에 꺼진 것도 여기서 알린다
      await Promise.all([...jobs.values()].map(settle));
      return { continued, interrupted, unreadable };
    },
    submit: (request) => submit(request),
    wait,
    async rerun(jobId, keys) {
      assertOpen();
      const job = mustGet(jobId);
      const kind = registry.get(job.record.kind);
      if (!kind) throw new TaskError('unknown_kind', `등록되지 않은 종류입니다: ${job.record.kind}`);
      if (job.record.reruns >= maxReruns) throw new TaskError('too_many_reruns', `이미 ${maxReruns}번 다시 했습니다. 방법을 바꾸거나 사람에게 물으세요`);
      const pick = () => undone(job).filter(({ key }) => !keys || keys.includes(key));
      if (pick().length === 0) throw new TaskError('nothing_to_do', '다시 할 것이 없습니다');
      await assertAllowed(kind, job.record.owner, pick().length);
      const targets = pick();
      if (targets.length > 0) {
        job.record.reruns += 1;
        restart(job, targets);
      }
      return view(job);
    },
    async stop(id) {
      const job = jobs.get(id) ?? mustGet(jobIdOf(id));
      await stopAll(job, job.record.items.filter((item) => job.record.id === id || item.id === id));
    },
    answer(itemId, value) {
      const answer = jobs.get(jobIdOf(itemId))?.live.get(itemId)?.answer;
      answer?.(value);
      return answer !== undefined;
    },
    list: () => [...jobs.values()].map(view).reverse().sort((a, b) => b.createdAt - a.createdAt),
    get: (jobId) => {
      const job = jobs.get(jobId);
      return job ? view(job) : null;
    },
    input: (itemId) => structuredClone(jobs.get(jobIdOf(itemId))?.record.items.find(({ id }) => id === itemId)?.input),
    result,
    async markSeen(jobId) {
      const job = mustGet(jobId);
      if (job.record.finishedAt === null) return;
      job.record.seen = true;
      changed(job);
      await persist(job);
    },
    async forget(jobId) {
      const family = [mustGet(jobId)];
      for (const job of family) family.push(...childrenOf(job.record.id));
      if (family.some((job) => job.record.finishedAt === null)) throw new TaskError('still_running', '끝난 작업만 지울 수 있습니다');
      for (const job of family) {
        jobs.delete(job.record.id);
        await job.writing;
        await store.remove(job.record.id);
      }
      emit(listeners.change, jobId);
    },
    seats: () => seats.status(Object.keys(resources)),
    onChange: (listener) => (listeners.change.add(listener), () => void listeners.change.delete(listener)),
    onMove: (listener) => (listeners.move.add(listener), () => void listeners.move.delete(listener)),
    onOverdue: (listener) => (listeners.overdue.add(listener), () => void listeners.overdue.delete(listener)),
    onFinished: (listener) => (listeners.finished.add(listener), () => void listeners.finished.delete(listener)),
    onAsk: (listener) => (listeners.ask.add(listener), () => void listeners.ask.delete(listener)),
    async close() {
      if (phase !== 'open') return;
      phase = 'closing';
      const reason = new TaskError('closed', '앱을 닫습니다');
      const all = [...jobs.values()];
      for (const job of all) {
        for (const waiter of job.waiters) waiter.reject(reason);
        job.waiters.clear();
      }
      const lives = all.flatMap((job) => [...job.live.values()]);
      for (const live of lives) live.stop.abort(reason);
      const giveUp = new AbortController();
      await Promise.race([Promise.all(lives.map((live) => live.ended)), delay(stopGraceMs, giveUp.signal).catch(() => undefined)]);
      giveUp.abort();
      for (const job of all.filter(active)) {
        // 제대로 멈춘 것은 갑자기 죽은 것으로 세지 않는다
        if (registry.get(job.record.kind)?.afterRestart === 'continue') {
          for (const item of job.record.items) if (!isSettled(item.status) && !job.live.has(item.id)) item.status = 'waiting';
        }
        void persist(job);
      }
      await Promise.all(all.map((job) => job.writing));
      for (const live of lives) clearTimeout(live.grace);
      phase = 'closed';
      seats.dispose();
    },
  };
}
