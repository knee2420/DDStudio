import type { ComposerSessionItem } from 'agent-ui';
import { CompletionConfirm, SessionTabs } from 'agent-ui/react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ASKED_WORKS } from '../../../../platform/quickAsk/common/quickAsk';
import type { InlineSession } from '../common/inlineSession';
import { frontOf, ISessionTabs, MAIN_TAB, previousTab } from '../common/sessionTabs';

const toItem = ({ id, title, meta, status, waiting, unread, isLost, updatedAt }: InlineSession): ComposerSessionItem => ({
  key: id,
  kind: 'anchored',
  title: title || ASKED_WORKS[meta.work].label,
  anchorLabel: [ASKED_WORKS[meta.work].label, [meta.place?.label, meta.place?.anchor?.kind === 'quote' && `「${meta.place.anchor.exact.replace(/\s+/g, ' ').slice(0, 40)}」`].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
  status,
  lifecycle: isLost ? 'anchor-lost' : 'active',
  unread,
  reviewCount: waiting,
  createdAt: new Date(updatedAt).toISOString(),
});

/** 대화 칸 위의 탭. 문서에서 시킨 세션을 열었을 때만 보인다 */
export function SessionTabsBar() {
  const service = useService(ISessionTabs);
  const act = useAct();
  const tabs = useObservable(service.tabs);
  const sessions = useObservable(service.sessions);
  return (
    <SessionTabs
      mainKey={MAIN_TAB}
      openTabKeys={[MAIN_TAB, ...tabs.open]}
      foregroundKey={frontOf(tabs)}
      canGoBack={previousTab(tabs) !== null}
      sessions={sessions.map(toItem)}
      onSelect={(key) => service.select(key)}
      onBack={() => service.back()}
      onCloseTab={(key) => service.close(key)}
      onRevealAnchor={(key) => act(service.reveal(key))}
      onComplete={(key) => act(service.complete(key))}
    />
  );
}
/** 문서에서 눌러도 보이게 화면 전체 위에 둔다 */
export function SessionConfirm() {
  const service = useService(ISessionTabs);
  const act = useAct();
  return <CompletionConfirm request={useObservable(service.confirm)} onKeepAndComplete={() => act(service.settle('keep'))} onDiscardAndComplete={() => act(service.settle('discard'))} onCancel={() => act(service.settle('cancel'))} />;
}
function useAct(): (work: Promise<unknown>) => void {
  const notifications = useService(INotificationService);
  return (work) => void work.catch((error: unknown) => notifications.error(error));
}
