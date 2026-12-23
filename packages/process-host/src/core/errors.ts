export type ProcessHostErrorCode =
  | 'not_running'
  | 'start_failed'
  | 'process_exited'
  | 'timeout'
  | 'cancelled'
  /** 하위 프로세스가 처리하다 던진 에러 */
  | 'remote_error';

export class ProcessHostError extends Error {
  override readonly name = 'ProcessHostError';
  constructor(
    readonly code: ProcessHostErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
