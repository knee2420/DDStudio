import { Disposable } from '../../../../base/common/lifecycle';
import { baseName, isInside, movedPath, withoutExtension } from '../../../../base/common/path';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ILayoutService } from '../../../browser/layout';
import { registerView } from '../../../common/views';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';
import { COMPARE_PANEL, LOST } from '../../versions/common/versions';
import { CompareDocumentVersion, HISTORY_VIEW, IDocumentVersionsService, RestoreDocumentVersion, SaveDocument, ShowHistory } from '../common/documentVersions';
import { HistoryView } from './historyView';
import './documentVersionsService';

/** 견주던 문서를 옮기면 열린 탭도 따라간다 */
class CompareTabsFollow extends Disposable {
  constructor(files: IFileService, layout: ILayoutService) {
    super();
    this.register(
      files.onDidMove(({ from, to }) => {
        for (const { id, type, params } of layout.tabs.get()) {
          const uri = params['document'];
          if (type === COMPARE_PANEL && typeof uri === 'string' && isInside(uri, from)) layout.updateTab(id, { params: { document: movedPath(uri, from, to) } });
        }
      }),
    );
  }
}
windowContributions.register('documentVersionTabs', CompareTabsFollow, [IFileService, ILayoutService]);

registerView({ id: HISTORY_VIEW, title: '이력', icon: 'history', location: 'right', order: 9, component: HistoryView });

registerAction(
  SaveDocument,
  { title: '버전 저장', icon: 'save', keybinding: 'Ctrl+S', when: 'documentOpen', menus: [{ id: MenuId.AppVersion, group: '1_save', order: 1 }, { id: MenuId.AppFile, group: '2_save', order: 1 }, { id: MenuId.DocumentTitle, order: 1 }] },
  async (accessor, input) => {
    const notifications = accessor.get(INotificationService);
    const layout = accessor.get(ILayoutService);
    const uri = input?.uri ?? accessor.get(IEditorService).active.get()?.uri ?? null;
    if (uri === null) {
      notifications.info('작업 폴더의 문서를 열면 버전을 남길 수 있습니다');
      return { version: null };
    }
    const { version, outcome } = await accessor.get(IDocumentVersionsService).save(uri, input?.label);
    if (outcome === 'same') notifications.info(`저장했습니다. 「${version.label}」에서 바뀐 것이 없습니다`);
    else notifications.info(`버전을 저장했습니다 · ${version.label}`, { action: { label: '이력 보기', run: () => layout.showView(HISTORY_VIEW) } });
    return { version };
  },
);
registerAction(ShowHistory, { title: '이 문서의 이력', icon: 'history', when: 'documentOpen', menus: [{ id: MenuId.AppVersion, group: '2_view', order: 2 }, { id: MenuId.DocumentMore, group: '2_history', order: 1 }] }, (accessor) => accessor.get(ILayoutService).showView(HISTORY_VIEW));

registerAction(CompareDocumentVersion, { title: '문서의 버전 견주기', palette: false }, async (accessor, { uri, from, to = null }) => {
  const layout = accessor.get(ILayoutService);
  const versions = accessor.get(IDocumentVersionsService);
  const open = layout.tabs.get().find((tab) => tab.type === COMPARE_PANEL && tab.params['document'] === uri && tab.params['from'] === from && (tab.params['to'] ?? null) === to);
  if (open) return layout.activateTab(open.id);
  const saved = await versions.list(uri);
  const label = (id: string) => saved.find((version) => version.id === id)?.label ?? id;
  await layout.openTab({ type: COMPARE_PANEL, title: `${withoutExtension(baseName(uri))}: ${label(from)} ↔ ${to === null ? '지금' : label(to)}`, params: { document: uri, from, to } });
});

registerAction(RestoreDocumentVersion, { title: '문서를 이 버전으로 되돌리기', palette: false }, async (accessor, { uri, id }) => {
  const notifications = accessor.get(INotificationService);
  const versions = accessor.get(IDocumentVersionsService);
  const isSure = await accessor.get(IDialogService).confirm({ title: `「${baseName(uri)}」를 이 버전으로 되돌릴까요?`, detail: LOST, confirm: '되돌리기' });
  if (!isSure) return;
  notifications.info((await versions.restore(uri, id)) ? `「${baseName(uri)}」를 되돌렸습니다` : '이미 그 모습입니다');
});
