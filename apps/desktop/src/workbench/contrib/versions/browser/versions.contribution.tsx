import { changeMarks } from 'version-control/react';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, type IObservable } from '../../../../base/common/observable';
import { baseName, withoutExtension } from '../../../../base/common/path';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ILayoutService } from '../../../browser/layout';
import { registerPanel, registerView } from '../../../common/views';
import { IDecorationsService, type FileDecorations } from '../../../services/decorations/common/decorations';
import { CommitChanges, COMPARE_PANEL, CompareVersion, IVersionsService, LOST, RestoreVersionCommand, ShowVersions, VERSIONS_VIEW } from '../common/versions';
import { toPackageChange } from './changesTree';
import { CompareTab } from './compareTab';
import { ConflictLayer } from './conflictLayer';
import { VersionsView } from './versionsView';
import './versionsService';

const counts = new WeakMap<IVersionsService, IObservable<number>>();
/** 바뀐 파일의 수 */
function changeCount(service: IVersionsService): IObservable<number> {
  const count = counts.get(service) ?? mapObservable(service.status, ({ changes }) => changes.length);
  counts.set(service, count);
  return count;
}

registerView({ id: VERSIONS_VIEW, title: '변경 사항', icon: 'commit', location: 'left', order: 3, component: VersionsView, count: (accessor) => changeCount(accessor.get(IVersionsService)) });
registerPanel({ type: COMPARE_PANEL, title: '견주기', icon: 'inspect', component: CompareTab });
registerDocumentLayer({ id: 'conflict', place: 'top', component: ConflictLayer });

/** 파일 목록에 마지막 커밋에서 바뀐 것을 표시한다 */
class VersionDecorations extends Disposable {
  constructor(versions: IVersionsService, decorations: IDecorationsService) {
    super();
    // 아직 커밋한 적이 없으면 모든 파일이 새것이라 표시하지 않는다
    const marks = mapObservable(versions.status, ({ baseline, changes }): FileDecorations => (baseline === null ? new Map() : changeMarks(changes.map(toPackageChange))));
    this.register(decorations.addProvider(marks, 1));
  }
}
windowContributions.register('versionDecorations', VersionDecorations, [IVersionsService, IDecorationsService]);

// 커밋은 왼쪽 화면에서 바뀐 것을 보며 한다. 메뉴는 그 화면을 연다
registerAction(CommitChanges, { title: '커밋', icon: 'commit', when: 'workspaceOpen', palette: false }, async (accessor, input) => {
  const notifications = accessor.get(INotificationService);
  const version = await accessor.get(IVersionsService).commit(input?.label);
  notifications.info(version ? `커밋했습니다 · ${version.label}` : '마지막 커밋에서 바뀐 것이 없습니다');
  return { version };
});
registerAction(ShowVersions, { title: '변경 사항과 커밋', icon: 'commit', when: 'workspaceOpen', menus: [{ id: MenuId.AppVersion, group: '2_view', order: 1 }] }, (accessor) => accessor.get(ILayoutService).showView(VERSIONS_VIEW));
registerAction(CompareVersion, { title: '커밋 견주기', palette: false }, async (accessor, { from, to = null, uri = null, oldUri = null }) => {
  const layout = accessor.get(ILayoutService);
  const versions = accessor.get(IVersionsService).versions.get();
  const open = layout.tabs.get().find((tab) => tab.type === COMPARE_PANEL && tab.params['from'] === from && !tab.params['document'] && (tab.params['to'] ?? null) === to && (tab.params['uri'] ?? null) === uri);
  if (open) return layout.activateTab(open.id);
  // 커밋이 바꾼 것을 볼 때는 그 커밋의 이름으로, 지금과 견줄 때는 견줄 커밋의 이름으로
  const label = versions.find((version) => version.id === (to ?? from))?.label ?? from;
  await layout.openTab({ type: COMPARE_PANEL, title: `${uri === null ? '모든 파일' : withoutExtension(baseName(uri))} ${to === null ? `(${label} ↔ 지금)` : `(${label})`}`, params: { from, to, uri, oldUri } });
});

// 되돌리기는 파일을 바꾸므로 먼저 묻는다
registerAction(RestoreVersionCommand, { title: '이 커밋으로 되돌리기', palette: false }, async (accessor, { id, uris = null }) => {
  const service = accessor.get(IVersionsService);
  const notifications = accessor.get(INotificationService);
  const label = service.versions.get().find((version) => version.id === id)?.label ?? id;
  const what = uris ? `${uris.slice(0, 3).map((uri) => baseName(uri)).join(', ')}${uris.length > 3 ? ` 외 ${uris.length - 3}개` : ''}만 되돌립니다.` : '작업 폴더의 파일을 모두 그때로 되돌립니다.';
  const isSure = await accessor.get(IDialogService).confirm({ title: `「${label}」 때로 되돌릴까요?`, detail: `${what} 그 뒤에 만든 파일은 휴지통으로 갑니다. ${LOST}`, confirm: '되돌리기' });
  if (!isSure) return;
  const { changed } = await service.restore(id, uris);
  notifications.info(changed.length === 0 ? '이미 그 모습입니다' : `파일 ${changed.length}개를 되돌렸습니다`);
});
