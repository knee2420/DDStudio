import type { ErrorInfo } from '../contract/records';

/** 까닭(cause)까지 이어 적는다 */
export function describeError(error: unknown): ErrorInfo {
  if (!(error instanceof Error)) return { type: typeof error, message: String(error), stack: null };
  const { cause } = error;
  const stack = error.stack ?? null;
  const more = cause === undefined ? '' : `\n까닭: ${cause instanceof Error ? (describeError(cause).stack ?? cause.message) : String(cause)}`;
  return { type: error.name, message: error.message, stack: stack === null && !more ? null : `${stack ?? error.message}${more}` };
}

/** 사람이나 앱이 그만둔 것. 실패로 세지 않는다 */
export const isCancelledError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (('name' in error && error.name === 'AbortError') || ('code' in error && error.code === 'cancelled'));
