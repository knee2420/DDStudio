import { Uri } from 'contracts';
import { z } from 'zod';

export const TabsValue = z.object({ mode: z.enum(['open', 'active', 'picked', 'off']), uris: z.array(Uri), /** 고른 웹 탭의 번호 */ pages: z.array(z.string()).default([]) });
export type TabsValue = z.infer<typeof TabsValue>;

export interface TabScreen {
  readonly activeDocument: Uri | null;
  readonly openDocuments: Uri[];
}

/** 현재 열린 탭과 활성 탭 기준으로 에이전트에게 알릴 탭 목록을 계산한다. 닫혀 있는 탭은 빠진다 */
export function resolveTabScreen(openTabUris: readonly Uri[], activeUri: Uri | null, { mode, uris }: Pick<TabsValue, 'mode' | 'uris'>): TabScreen {
  const uniqueOpen = [...new Set(openTabUris)];
  if (mode === 'off') return { activeDocument: null, openDocuments: [] };
  if (mode === 'active') return { activeDocument: activeUri, openDocuments: activeUri === null ? [] : [activeUri] };
  const open = uniqueOpen.filter((uri) => mode === 'open' || uris.includes(uri));
  return { activeDocument: activeUri !== null && open.includes(activeUri) ? activeUri : null, openDocuments: open };
}

/** 에이전트에게 알릴 웹 탭 */
export const resolvePages = <T extends { tabId: string; isActive: boolean }>(tabs: readonly T[], { mode, pages }: Pick<TabsValue, 'mode' | 'pages'>): T[] =>
  tabs.filter(({ tabId, isActive }) => mode === 'open' || (mode === 'active' && isActive) || (mode === 'picked' && pages.includes(tabId)));

/** 개별 탭 체크박스를 토글한다. 토글 시 자동으로 'picked' 모드로 전환된다 */
export function toggleTabSelection(openTabUris: readonly Uri[], activeUri: Uri | null, value: Pick<TabsValue, 'mode' | 'uris'>, uri: Uri, on: boolean): Pick<TabsValue, 'mode' | 'uris'> {
  const base = resolveTabScreen(openTabUris, activeUri, value).openDocuments;
  const next = on ? [...new Set([...base, uri])] : base.filter((each) => each !== uri);
  return { mode: 'picked', uris: next };
}
