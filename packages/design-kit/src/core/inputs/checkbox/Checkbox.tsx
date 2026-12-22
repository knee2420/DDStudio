import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { CheckboxGroup as BaseCheckboxGroup } from '@base-ui/react/checkbox-group';
import { Check, Minus } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './checkbox.css';

export type CheckboxProps = BaseCheckbox.Root.Props;
export type CheckboxGroupProps = BaseCheckboxGroup.Props;

export function Checkbox({ className, ...props }: CheckboxProps) {
  return (
    <BaseCheckbox.Root className={mergeClassName('dd-checkbox', className)} {...props}>
      <BaseCheckbox.Indicator
        className="dd-checkbox-indicator"
        render={(indicatorProps, state) => (
          <span {...indicatorProps}>
            {state.indeterminate ? <Minus size={12} strokeWidth={2.5} /> : state.checked ? <Check size={12} strokeWidth={2.5} /> : null}
          </span>
        )}
      />
    </BaseCheckbox.Root>
  );
}

export function CheckboxGroup({ className, ...props }: CheckboxGroupProps) {
  return <BaseCheckboxGroup className={mergeClassName('dd-checkbox-group', className)} {...props} />;
}
