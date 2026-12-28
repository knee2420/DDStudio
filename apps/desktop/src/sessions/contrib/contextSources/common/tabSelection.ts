import { Uri } from 'contracts';
import { z } from 'zod';

export const TabsValue = z.object({ mode: z.enum(['open', 'active', 'picked', 'off']), uris: z.array(Uri) });
export type TabsValue = z.infer<typeof TabsValue>;

export interface TabScreen {
  readonly activeDocument: Uri | null;
  readonly openDocuments: Uri[];
}

/** 현재 열린 탭과 활성 탭 기준으로 에이전트에게 알릴 탭 목록을 계산한다. 닫혀 있는 탭은 빠진다 */
export function resolveTabScreen(openTabUris: readonly Uri[], activeUri: Uri | null, { mode, uris }: TabsValue): TabScreen {
  const uniqueOpen = [...new Set(openTabUris)];
  if (mode === 'off') return { activeDocument: null, openDocuments: [] };
  if (mode === 'active') return { activeDocument: activeUri, openDocuments: activeUri === null ? [] : [activeUri] };
  const open = uniqueOpen.filter((uri) => mode === 'open' || uris.includes(uri));
  return { activeDocument: activeUri !== null && open.includes(activeUri) ? activeUri : null, openDocuments: open };
}

/** 개별 탭 체크박스를 토글한다. 토글 시 자동으로 'picked' 모드로 전환된다 */
export function toggleTabSelection(openTabUris: readonly Uri[], activeUri: Uri | null, value: TabsValue, uri: Uri, on: boolean): TabsValue {
  const base = resolveTabScreen(openTabUris, activeUri, value).openDocuments;
  const next = on ? [...new Set([...base, uri])] : base.filter((each) => each !== uri);
  return { mode: 'picked', uris: next };
}
