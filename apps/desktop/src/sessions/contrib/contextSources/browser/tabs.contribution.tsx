import { Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { z } from 'zod';
import { combineObservables, type IObservable } from '../../../../base/common/observable';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { registerContextSource } from '../../../browser/contextSources';

const Tabs = z.object({ mode: z.enum(['open', 'active', 'picked', 'off']), uris: z.array(Uri) });
type Tabs = z.infer<typeof Tabs>;
const PRESETS: readonly { mode: Exclude<Tabs['mode'], 'picked'>; label: string; detail: string }[] = [
  { mode: 'open', label: '모두', detail: '열린 탭을 모두 알립니다' },
  { mode: 'active', label: '지금 문서', detail: '보고 있는 문서 하나만 알립니다' },
  { mode: 'off', label: '끄기', detail: '열린 탭을 알리지 않습니다' },
];

const openUris = (editors: IEditorService): Uri[] => [...new Set(editors.tabs.get().flatMap(({ uri }) => uri ?? []))];
/** 보낼 때 닫혀 있는 탭은 빠진다 */
function screenOf(editors: IEditorService, { mode, uris }: Tabs): { activeDocument: Uri | null; openDocuments: Uri[] } {
  const active = editors.active.get()?.uri ?? null;
  if (mode === 'off') return { activeDocument: null, openDocuments: [] };
  if (mode === 'active') return { activeDocument: active, openDocuments: active === null ? [] : [active] };
  const open = openUris(editors).filter((uri) => mode === 'open' || uris.includes(uri));
  return { activeDocument: active !== null && open.includes(active) ? active : null, openDocuments: open };
}

let watched: { editors: IEditorService; changes: IObservable<unknown> } | null = null;
/** 칩의 글은 열린 탭과 보는 문서를 따라 바뀐다 */
function changesOf(accessor: ServicesAccessor): IObservable<unknown> {
  const editors = accessor.get(IEditorService);
  if (watched?.editors !== editors) watched = { editors, changes: combineObservables([editors.tabs, editors.active], (tabs, active) => ({ tabs, active })) };
  return watched.changes;
}

function TabsPanel({ value, onChange }: { value: Tabs; onChange: (value: Tabs) => void }) {
  const editors = useService(IEditorService);
  useObservable(editors.tabs);
  const activeUri = useObservable(editors.active)?.uri ?? null;
  const open = openUris(editors);
  const included = new Set(screenOf(editors, value).openDocuments);
  const toggle = (uri: Uri, on: boolean) => {
    const base = screenOf(editors, value).openDocuments;
    const next = on ? [...new Set([...base, uri])] : base.filter((each) => each !== uri);
    onChange({ mode: 'picked', uris: next });
  };
  return (
    <>
      <div className="app-context-modes" role="group" aria-label="탭 알림 방식">
        {PRESETS.map(({ mode, label, detail }) => (
          <Button key={mode} size="xs" variant={value.mode === mode ? 'primary' : 'outline'} aria-pressed={value.mode === mode} title={detail} onClick={() => onChange({ mode, uris: [] })}>
            {label}
          </Button>
        ))}
      </div>
      {open.length === 0 ? (
        <p className="app-context-empty">열린 문서가 없습니다</p>
      ) : (
        <ul className="app-context-list" aria-label="고를 탭">
          {open.map((uri) => (
            <li key={uri}>
              <label title={uri}>
                <Checkbox checked={included.has(uri)} onCheckedChange={(on) => toggle(uri, on)} />
                <span>{baseName(uri)}</span>
              </label>
              {uri === activeUri && <span className="app-context-badge">현재</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

registerContextSource<Tabs>({
  id: 'tabs', title: '탭', detail: '열어 둔 문서 가운데 무엇을 에이전트에게 알릴지 정합니다', icon: 'tabs', order: 10,
  schema: Tabs,
  initial: { mode: 'open', uris: [] },
  changes: changesOf,
  summarize(accessor, value) {
    if (value.mode === 'off') return '탭 안 알림';
    if (value.mode === 'active') return '지금 문서만';
    return `${value.mode === 'open' ? '열린' : '고른'} 탭 ${screenOf(accessor.get(IEditorService), value).openDocuments.length}개`;
  },
  Panel: TabsPanel,
  resolve: (accessor, value) => ({ screen: screenOf(accessor.get(IEditorService), value) }),
  followFiles: (value, moved) => ({ ...value, uris: value.uris.flatMap((uri) => moved(uri) ?? []) }),
});
