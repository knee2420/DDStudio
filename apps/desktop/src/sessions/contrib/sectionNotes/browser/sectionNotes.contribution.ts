import 'section-notes/styles.css';
import './sectionNotes.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { registerOverlay } from '../../../../workbench/browser/overlays';
import { registerDocumentSide, ShowDocumentSide } from '../../../../workbench/common/documentSides';
import { registerTemplateSeeder } from '../../../../workbench/contrib/templates/common/templates';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { FillHere, ISectionNotesService, NOTES_SIDE, OpenNoteHere, ShowNotes } from '../common/sectionNotes';
import { NoteLayer } from './noteLayer';
import { PictureDialog } from './notesHost';
import { NotesBadge, NotesView } from './notesView';
import './sectionNotesService';

registerDocumentSide({ id: NOTES_SIDE, title: '노트', order: 3, component: NotesView, badge: NotesBadge });
registerDocumentLayer({ id: 'notes', place: 'over', order: 5, component: NoteLayer });
registerOverlay({ id: 'notePicture', component: PictureDialog });
registerTemplateSeeder({
  id: 'sectionNotes',
  async run(accessor, { template, uris }) {
    if (template.sectionNotes.length === 0 || uris.length === 0) return;
    const notes = accessor.get(ISectionNotesService);
    const target = uris[0]!;
    for (const seed of template.sectionNotes) {
      const body = seed.heading ? `[${seed.heading}] ${seed.note}` : seed.note;
      await notes.addText(target, body);
    }
  },
});

const viewOf = (accessor: ServicesAccessor): IDocumentView => {
  const view = accessor.get(IEditorService).activeView.get();
  if (!view || !/\.(md|outline)$/i.test(view.uri)) throw new AppError('invalid', '문서를 열고 하세요');
  return view;
};
registerAction(FillHere, { title: '빈칸 채우기', feature: 'notes', icon: 'memo', when: 'documentOpen', keybinding: 'Alt+\\', menus: [{ id: MenuId.DocumentSelection, order: 4, showWhen: '!noteHere' }, { id: MenuId.DocumentMore, group: '2_agent', order: 4 }] }, async (accessor, input) => {
  const notes = accessor.get(ISectionNotesService);
  const view = viewOf(accessor);
  const popup = notes.popup.get();
  if (input || popup?.uri !== view.uri) notes.popupAt(view, input?.anchor);
  else await notes.generate(popup.noteId);
});
registerAction(OpenNoteHere, { title: '메모 열기', icon: 'memo', when: 'documentOpen', menus: [{ id: MenuId.DocumentSelection, order: 4, showWhen: 'noteHere' }] }, (accessor) => {
  const note = accessor.get(ISectionNotesService).at(viewOf(accessor));
  if (!note) throw new AppError('not_found', '이 자리에는 메모가 없습니다');
  return accessor.get(ICommandService).run(ShowNotes, { noteId: note.noteId, isLarge: false });
});
registerAction(ShowNotes, { title: '문서의 노트', icon: 'note', when: 'documentOpen' }, async (accessor, input) => {
  const notes = accessor.get(ISectionNotesService);
  const commands = accessor.get(ICommandService);
  if (input) {
    const { uri, noteId } = await notes.keep(input.noteId);
    if (input.isLarge) notes.closePopup();
    notes.look(uri, { opened: noteId, large: input.isLarge ? noteId : null });
    notes.setActive(noteId);
  }
  commands.run(ShowDocumentSide, { side: NOTES_SIDE });
});
