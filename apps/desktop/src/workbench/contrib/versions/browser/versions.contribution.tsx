import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Button } from 'design-kit/core/inputs/button';
import { changeMarks } from 'version-control/react';
import type { Uri } from 'contracts';
import { useObservable } from '../../../../base/browser/useObservable';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { baseName } from '../../../../base/common/path';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ILayoutService } from '../../../browser/layout';
import { registerOverlay } from '../../../browser/overlays';
import { registerPanel, registerView } from '../../../common/views';
import { IDecorationsService, type FileDecorations } from '../../../services/decorations/common/decorations';
import { COMPARE_PANEL, CompareVersion, HISTORY_VIEW, IVersionsService, RestoreVersionCommand, SaveVersion, ShowHistory, ShowVersions, VERSIONS_VIEW } from '../common/versions';
import { CompareTab } from './compareTab';
import { ConflictLayer } from './conflictLayer';
import { HistoryView, toPackageChange, VersionsView } from './versionsView';
import './versionsService';

const counts = new WeakMap<IVersionsService, IObservable<number>>();
/** 바뀐 파일의 수 */
function changeCount(service: IVersionsService): IObservable<number> {
  const count = counts.get(service) ?? mapObservable(service.status, ({ changes }) => changes.length);
  counts.set(service, count);
  return count;
}

registerView({ id: VERSIONS_VIEW, title: '버전', icon: 'commit', location: 'left', order: 3, component: VersionsView, count: (accessor) => changeCount(accessor.get(IVersionsService)) });
registerView({ id: HISTORY_VIEW, title: '이력', icon: 'history', location: 'right', order: 9, component: HistoryView });
registerPanel({ type: COMPARE_PANEL, title: '견주기', icon: 'inspect', component: CompareTab });
registerDocumentLayer({ id: 'conflict', place: 'top', component: ConflictLayer });

/** 파일 목록에 마지막 버전에서 바뀐 것을 표시한다 */
class VersionDecorations extends Disposable {
  constructor(versions: IVersionsService, decorations: IDecorationsService) {
    super();
    // 아직 버전을 남긴 적이 없으면 모든 파일이 새것이라 표시하지 않는다
    const marks = mapObservable(versions.status, ({ baseline, changes }): FileDecorations => (baseline === null ? new Map() : changeMarks(changes.map(toPackageChange))));
    this.register(decorations.addProvider(marks, 1));
  }
}
windowContributions.register('versionDecorations', VersionDecorations, [IVersionsService, IDecorationsService]);

registerAction(
  SaveVersion,
  { title: '저장', icon: 'save', keybinding: 'Ctrl+S', when: 'workspaceOpen', menus: [{ id: MenuId.AppVersion, group: '1_save', order: 1 }, { id: MenuId.AppFile, group: '2_save', order: 1 }, { id: MenuId.DocumentTitle, order: 1 }] },
  async (accessor, input) => {
    const notifications = accessor.get(INotificationService);
    const layout = accessor.get(ILayoutService);
    const version = await accessor.get(IVersionsService).commit(input?.label);
    if (version) notifications.info(`버전을 저장했습니다 · ${version.label}`, { action: { label: '버전 보기', run: () => layout.showView(VERSIONS_VIEW) } });
    else notifications.info('마지막 버전에서 바뀐 것이 없습니다');
    return { version };
  },
);
registerAction(ShowVersions, { title: '버전 보기', icon: 'commit', when: 'workspaceOpen', menus: [{ id: MenuId.AppVersion, group: '2_view', order: 1 }] }, (accessor) => accessor.get(ILayoutService).showView(VERSIONS_VIEW));
registerAction(ShowHistory, { title: '이 문서의 이력', icon: 'history', when: 'documentOpen', menus: [{ id: MenuId.AppVersion, group: '2_view', order: 2 }, { id: MenuId.DocumentMore, group: '2_history', order: 1 }] }, (accessor) => accessor.get(ILayoutService).showView(HISTORY_VIEW));
registerAction(CompareVersion, { title: '버전 견주기', palette: false }, async (accessor, { from, to = null, uri = null }) => {
  const layout = accessor.get(ILayoutService);
  const label = accessor.get(IVersionsService).versions.get().find((version) => version.id === from)?.label ?? from;
  const open = layout.tabs.get().find((tab) => tab.type === COMPARE_PANEL && tab.params['from'] === from && (tab.params['to'] ?? null) === to && (tab.params['uri'] ?? null) === uri);
  if (open) layout.activateTab(open.id);
  else await layout.openTab({ type: COMPARE_PANEL, title: `${uri === null ? '모든 파일' : baseName(uri)} ↔ ${label}`, params: { from, to, uri } });
});

// 되돌리기는 파일을 바꾸므로 먼저 묻는다
const asking = new ObservableValue<{ id: string; uris: Uri[] | null } | null>(null);
registerAction(RestoreVersionCommand, { title: '이 버전으로 되돌리기', palette: false }, (_, { id, uris = null }) => asking.set({ id, uris }));

function RestoreDialog() {
  const service = useService(IVersionsService);
  const notifications = useService(INotificationService);
  const request = useObservable(asking);
  const versions = useObservable(service.versions);
  const label = versions.find((version) => version.id === request?.id)?.label;
  const restore = async () => {
    const { id, uris } = request!;
    asking.set(null);
    try {
      const { safety, changed } = await service.restore(id, uris);
      notifications.info(changed.length === 0 ? '이미 그 모습입니다' : `파일 ${changed.length}개를 되돌렸습니다`, changed.length === 0 ? {} : { action: { label: '되돌리기 취소', run: () => void service.restore(safety.id, uris).catch((error: unknown) => notifications.error(error)) } });
    } catch (error) {
      notifications.error(error, '되돌리지 못했습니다');
    }
  };
  return (
    <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && asking.set(null)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>「{label}」 때로 되돌릴까요?</AlertDialog.Title>
            <AlertDialog.Description>
              {request?.uris ? `${request.uris.map((uri) => baseName(uri)).join(', ')}만 되돌립니다.` : '작업 폴더의 파일을 모두 그때로 되돌립니다. 그 뒤에 만든 파일은 휴지통으로 갑니다.'} 지금 모습도 버전으로 남겨 두므로 다시 돌아올 수 있습니다.
            </AlertDialog.Description>
            <AlertDialog.Footer>
              <AlertDialog.Close render={<Button variant="ghost" />}>취소</AlertDialog.Close>
              <Button variant="primary" onClick={() => void restore()}>되돌리기</Button>
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
registerOverlay({ id: 'restoreVersion', component: RestoreDialog });
