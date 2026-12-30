export type { NoteEdit, NoteMaterial, NoteRevision, NotesLook, SectionNote } from './contract/note';
export type { NotesHost } from './contract/host';
export type { NoteSource, SourceKind, SourcePick, SourcePlace } from './contract/sources';
export { createNote, nameNote, addRevision, fitSources, type NewNote } from './core/notes';
export { readSources, addSources, toggleAll, toggleOne, keyOf, kindOf, hasThumbnail } from './core/noteSources';
export { noteLines, plainNote, titleOf, isEmptyNote, refIdsOf, refToken, withoutRef } from './core/noteText';
