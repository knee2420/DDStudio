import { NotesPanel } from 'section-notes/react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useModelText } from '../../../../editor/browser/useModelText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { PlanNotice } from '../../../../workbench/browser/planNotice';
import type { DocumentSideProps } from '../../../../workbench/common/documentSides';
import { lineOf, placeOf } from '../common/notePlaces';
import type { SectionNote } from '../common/noteRecords';
import { ISectionNotesService } from '../common/sectionNotes';
import { AppNotesProvider } from './notesHost';

/** 이 문서의 열린 메모 수 */
export function NotesBadge({ model }: Pick<DocumentSideProps, 'model'>) {
  const count = useObservable(useService(ISectionNotesService).all).filter(({ uri, resolvedAt }) => uri === model.uri && resolvedAt === null).length;
  return count > 0 ? <> ({count})</> : null;
}

export function NotesView({ model, view }: DocumentSideProps) {
  const notes = useService(ISectionNotesService);
  const notifications = useService(INotificationService);
  const { features } = useObservable(useService(IEntitlementService).state);
  const all = useObservable(notes.all).filter(({ uri }) => uri === model.uri);
  const looks = useObservable(notes.looks);
  useModelText(model);
  // 요금제가 내려가도 적어 둔 것은 본다
  if (!features.includes('notes') && all.length === 0) return <PlanNotice feature="notes" detail="쓸 자리마다 자료와 지침을 모아 두고, 체크한 자료만으로 그 자리의 글을 짓습니다." />;
  const { uri, text } = model;
  const jump = (note: SectionNote) => {
    const { anchor } = placeOf(text, note);
    if (anchor) view?.reveal(anchor);
    notes.openPopup(note.noteId);
  };
  const add = view && (async () => {
    const note = await notes.add(view);
    notes.look(uri, { opened: note.noteId });
    const line = lineOf(model.text, note);
    notifications.info(line === null ? '새 메모를 추가했습니다' : `현재 커서 위치(L${line})에 새 메모를 추가했습니다`);
  });
  return (
    <AppNotesProvider uri={uri}>
      <NotesPanel
        open={notes.openOf(uri)}
        resolved={all.filter(({ resolvedAt }) => resolvedAt !== null).map((note) => ({ note, line: lineOf(text, { uri, ...placeOf(text, note) }) }))}
        look={looks.get(uri) ?? notes.lookOf(uri)}
        onLook={(look) => { if (look.large) notes.closePopup(); notes.look(uri, look); }}
        onAdd={add ?? undefined}
        onJump={jump}
        hint={isOutline(uri) ? "상단 '+' 버튼이나 불릿에서 메모를 추가해 보세요." : "본문 커서에서 Alt+\\ 또는 상단 '+' 버튼으로 추가해 보세요."}
      />
    </AppNotesProvider>
  );
}
