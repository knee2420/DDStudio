import { DisposableStore, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { commandRegistry, type CommandHandler, type CommandRef } from '../../commands/common/commands';
import type { Feature } from '../../entitlement/common/features';
import { keybindingRegistry } from '../../keybinding/common/keybinding';

/** 메뉴가 놓이는 자리. 기능은 자리만 고르고, 그 자리를 그리는 쪽을 모른다 */
export const MenuId = {
  /** 맨 위 메뉴 (아이콘 뒤) */
  AppFile: 'app.file',
  AppEdit: 'app.edit',
  AppView: 'app.view',
  AppVersion: 'app.version',
  /** 왼쪽 세로 줄 */
  Ribbon: 'ribbon',
  /** 왼쪽 칸 맨 아래, 작업 폴더 이름 옆의 단추 */
  SidebarFooter: 'sidebar.footer',
  /** 작업 폴더 이름을 누르면 최근 폴더 아래에 나오는 것 */
  Workspace: 'workspace',
  /** 문서 머리의 단추와 더 보기 */
  DocumentTitle: 'document.title',
  /** 문서 머리의 맨 앞. 그림만 보인다 */
  DocumentNavigation: 'document.navigation',
  DocumentMore: 'document.more',
  /** 고른 글 아래에 뜨는 막대 */
  DocumentSelection: 'document.selection',
  /** 여러 블록이나 틀을 골라 두고 연 블록 메뉴 */
  DocumentBlocks: 'document.blocks',
  /** 파일 목록의 오른쪽 메뉴 */
  Explorer: 'explorer',
} as const;
export type MenuId = (typeof MenuId)[keyof typeof MenuId];

export interface MenuPlacement {
  id: MenuId;
  /** 묶음 사이에는 줄이 그어진다. 이름 순서대로 놓인다 */
  group?: string;
  order?: number;
  /** 맞지 않으면 흐리게 보인다 */
  when?: string;
  /** 맞지 않으면 아예 보이지 않는다 */
  showWhen?: string;
}

export interface ActionOptions {
  title: string;
  /** lucide 아이콘의 이름. 그리는 쪽이 그림으로 바꾼다 */
  icon?: string;
  when?: string;
  /** `Ctrl+Shift+S`. 맥에서는 Ctrl이 ⌘가 된다 */
  keybinding?: string;
  menus?: readonly MenuPlacement[];
  /** 명령 팔레트에 보일지. 받는 값이 꼭 있어야 하는 command는 끈다. 기본은 보임 */
  palette?: boolean;
  /** 요금제로 가르는 기능의 이름표. 막혀도 숨기지 않고, 누르면 어느 요금제부터 되는지 알린다 */
  feature?: Feature;
}
export interface ActionInfo extends ActionOptions {
  id: string;
}

const actions = new Map<string, ActionInfo>();

/** command를 등록하고, 메뉴·단축키·팔레트에도 함께 놓는다 */
export function registerAction<Input, Output>(command: CommandRef<Input, Output>, options: ActionOptions, handler: CommandHandler<Input, Output>): IDisposable {
  const store = new DisposableStore();
  store.add(commandRegistry.register(command, handler, options.feature));
  actions.set(command.id, { id: command.id, ...options });
  store.add(toDisposable(() => actions.delete(command.id)));
  if (options.keybinding) store.add(keybindingRegistry.register({ command: command.id, keys: options.keybinding, when: options.when }));
  return store;
}

export const getAction = (id: string): ActionInfo | undefined => actions.get(id);
export const getPaletteActions = (): readonly ActionInfo[] => [...actions.values()].filter((action) => action.palette !== false);

/** 자리에 놓인 것들. 묶음마다 배열 하나 */
export function getMenuActions(menu: MenuId): readonly { action: ActionInfo; when: string | undefined; showWhen: string | undefined }[][] {
  const groups = new Map<string, { action: ActionInfo; when: string | undefined; showWhen: string | undefined; order: number }[]>();
  for (const action of actions.values()) {
    for (const { id, group = '', order = 0, when, showWhen } of action.menus ?? []) {
      if (id !== menu) continue;
      groups.set(group, [...(groups.get(group) ?? []), { action, order, showWhen, when: [action.when, when].filter(Boolean).join(' && ') || undefined }]);
    }
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, items]) => items.sort((a, b) => a.order - b.order));
}
