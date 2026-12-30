export interface TaskErrorOptions {
  /** 잠깐의 실패다. 종류에 retry가 있으면 저절로 다시 한다 */
  temporary?: boolean;
  /** 상대가 기다리라고 한 시간(Retry-After). 같은 묶음의 다른 항목도 함께 기다린다 */
  retryAfterMs?: number;
  /** 맡긴 쪽이 다음 일을 고를 때 쓸 값 */
  detail?: unknown;
  cause?: unknown;
}

/**
 * 이유를 알고 있는 실패. 종류의 run이 던지거나, 맡기기를 거절할 때 받는다.
 * code는 맡긴 쪽이 다음에 할 일을 고르는 데 쓴다 (예: login, not_found, rate_limited).
 */
export class TaskError extends Error {
  override readonly name = 'TaskError';
  readonly code: string;
  readonly temporary: boolean;
  readonly retryAfterMs: number | undefined;
  readonly detail: unknown;
  constructor(code: string, message: string, options: TaskErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.code = code;
    this.temporary = options.temporary ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.detail = options.detail;
  }
}
