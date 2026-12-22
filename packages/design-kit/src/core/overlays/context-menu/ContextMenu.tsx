import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
import { Check, ChevronRight, Circle } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './context-menu.css';

function Positioner({ className, ...props }: BaseContextMenu.Positioner.Props) {
  return <BaseContextMenu.Positioner className={mergeClassName('dd-context-menu-positioner', className)} {...props} />;
}

function Popup({ className, ...props }: BaseContextMenu.Popup.Props) {
  return <BaseContextMenu.Popup className={mergeClassName('dd-context-menu-popup', className)} {...props} />;
}

function GroupLabel({ className, ...props }: BaseContextMenu.GroupLabel.Props) {
  return <BaseContextMenu.GroupLabel className={mergeClassName('dd-context-menu-group-label', className)} {...props} />;
}

export type ContextMenuItemProps = BaseContextMenu.Item.Props & {
  variant?: 'default' | 'danger';
};

function Item({ variant = 'default', className, ...props }: ContextMenuItemProps) {
  return <BaseContextMenu.Item data-variant={variant} className={mergeClassName('dd-context-menu-item', className)} {...props} />;
}

function CheckboxItem({ className, children, ...props }: BaseContextMenu.CheckboxItem.Props) {
  return (
    <BaseContextMenu.CheckboxItem className={mergeClassName('dd-context-menu-item', className)} {...props}>
      <BaseContextMenu.CheckboxItemIndicator className="dd-context-menu-indicator">
        <Check size={13} />
      </BaseContextMenu.CheckboxItemIndicator>
      {children}
    </BaseContextMenu.CheckboxItem>
  );
}

function RadioItem({ className, children, ...props }: BaseContextMenu.RadioItem.Props) {
  return (
    <BaseContextMenu.RadioItem className={mergeClassName('dd-context-menu-item', className)} {...props}>
      <BaseContextMenu.RadioItemIndicator className="dd-context-menu-indicator">
        <Circle size={7} fill="currentColor" />
      </BaseContextMenu.RadioItemIndicator>
      {children}
    </BaseContextMenu.RadioItem>
  );
}

function SubmenuTrigger({ className, children, ...props }: BaseContextMenu.SubmenuTrigger.Props) {
  return (
    <BaseContextMenu.SubmenuTrigger className={mergeClassName('dd-context-menu-submenu-trigger', className)} {...props}>
      {children}
      <ChevronRight size={14} className="dd-context-menu-shortcut" />
    </BaseContextMenu.SubmenuTrigger>
  );
}

function Separator({ className, ...props }: BaseContextMenu.Separator.Props) {
  return <BaseContextMenu.Separator className={mergeClassName('dd-context-menu-separator', className)} {...props} />;
}

export const ContextMenu = Object.assign(BaseContextMenu.Root, {
  Root: BaseContextMenu.Root,
  Trigger: BaseContextMenu.Trigger,
  Portal: BaseContextMenu.Portal,
  Positioner,
  Popup,
  Backdrop: BaseContextMenu.Backdrop,
  Arrow: BaseContextMenu.Arrow,
  Group: BaseContextMenu.Group,
  GroupLabel,
  Item,
  LinkItem: BaseContextMenu.LinkItem,
  CheckboxItem,
  RadioGroup: BaseContextMenu.RadioGroup,
  RadioItem,
  SubmenuRoot: BaseContextMenu.SubmenuRoot,
  SubmenuTrigger,
  Separator,
});
