import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Check, ChevronRight, Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { mergeClassName } from '../../../shared/cn';
import './menu.css';

function Positioner({ sideOffset = 6, className, ...props }: BaseMenu.Positioner.Props) {
  return <BaseMenu.Positioner sideOffset={sideOffset} className={mergeClassName('dd-menu-positioner', className)} {...props} />;
}

function Popup({ className, ...props }: BaseMenu.Popup.Props) {
  return <BaseMenu.Popup className={mergeClassName('dd-menu-popup', className)} {...props} />;
}

function GroupLabel({ className, ...props }: BaseMenu.GroupLabel.Props) {
  return <BaseMenu.GroupLabel className={mergeClassName('dd-menu-group-label', className)} {...props} />;
}

export type MenuItemProps = BaseMenu.Item.Props & {
  variant?: 'default' | 'danger';
};

function Item({ variant = 'default', className, ...props }: MenuItemProps) {
  return <BaseMenu.Item data-variant={variant} className={mergeClassName('dd-menu-item', className)} {...props} />;
}

function LinkItem({ className, ...props }: BaseMenu.LinkItem.Props) {
  return <BaseMenu.LinkItem className={mergeClassName('dd-menu-item', className)} {...props} />;
}

function CheckboxItem({ className, children, ...props }: BaseMenu.CheckboxItem.Props) {
  return (
    <BaseMenu.CheckboxItem className={mergeClassName('dd-menu-checkbox-item', className)} {...props}>
      <BaseMenu.CheckboxItemIndicator className="dd-menu-indicator">
        <Check size={13} />
      </BaseMenu.CheckboxItemIndicator>
      {children}
    </BaseMenu.CheckboxItem>
  );
}

function RadioItem({ className, children, ...props }: BaseMenu.RadioItem.Props) {
  return (
    <BaseMenu.RadioItem className={mergeClassName('dd-menu-radio-item', className)} {...props}>
      <BaseMenu.RadioItemIndicator className="dd-menu-indicator">
        <Circle size={7} fill="currentColor" />
      </BaseMenu.RadioItemIndicator>
      {children}
    </BaseMenu.RadioItem>
  );
}

function SubmenuTrigger({ className, children, ...props }: BaseMenu.SubmenuTrigger.Props) {
  return (
    <BaseMenu.SubmenuTrigger className={mergeClassName('dd-menu-submenu-trigger', className)} {...props}>
      {children}
      <ChevronRight size={14} className="dd-menu-shortcut" />
    </BaseMenu.SubmenuTrigger>
  );
}

function Separator({ className, ...props }: BaseMenu.Separator.Props) {
  return <BaseMenu.Separator className={mergeClassName('dd-menu-separator', className)} {...props} />;
}

function Input({ className, ...props }: BaseMenu.Input.Props) {
  return <BaseMenu.Input className={mergeClassName('dd-menu-input', className)} {...props} />;
}

function Shortcut({ children }: { children: ReactNode }) {
  return <span className="dd-menu-shortcut">{children}</span>;
}

export const Menu = Object.assign(BaseMenu.Root, {
  Root: BaseMenu.Root,
  Trigger: BaseMenu.Trigger,
  Portal: BaseMenu.Portal,
  Positioner,
  Popup,
  Viewport: BaseMenu.Viewport,
  Backdrop: BaseMenu.Backdrop,
  Arrow: BaseMenu.Arrow,
  Group: BaseMenu.Group,
  GroupLabel,
  Item,
  LinkItem,
  CheckboxItem,
  CheckboxItemIndicator: BaseMenu.CheckboxItemIndicator,
  RadioGroup: BaseMenu.RadioGroup,
  RadioItem,
  RadioItemIndicator: BaseMenu.RadioItemIndicator,
  SubmenuRoot: BaseMenu.SubmenuRoot,
  SubmenuTrigger,
  Separator,
  Input,
  List: BaseMenu.List,
  Empty: BaseMenu.Empty,
  FilterProvider: BaseMenu.FilterProvider,
  Shortcut,
  Handle: BaseMenu.Handle,
  createHandle: BaseMenu.createHandle,
  useFilter: BaseMenu.useFilter,
});
