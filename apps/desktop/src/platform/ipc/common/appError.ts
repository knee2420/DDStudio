import { ErrorShape, type ErrorCode } from 'contracts';

/** 경계를 넘어도 종류(code)가 남는 실패. 화면은 code로 문구를 고른다 */
export class AppError extends Error {
  override readonly name = 'AppError';
  readonly retryable: boolean;
  readonly index: number | null;
  readonly hint: string | null;

  constructor(
    readonly code: ErrorCode,
    message: string,
    options: { retryable?: boolean; index?: number | null; hint?: string | null; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.retryable = options.retryable ?? false;
    this.index = options.index ?? null;
    this.hint = options.hint ?? null;
  }

  toShape(): ErrorShape {
    return { code: this.code, message: this.message, retryable: this.retryable, index: this.index, hint: this.hint };
  }

  static from(error: unknown): AppError {
    if (error instanceof AppError) return error;
    const shape = ErrorShape.safeParse(error);
    if (shape.success) return new AppError(shape.data.code, shape.data.message, shape.data);
    if ((error as Error | null)?.name === 'AbortError') return new AppError('cancelled', '취소했습니다');
    return new AppError('io_error', error instanceof Error ? error.message : String(error), { cause: error });
  }
}

export const isAppError = (error: unknown, ...codes: ErrorCode[]): error is AppError => error instanceof AppError && (codes.length === 0 || codes.includes(error.code));
