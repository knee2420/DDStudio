import type { BackgroundTasks, ItemMove, ItemStatus, JobView } from 'background-tasks';
import { isSettled } from 'background-tasks';
import type { Measurement } from 'telemetry';
import { AppError } from '../../ipc/common/appError';
import { agentFlow, type ITelemetryService } from '../../telemetry/common/telemetry';

interface LiveItem {
  measurement: Measurement;
  /** 상태마다 머문 시간 */
  spent: Partial<Record<ItemStatus, number>>;
  status: ItemStatus;
  since: number;
}

/**
 * 맡긴 일의 처음부터 끝까지를 남긴다. 에이전트가 맡겼으면 그 에이전트의 흐름에 이어진다.
 * 제목, 주소, 결과, 실패의 글은 남기지 않는다. 종류와 상태와 까닭(code), 딸린 세션의 번호만 적는다
 */
export function measureTasks(tasks: BackgroundTasks, resources: Readonly<Record<string, number>>, telemetry: ITelemetryService, sessionOf: (job: JobView) => string | null): { dispose(): void } {
  if (!telemetry.enabled) return { dispose: () => undefined };
  const jobs = new Map<string, Measurement>();
  const items = new Map<string, LiveItem>();

  const jobOf = ({ jobId, kind, owner, parentJobId }: ItemMove): Measurement => {
    let job = jobs.get(jobId);
    if (!job) {
      const above = (parentJobId !== null && jobs.get(parentJobId)) || telemetry.flows.within(agentFlow(owner));
      jobs.set(jobId, (job = above.start('tasks.job', { attributes: { kind } })));
    }
    return job;
  };
  const onMove = (move: ItemMove) => {
    const { itemId, kind, from, to, attempts, code, at } = move;
    telemetry.count('tasks.moves', 1, { kind, to });
    let item = items.get(itemId);
    if (!item) {
      // 지난번에 끊긴 것을 정리한 것이다. 이 앱에서 돈 적이 없어 잴 시간이 없다
      if (isSettled(to)) return;
      items.set(itemId, (item = { measurement: jobOf(move).start('tasks.item', { attributes: { kind } }), spent: {}, status: to, since: at }));
    } else {
      item.spent[item.status] = (item.spent[item.status] ?? 0) + (at - item.since);
      if (from === 'waiting' && to === 'running') telemetry.observe('tasks.wait_ms', at - item.since, { by: { kind } });
      Object.assign(item, { status: to, since: at });
    }
    if (!isSettled(to)) {
      item.measurement.event(to, { attempts, code });
    } else {
      items.delete(itemId);
      const { spent, measurement } = item;
      measurement.set({ outcome: to, code, attempts, waited_ms: spent.waiting, ran_ms: spent.running, paused_ms: spent.paused, asked_ms: spent.asking, retry_wait_ms: spent.retrying, stopping_ms: spent.stopping });
      // 없는 페이지처럼 종류가 까닭을 댄 실패는 앱의 오류가 아니다. 까닭을 모르는 것만 오류로 남긴다
      if (to === 'failed' && code === 'error') measurement.fail(new AppError('io_error', '맡긴 일에서 뜻밖의 오류가 났습니다'));
      else measurement.end();
    }
    for (const { name, running, waiting } of tasks.seats()) {
      // 묶음의 이름에는 사이트 주소가 있어 자원만 남긴다
      if (Object.hasOwn(resources, name)) telemetry.observe('tasks.seats', running, { unit: 'count', by: { resource: name }, about: { limit: resources[name], waiting } });
    }
  };
  const finishJob = (view: JobView) => {
    const { id, status, items: all, counts, reruns } = view;
    const job = jobs.get(id);
    jobs.delete(id);
    job?.set({ session: sessionOf(view), outcome: status, items: all.length, done: counts.done, partial: counts.partial, failed: counts.failed, stopped: counts.stopped, interrupted: counts.interrupted, reruns });
    job?.end();
  };
  const late = new Map<string, { since: number; kind: string; timer: ReturnType<typeof setInterval> }>();
  const forgetLate = (itemId: string) => {
    clearInterval(late.get(itemId)?.timer);
    late.delete(itemId);
  };
  const stops = [
    tasks.onMove((move) => {
      if (isSettled(move.to)) forgetLate(move.itemId);
      onMove(move);
    }),
    tasks.onOverdue(({ itemId, kind }) => {
      forgetLate(itemId);
      const since = items.get(itemId)?.since ?? Date.now();
      items.get(itemId)?.measurement.event('overdue');
      const say = () => telemetry.metric('tasks.overdue_ms', Date.now() - since, 'ms', { kind });
      say();
      // 끝내 멈추지 않으면 값이 커져 큰 사건으로 남는다
      const timer = setInterval(say, 10_000);
      timer.unref();
      late.set(itemId, { since, kind, timer });
    }),
    tasks.onFinished(finishJob),
  ];
  return {
    /** 앱을 닫는다. 다음에 이어 하므로 실패가 아니다 */
    dispose() {
      for (const stop of stops) stop();
      for (const itemId of [...late.keys()]) forgetLate(itemId);
      for (const measurement of [...[...items.values()].map((item) => item.measurement), ...jobs.values()]) {
        measurement.set({ outcome: 'app_closed' });
        measurement.end();
      }
      items.clear();
      jobs.clear();
    },
  };
}
