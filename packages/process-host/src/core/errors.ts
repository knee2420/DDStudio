export type ProcessHostErrorCode =
  | 'not_running'
  /** 이 컴퓨터에 그 프로그램이 없다 */
  | 'not_found'
  | 'start_failed'
  | 'process_exited'
  | 'timeout'
  | 'cancelled'
  /** 기다리는 일이 너무 많아 받지 않았다 */
  | 'queue_full'
  /** 하위 프로세스가 처리하다 던진 에러 */
  | 'remote_error';

export interface ProcessHostErrorOptions {
  cause?: unknown;
  forced?: boolean;
  output?: string;
}

export class ProcessHostError extends Error {
  override readonly name = 'ProcessHostError';
  readonly code: ProcessHostErrorCode;
  /** 멈추라는 말을 듣지 않아 프로세스를 강제로 끝냈다 */
  readonly forced: boolean;
  /** 프로세스가 죽기 직전에 남긴 출력 */
  readonly output: string;
  constructor(code: ProcessHostErrorCode, message: string, options: ProcessHostErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.code = code;
    this.forced = options.forced ?? false;
    this.output = options.output ?? '';
  }
}
