import type { Anchor } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useMemo, useState } from 'react';
import { plainNote, type SectionNote } from 'section-notes';
import { NotePopup } from 'section-notes/react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useAnchorPlaces, type AnchorPlace } from '../../../../editor/browser/useAnchorRanges';
import { useModelText } from '../../../../editor/browser/useModelText';
import { readBlocks } from '../../../../editor/common/documentText';
import { isOutline } from '../../../../editor/common/editorRegistry';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { Icon } from '../../../../workbench/browser/icons';
import { AnchoredPopover } from '../../../browser/anchoredPopover';
import { AddComment } from '../../comments/common/comments';
import { placeOf, type NotePlace } from '../common/notePlaces';
import { FillHere, ISectionNotesService, NoteHereKey, ShowNotes } from '../common/sectionNotes';
import { AppNotesProvider } from './notesHost';

const WIDTH = 310;
const NUMBER = 20;
const NONE: readonly SectionNote[] = [];

/** 줄 끝. 아래 빈 줄의 메모면 그 빈 줄의 앞 */
function pointOf(view: DocumentLayerProps['view'], place: AnchorPlace, isBelow: boolean): { top: number; left: number } {
  if (isBelow) return { top: place.bottom + 6, left: place.left };
  // 붙든 글이 줄 가운데여도 번호는 그 문단의 끝에 둔다. 글자를 덮지 않으려는 것이다
  const end = place.range.endContainer;
  const block = (end instanceof Element ? end : end.parentElement)?.closest('.bn-block-content, [data-row-text]');
  const line = document.createRange();
  line.selectNodeContents(block ?? end);
  const last = [...line.getClientRects()].findLast(({ width }) => width > 0);
  if (!last) return { top: place.top, left: place.right };
  const own = view.element.getBoundingClientRect();
  return { top: last.top - own.top + view.element.scrollTop + (last.height - 16) / 2, left: last.right - own.left + view.element.scrollLeft + 4 };
}

/** 메모가 있는 줄 끝의 번호와, 글 위에 뜨는 메모 창 */
export function NoteLayer({ model, view }: DocumentLayerProps) {
  const notes = useService(ISectionNotesService);
  const commands = useService(ICommandService);
  const telemetry = useService(ITelemetryService);
  const all = useObservable(notes.all);
  const active = useObservable(notes.active);
  const popup = useObservable(notes.popup);
  const text = useModelText(model);
  const own = popup?.uri === model.uri ? popup : null;
  const open = useMemo(() => (all.some(({ uri }) => uri === model.uri) ? notes.openOf(model.uri) : NONE), [notes, all, model, text]);
  const shown = useMemo(() => (own && !open.some(({ noteId }) => noteId === own.noteId) ? [...open, own] : open), [open, own]);
  const spots = useMemo<readonly NotePlace[]>(() => {
    if (shown.length === 0) return [];
    const startedAt = telemetry.enabled ? performance.now() : 0;
    const computed = shown.map((note) => placeOf(model.text, note));
    if (telemetry.enabled) telemetry.observe('features.sectionNotes.place', performance.now() - startedAt, { about: { notes: shown.length } });
    return computed;
  }, [shown, model, text, telemetry]);
  const anchors = useMemo<readonly (Anchor | null)[]>(() => spots.map(({ anchor }) => anchor), [spots]);
  const places = useAnchorPlaces(view, anchors);
  const litAnchors = useMemo(() => {
    const spot = spots[shown.findIndex(({ noteId }) => noteId === active)];
    return [spot ? (spot.written ?? (spot.isBelow ? null : spot.anchor)) : null];
  }, [spots, shown, active]);
  const lit = useAnchorPlaces(view, litAnchors)[0] ?? null;
  useEffect(() => {
    const highlight = setHighlight('app-note-active', view, lit ? [lit.range] : []);
    return () => highlight.dispose();
  }, [view, lit]);
  // 본문을 누르면 칠한 것을 지운다
  useEffect(() => {
    const down = ({ target }: MouseEvent) => (target as Element).closest('[contenteditable]') && !(target as Element).closest('.app-popover') && notes.setActive(null);
    view.element.addEventListener('mousedown', down);
    return () => view.element.removeEventListener('mousedown', down);
  }, [view, notes]);
  useNoteHere(view, open.length > 0);

  const taken = new Map<number, number>();
  const at = own ? shown.findIndex(({ noteId }) => noteId === own.noteId) : -1;
  const ownPlace = places[at] ?? null;
  return (
    <>
      {shown.map((note, index) => {
        const place = places[index];
        if (!place) return null;
        const point = pointOf(view, place, spots[index]!.isBelow);
        const line = Math.round(point.top / 12);
        const nth = taken.get(line) ?? 0;
        taken.set(line, nth + 1);
        const summary = plainNote(note.text).replace(/^\s*-\s*/gm, '').replace(/\n/g, ' · ').trim() || note.title;
        return (
          <button
            key={note.noteId} type="button" className="app-note-pin" aria-label={`노트 ${index + 1}: ${summary}`} title={`노트 ${index + 1}: ${summary}`} aria-pressed={note.noteId === active}
            style={{ top: point.top, left: point.left + nth * NUMBER }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => (own?.noteId === note.noteId ? notes.closePopup() : notes.openPopup(note.noteId))}
          >{index + 1}</button>
        );
      })}
      {own && (
        <AnchoredPopover key={own.noteId} view={view} place={ownPlace && spots[at]!.isBelow ? { ...ownPlace, bottom: ownPlace.bottom + 24 } : ownPlace} left={Math.min(ownPlace?.left ?? 40, view.element.clientWidth - WIDTH - 24)} width={WIDTH} inside=".app-note-pin, .sn-panel" label={`메모: ${own.title}`} onClose={() => notes.closePopup()}>
          <AppNotesProvider uri={model.uri}>
            <NotePopup note={own} number={at + 1} isSaved={all.some(({ noteId }) => noteId === own.noteId)} onEnlarge={() => commands.run(ShowNotes, { noteId: own.noteId, isLarge: true })} onClose={() => notes.closePopup()} />
          </AppNotesProvider>
        </AnchoredPopover>
      )}
      {isOutline(model.uri) && <BulletButtons model={model} view={view} />}
    </>
  );
}

/** 고른 글에 이미 메모가 있는지. 막대의 단추가 「메모 열기」로 바뀐다 */
function useNoteHere(view: DocumentLayerProps['view'], hasNotes: boolean): void {
  const notes = useService(ISectionNotesService);
  const keys = useService(IContextKeyService);
  useEffect(() => {
    if (!hasNotes) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const { anchorNode } = document.getSelection() ?? {};
      if (!anchorNode || !view.element.contains(anchorNode)) return;
      clearTimeout(timer);
      timer = setTimeout(() => keys.set(NoteHereKey, view.selection() !== null && notes.at(view) !== null), 60);
    };
    document.addEventListener('selectionchange', read);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', read);
      keys.set(NoteHereKey, false);
    };
  }, [view, notes, keys, hasNotes]);
}

/** 불릿에 올리면 나오는 메모와 댓글 단추 */
function BulletButtons({ model, view }: DocumentLayerProps) {
  const commands = useService(ICommandService);
  const [over, setOver] = useState<{ nodeId: string; top: number; right: number } | null>(null);
  useEffect(() => {
    const { element } = view;
    const move = ({ target }: MouseEvent) => {
      if ((target as Element).closest('.app-bullet-buttons')) return;
      const row = (target as Element).closest<HTMLElement>('[data-row-id]');
      if (!row) return setOver(null);
      const nodeId = row.dataset.rowId!;
      const [box, own] = [row.getBoundingClientRect(), element.getBoundingClientRect()];
      setOver((before) => (before?.nodeId === nodeId ? before : { nodeId, top: box.top - own.top + element.scrollTop, right: own.right - box.right }));
    };
    const leave = () => setOver(null);
    element.addEventListener('mouseover', move);
    element.addEventListener('mouseleave', leave);
    return () => {
      element.removeEventListener('mouseover', move);
      element.removeEventListener('mouseleave', leave);
    };
  }, [view]);
  if (!over) return null;
  const anchor: Anchor = { kind: 'node', nodeId: over.nodeId, range: null };
  const quote = () => readBlocks(model.uri, model.text).find(({ nodeId }) => nodeId === over.nodeId)?.text ?? '';
  return (
    <div className="app-bullet-buttons" style={{ top: over.top, right: over.right }} onMouseDown={(event) => event.preventDefault()}>
      <Button size="xs" variant="ghost" aria-label="이 불릿에 메모" title="이 불릿에 메모" onClick={() => commands.run(FillHere, { anchor })}><Icon name="memo" size={13} /></Button>
      <Button size="xs" variant="ghost" aria-label="이 불릿에 댓글" title="이 불릿에 댓글" onClick={() => commands.run(AddComment, { anchor, quote: quote() })}><Icon name="comment" size={13} /></Button>
    </div>
  );
}
