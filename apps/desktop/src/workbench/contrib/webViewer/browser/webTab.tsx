import type { WebviewTag } from 'electron';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useEffect, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { OpenLinkExternally } from '../../../../platform/opener/common/opener';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { PlanNotice } from '../../../browser/planNotice';
import { getWebActions } from '../../../common/webActions';
import { hostOf, toWebUrl, WEB_PARTITION } from '../common/webViewer';

export function WebTab({ tabId, params }: { tabId: string; params: Readonly<Record<string, unknown>> }) {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  if (!entitlements.has('webViewer')) return <PlanNotice feature="webViewer" detail="글을 쓰면서 웹 페이지를 옆에 두고 봅니다." />;
  return <Web tabId={tabId} first={typeof params['url'] === 'string' ? params['url'] : ''} />;
}

function Web({ tabId, first }: { tabId: string; first: string }) {
  const layout = useService(ILayoutService);
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const web = useRef<WebviewTag>(null);
  // src를 다시 주면 처음부터 읽으므로, 다른 곳으로는 loadURL로 간다
  const [start, setStart] = useState(first);
  const [state, setState] = useState({ url: first, canBack: false, canForward: false, loading: first !== '', problem: '' });
  const [typed, setTyped] = useState(first);

  useEffect(() => {
    const view = web.current;
    if (!view) return;
    const change = (next: Partial<typeof state>) => setState((now) => ({ ...now, ...next }));
    const moved = () => {
      const url = view.getURL();
      change({ url, canBack: view.canGoBack(), canForward: view.canGoForward(), problem: '' });
      setTyped(url);
      layout.updateTab(tabId, { title: view.getTitle() || hostOf(url), params: { url } });
    };
    const events: [string, (event: Event) => void][] = [
      ['did-start-loading', () => change({ loading: true })],
      ['did-stop-loading', () => change({ loading: false })],
      ['did-navigate', moved],
      ['did-navigate-in-page', moved],
      ['page-title-updated', moved],
      // -3은 다른 곳으로 가느라 그만둔 것
      ['did-fail-load', (event) => { const { errorCode, errorDescription, isMainFrame } = event as unknown as { errorCode: number; errorDescription: string; isMainFrame: boolean }; if (isMainFrame && errorCode !== -3) change({ loading: false, problem: errorDescription }); }],
    ];
    events.forEach(([name, run]) => view.addEventListener(name, run));
    return () => events.forEach(([name, run]) => view.removeEventListener(name, run));
  }, [layout, tabId, start !== '']);

  const go = () => {
    const url = toWebUrl(typed);
    if (url === null) return notifications.error(new Error(typed), '웹 주소가 아닙니다');
    if (web.current) void web.current.loadURL(url).catch(() => undefined);
    else setStart(url);
  };
  const { url, canBack, canForward, loading, problem } = state;
  return (
    <div className="app-web">
      <header>
        <Button size="icon" variant="ghost" aria-label="뒤로" title="뒤로" disabled={!canBack} onClick={() => web.current?.goBack()}><Icon name="arrow-left" size={14} /></Button>
        <Button size="icon" variant="ghost" aria-label="앞으로" title="앞으로" disabled={!canForward} onClick={() => web.current?.goForward()}><Icon name="arrow-right" size={14} /></Button>
        <Button size="icon" variant="ghost" aria-label={loading ? '그만 읽기' : '새로고침'} title={loading ? '그만 읽기' : '새로고침'} disabled={url === ''} onClick={() => (loading ? web.current?.stop() : web.current?.reload())}><Icon name={loading ? 'close' : 'refresh'} size={14} /></Button>
        <form onSubmit={(event) => { event.preventDefault(); go(); }}>
          <Input aria-label="주소" placeholder="https://..." spellCheck={false} value={typed} onChange={(event) => setTyped(event.target.value)} />
        </form>
        {url !== '' && getWebActions().map(({ id, component: Action }) => <Action key={id} page={{ url, title: web.current?.getTitle() || hostOf(url), html: () => web.current!.executeJavaScript('document.documentElement.outerHTML') as Promise<string> }} />)}
        <Button size="icon" variant="ghost" aria-label="브라우저에서 열기" title="브라우저에서 열기" disabled={url === ''} onClick={() => channel.call(OpenLinkExternally, { url }).catch((error: unknown) => notifications.error(error))}><Icon name="external" size={14} /></Button>
      </header>
      {problem !== '' && <p className="app-notice" role="alert">페이지를 열지 못했습니다. {problem}</p>}
      {start === '' ? <p className="app-empty">주소를 적고 Enter를 누르세요</p> : <webview ref={web} src={start} partition={WEB_PARTITION} />}
    </div>
  );
}
