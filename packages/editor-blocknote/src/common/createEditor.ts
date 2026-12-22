import type { Transaction } from '@tiptap/pm/state';
import { joinWithoutView } from './collaboration';
import type { DocumentEditor } from './DocumentEditor';
import { openDocumentEditor, type DocumentEditorOptions } from './openDocumentEditor';

export type CreateEditorOptions = Pick<DocumentEditorOptions, 'markdown' | 'extensions' | 'collaboration'>;

/** 화면 없이 편집기를 만든다. 명령 실행, 테스트, 화면 없는 쪽(에이전트 등)에서 쓴다. */
export function createEditor(options: CreateEditorOptions): DocumentEditor {
  const editor = openDocumentEditor(options);
  startWithoutView(editor);
  if (options.collaboration) joinWithoutView(editor);
  return editor;
}

/** 화면이 붙을 때 플러그인과 변경 가로채기가 켜진다. 화면 없이도 되돌리기와 제안 모드가 되게 여기서 켠다 */
function startWithoutView({ _tiptapEditor: editor }: DocumentEditor): void {
  const { extensionManager } = editor;
  editor.view.updateState(editor.state.reconfigure({ plugins: extensionManager.plugins }));
  const target = editor as unknown as { dispatchTransaction: (transaction: Transaction) => void };
  target.dispatchTransaction = extensionManager.dispatchTransaction(target.dispatchTransaction.bind(editor));
}
