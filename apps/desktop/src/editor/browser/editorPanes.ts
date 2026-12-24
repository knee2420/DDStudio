import { lazy, type ComponentType } from 'react';
import type { EditorPaneProps } from './editorPane';

/** 편집기의 번호 → 그리는 것. 처음 열 때 불러온다 */
const panes: Record<string, ComponentType<EditorPaneProps>> = {
  document: lazy(() => import('./editors/blockEditor')),
  outline: lazy(() => import('./editors/outlineEditor')),
  text: lazy(() => import('./editors/textEditor')),
};
export const getEditorPane = (id: string): ComponentType<EditorPaneProps> | undefined => panes[id];
/** editorRegistry에 더한 편집기의 화면 */
export const registerEditorPane = (id: string, pane: ComponentType<EditorPaneProps>): void => void (panes[id] = pane);
