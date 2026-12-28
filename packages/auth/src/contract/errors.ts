export type AuthErrorCode =
  /** 사람이 그만두었다 */
  | 'cancelled'
  /** 로그인 화면에서 거절했다 */
  | 'denied'
  /** 다시 로그인해야 한다 */
  | 'expired'
  /** 서버에 닿지 않는다. 로그인은 그대로다 */
  | 'offline'
  | 'failed';

/** 로그인이 안 된 까닭. message에 토큰이나 주소의 값을 넣지 않는다 */
export class AuthError extends Error {
  override readonly name = 'AuthError';
  constructor(readonly code: AuthErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}
