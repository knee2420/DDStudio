import { ProcessHostError } from './errors';
import { createOutputTail } from './outputTail';
import { PING, SHUTDOWN } from './protocol';
import { DEFAULT_RESTART, nextRestartDelay } from './restartPolicy';
import type { ExitInfo, ProcessHost, ProcessHostOptions, ProcessLink, ProcessState, ProcessStatus, RequestOptions } from './types';

interface Flight {
  mayBlockUntil: number;
  exited: (error: ProcessHostError) => void;
}
interface Waiter {
  resolve: () => void;
  reject: (error: Error) => void;
}

export function createProcessHost(options: ProcessHostOptions): ProcessHost {
  const { startTimeoutMs = 10_000, requestTimeoutMs = 30_000, stopTimeoutMs = 3_000, cancelGraceMs = 2_000, health = false } = options;
  const policy = { ...DEFAULT_RESTART, ...options.restart };

  let state: ProcessState = 'idle';
  let link: ProcessLink | undefined;
  let restarts = 0;
  let lastExit: ExitInfo | undefined;
  let lastError: string | undefined;
  /** 우리가 강제로 끝낸 까닭. 프로세스를 새로 띄울 때 지운다 */
  let killReason: string | undefined;
  let crashTimes: number[] = [];
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let healthTimer: ReturnType<typeof setTimeout> | undefined;
  let startWaiters: Waiter[] = [];
  let stopWaiters: (() => void)[] = [];
  /** 취소를 듣지 않아 우리가 끝낸 프로세스. 사고가 아니므로 재시작 횟수를 세지 않는다 */
  let killedOnPurpose: ProcessLink | undefined;
  /** 지금 프로세스에 보낸 요청들. 프로세스가 죽으면 모두 실패시킨다 */
  const flights = new Set<Flight>();
  const tail = createOutputTail(options.onOutput);
  const statusHandlers = new Set<(status: ProcessStatus) => void>();
  const notificationHandlers = new Set<(method: string, params: unknown) => void>();

  const status = (): ProcessStatus => ({ state, pid: link?.pid, restarts, lastExit, lastError });

  function setState(next: ProcessState) {
    state = next;
    for (const handler of statusHandlers) handler(status());
  }

  function settleStart(error?: Error) {
    const waiters = startWaiters;
    startWaiters = [];
    for (const waiter of waiters) error ? waiter.reject(error) : waiter.resolve();
  }

  function send(target: ProcessLink, method: string, params: unknown, options: RequestOptions, graceMs: number | false = false) {
    const { signal, timeoutMs = requestTimeoutMs, mayBlockMs = 0, onProgress } = options;
    return new Promise<unknown>((resolve, reject) => {
      const cancelled = () => new ProcessHostError('cancelled', `${method} 요청을 취소했습니다`);
      if (signal?.aborted) return reject(cancelled());

      const abort = new AbortController();
      /** 그만두기로 한 까닭. 일이 실제로 멈춘 뒤에 이것으로 답한다 */
      let givenUp: ProcessHostError | undefined;
      let graceTimer: ReturnType<typeof setTimeout> | undefined;
      const finish = (settle: () => void) => {
        if (!flights.delete(flight)) return;
        clearTimeout(timer);
        clearTimeout(graceTimer);
        signal?.removeEventListener('abort', onAbort);
        settle();
      };
      const flight: Flight = {
        mayBlockUntil: Date.now() + mayBlockMs,
        exited: (error) => finish(() => reject(givenUp ?? error)),
      };
      const giveUp = (error: ProcessHostError) => {
        if (givenUp) return;
        givenUp = error;
        clearTimeout(timer);
        abort.abort();
        if (graceMs === false) return finish(() => reject(error));
        graceTimer = setTimeout(() => {
          givenUp = new ProcessHostError(error.code, `${error.message}. 멈추지 않아 프로세스를 강제로 끝냈습니다`, { forced: true });
          killedOnPurpose = target;
          killReason = givenUp.message;
          target.kill();
        }, graceMs);
      };
      const onAbort = () => giveUp(cancelled());
      const timer =
        timeoutMs === false
          ? undefined
          : setTimeout(() => giveUp(new ProcessHostError('timeout', `${method} 응답이 ${timeoutMs}ms 안에 오지 않았습니다`)), timeoutMs);
      signal?.addEventListener('abort', onAbort);
      flights.add(flight);
      target.request(method, params, abort.signal, (value) => !givenUp && onProgress?.(value)).then(
        (result) => finish(() => (givenUp ? reject(givenUp) : resolve(result))),
        (cause: unknown) =>
          finish(() => reject(givenUp ?? new ProcessHostError('remote_error', cause instanceof Error ? cause.message : String(cause), { cause }))),
      );
    });
  }

  function scheduleHealthCheck(target: ProcessLink) {
    if (!health) return;
    healthTimer = setTimeout(() => {
      send(target, PING, null, { timeoutMs: health.timeoutMs }).then(
        () => link === target && state === 'running' && scheduleHealthCheck(target),
        (error: Error) => {
          if (link !== target || state !== 'running') return;
          // 오래 걸린다고 미리 알린 일이 있으면 그 시간까지는 기다린다
          if ([...flights].some((flight) => flight.mayBlockUntil > Date.now())) return scheduleHealthCheck(target);
          killReason = `건강 검사에 답하지 않아 끝냈습니다 (${error.message})`;
          target.kill();
        },
      );
    }, health.intervalMs);
  }

  function launch() {
    let target: ProcessLink;
    killReason = undefined;
    try {
      target = options.launch({ onTrace: options.onTrace });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      afterCrash();
      return;
    }
    link = target;
    target.onExit((exit) => onExit(target, exit));
    target.onOutput((source, text) => tail.push(source, text));
    target.onNotification((method, params) => {
      for (const handler of notificationHandlers) handler(method, params);
    });
    send(target, PING, null, { timeoutMs: startTimeoutMs }).then(
      () => {
        if (link !== target || state === 'stopping') return;
        setState('running');
        settleStart();
        scheduleHealthCheck(target);
      },
      (error: Error) => {
        if (link !== target || state === 'stopping') return;
        killReason = error.message;
        target.kill();
      },
    );
  }

  function onExit(target: ProcessLink, exit: ExitInfo) {
    if (link !== target) return;
    link = undefined;
    lastExit = exit;
    clearTimeout(healthTimer);
    tail.flush();
    for (const flight of [...flights]) flight.exited(new ProcessHostError('process_exited', '하위 프로세스가 끝나 요청을 처리하지 못했습니다', { output: tail.text() }));
    if (state === 'stopping') return finishStop();
    lastError = killReason ?? `하위 프로세스가 갑자기 끝났습니다 (code=${exit.code}, signal=${exit.signal})`;
    if (killedOnPurpose === target) relaunch(0);
    else afterCrash();
  }

  function relaunch(delay: number) {
    setState('restarting');
    restartTimer = setTimeout(() => {
      restarts += 1;
      launch();
    }, delay);
  }

  function afterCrash() {
    const now = Date.now();
    crashTimes = [...crashTimes.filter((time) => now - time < policy.windowMs), now];
    const delay = nextRestartDelay(crashTimes, now, policy);
    if (delay === null) {
      setState('failed');
      settleStart(new ProcessHostError('start_failed', lastError ?? '하위 프로세스를 시작하지 못했습니다', { output: tail.text() }));
      return;
    }
    relaunch(delay);
  }

  function finishStop() {
    setState('stopped');
    const waiters = stopWaiters;
    stopWaiters = [];
    for (const resolve of waiters) resolve();
  }

  return {
    status,
    output: tail.lines,

    start() {
      if (state === 'running') return Promise.resolve();
      if (state === 'stopping') return Promise.reject(new ProcessHostError('not_running', '종료하는 중에는 시작할 수 없습니다'));
      const started = new Promise<void>((resolve, reject) => startWaiters.push({ resolve, reject }));
      if (state === 'starting' || state === 'restarting') return started;
      crashTimes = [];
      restarts = 0;
      lastExit = undefined;
      lastError = undefined;
      setState('starting');
      launch();
      return started;
    },

    stop() {
      if (state === 'idle' || state === 'stopped' || state === 'failed') return Promise.resolve();
      const stopped = new Promise<void>((resolve) => stopWaiters.push(resolve));
      if (state === 'stopping') return stopped;
      clearTimeout(restartTimer);
      clearTimeout(healthTimer);
      setState('stopping');
      settleStart(new ProcessHostError('cancelled', '시작하는 중에 종료했습니다'));
      const target = link;
      if (!target) {
        finishStop();
        return stopped;
      }
      const killTimer = setTimeout(() => target.kill(), stopTimeoutMs);
      void stopped.then(() => clearTimeout(killTimer));
      // 종료 응답보다 프로세스가 먼저 끝날 수 있어 실패는 무시한다. 끝났는지는 onExit이 안다
      send(target, SHUTDOWN, null, { timeoutMs: stopTimeoutMs }).catch(() => undefined);
      return stopped;
    },

    async request<T>(method: string, params: unknown = null, requestOptions: RequestOptions = {}) {
      if (state !== 'running' || !link) throw new ProcessHostError('not_running', `실행 중이 아닙니다 (${state})`);
      return (await send(link, method, params, requestOptions, cancelGraceMs)) as T;
    },

    notify(method, params = null) {
      if (state !== 'running' || !link) throw new ProcessHostError('not_running', `실행 중이 아닙니다 (${state})`);
      link.notify(method, params);
    },

    onNotification(handler) {
      notificationHandlers.add(handler);
      return () => void notificationHandlers.delete(handler);
    },

    onStatusChange(handler) {
      statusHandlers.add(handler);
      return () => void statusHandlers.delete(handler);
    },
  };
}
