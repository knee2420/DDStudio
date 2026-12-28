import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useObservable } from '../../../../base/browser/useObservable';
import { MenuId } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { product } from '../../../../platform/product/common/product';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { IWorkspaceService, OpenWorkspace } from '../../../services/workspace/common/workspace';
import { Icon } from '../../icons';
import { MenuActionItems } from '../../menuItems';

const MENUS = [
  { id: MenuId.AppFile, title: '파일' },
  { id: MenuId.AppEdit, title: '편집' },
  { id: MenuId.AppView, title: '보기' },
  { id: MenuId.AppVersion, title: '버전' },
] as const;

/** 맨 위 메뉴. 평소에는 아이콘 하나로 숨어 있다 */
export function TopMenuBar() {
  const commands = useService(ICommandService);
  const editors = useService(IEditorService);
  const { current, recent } = useObservable(useService(IWorkspaceService).state);
  const documents = useObservable(editors.recent);
  const others = recent.filter((workspace) => workspace.id !== current?.id);
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="ghost" size="icon" aria-label={`${product.nameShort} 메뉴`} title="메뉴" />}>
        <Icon name="menu" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="right" align="start">
          <Menu.Popup>
            {MENUS.map(({ id, title }) => (
              <Menu.SubmenuRoot key={id}>
                <Menu.SubmenuTrigger>{title}</Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner side="right" align="start">
                    <Menu.Popup>
                      <MenuActionItems menu={id} />
                      {id === MenuId.AppFile && others.length > 0 && (
                        <>
                          <Menu.Separator />
                          <Menu.Group>
                            <Menu.GroupLabel>최근 폴더</Menu.GroupLabel>
                            {others.slice(0, 6).map((workspace) => (
                              <Menu.Item key={workspace.id} onClick={() => commands.run(OpenWorkspace, { id: workspace.id })}>{workspace.name}</Menu.Item>
                            ))}
                          </Menu.Group>
                        </>
                      )}
                      {id === MenuId.AppFile && documents.length > 0 && (
                        <>
                          <Menu.Separator />
                          <Menu.Group>
                            <Menu.GroupLabel>최근 문서</Menu.GroupLabel>
                            {documents.slice(0, 8).map((uri) => (
                              <Menu.Item key={uri} onClick={() => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null } })}>{uri}</Menu.Item>
                            ))}
                          </Menu.Group>
                        </>
                      )}
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
