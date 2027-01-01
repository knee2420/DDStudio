import type { OpenPage, Uri } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { combineObservables, type IObservable } from '../../../../base/common/observable';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { registerContextSource } from '../../../browser/contextSources';
import { IWebTabsService, toAddress, type WebTabInfo } from '../../../../workbench/contrib/webViewer/common/webTabs';
import { resolvePages, resolveTabScreen, TabsValue, toggleTabSelection } from '../common/tabSelection';

const PRESETS: readonly { mode: Exclude<TabsValue['mode'], 'picked'>; label: string; detail: string }[] = [
  { mode: 'open', label: '모두', detail: '열린 탭을 모두 알립니다' },
  { mode: 'active', label: '지금 탭', detail: '보고 있는 탭 하나만 알립니다' },
  { mode: 'off', label: '끄기', detail: '열린 탭을 알리지 않습니다' },
];

const openUris = (editors: IEditorService): Uri[] => [...new Set(editors.tabs.get().flatMap(({ uri }) => uri ?? []))];
const screenOf = (editors: IEditorService, value: TabsValue) => resolveTabScreen(openUris(editors), editors.active.get()?.uri ?? null, value);

const toOpenPage = (webTabs: IWebTabsService, { tabId, title, url }: WebTabInfo): OpenPage => ({ tabId, title, address: toAddress(url), shown: webTabs.isShown(tabId) });

/** 알리는 문서와 웹 탭의 수 */
const countOf = (accessor: ServicesAccessor, value: TabsValue) => screenOf(accessor.get(IEditorService), value).openDocuments.length + resolvePages(accessor.get(IWebTabsService).tabs.get(), value).length;

let watched: { editors: IEditorService; changes: IObservable<unknown> } | null = null;
/** 칩의 글은 열린 탭과 보는 문서를 따라 바뀐다 */
function changesOf(accessor: ServicesAccessor): IObservable<unknown> {
  const editors = accessor.get(IEditorService);
  if (watched?.editors !== editors) watched = { editors, changes: combineObservables([editors.tabs, editors.active, accessor.get(IWebTabsService).tabs], (tabs, active, pages) => ({ tabs, active, pages })) };
  return watched.changes;
}

function TabsPanel({ value, onChange }: { value: TabsValue; onChange: (value: TabsValue) => void }) {
  const editors = useService(IEditorService);
  useObservable(editors.tabs);
  const activeUri = useObservable(editors.active)?.uri ?? null;
  const webTabs = useObservable(useService(IWebTabsService).tabs);
  const shownPages = resolvePages(webTabs, value).map(({ tabId }) => tabId);
  const open = openUris(editors);
  const included = new Set(resolveTabScreen(open, activeUri, value).openDocuments);
  return (
    <>
      <div className="app-context-modes" role="group" aria-label="탭 알림 방식">
        {PRESETS.map(({ mode, label, detail }) => (
          <Button key={mode} size="xs" variant={value.mode === mode ? 'primary' : 'outline'} aria-pressed={value.mode === mode} title={detail} onClick={() => onChange({ mode, uris: [], pages: [] })}>
            {label}
          </Button>
        ))}
      </div>
      {open.length + webTabs.length === 0 ? (
        <p className="app-context-empty">열린 탭이 없습니다</p>
      ) : (
        <ul className="app-context-list" aria-label="고를 탭">
          {open.map((uri) => (
            <li key={uri}>
              <label title={uri}>
                <Checkbox checked={included.has(uri)} onCheckedChange={(on) => onChange({ ...toggleTabSelection(open, activeUri, value, uri, on), pages: shownPages })} />
                <span>{baseName(uri)}</span>
              </label>
              {uri === activeUri && <Badge variant="accent">현재</Badge>}
            </li>
          ))}
          {webTabs.map(({ tabId, title, url, isActive }) => (
            <li key={tabId}>
              <label title={toAddress(url)}>
                <Checkbox checked={shownPages.includes(tabId)} onCheckedChange={(on) => onChange({ mode: 'picked', uris: [...included], pages: on ? [...shownPages, tabId] : shownPages.filter((id) => id !== tabId) })} />
                <span>{title}</span>
              </label>
              <Badge variant="accent">{isActive ? '웹 · 현재' : '웹'}</Badge>
            </li>
          ))}
        </ul>
      )}
      {webTabs.length > 0 && <p className="app-context-empty">웹 탭은 제목과 주소만 알립니다. 본문은 에이전트가 물어볼 때 허락해야 읽습니다</p>}
    </>
  );
}

registerContextSource<TabsValue>({
  id: 'tabs', title: '탭', detail: '열어 둔 문서와 웹 탭 가운데 무엇을 에이전트에게 알릴지 정합니다', icon: 'tabs', order: 10,
  schema: TabsValue,
  initial: { mode: 'open', uris: [], pages: [] },
  changes: changesOf,
  summarize(accessor, value) {
    if (value.mode === 'off') return '탭 안 알림';
    if (value.mode === 'active') return '지금 탭만';
    return `${value.mode === 'open' ? '열린' : '고른'} 탭 ${countOf(accessor, value)}개`;
  },
  isActive: (accessor, value) => countOf(accessor, value) > 0,
  Panel: TabsPanel,
  resolve(accessor, value) {
    const pages = accessor.get(IWebTabsService);
    return { screen: { ...screenOf(accessor.get(IEditorService), value), openPages: resolvePages(pages.tabs.get(), value).map((tab) => toOpenPage(pages, tab)) } };
  },
  openPages(accessor) {
    const webTabs = accessor.get(IWebTabsService);
    return webTabs.tabs.get().map((tab) => toOpenPage(webTabs, tab));
  },
  followFiles: (value, moved) => ({ ...value, uris: value.uris.flatMap((uri) => moved(uri) ?? []) }),
});
