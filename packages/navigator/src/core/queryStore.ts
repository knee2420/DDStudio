import { messageOf } from './errors';

export interface QueryState<Q, R> {
  query: Q | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** 새 답을 기다리는 동안에는 앞의 답이 남아 화면이 깜박이지 않는다 */
  result: R | null;
  error: string | null;
}

export interface QueryStore<Q, R> {
  getState(): QueryState<Q, R>;
  subscribe(listener: () => void): () => void;
  /** 앞선 요청을 취소하고 새로 묻는다. 늦게 온 옛 답은 버린다 */
  ask(query: Q): void;
  clear(): void;
}

export function createQueryStore<Q, R>(run: (query: Q, signal: AbortSignal) => R | Promise<R>, options: { delayMs?: number } = {}): QueryStore<Q, R> {
  const idle: QueryState<Q, R> = { query: null, status: 'idle', result: null, error: null };
  let state = idle;
  let current: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (next: QueryState<Q, R>) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ask(query) {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      const { signal } = controller;
      const succeed = (result: R) => {
        if (!signal.aborted) set({ query, status: 'ready', result, error: null });
      };
      const fail = (error: unknown) => {
        if (!signal.aborted) set({ query, status: 'error', result: null, error: messageOf(error) });
      };
      const start = () => {
        if (signal.aborted) return;
        try {
          const result = run(query, signal);
          if (result instanceof Promise) {
            if (state.status !== 'loading' || state.query !== query) set({ ...state, query, status: 'loading', error: null });
            result.then(succeed, fail);
          } else succeed(result);
        } catch (error) {
          fail(error);
        }
      };
      if (!options.delayMs) return start();
      set({ ...state, query, status: 'loading', error: null });
      const timer = setTimeout(start, options.delayMs);
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    },
    clear() {
      current?.abort();
      current = null;
      set(idle);
    },
  };
}
