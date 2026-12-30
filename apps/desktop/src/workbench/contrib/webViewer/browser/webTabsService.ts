import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable, toDisposable, type IDisposable } from '../../../../base/common/lifecycle';
import { combineObservables, type IObservable } from '../../../../base/common/observable';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel, ParsedInputOf } from '../../../../platform/ipc/common/ipc';
import { ILayoutService } from '../../../browser/layout';
import { AnswerWebTab, IWebTabsService, ReadWebTab, type WebTabInfo, type WebTabReader } from '../common/webTabs';
import { WEB_PANEL } from '../common/webViewer';

class WebTabsService extends Disposable implements IWebTabsService {
  readonly tabs: IObservable<readonly WebTabInfo[]>;
  private readonly readers = new Map<string, WebTabReader>();

  constructor(layout: ILayoutService, entitlements: IEntitlementService, channel: IContractChannel) {
    super();
    this.tabs = combineObservables([layout.tabs, layout.activeTab, entitlements.state], (tabs, active) =>
      entitlements.has('webViewer')
        ? tabs.flatMap(({ id, type, title, params: { url } }) => (type === WEB_PANEL && typeof url === 'string' && URL.canParse(url) ? [{ tabId: id, title, url, isActive: id === active?.id }] : []))
        : [],
    );
    this.register(
      channel.on(ReadWebTab, (asked) => {
        const { requestId } = asked;
        void this.read(asked)
          .then(
            (page) => channel.call(AnswerWebTab, { requestId, page }),
            (error: unknown) => channel.call(AnswerWebTab, { requestId, page: null, error: AppError.from(error).toShape() }),
          )
          .catch(onUnexpectedError);
      }),
    );
  }

  attach(tabId: string, reader: WebTabReader): IDisposable {
    this.readers.set(tabId, reader);
    return toDisposable(() => this.readers.get(tabId) === reader && this.readers.delete(tabId));
  }
  isShown(tabId: string): boolean {
    return this.readers.get(tabId)?.isShown() ?? false;
  }
  private async read({ tabId, withContent }: ParsedInputOf<typeof ReadWebTab>) {
    if (!this.tabs.get().some((tab) => tab.tabId === tabId)) throw new AppError('not_found', '그 웹 탭은 닫혔습니다');
    const reader = this.readers.get(tabId);
    // 뒤에 가려진 탭의 페이지는 내려가 있다
    if (!reader?.isShown()) throw new AppError('io_error', '그 웹 탭이 가려져 있어 읽을 수 없습니다', { retryable: true, hint: '사람에게 그 탭을 앞에 두어 달라고 하세요' });
    const content = withContent ? await reader.read() : null;
    // 글을 받는 사이에 옮겨 갔으면 옮겨 간 주소가 나와, 본체가 알아챈다
    return { ...reader.look(), content };
  }
}
registerSingleton(IWebTabsService, WebTabsService, [ILayoutService, IEntitlementService, IWorkbenchChannel]);

class WebTabs {
  constructor(..._services: unknown[]) {}
}
windowContributions.register('webTabs', WebTabs, [IWebTabsService]);
