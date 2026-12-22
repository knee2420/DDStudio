import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import { Minus, Plus } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './number-field.css';

function Root({ className, ...props }: BaseNumberField.Root.Props) {
  return <BaseNumberField.Root className={mergeClassName('dd-number-field', className)} {...props} />;
}

function ScrubArea({ className, ...props }: BaseNumberField.ScrubArea.Props) {
  return <BaseNumberField.ScrubArea className={mergeClassName('dd-number-field-scrub', className)} {...props} />;
}

function Group({ className, ...props }: BaseNumberField.Group.Props) {
  return <BaseNumberField.Group className={mergeClassName('dd-number-field-group', className)} {...props} />;
}

function Decrement({ className, children, ...props }: BaseNumberField.Decrement.Props) {
  return (
    <BaseNumberField.Decrement className={mergeClassName('dd-number-field-btn', className)} {...props}>
      {children ?? <Minus size={14} />}
    </BaseNumberField.Decrement>
  );
}

function Increment({ className, children, ...props }: BaseNumberField.Increment.Props) {
  return (
    <BaseNumberField.Increment className={mergeClassName('dd-number-field-btn', className)} {...props}>
      {children ?? <Plus size={14} />}
    </BaseNumberField.Increment>
  );
}

function Input({ className, ...props }: BaseNumberField.Input.Props) {
  return <BaseNumberField.Input className={mergeClassName('dd-number-field-input', className)} {...props} />;
}

export const NumberField = Object.assign(Root, {
  Root,
  ScrubArea,
  ScrubAreaCursor: BaseNumberField.ScrubAreaCursor,
  Group,
  Decrement,
  Input,
  Increment,
});
