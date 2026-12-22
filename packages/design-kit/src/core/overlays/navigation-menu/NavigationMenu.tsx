import { NavigationMenu as BaseNavigationMenu } from '@base-ui/react/navigation-menu';
import { ChevronDown } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './navigation-menu.css';

function List({ className, ...props }: BaseNavigationMenu.List.Props) {
  return <BaseNavigationMenu.List className={mergeClassName('dd-nav-menu-list', className)} {...props} />;
}

function Trigger({ className, children, ...props }: BaseNavigationMenu.Trigger.Props) {
  return (
    <BaseNavigationMenu.Trigger className={mergeClassName('dd-nav-menu-trigger', className)} {...props}>
      {children}
      <BaseNavigationMenu.Icon>
        <ChevronDown size={13} />
      </BaseNavigationMenu.Icon>
    </BaseNavigationMenu.Trigger>
  );
}

function Link({ className, ...props }: BaseNavigationMenu.Link.Props) {
  return <BaseNavigationMenu.Link className={mergeClassName('dd-nav-menu-link', className)} {...props} />;
}

function Positioner({ sideOffset = 8, className, ...props }: BaseNavigationMenu.Positioner.Props) {
  return (
    <BaseNavigationMenu.Positioner
      sideOffset={sideOffset}
      className={mergeClassName('dd-nav-menu-positioner', className)}
      {...props}
    />
  );
}

function Popup({ className, ...props }: BaseNavigationMenu.Popup.Props) {
  return <BaseNavigationMenu.Popup className={mergeClassName('dd-nav-menu-popup', className)} {...props} />;
}

export const NavigationMenu = Object.assign(BaseNavigationMenu.Root, {
  Root: BaseNavigationMenu.Root,
  List,
  Item: BaseNavigationMenu.Item,
  Trigger,
  Icon: BaseNavigationMenu.Icon,
  Link,
  Portal: BaseNavigationMenu.Portal,
  Positioner,
  Popup,
  Viewport: BaseNavigationMenu.Viewport,
  Content: BaseNavigationMenu.Content,
  Backdrop: BaseNavigationMenu.Backdrop,
  Arrow: BaseNavigationMenu.Arrow,
});
