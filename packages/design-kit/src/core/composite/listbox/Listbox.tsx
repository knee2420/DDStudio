import { ListboxPreview as BaseListbox } from '@base-ui/react/listbox';
import { Check } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './listbox.css';

function Label({ className, ...props }: BaseListbox.Label.Props) {
  return <BaseListbox.Label className={mergeClassName('dd-listbox-label', className)} {...props} />;
}

function List({ className, ...props }: BaseListbox.List.Props) {
  return <BaseListbox.List className={mergeClassName('dd-listbox-list', className)} {...props} />;
}

function GroupLabel({ className, ...props }: BaseListbox.GroupLabel.Props) {
  return <BaseListbox.GroupLabel className={mergeClassName('dd-listbox-group-label', className)} {...props} />;
}

function Item({ className, children, ...props }: BaseListbox.Item.Props) {
  return (
    <BaseListbox.Item className={mergeClassName('dd-listbox-item', className)} {...props}>
      <BaseListbox.ItemIndicator className="dd-listbox-indicator">
        <Check size={13} />
      </BaseListbox.ItemIndicator>
      {children}
    </BaseListbox.Item>
  );
}

export const Listbox = Object.assign(BaseListbox.Root, {
  Root: BaseListbox.Root,
  Label,
  List,
  Group: BaseListbox.Group,
  GroupLabel,
  Item,
  ItemIndicator: BaseListbox.ItemIndicator,
});
