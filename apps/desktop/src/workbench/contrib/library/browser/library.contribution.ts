import './library.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { AppError } from '../../../../platform/ipc/common/appError';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { registerDocumentSide, ShowDocumentSide } from '../../../common/documentSides';
import { IEditorService } from '../../../services/editor/common/editorService';
import { ClipToLibrary, ILibraryService, LIBRARY_SIDE, nameOf, ShowLibrary } from '../common/library';
import { registerTemplateSeeder } from '../../templates/common/templates';
import { registerWebAction } from '../../../common/webActions';
import { KeepPage } from './keepPage';
import { LibraryLayer, OutlineReferences } from './libraryLayer';
import { LibraryView } from './libraryView';
import './libraryService';

registerDocumentSide({ id: LIBRARY_SIDE, title: '서재', order: 2, component: LibraryView });
registerDocumentLayer({ id: 'library', place: 'over', order: 0, component: LibraryLayer });
registerWebAction({ id: 'library', order: 2, component: KeepPage });
registerDocumentLayer({ id: 'references', place: 'end', order: 1, component: OutlineReferences });
registerTemplateSeeder({
  id: 'library',
  async run(accessor, { uris, references }) {
    if (references.length === 0) return;
    const library = accessor.get(ILibraryService);
    for (const uri of uris) {
      for (const ref of references) {
        await library.add(uri, { kind: 'file', title: nameOf(ref), fileUri: ref });
      }
    }
  },
});
registerAction(ShowLibrary, { title: '이 문서의 서재', icon: 'library', when: 'documentOpen', menus: [{ id: MenuId.AppView, group: '2_document', order: 2 }] }, (accessor) => accessor.get(ICommandService).run(ShowDocumentSide, { side: LIBRARY_SIDE }));
registerAction(ClipToLibrary, { title: '서재에 따 두기', icon: 'library', feature: 'library', when: 'documentOpen', menus: [{ id: MenuId.DocumentSelection, order: 5 }] }, async (accessor) => {
  const view = accessor.get(IEditorService).activeView.get();
  const selection = view?.selection();
  if (!view || !selection) throw new AppError('invalid', '따 둘 글을 먼저 고르세요');
  const notifications = accessor.get(INotificationService);
  await accessor.get(ILibraryService).add(view.uri, { kind: 'excerpt', title: nameOf(view.uri), excerpt: selection.text, fileUri: view.uri, anchor: selection.anchor });
  notifications.info('서재에 따 두었습니다');
});
