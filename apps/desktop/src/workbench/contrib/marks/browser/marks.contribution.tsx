import './marks.css';
import type { SourceId } from 'contracts';
import { Debouncer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IDecorationsService, type FileDecorations } from '../../../services/decorations/common/decorations';
import { ISourceViewModels, type SourceViewInfo } from '../../../services/editor/browser/sourceViewModel';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { ISourcesService, SourceChanged } from '../../sources/common/sources';
import { AddMark, ListFileMarks, MY_LABELS, RemoveMark, SwitchMarkSets } from '../common/marks';
import { DocumentMarkLegend, MarkLayer, MarkScrollMap } from './markLayer';
import { MarkLegend } from './markLegend';
import { IMarksService } from './marksService';

registerDocumentLayer({ id: 'markLegend', place: 'top', order: 2, component: DocumentMarkLegend });
registerDocumentLayer({ id: 'marks', place: 'over', order: -1, component: MarkLayer });
registerDocumentLayer({ id: 'markMap', place: 'edge', component: MarkScrollMap });

/** 원문 화면에 마킹과 색 설명을 얹는다 */
class SourceMarks extends Disposable {
  constructor(views: ISourceViewModels, marks: IMarksService, sources: ISourcesService) {
    super();
    const infos = new Map<SourceId, IObservable<SourceViewInfo | null>>();
    views.setInfo((sourceId) => {
      let info = infos.get(sourceId);
      if (!info) infos.set(sourceId, (info = mapObservable(sources.stateOf({ uri: null, sourceId }), (state) => (state?.source ? { title: state.source.title, format: state.source.format } : null))));
      return info;
    });
    views.addLayer({
      marksOf: (uri, sourceId) => mapObservable(marks.shown({ uri, sourceId }), (shown) => shown.marks),
      active: marks.active,
      onClick: (id) => marks.setActive(id),
      toolbar: ({ uri, sourceId }) => <MarkLegend target={{ uri, sourceId }} />,
    });
  }
}
windowContributions.register('sourceMarks', SourceMarks, [ISourceViewModels, IMarksService, ISourcesService]);

/** 파일 목록에 마킹이 있는 자료를 표시한다. 버전과 승인의 표시가 앞선다 */
class MarkDecorations extends Disposable {
  constructor(channel: IContractChannel, decorations: IDecorationsService, workspaces: IWorkspaceService) {
    super();
    const marks = new ObservableValue<FileDecorations>(new Map());
    const waiting = this.register(new Debouncer(200));
    const refresh = () =>
      void channel
        .call(ListFileMarks, {})
        .then(({ marks: found }) => marks.set(new Map(found.flatMap((mark) => (mark.uri === null ? [] : [[mark.uri, { tone: 'info' as const, label: mark.label }]])))))
        .catch(onUnexpectedError);
    this.register(decorations.addProvider(marks, 0));
    this.register(workspaces.onDidOpen(refresh));
    if (workspaces.state.get().current) refresh();
    this.register(channel.on(SourceChanged, ({ what }) => what === 'marks' && waiting.schedule(async () => refresh())));
  }
}
windowContributions.register('markDecorations', MarkDecorations, [IWorkbenchChannel, IDecorationsService, IWorkspaceService]);

registerAction(SwitchMarkSets, { title: '마킹 벌 바꾸기', palette: false }, (accessor, { sourceId, markSetIds }) => accessor.get(IMarksService).switchSets(sourceId, markSetIds));
registerAction(AddMark, { title: '고른 글에 마킹', feature: 'marks', when: 'tabOpen', keybinding: 'Ctrl+Alt+M', menus: [{ id: MenuId.AppEdit, group: '4_marks', order: 1 }] }, async (accessor, input) => {
  const editors = accessor.get(IEditorService);
  const marks = accessor.get(IMarksService);
  const tab = editors.active.get();
  const selection = editors.activeView.get()?.selection();
  if (!tab || !selection) throw new AppError('invalid', '마킹할 글을 먼저 고르세요');
  await marks.add({ uri: tab.uri, sourceId: tab.sourceId }, input?.labelId ?? MY_LABELS[0]!.id, selection);
});
registerAction(RemoveMark, { title: '마킹 지우기', palette: false }, async (accessor, { markId }) => {
  const tab = accessor.get(IEditorService).active.get();
  if (tab) await accessor.get(IMarksService).remove({ uri: tab.uri, sourceId: tab.sourceId }, markId);
});
