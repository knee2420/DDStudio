import { z } from 'zod';

export const ErrorCode = z.enum(['not_found', 'conflict', 'read_only', 'denied', 'cancelled', 'auth_required']);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** 프로세스를 넘을 때 쓰는 에러 모양. 화면 문구는 앱이 code로 고른다. */
export const ErrorShape = z.object({
  code: ErrorCode,
  message: z.string(),
  /** 다시 시도하면 될 수 있는지 */
  retryable: z.boolean().default(false),
});
export type ErrorShape = z.infer<typeof ErrorShape>;
