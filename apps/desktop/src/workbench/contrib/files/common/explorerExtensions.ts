/** 파일 목록에 다른 기능이 더하는 것. 목록은 누가 더했는지 모른다 */
export interface ExplorerAction {
  /** command의 이름 */
  id: string;
  label: string;
  when?: (items: readonly { id: string; isFolder: boolean }[]) => boolean;
  input: (items: readonly { id: string; isFolder: boolean }[]) => unknown;
}
const actions: ExplorerAction[] = [];
export const registerExplorerAction = (action: ExplorerAction): void => void actions.push(action);
export const getExplorerActions = (): readonly ExplorerAction[] => actions;
