import type { WorkerHandlers } from 'process-host/worker';
import { AppError } from '../common/appError';

const MARK = '\u0000app:';

/** 일꾼의 실패는 글로만 건너온다. 종류(code)를 글에 실어 보낸다 */
export const withShape = (handlers: WorkerHandlers): WorkerHandlers =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      async (params: unknown, context: Parameters<typeof handler>[1]) => {
        try {
          return await handler(params, context);
        } catch (error) {
          throw new Error(MARK + JSON.stringify(AppError.from(error).toShape()));
        }
      },
    ]),
  );

/** 일꾼에게서 온 실패를 되돌린다 */
export function fromWorker(error: unknown): AppError {
  const message = error instanceof Error ? error.message : String(error);
  const at = message.indexOf(MARK);
  if (at >= 0) return AppError.from(JSON.parse(message.slice(at + MARK.length)));
  const code = (error as { code?: string } | null)?.code;
  if (code === 'cancelled') return new AppError('cancelled', '취소했습니다', { cause: error });
  if (code === 'timeout') return new AppError('timeout', '너무 오래 걸려서 멈췄습니다', { cause: error, retryable: true });
  return new AppError('io_error', message, { cause: error });
}
