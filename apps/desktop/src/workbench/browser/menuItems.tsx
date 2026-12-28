import { Menu } from 'design-kit/core/overlays/menu';
import { Fragment, useEffect, useState } from 'react';
import { getMenuActions, type MenuId } from '../../platform/actions/common/actions';
import { ICommandService } from '../../platform/commands/common/commands';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { keysLabel } from '../../platform/keybinding/common/keybinding';

export const isMac = navigator.platform.startsWith('Mac');

/** 자리에 놓인 command들. 「쓸 수 있는 때」가 바뀌면 다시 센다 */
export function useMenuActions(menu: MenuId) {
  const contextKeys = useService(IContextKeyService);
  const [, refresh] = useState(0);
  useEffect(() => {
    const subscription = contextKeys.onDidChange(() => refresh((count) => count + 1));
    return () => subscription.dispose();
  }, [contextKeys]);
  return getMenuActions(menu).map((group) => group.filter(({ showWhen }) => contextKeys.matches(showWhen)).map(({ action, when }) => ({ action, enabled: contextKeys.matches(when) }))).filter((group) => group.length > 0);
}

export function MenuActionItems({ menu, input }: { menu: MenuId; input?: unknown }) {
  const commands = useService(ICommandService);
  const groups = useMenuActions(menu);
  return groups.map((group, index) => (
    <Fragment key={group[0]!.action.id}>
      {index > 0 && <Menu.Separator />}
      {group.map(({ action, enabled }) => (
        <Menu.Item key={action.id} disabled={!enabled} onClick={() => commands.runById(action.id, input)}>
          {action.title}
          {action.keybinding && <Menu.Shortcut>{keysLabel(action.keybinding, isMac)}</Menu.Shortcut>}
        </Menu.Item>
      ))}
    </Fragment>
  ));
}
