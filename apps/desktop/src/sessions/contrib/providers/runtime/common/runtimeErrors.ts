import type { AgentErrorCode } from 'agent-runtime';
import { AppError } from '../../../../../platform/ipc/common/appError';

const MAX = 400;
/** 서버가 준 말에 키가 섞여 있어도 화면과 기록에 남기지 않는다 */
export function hideSecret(message: string, secret: string | null): string {
  const hidden = secret ? message.replaceAll(secret, '***') : message;
  return hidden.length > MAX ? `${hidden.slice(0, MAX)}…` : hidden;
}

/** agent-runtime의 실패를 앱의 실패로 */
export function toAppError(code: AgentErrorCode, message: string, secret: string | null): AppError {
  const said = hideSecret(message, secret);
  switch (code) {
    case 'cancelled':
    case 'stopped':
      return new AppError('cancelled', '멈췄습니다');
    case 'auth_failed':
      return new AppError('needs_login', '연결이 키나 로그인을 받아들이지 않았습니다', { hint: `에이전트 설정에서 확인해 주세요 (${said})` });
    case 'rate_limited':
      return new AppError('io_error', '짧은 동안 너무 많이 불렀습니다', { retryable: true, hint: `잠시 뒤 이어 하기를 눌러 주세요 (${said})` });
    case 'quota_exceeded':
      return new AppError('io_error', '쓸 수 있는 양을 다 썼습니다', { hint: `다른 연결을 고르거나 다시 찰 때까지 기다려 주세요 (${said})` });
    case 'timeout':
      return new AppError('timeout', '에이전트의 답이 너무 늦습니다', { retryable: true });
    default:
      return new AppError('io_error', said, { retryable: true });
  }
}
