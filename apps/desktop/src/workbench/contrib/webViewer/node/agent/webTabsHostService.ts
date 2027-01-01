import type { RequestId } from 'contracts';
import { Deferred } from '../../../../../base/common/async';
import { createId } from '../../../../../base/common/ids';
import { Disposable } from '../../../../../base/common/lifecycle';
import { registerSingleton } from '../../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../../platform/ipc/common/channels';
import type { ParsedInputOf } from '../../../../../platform/ipc/common/ipc';
import { AnswerWebTab, ReadWebTab } from '../../common/webTabs';

type Page = NonNullable<ParsedInputOf<typeof AnswerWebTab>['page']>;

export const IWebTabsHostService = createServiceIdentifier<IWebTabsHostService>('webTabsHostService');
export interface IWebTabsHostService {
  /** 지금 그 탭에 보이는 페이지. `withContent`면 글까지 */
  read(tabId: string, withContent: boolean, signal: AbortSignal): Promise<Page>;
}

class WebTabsHostService extends Disposable implements IWebTabsHostService {
  private readonly waiting = new Map<RequestId, Deferred<Page>>();

  constructor(private readonly channel: IWindowChannel) {
    super();
    this.register(
      channel.handle(AnswerWebTab, ({ requestId, page, error }) => {
        const waiting = this.waiting.get(requestId);
        if (page) waiting?.resolve(page);
        else waiting?.reject(error ? AppError.from(error) : new AppError('io_error', '페이지를 받지 못했습니다'));
      }),
    );
  }

  async read(tabId: string, withContent: boolean, signal: AbortSignal): Promise<Page> {
    signal.throwIfAborted();
    const requestId = createId('tab');
    const reply = new Deferred<Page>();
    this.waiting.set(requestId, reply);
    const timer = setTimeout(() => reply.reject(new AppError('timeout', '웹 탭이 답하지 않습니다', { retryable: true })), 15_000);
    const stop = () => reply.reject(new AppError('cancelled', '멈췄습니다'));
    signal.addEventListener('abort', stop, { once: true });
    try {
      this.channel.notify(ReadWebTab, { requestId, tabId, withContent });
      return await reply.promise;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      this.waiting.delete(requestId);
    }
  }
}
registerSingleton(IWebTabsHostService, WebTabsHostService, [IWindowChannel]);
