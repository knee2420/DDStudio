import type { AnyExtension } from '@tiptap/core';
import { collaborationExtensions, type CollaborationSession } from './collaboration';
import { documentExtensions } from './markdown/documentExtensions';
import { DocumentMarkdown } from './markdown/DocumentMarkdown';
import { MarkdownEditing } from './markdownEditing';

/**
 * 편집기 확장 조립. 바탕 뒤에 바깥에서 받은 확장을 붙인다.
 * 바깥 확장 = contrib(editor.all.ts), 또는 앱이 꽂아 주는 다른 패키지의 확장.
 * collaboration을 넘기면 함께 고치는 문서에 들어간다.
 */
export function editorExtensions(extra: AnyExtension[] = [], collaboration?: CollaborationSession): AnyExtension[] {
  return [
    // 함께 고칠 때는 공동 편집의 되돌리기를 쓴다
    ...documentExtensions(extra, collaboration && { undoRedo: false }),
    DocumentMarkdown,
    MarkdownEditing,
    ...(collaboration ? collaborationExtensions(collaboration) : []),
    ...extra,
  ];
}
