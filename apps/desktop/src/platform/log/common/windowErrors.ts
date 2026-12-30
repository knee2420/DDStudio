import { z } from 'zod';
import { defineNotice } from '../../ipc/common/ipc';

/** 다른 프로세스에서 난 실패를 글로 옮긴 것 */
export const ErrorText = z.object({ name: z.string(), message: z.string(), stack: z.string().nullable() });
export type ErrorText = z.infer<typeof ErrorText>;

/** 화면에서 아무도 받지 않은 실패. 재고 있지 않아도 이 컴퓨터의 logs/main.log에 남는다 */
export const ReportWindowError = defineNotice('log.windowError', { error: ErrorText });

const MAX_LENGTH = 8_000;
export function toErrorText(error: unknown): ErrorText {
  if (!(error instanceof Error)) return { name: typeof error, message: String(error).slice(0, MAX_LENGTH), stack: null };
  const cause = error.cause === undefined ? '' : `\n까닭: ${error.cause instanceof Error ? (error.cause.stack ?? error.cause.message) : String(error.cause)}`;
  return { name: error.name, message: error.message.slice(0, MAX_LENGTH), stack: `${error.stack ?? error.message}${cause}`.slice(0, MAX_LENGTH) };
}
/** 난 곳의 이름과 자리를 그대로 지닌 Error로 되돌린다 */
export function fromErrorText({ name, message, stack }: ErrorText): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = stack ?? `${name}: ${message}`;
  return error;
}

/** 크기를 다시 재느라 한 번 미뤘다는 브라우저의 알림이다. 잘못된 것이 없다 */
const HARMLESS = /^ResizeObserver loop/;
const SAME_AT_MOST = 3;
/** 같은 실패가 되풀이되어 기록을 덮지 않게, 하나를 세 번까지만 내보낸다 */
export function createErrorReporter(send: (error: ErrorText) => void): (error: unknown) => void {
  const seen = new Map<string, number>();
  return (error) => {
    const text = toErrorText(error);
    if (HARMLESS.test(text.message)) return;
    const key = `${text.name}\n${text.message}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count <= SAME_AT_MOST) send(text);
  };
}
