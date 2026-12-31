import type { RequestId } from 'contracts';
import { Deferred } from '../../../base/common/async';
import { AppError } from './appError';

/** 본체는 화면에 부탁할 수 없다. 알리고, 번호가 같은 답을 기다린다 */
export class Replies<T> {
  private readonly waiting = new Map<RequestId, Deferred<T>>();

  resolve(requestId: RequestId, value: T): void {
    this.waiting.get(requestId)?.resolve(value);
  }
  reject(requestId: RequestId, error: unknown): void {
    this.waiting.get(requestId)?.reject(AppError.from(error));
  }

  async ask(requestId: RequestId, send: () => void, timeoutMs: number, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) throw new AppError('cancelled', '멈췄습니다');
    const reply = new Deferred<T>();
    this.waiting.set(requestId, reply);
    const timer = setTimeout(() => reply.reject(new AppError('timeout', '화면이 답하지 않습니다', { retryable: true })), timeoutMs);
    const stop = () => reply.reject(new AppError('cancelled', '멈췄습니다'));
    signal?.addEventListener('abort', stop, { once: true });
    try {
      send();
      return await reply.promise;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      this.waiting.delete(requestId);
    }
  }
}
