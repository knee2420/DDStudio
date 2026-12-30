import type { Anchor, CommentMaterial, Uri } from 'contracts';
import { hasThumbnail, kindOf, type NotesHost } from 'section-notes';
import { NotesProvider } from 'section-notes/react';
import { Dialog } from 'design-kit/core/overlays/dialog';
import { useEffect, useState, type ReactNode } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { workspaceFileUrl } from '../../../../platform/files/common/files';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { OpenLink } from '../../../../workbench/common/links';
import { FILES_DRAG_TYPE } from '../../../../workbench/contrib/files/common/explorer';
import { ILibraryService } from '../../../../workbench/contrib/library/common/library';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { IEditorHost } from '../../../../workbench/services/editor/browser/editorHostIdentifier';
import { OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { IDocumentIndex } from '../../../../workbench/services/files/common/documentIndex';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { materialsOfDrag } from '../../../common/materialDrag';
import { IMaterialService } from '../../../services/materials/common/materials';
import { NOTE_SOURCES } from '../common/noteSources';
import { ISectionNotesService } from '../common/sectionNotes';

const picture = new ObservableValue<{ title: string; url: string } | null>(null);
export function PictureDialog() {
  const shown = useObservable(picture);
  return (
    <Dialog.Root open={shown !== null} onOpenChange={(open) => !open && picture.set(null)}>
      <Dialog.Portal><Dialog.Backdrop /><Dialog.Viewport><Dialog.Popup className="app-note-picture">
        <Dialog.Title>{shown?.title}</Dialog.Title>
        {shown && <img src={shown.url} alt={shown.title} />}
      </Dialog.Popup></Dialog.Viewport></Dialog.Portal>
    </Dialog.Root>
  );
}

/** 노트 화면이 앱에 부탁하는 것을 서비스에 잇는다 */
export function AppNotesProvider({ uri, children }: { uri: Uri; children: ReactNode }) {
  const notes = useService(ISectionNotesService);
  const materials = useService(IMaterialService);
  const sources = useService(ISourcesService);
  const index = useService(IDocumentIndex);
  const editors = useService(IEditorHost);
  const commands = useService(ICommandService);
  const notifications = useService(INotificationService);
  const { features } = useObservable(useService(IEntitlementService).state);
  const workingId = useObservable(notes.working);
  useRedrawOnSources(uri);

  const open = (material: CommentMaterial) => {
    const { title, sourceId, url, anchor } = material;
    // 그림은 그 자리에서 크게, 나머지는 옆 탭에 연다
    if (material.uri !== null && kindOf(material) === 'image') picture.set({ title, url: workspaceFileUrl(material.uri) });
    else if (material.uri !== null || sourceId !== null) commands.run(OpenDocument, { target: { uri: material.uri, sourceId, anchor }, beside: true });
    else if (url !== null) commands.run(OpenLink, { url });
  };
  const host: NotesHost<Anchor> = {
    sourcePlaces: NOTE_SOURCES,
    canEdit: features.includes('notes'),
    workingId,
    sourcesOf: (note) => notes.sourcesOf(note),
    find: async (note, placeId, query) => (placeId === 'library' ? notes.libraryOf(note.uri).filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())).slice(0, 12) : (await materials.search(query)).filter((each) => each.uri !== note.uri)),
    upload: async (files) => (await sources.add(files)).map(({ sourceId, title }) => ({ title, quote: '', detail: '', uri: null, sourceId, url: null, anchor: null })),
    readDrag: (get) => materialsOfDrag(get(FILES_DRAG_TYPE)),
    resolveLink: (target, from) => index.resolveNow(target, from),
    thumbnail: async (material, from) => (material.uri === null || !hasThumbnail(material) ? null : kindOf(material) === 'image' ? workspaceFileUrl(material.uri) : editors.cover(material.uri, from, 240)),
    open,
    edit: (noteId, change) => notes.edit(noteId, change),
    generate: (noteId) => notes.generate(noteId),
    stop: () => notes.stop(),
    resolve: (noteId, isResolved) => notes.resolve(noteId, isResolved),
    remove: (noteId) => notes.remove(noteId),
    notify: (message) => void notifications.info(message),
    fail: (error) => void notifications.error(error),
  };
  return <NotesProvider host={host}>{children}</NotesProvider>;
}
/** 서재나 글이 바뀌면 자료 목록도 바뀐다 */
function useRedrawOnSources(uri: Uri): void {
  const texts = useService(ITextFileService);
  useObservable(useService(ILibraryService).all);
  const [, redraw] = useState(0);
  useEffect(() => {
    const subscription = texts.onDidChange((change) => change.uri === uri && redraw((count) => count + 1));
    return () => subscription.dispose();
  }, [texts, uri]);
}
