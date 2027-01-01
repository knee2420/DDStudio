import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEditorState } from '@blocknote/react';
import type { CSSProperties } from 'react';
import { message } from '../../../browser/messages';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { getMarkers } from '../common/Marker';
import { nodeIn } from '../common/markerTarget';
import { markerAnchor } from './markerAnchor';
import { openMarker } from './MarkerCard';
import './markerNotes.css';

export interface MarkerNotesProps {
  editor: DocumentEditor;
  /** side: 이 화면이 놓인 칸에 설명을 모은다(기본). beside: 블록에 이름표를 붙인다. 글자에는 번호만 보인다 */
  placement?: 'side' | 'beside';
}

const noteAnchor = (id: string) => markerAnchor(`note-${id}`);

/**
 * 본문에 단 Marker의 설명. 앱이 편집기 오른쪽에 놓고, 둘을 함께 감싸는 요소에 `position: relative`를 준다.
 * 설명은 대상의 높이에 묶여 있고, 겹치면 앞 설명의 아래로 간다. 누르면 카드가 열린다
 */
const EMPTY: readonly { id: string; kind: string; number: number; title: string; text: string }[] = [];

export function MarkerNotes({ editor, placement = 'side' }: MarkerNotesProps) {
  const notes = useEditorState({
    editor,
    selector: () => {
      const markers = getMarkers(editor);
      if (markers.length === 0) return EMPTY;
      const list = markers
        .filter(({ ranges, title, text }) => ranges.length > 0 && (title || text))
        .filter(({ ranges }) => placement === 'side' || nodeIn(editor.state.doc, ranges[0]))
        .map(({ id, kind, number, title, text }) => ({ id, kind, number, title, text }));
      return list.length === 0 ? EMPTY : list;
    },
  });
  return (
    <aside className="dd-marker-notes" data-placement={placement} aria-label={message(editor.services, 'marker.notes')}>
      {notes.map(({ id, kind, number, title, text }, index) => {
        const before = placement === 'side' && index > 0 ? `calc(anchor(${noteAnchor(notes[index - 1].id)} bottom, 0px) + 8px)` : '0px';
        const place = { anchorName: noteAnchor(id), '--dd-marker-target': markerAnchor(id), '--dd-marker-before': before } as CSSProperties;
        return (
          <Pressable key={id} className="dd-marker-note" data-marker={kind} style={place} onClick={() => openMarker(editor, id)}>
            <span className="dd-marker-number" data-marker={kind}>
              {number}
            </span>
            <span>
              <strong>{title}</strong>
              {text && <span>{text}</span>}
            </span>
          </Pressable>
        );
      })}
    </aside>
  );
}
