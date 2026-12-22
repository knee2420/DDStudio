import { createExtension } from '@blocknote/core';
import type { AnyExtension, Editor } from '@tiptap/core';
import type { DocumentEditor } from './DocumentEditor';

/** Tiptap 확장을 BlockNote에 넣는다. 우리 명령은 모두 Tiptap 확장으로 만든다 */
export const tiptapExtension = (...tiptapExtensions: AnyExtension[]) => createExtension({ key: `${tiptapExtensions[0].name}Extension`, tiptapExtensions });

/** Tiptap 확장의 안에서 우리 편집기를 꺼낸다 */
export const documentEditorOf = (editor: Editor): DocumentEditor => editor.schema.cached.blockNoteEditor as DocumentEditor;
