import { Autocomplete as BaseAutocomplete } from '@base-ui/react/autocomplete';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './combobox.css';

function InputGroup({ className, ...props }: BaseCombobox.InputGroup.Props) {
  return <BaseCombobox.InputGroup className={mergeClassName('dd-combobox-input-group', className)} {...props} />;
}

function Input({ className, ...props }: BaseCombobox.Input.Props) {
  return <BaseCombobox.Input className={mergeClassName('dd-combobox-input', className)} {...props} />;
}

function Trigger({ className, children, ...props }: BaseCombobox.Trigger.Props) {
  return (
    <BaseCombobox.Trigger className={mergeClassName('dd-combobox-trigger', className)} {...props}>
      {children ?? <ChevronDown size={14} />}
    </BaseCombobox.Trigger>
  );
}

function Clear({ className, children, ...props }: BaseCombobox.Clear.Props) {
  return (
    <BaseCombobox.Clear className={mergeClassName('dd-combobox-clear', className)} {...props}>
      {children ?? <X size={13} />}
    </BaseCombobox.Clear>
  );
}

function Chips({ className, ...props }: BaseCombobox.Chips.Props) {
  return <BaseCombobox.Chips className={mergeClassName('dd-combobox-chips', className)} {...props} />;
}

function Chip({ className, ...props }: BaseCombobox.Chip.Props) {
  return <BaseCombobox.Chip className={mergeClassName('dd-combobox-chip', className)} {...props} />;
}

function ChipRemove({ className, children, ...props }: BaseCombobox.ChipRemove.Props) {
  return (
    <BaseCombobox.ChipRemove className={mergeClassName('dd-combobox-chip-remove', className)} {...props}>
      {children ?? <X size={11} />}
    </BaseCombobox.ChipRemove>
  );
}

function Positioner({ sideOffset = 6, className, ...props }: BaseCombobox.Positioner.Props) {
  return (
    <BaseCombobox.Positioner
      sideOffset={sideOffset}
      className={mergeClassName('dd-combobox-positioner', className)}
      {...props}
    />
  );
}

function Popup({ className, ...props }: BaseCombobox.Popup.Props) {
  return <BaseCombobox.Popup className={mergeClassName('dd-combobox-popup', className)} {...props} />;
}

function Item({ className, children, ...props }: BaseCombobox.Item.Props) {
  return (
    <BaseCombobox.Item className={mergeClassName('dd-combobox-item', className)} {...props}>
      <BaseCombobox.ItemIndicator>
        <Check size={13} />
      </BaseCombobox.ItemIndicator>
      {children}
    </BaseCombobox.Item>
  );
}

function Empty({ className, ...props }: BaseCombobox.Empty.Props) {
  return <BaseCombobox.Empty className={mergeClassName('dd-combobox-empty', className)} {...props} />;
}

function GroupLabel({ className, ...props }: BaseCombobox.GroupLabel.Props) {
  return <BaseCombobox.GroupLabel className={mergeClassName('dd-combobox-group-label', className)} {...props} />;
}

export const Combobox = Object.assign(BaseCombobox.Root, {
  Root: BaseCombobox.Root,
  Label: BaseCombobox.Label,
  InputGroup,
  Input,
  Trigger,
  Clear,
  Chips,
  Chip,
  ChipRemove,
  Portal: BaseCombobox.Portal,
  Positioner,
  Popup,
  List: BaseCombobox.List,
  Item,
  ItemIndicator: BaseCombobox.ItemIndicator,
  Group: BaseCombobox.Group,
  GroupLabel,
  Empty,
  Collection: BaseCombobox.Collection,
  Value: BaseCombobox.Value,
  Separator: BaseCombobox.Separator,
  Status: BaseCombobox.Status,
  useFilter: BaseCombobox.useFilter,
  useFilteredItems: BaseCombobox.useFilteredItems,
});

function AutoInput({ className, ...props }: BaseAutocomplete.Input.Props) {
  return <BaseAutocomplete.Input className={mergeClassName('dd-combobox-input', className)} {...props} />;
}

function AutoPositioner({ sideOffset = 6, className, ...props }: BaseAutocomplete.Positioner.Props) {
  return (
    <BaseAutocomplete.Positioner
      sideOffset={sideOffset}
      className={mergeClassName('dd-combobox-positioner', className)}
      {...props}
    />
  );
}

function AutoPopup({ className, ...props }: BaseAutocomplete.Popup.Props) {
  return <BaseAutocomplete.Popup className={mergeClassName('dd-combobox-popup', className)} {...props} />;
}

function AutoItem({ className, ...props }: BaseAutocomplete.Item.Props) {
  return <BaseAutocomplete.Item className={mergeClassName('dd-combobox-item', className)} {...props} />;
}

function AutoEmpty({ className, ...props }: BaseAutocomplete.Empty.Props) {
  return <BaseAutocomplete.Empty className={mergeClassName('dd-combobox-empty', className)} {...props} />;
}

export const Autocomplete = Object.assign(BaseAutocomplete.Root, {
  Root: BaseAutocomplete.Root,
  InputGroup: BaseAutocomplete.InputGroup,
  Input: AutoInput,
  Clear: BaseAutocomplete.Clear,
  Trigger: BaseAutocomplete.Trigger,
  Portal: BaseAutocomplete.Portal,
  Positioner: AutoPositioner,
  Popup: AutoPopup,
  List: BaseAutocomplete.List,
  Item: AutoItem,
  Group: BaseAutocomplete.Group,
  GroupLabel: BaseAutocomplete.GroupLabel,
  Empty: AutoEmpty,
  Collection: BaseAutocomplete.Collection,
  useFilter: BaseAutocomplete.useFilter,
  useFilteredItems: BaseAutocomplete.useFilteredItems,
});
