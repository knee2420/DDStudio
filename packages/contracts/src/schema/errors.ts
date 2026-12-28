// 실패
import { z } from 'zod';

/** 실패의 종류. 로그인은 둘이다. `needs_sign_in`은 우리 제품, `needs_login`은 바깥 것(AI 계정, 키, 웹페이지). `needs_plan`은 요금제 */
export const ErrorCode = z.enum(['not_found', 'denied', 'locked', 'too_large', 'outside', 'conflict', 'io_error', 'invalid', 'text_changed', 'cancelled', 'timeout', 'needs_login', 'needs_sign_in', 'needs_plan']);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** 실패의 모양 */
export const ErrorShape = z.object({
  /** 종류 */
  code: ErrorCode,
  /** 개발자가 볼 설명. 화면 문구는 화면이 `code`로 고른다 */
  message: z.string(),
  /** 다시 하면 될 수 있는지 */
  retryable: z.boolean().default(false),
  /** 할 일 묶음에서 몇 번째인지 */
  index: z.number().nullable().default(null),
  /** 에이전트에게 줄 다음 방법. 「아웃라인입니다. applyNodes를 쓰세요」 */
  hint: z.string().nullable().default(null),
});
export type ErrorShape = z.infer<typeof ErrorShape>;
