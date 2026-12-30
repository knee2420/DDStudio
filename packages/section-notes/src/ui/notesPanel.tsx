import { Button } from 'design-kit/core/inputs/button';
import { ChevronDown, ChevronRight, ChevronsLeft, Maximize2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { NotesLook, SectionNote } from '../contract/note';
import { noteLines } from '../core/noteText';
import { useHost, useNoteActions } from './host';
import { CopyButton, NoteBody, NoteNumber, ResolveButton } from './noteCard';

export interface PlacedNote<A = unknown> {
  note: SectionNote<A>;
  /** 문서의 몇째 줄인지. 모르면 null */
  line: number | null;
}
export interface NotesPanelProps<A = unknown> {
  /** 열린 메모. 본문의 차례대로이고, 이 차례가 번호가 된다 */
  open: readonly SectionNote<A>[];
  resolved: readonly PlacedNote<A>[];
  look: NotesLook;
  onLook: (look: Partial<NotesLook>) => void;
  /** 커서 자리에 새 메모. 비우면 누를 수 없다 */
  onAdd?: (() => Promise<void>) | undefined;
  /** 본문의 그 자리로 */
  onJump: (note: SectionNote<A>) => void;
  /** 하나도 없을 때 어떻게 더하는지 */
  hint: string;
}
/** 한 문서의 영역 메모 */
export function NotesPanel<A>({ open, resolved, look, onLook, onAdd, onJump, hint }: NotesPanelProps<A>) {
  const host = useHost();
  const large = open.find(({ noteId }) => noteId === look.large);
  if (large) return <div className="sn-panel"><LargeNote key={large.noteId} note={large} number={open.indexOf(large) + 1} onBack={() => onLook({ large: null, opened: large.noteId })} /></div>;
  const opened = look.opened === undefined ? open[0]?.noteId : look.opened;
  return (
    <div className="sn-panel">
      <header><h3>영역 메모</h3><Button variant="ghost" size="icon" aria-label="새 메모" title="커서 자리에 새 메모" disabled={!host.canEdit || !onAdd} onClick={() => void onAdd?.().catch((error: unknown) => host.fail(error))}><Plus size={14} aria-hidden /></Button></header>
      {open.length === 0 && <p className="sn-empty">아직 등록된 메모가 없습니다.<br />{hint}</p>}
      <ol>
        {open.map((note, index) => (
          <li key={note.noteId} data-open={note.noteId === opened || undefined}>
            {note.noteId === opened ? (
              <>
                <header>
                  <button type="button" className="sn-title" title="본문의 그 줄로 가서 메모 창 열기" onClick={() => onJump(note)}><NoteNumber number={index + 1} /><span>{note.title}</span></button>
                  <ResolveButton note={note} /><CopyButton note={note} />
                  <Button size="xs" variant="ghost" aria-label="전체 화면으로 펼치기" title="전체 화면으로 펼치기" onClick={() => onLook({ large: note.noteId })}><Maximize2 size={13} aria-hidden /></Button>
                </header>
                <NoteBody note={note} />
              </>
            ) : (
              <button type="button" className="sn-title" onClick={() => { onLook({ opened: note.noteId }); onJump(note); }}><NoteNumber number={index + 1} /><span>{note.title}</span><ChevronDown size={14} aria-hidden /></button>
            )}
          </li>
        ))}
      </ol>
      <History notes={resolved} onReopened={(noteId) => onLook({ opened: noteId })} />
    </div>
  );
}

function LargeNote({ note, number, onBack }: { note: SectionNote; number: number; onBack: () => void }) {
  return (
    <article className="sn-large" aria-label={note.title}>
      <nav aria-label="메모의 자리"><button type="button" onClick={onBack}><ChevronsLeft size={14} aria-hidden /> 영역 메모</button> / <span>{note.title}</span></nav>
      <header><span className="sn-title"><NoteNumber number={number} /><span>{note.title}</span></span><ResolveButton note={note} /><CopyButton note={note} /></header>
      <NoteBody note={note} isLarge />
    </article>
  );
}

const dateOf = (at: number): string => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
function History({ notes, onReopened }: { notes: readonly PlacedNote[]; onReopened: (noteId: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  if (notes.length === 0) return null;
  return (
    <section className="sn-history" aria-label="완료된 메모">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>{isOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />} 완료된 메모 히스토리 <span className="sn-count">{notes.length}</span></button>
      {isOpen && <ul>{[...notes].sort((a, b) => b.note.resolvedAt! - a.note.resolvedAt!).map(({ note, line }) => <Resolved key={note.noteId} note={note} line={line} onReopened={onReopened} />)}</ul>}
    </section>
  );
}
function Resolved({ note, line, onReopened }: PlacedNote & { onReopened: (noteId: string) => void }) {
  const host = useHost();
  const { run } = useNoteActions(note);
  const preview = noteLines(note.text).join(' · ');
  const reopen = async () => {
    await host.resolve(note.noteId, false);
    onReopened(note.noteId);
  };
  return (
    <li>
      <div><strong>{note.title}</strong>{preview && <span>{preview}</span>}<small>{[line === null ? null : `L${line}`, dateOf(note.resolvedAt!)].filter(Boolean).join(' · ')}</small></div>
      <Button size="xs" variant="ghost" aria-label="다시 열기" title="다시 열기: 본문의 번호도 돌아옵니다" onClick={() => run(reopen(), '메모를 다시 열었습니다.')}><RotateCcw size={12} aria-hidden /></Button>
      <Button size="xs" variant="ghost" aria-label="영구 삭제" title="영구 삭제" onClick={() => run(host.remove(note.noteId), '완료된 메모를 영구 삭제했습니다.')}><Trash2 size={12} aria-hidden /></Button>
    </li>
  );
}
