import 'dev-book/styles.css';
import '../src/ui/notes.css';
import type { Anchor, CommentMaterial } from 'contracts';
import { useMemo, useState } from 'react';
import { addRevision, createNote, hasThumbnail, readSources, type NoteEdit, type NotesHost, type NotesLook, type SectionNote } from '../src/index';
import { NotePopup, NotesPanel, NotesProvider } from '../src/react';
import { placeOf, PLACES } from './places';

const material = (title: string, change: Partial<CommentMaterial> = {}): CommentMaterial => ({ title, quote: '', detail: '', uri: title, sourceId: null, url: null, anchor: null, ...change });
const LIBRARY = [material('시장 조사.pdf', { detail: '김하나, 2024' }), material('고객 인터뷰.md')];
const VAULT = [material('요구사항.md'), material('화면 흐름.outline'), material('첫 화면.png')];
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#7aa7e0"/></svg>')}`;
type Note = SectionNote<Anchor>;
const START: Note[] = [
  { ...createNote<Anchor>({ noteId: 'a', uri: '기획서.md', anchor: null, isBelow: true, now: 1, line: 9 }), text: '- @[요구사항.md](ref:r1) 의 첫 절을 줄여 쓰기\n  - 숫자는 그대로', refs: { r1: VAULT[0]! }, added: [material('참고 글', { uri: null, url: 'https://example.com' })] },
  createNote<Anchor>({ noteId: 'b', uri: '기획서.md', anchor: null, isBelow: false, now: 2, line: 21, text: '- 경쟁 제품 셋 견주기' }),
];

/** 앱 없이 도는 노트. 저장은 이 화면에만 남는다 */
export function Demo({ canEdit = true, start = START, isPopup = false }: { canEdit?: boolean; start?: Note[]; isPopup?: boolean }) {
  const [notes, setNotes] = useState(start);
  const [look, setLook] = useState<NotesLook>({ opened: undefined, large: null });
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [log, setLog] = useState('');
  const change = (noteId: string, next: (note: Note) => Note) => setNotes((now) => now.map((note) => (note.noteId === noteId ? next(note) : note)));
  const host = useMemo<NotesHost<Anchor>>(() => ({
    canEdit,
    workingId,
    sourcePlaces: PLACES,
    sourcesOf: (note) => readSources(note, LIBRARY, placeOf),
    find: async (_note, from, query) => (from === 'library' ? LIBRARY : VAULT).filter(({ title }) => title.includes(query)),
    upload: async (files) => (files ?? [new File([], '내 컴퓨터의 글.docx')]).map(({ name }) => material(name, { uri: null, sourceId: `src-${name}` })),
    readDrag: () => [],
    resolveLink: (target) => `${target}.md`,
    thumbnail: async (each) => (hasThumbnail(each) ? PICTURE : null),
    open: ({ title }) => setLog(`열기: ${title}`),
    edit: (noteId, edit: NoteEdit<Anchor>) => change(noteId, (note) => ({ ...note, ...edit })),
    generate: async (noteId) => {
      setWorkingId(noteId);
      await new Promise((resolve) => setTimeout(resolve, 300));
      setWorkingId(null);
      setNotes((now) => now.map((note) => {
        if (note.noteId !== noteId) return note;
        const sources = readSources(note, LIBRARY, placeOf).filter(({ isChecked }) => isChecked).map(({ material: { title } }) => title);
        setLog(`생성: ${sources.join(', ') || '자료 없이'}`);
        return addRevision(note, { text: '지은 글', sources, now: Date.now() });
      }));
    },
    stop: () => setWorkingId(null),
    resolve: async (noteId, isResolved) => change(noteId, (note) => ({ ...note, resolvedAt: isResolved ? Date.now() : null })),
    remove: async (noteId) => setNotes((now) => now.filter((note) => note.noteId !== noteId)),
    notify: setLog,
    fail: (error) => setLog(String(error)),
  }), [canEdit, workingId]);
  const open = notes.filter(({ resolvedAt }) => resolvedAt === null);
  const add = async () => {
    const note = createNote<Anchor>({ noteId: `n${Date.now()}`, uri: '기획서.md', anchor: null, isBelow: true, now: Date.now(), line: 30 });
    setNotes((now) => [...now, note]);
    setLook({ opened: note.noteId, large: null });
  };
  return (
    <NotesProvider host={host}>
      <div className="db-pane" style={{ width: isPopup ? 310 : 280 }}>
        {isPopup
          ? open[0] && <NotePopup note={open[0]} number={1} isSaved onEnlarge={() => setLog('옆 칸에서 크게')} onClose={() => setLog('닫음')} />
          : <NotesPanel open={open} resolved={notes.filter(({ resolvedAt }) => resolvedAt !== null).map((note) => ({ note, line: null }))} look={look} onLook={(next) => setLook((now) => ({ ...now, ...next }))} onAdd={add} onJump={({ title }) => setLog(`본문으로: ${title}`)} hint="상단 '+' 버튼으로 추가해 보세요." />}
      </div>
      <p role="status">{log}</p>
    </NotesProvider>
  );
}
