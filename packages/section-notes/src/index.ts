export { SectionNote, type NoteEdit, type NotesLook } from './contract/note';
export type { NotesHost } from './contract/host';
export { SOURCE_GROUPS, type NoteSource, type PickFrom, type SourceGroup, type SourceKind } from './contract/sources';
export { createNote, nameNote, addRevision, fitSources, type NewNote } from './core/notes';
export { readSources, addSources, toggleAll, toggleOne, keyOf, kindOf, hasThumbnail } from './core/noteSources';
export { noteLines, plainNote, titleOf, isEmptyNote, refIdsOf, refToken, withoutRef } from './core/noteText';
export { noteInstruction, bulletsPrompt, readBulletAnswer, BULLETS_INSTRUCTION } from './core/notePrompt';
