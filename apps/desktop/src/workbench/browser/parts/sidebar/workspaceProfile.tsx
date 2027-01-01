import { Pressable } from 'design-kit/core/inputs/pressable';
import { Menu } from 'design-kit/core/overlays/menu';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { onUnexpectedError } from '../../../../base/common/event';
import { parentOf } from '../../../../base/common/path';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IDocumentIndex } from '../../../services/files/common/documentIndex';
import { IWorkspaceService, OpenWorkspace } from '../../../services/workspace/common/workspace';
import { Icon } from '../../icons';
import { MenuActionItems } from '../../menuItems';
import { MenuButtons } from '../titlebar/ribbon';
import { AccountButton } from './accountButton';

const SHOWN = 8;

/** 왼쪽 칸 맨 아래. 지금 어느 작업 폴더인지 보이고, 여기서 다른 폴더로 간다 */
export function WorkspaceProfile() {
  const { current, recent } = useObservable(useService(IWorkspaceService).state);
  const index = useService(IDocumentIndex);
  const commands = useService(ICommandService);
  const [size, setSize] = useState('');
  if (!current) return null;
  const count = () => {
    index.all().then((uris) => {
      const folders = new Set<string>();
      for (const uri of uris) for (let folder = parentOf(uri); folder && !folders.has(folder); folder = parentOf(folder)) folders.add(folder);
      setSize(`파일 ${uris.length}개, 폴더 ${folders.size}개`);
    }, onUnexpectedError);
  };
  return (
    <div className="app-profile">
      <Menu.Root onOpenChange={(open) => open && count()}>
        <Menu.Trigger render={<Pressable className="app-profile-name" title={[current.name, size].filter(Boolean).join('\n')} aria-label={`작업 폴더 ${current.name}`} onPointerEnter={count} />}>
          <Icon name="chevrons-up-down" size={14} />
          <span>{current.name}</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="top" align="start">
            <Menu.Popup>
              {recent.slice(0, SHOWN).map(({ id, name }) => (
                <Menu.CheckboxItem key={id} checked={id === current.id} closeOnClick onClick={() => commands.run(OpenWorkspace, { id })}>{name}</Menu.CheckboxItem>
              ))}
              <Menu.Separator />
              <MenuActionItems menu={MenuId.Workspace} />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <AccountButton />
      <MenuButtons menu={MenuId.SidebarFooter} />
    </div>
  );
}
