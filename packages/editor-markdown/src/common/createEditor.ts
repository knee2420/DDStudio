import { Editor, type AnyExtension } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { joinWithoutView, keepUnknownContent, type CollaborationSession } from './collaboration';
import { editorExtensions } from './editorExtensions';

export interface CreateEditorOptions {
  /** 처음 내용 (Markdown) */
  markdown: string;
  /** 바깥에서 꽂는 확장 */
  extensions?: AnyExtension[];
  /** 함께 고치는 문서. 넘기면 에이전트도 사람과 같은 문서를 동시에 고친다 */
  collaboration?: CollaborationSession;
}

/** 화면 없이 편집기를 만든다. 명령 실행, 테스트, 화면 없는 쪽(에이전트 등)에서 쓴다. */
export function createEditor({ markdown, extensions, collaboration }: CreateEditorOptions): Editor {
  const editor = new Editor({
    ...(collaboration && keepUnknownContent),
    element: null,
    extensions: editorExtensions(extensions, collaboration),
    content: markdown,
    contentType: 'markdown',
  });
  startWithoutView(editor);
  if (collaboration) joinWithoutView(editor, collaboration);
  return editor;
}

/** Tiptap은 화면이 붙을 때 플러그인과 변경 가로채기를 켠다. 화면 없이도 되돌리기와 제안 모드가 되게 여기서 켠다 */
function startWithoutView(editor: Editor): void {
  const { extensionManager } = editor;
  editor.view.updateState(editor.state.reconfigure({ plugins: extensionManager.plugins }));
  const target = editor as unknown as { dispatchTransaction: (transaction: Transaction) => void };
  target.dispatchTransaction = extensionManager.dispatchTransaction(target.dispatchTransaction.bind(editor));
}
