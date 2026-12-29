import './documentTab.css';
import type { Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useMemo } from 'react';
import { parentOf } from '../../../../base/common/path';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../icons';
import { MenuActionItems, PlanLock, useMenuActions } from '../../menuItems';

/** 문서 머리. 어디에 있는 문서인지, 저장됐는지, 할 수 있는 일 */
export function TabHeader({ uri, title, status, children }: { uri: Uri | null; title?: string; status?: React.ReactNode; children?: React.ReactNode }) {
  const commands = useService(ICommandService);
  const actions = useMenuActions(MenuId.DocumentTitle).flat();
  const moves = useMenuActions(MenuId.DocumentNavigation).flat();
  const folders = useMemo(() => (uri ? parentOf(uri).split('/').filter(Boolean) : []), [uri]);
  return (
    <header className="app-tab-header">
      {moves.map(({ action, enabled }) => <Button key={action.id} variant="ghost" size="icon" disabled={!enabled} aria-label={action.title} title={action.title} onClick={() => commands.runById(action.id)}><Icon name={action.icon} size={14} /></Button>)}
      <nav aria-label="문서의 자리">
        {folders.map((folder, index) => <span key={index}>{folder} /</span>)}
        <strong>{title ?? uri?.split('/').at(-1)}</strong>
      </nav>
      {status}
      <div className="app-tab-actions">
        {children}
        {actions.map(({ action, enabled, locked }) => (
          <Button key={action.id} variant="ghost" size="sm" disabled={!enabled} title={action.title} onClick={() => commands.runById(action.id)}>
            <Icon name={action.icon} />
            {action.title}
            {locked && <PlanLock />}
          </Button>
        ))}
        <Menu.Root>
          <Menu.Trigger render={<Button variant="ghost" size="icon" aria-label="더 보기" title="더 보기" />}><Icon name="more" /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end">
              <Menu.Popup><MenuActionItems menu={MenuId.DocumentMore} /></Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </header>
  );
}
