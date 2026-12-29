import './sources.css';
import { registerEmbed } from '../../../../editor/browser/embeds';
import { formatRegistry } from '../../../../editor/common/editorRegistry';
import { registerAction } from '../../../../platform/actions/common/actions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ILayoutService } from '../../../browser/layout';
import { registerView } from '../../../common/views';
import { registerSourceBody } from '../../../services/editor/browser/sourceViewModel';
import { IEditorService } from '../../../services/editor/common/editorService';
import { AddOutsideSource, CorrectSourceText, ISourcesService, KeepAsScrap, RemoveOutsideSource, SOURCE_VIEW, ViewSource } from '../common/sources';
import { OfficeBody, OfficeEmbed } from './officeBody';
import { PieceBody } from './pieceBody';
import { SourceCard } from './sourceCard';
import './sourcesService';

registerSourceBody('text', PieceBody);
registerSourceBody('office', OfficeBody);
registerEmbed(formatRegistry.list().find((format) => format.id === 'office')?.extensions ?? [], OfficeEmbed);
registerView({ id: SOURCE_VIEW, title: '자료', icon: 'library', location: 'right', order: 3, component: SourceCard });

registerAction(ViewSource, { title: '자료 보기', palette: false }, async (accessor, { target }) => {
  const layout = accessor.get(ILayoutService);
  await accessor.get(IEditorService).open(target, { beside: true });
  layout.showView(SOURCE_VIEW);
});
registerAction(AddOutsideSource, { title: '폴더 밖 자료 들이기', when: 'workspaceOpen' }, async (accessor) => void (await accessor.get(ISourcesService).add(null)));
registerAction(RemoveOutsideSource, { title: '폴더 밖 자료 빼기', palette: false }, (accessor, { sourceId }) => accessor.get(ISourcesService).remove(sourceId));
registerAction(CorrectSourceText, { title: '알아본 글 바로잡기', palette: false }, (accessor, { fix }) => accessor.get(ISourcesService).correct(fix));
registerAction(KeepAsScrap, { title: '스크랩으로 남기기', palette: false }, async (accessor, { sourceId }) => {
  const notifications = accessor.get(INotificationService);
  const editors = accessor.get(IEditorService);
  const uri = await accessor.get(ISourcesService).keep(sourceId);
  notifications.info('스크랩으로 남겼습니다', { detail: uri, action: { label: '열기', run: () => void editors.open({ uri, sourceId: null, anchor: null }) } });
  return { uri };
});
