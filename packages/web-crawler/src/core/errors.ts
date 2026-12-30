import type { CrawlErrorCode } from './types';

/** 까닭을 아는 실패. code로 다음에 할 일을 고른다 */
export class CrawlError extends Error {
  override readonly name = 'CrawlError';
  readonly code: CrawlErrorCode;
  /** 조금 뒤 다시 하면 될 수 있다 */
  readonly temporary: boolean;
  /** 상대가 기다리라고 한 시간 */
  readonly retryAfterMs: number | undefined;
  /** needs_consent일 때, 허락이 필요한 사이트 */
  readonly site: string | undefined;
  constructor(code: CrawlErrorCode, message: string, options: { temporary?: boolean; retryAfterMs?: number; site?: string; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.code = code;
    this.temporary = options.temporary ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.site = options.site;
  }
}
