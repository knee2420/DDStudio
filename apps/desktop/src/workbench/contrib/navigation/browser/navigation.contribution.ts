import { Disposable } from '../../../../base/common/lifecycle';
import { isInside } from '../../../../base/common/path';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ContextKey, IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { GoBack, GoForward, PlaceHistory } from '../common/navigation';

const CanGoBackKey = new ContextKey('canGoBack', false);
const CanGoForwardKey = new ContextKey('canGoForward', false);

const INavigationService = createServiceIdentifier<NavigationService>('navigationService');
class NavigationService extends Disposable {
  private history = new PlaceHistory();
  constructor(private readonly editors: IEditorService, private readonly contextKeys: IContextKeyService, files: IFileService, workspaces: IWorkspaceService) {
    super();
    this.register(editors.active.onDidChange((tab) => {
      if (tab) this.history.visit({ uri: tab.uri, sourceId: tab.sourceId, anchor: null });
      this.refresh();
    }));
    this.register(files.onDidTrash((uris) => {
      this.history.forget(({ uri }) => uri !== null && uris.some((gone) => isInside(uri, gone)));
      this.refresh();
    }));
    this.register(workspaces.onDidOpen(() => {
      this.history = new PlaceHistory();
      this.refresh();
    }));
  }
  async go(by: -1 | 1): Promise<void> {
    const place = this.history.move(by);
    this.refresh();
    if (place) await this.editors.open(place);
  }
  private refresh(): void {
    this.contextKeys.set(CanGoBackKey, this.history.can(-1));
    this.contextKeys.set(CanGoForwardKey, this.history.can(1));
  }
}
registerSingleton(INavigationService, NavigationService, [IEditorService, IContextKeyService, IFileService, IWorkspaceService]);
windowContributions.register('navigation', class { constructor(readonly navigation: NavigationService) {} }, [INavigationService]);

registerAction(GoBack, { title: '뒤로', icon: 'arrow-left', when: 'canGoBack', keybinding: 'Alt+ArrowLeft', menus: [{ id: MenuId.DocumentNavigation, order: 1 }, { id: MenuId.AppView, group: '1_go', order: 1 }] }, (accessor) => accessor.get(INavigationService).go(-1));
registerAction(GoForward, { title: '앞으로', icon: 'arrow-right', when: 'canGoForward', keybinding: 'Alt+ArrowRight', menus: [{ id: MenuId.DocumentNavigation, order: 2 }, { id: MenuId.AppView, group: '1_go', order: 2 }] }, (accessor) => accessor.get(INavigationService).go(1));
