import { lazy, type ComponentType } from 'react';
import type { EditorPaneProps } from './editorPane';

type Pane = ComponentType<EditorPaneProps>;
type PaneModule = { default: Pane };
/** 불러오는 일을 감싸 재는 방법 */
export type MeasureLoad = (load: () => Promise<PaneModule>) => Promise<PaneModule>;

/** 처음 열 때 한 번만 불러온다. 그때 연 쪽이 재는 방법을 준다 */
function loadOnce(load: () => Promise<PaneModule>): { pane: Pane; start: (measure: MeasureLoad) => void } {
  let loading: Promise<PaneModule> | undefined;
  const start = (measure: MeasureLoad) => (loading ??= measure(load));
  return { pane: lazy(() => start((work) => work())), start: (measure) => void start(measure) };
}

/** 편집기의 번호 → 그리는 것 */
const panes: Record<string, { pane: Pane; start?: (measure: MeasureLoad) => void }> = {
  document: loadOnce(() => import('./editors/blockEditor')),
  outline: loadOnce(() => import('./editors/outlineEditor')),
  text: loadOnce(() => import('./editors/textEditor')),
};
/** 아직 불러오지 않았으면 불러오기 시작한다 */
export function getEditorPane(id: string, measure: MeasureLoad): Pane | undefined {
  panes[id]?.start?.(measure);
  return panes[id]?.pane;
}
/** editorRegistry에 더한 편집기의 화면 */
export const registerEditorPane = (id: string, pane: Pane): void => void (panes[id] = { pane });
