import { ContextKey } from '../../platform/contextkey/common/contextkey';

export const WorkspaceOpenKey = new ContextKey('workspaceOpen', false);
/** 보는 탭이 작업 폴더의 문서인지 */
export const DocumentOpenKey = new ContextKey('documentOpen', false);
/** 고칠 수 있는 문서인지. 원문이면 아니다 */
export const DocumentEditableKey = new ContextKey('documentEditable', false);
/** 편집기에서 글을 쓰는 중인지. 굵게(Ctrl+B) 같은 편집기의 단축키와 겹치지 않게 한다 */
export const EditorFocusKey = new ContextKey('editorFocus', false);
export const TabOpenKey = new ContextKey('tabOpen', false);
