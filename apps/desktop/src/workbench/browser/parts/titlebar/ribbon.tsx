import { Button } from 'design-kit/core/inputs/button';
import { keysLabel } from '../../../../platform/keybinding/common/keybinding';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../icons';
import { isMac, useMenuActions } from '../../menuItems';

/** 왼쪽 세로 줄의 아래쪽 단추들 */
export function Ribbon() {
  const commands = useService(ICommandService);
  return useMenuActions(MenuId.Ribbon)
    .flat()
    .map(({ action, enabled }) => {
      const title = action.keybinding ? `${action.title} (${keysLabel(action.keybinding, isMac)})` : action.title;
      return (
        <Button key={action.id} variant="ghost" size="icon" title={title} aria-label={action.title} disabled={!enabled} onClick={() => commands.runById(action.id)}>
          <Icon name={action.icon} />
        </Button>
      );
    });
}
