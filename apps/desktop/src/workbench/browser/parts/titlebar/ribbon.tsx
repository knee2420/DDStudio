import { Button } from 'design-kit/core/inputs/button';
import { keysLabel } from '../../../../platform/keybinding/common/keybinding';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../icons';
import { isMac, PlanLock, useMenuActions } from '../../menuItems';

/** 왼쪽 세로 줄의 아래쪽 단추들 */
export const Ribbon = () => <MenuButtons menu={MenuId.Ribbon} />;

/** 자리에 놓인 것을 아이콘 단추로 */
export function MenuButtons({ menu }: { menu: MenuId }) {
  const commands = useService(ICommandService);
  return useMenuActions(menu)
    .flat()
    .map(({ action, enabled, locked }) => {
      const title = action.keybinding ? `${action.title} (${keysLabel(action.keybinding, isMac)})` : action.title;
      return (
        <Button key={action.id} className="app-menu-button" variant="ghost" size="icon" title={title} aria-label={action.title} disabled={!enabled} onClick={() => commands.runById(action.id)}>
          <Icon name={action.icon} />{locked && <PlanLock />}
        </Button>
      );
    });
}
