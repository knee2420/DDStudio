import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue } from '../../../../base/common/observable';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { IDecorationsService, type FileDecorations } from '../../../../workbench/services/decorations/common/decorations';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { ITabDecorationsService, type TabDecorations } from '../../../../workbench/services/tabDecorations/common/tabDecorations';
import { getContextSources, IContextSourcesService } from '../../../browser/contextSources';
import { combineContributions } from '../../../services/contextSources/common/contextSources';
import { IComposerContext } from '../../chat/common/chatService';
import { buildExplorerContextDecorations, buildTabContextDecorations } from '../common/contextDecorations';

/**
 * 에이전트가 보고 있는 리소스·열린 탭·입력창 조각을
 * 파일 탐색기(`IDecorationsService`)와 에디터 탭 바(`ITabDecorationsService`)에 각각 분리해 발행한다.
 */
class ContextDecorations extends Disposable {
  constructor(
    private readonly contexts: IContextSourcesService,
    private readonly editors: IEditorService,
    private readonly composer: IComposerContext,
    explorerDecorations: IDecorationsService,
    tabDecorations: ITabDecorationsService,
    private readonly services: IInstantiationService,
    entitlements: IEntitlementService,
  ) {
    super();
    const explorerMarks = new ObservableValue<FileDecorations>(new Map());
    const tabMarks = new ObservableValue<TabDecorations>(new Map());
    const refresh = () => {
      // 에이전트를 쓸 수 없는 등급이면 보고 있는 것도 없다
      if (!entitlements.has('ai.composer')) {
        explorerMarks.set(new Map());
        tabMarks.set(new Map());
        return;
      }
      const contributions = getContextSources().map((source) => source.resolve(this.services, this.contexts.valueOf(source)));
      const sent = combineContributions(contributions, []);
      const chips = this.composer.items.get();
      const openTabUris = this.editors.tabs.get().flatMap(({ uri }) => uri ?? []);
      explorerMarks.set(buildExplorerContextDecorations(sent, chips));
      tabMarks.set(buildTabContextDecorations(sent, chips, openTabUris));
    };

    refresh();
    this.register(entitlements.state.onDidChange(refresh));
    this.register(this.contexts.values.onDidChange(refresh));
    this.register(this.editors.tabs.onDidChange(refresh));
    this.register(this.editors.active.onDidChange(refresh));
    this.register(this.composer.items.onDidChange(refresh));
    this.register(explorerDecorations.addProvider(explorerMarks, 10));
    this.register(tabDecorations.addProvider(tabMarks, 10));
  }
}

windowContributions.register('contextDecorations', ContextDecorations, [
  IContextSourcesService,
  IEditorService,
  IComposerContext,
  IDecorationsService,
  ITabDecorationsService,
  IInstantiationService,
  IEntitlementService,
]);
