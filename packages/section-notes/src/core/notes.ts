import type { Anchor, Uri } from 'contracts';
import type { SectionNote } from '../contract/note';
import { noteLines, titleOf } from './noteText';

export interface NewNote {
  noteId: string;
  uri: Uri;
  anchor: Anchor | null;
  isBelow: boolean;
  now: number;
  /** 붙은 줄의 번호. 아웃라인이면 null */
  line: number | null;
  /** 아웃라인이면 붙은 불릿의 글 */
  bullet?: string | null;
  text?: string;
}
export const createNote = ({ noteId, uri, anchor, isBelow, now, line, bullet = null, text = '' }: NewNote): SectionNote => ({
  noteId, uri, anchor, isBelow, title: titleOf({ text, bullet, line }), text, refs: {}, added: [], excluded: [], revisions: [], resolvedAt: null, createdAt: now, updatedAt: now,
});
/** 저장할 때 적은 것이 있으면 그 첫 줄이, 없으면 더한 자료가 이름이 된다 */
export function nameNote(note: SectionNote): SectionNote {
  if (noteLines(note.text).length > 0) return { ...note, title: titleOf({ text: note.text, bullet: null, line: null }) };
  return note.added[0] ? { ...note, title: note.added[0].title } : note;
}
/** 지은 글을 남긴다. 같은 제안을 다듬은 것이면 마지막 것을 바꾼다 */
export function addRevision(note: SectionNote, { text, sources, now, isRefined = false }: { text: string; sources: readonly string[]; now: number; isRefined?: boolean }): SectionNote {
  const revision = { prompt: noteLines(note.text)[0] ?? note.title, text, sources: [...sources], createdAt: now };
  return { ...note, revisions: [...(isRefined ? note.revisions.slice(0, -1) : note.revisions), revision] };
}
/** 모델에 건넬 만큼만 앞에서부터 */
export function fitSources<T extends { text: string }>(read: readonly T[], max: number): { given: T[]; left: number } {
  const given: T[] = [];
  let size = 0;
  for (const each of read) if ((size += each.text.length) <= max) given.push(each);
  return { given, left: read.length - given.length };
}
