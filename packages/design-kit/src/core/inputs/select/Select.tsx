import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './select.css';

const Root = BaseSelect.Root;
const Value = BaseSelect.Value;
const ItemText = BaseSelect.ItemText;
const Portal = BaseSelect.Portal;
const List = BaseSelect.List;
const Group = BaseSelect.Group;
const Label = BaseSelect.Label;
const Clear = BaseSelect.Clear;
const FilterProvider = BaseSelect.FilterProvider;
const useFilter = BaseSelect.useFilter;

export type SelectTriggerProps = BaseSelect.Trigger.Props & { size?: 'sm' | 'md' };

function Trigger({ size = 'md', className, children, ...props }: SelectTriggerProps) {
  return (
    <BaseSelect.Trigger data-size={size} className={mergeClassName('dd-select-trigger', className)} {...props}>
      {children}
      <BaseSelect.Icon className="dd-select-icon">
        <ChevronDown size={14} />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

function Positioner({
  alignItemWithTrigger = false,
  sideOffset = 6,
  className,
  ...props
}: BaseSelect.Positioner.Props) {
  return (
    <BaseSelect.Positioner
      alignItemWithTrigger={alignItemWithTrigger}
      sideOffset={sideOffset}
      className={mergeClassName('dd-select-positioner', className)}
      {...props}
    />
  );
}

function Popup({ className, ...props }: BaseSelect.Popup.Props) {
  return <BaseSelect.Popup className={mergeClassName('dd-select-popup', className)} {...props} />;
}

function Input({ className, ...props }: BaseSelect.Input.Props) {
  return <BaseSelect.Input className={mergeClassName('dd-select-input', className)} {...props} />;
}

function GroupLabel({ className, ...props }: BaseSelect.GroupLabel.Props) {
  return <BaseSelect.GroupLabel className={mergeClassName('dd-select-group-label', className)} {...props} />;
}

function Item({ className, children, ...props }: BaseSelect.Item.Props) {
  return (
    <BaseSelect.Item className={mergeClassName('dd-select-item', className)} {...props}>
      <BaseSelect.ItemIndicator className="dd-select-item-indicator">
        <Check size={13} />
      </BaseSelect.ItemIndicator>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
    </BaseSelect.Item>
  );
}

function Separator({ className, ...props }: BaseSelect.Separator.Props) {
  return <BaseSelect.Separator className={mergeClassName('dd-select-separator', className)} {...props} />;
}

function Empty({ className, ...props }: BaseSelect.Empty.Props) {
  return <BaseSelect.Empty className={mergeClassName('dd-select-empty', className)} {...props} />;
}

export const Select = Object.assign(Root, {
  Root,
  Trigger,
  Value,
  Icon: BaseSelect.Icon,
  Portal,
  Positioner,
  Popup,
  List,
  Input,
  FilterProvider,
  Group,
  GroupLabel,
  Label,
  Clear,
  Item,
  ItemText,
  ItemIndicator: BaseSelect.ItemIndicator,
  Separator,
  Empty,
  useFilter,
});
