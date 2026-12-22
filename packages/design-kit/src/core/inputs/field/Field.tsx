import { Field as BaseField } from '@base-ui/react/field';
import { Fieldset as BaseFieldset } from '@base-ui/react/fieldset';
import { Form as BaseForm } from '@base-ui/react/form';
import { mergeClassName } from '../../../shared/cn';
import './field.css';

function FieldRoot({ className, ...props }: BaseField.Root.Props) {
  return <BaseField.Root className={mergeClassName('dd-field', className)} {...props} />;
}

function Label({ className, ...props }: BaseField.Label.Props) {
  return <BaseField.Label className={mergeClassName('dd-field-label', className)} {...props} />;
}

function Description({ className, ...props }: BaseField.Description.Props) {
  return <BaseField.Description className={mergeClassName('dd-field-description', className)} {...props} />;
}

function ErrorText({ className, ...props }: BaseField.Error.Props) {
  return <BaseField.Error className={mergeClassName('dd-field-error', className)} {...props} />;
}

export const Field = Object.assign(FieldRoot, {
  Root: FieldRoot,
  Label,
  Control: BaseField.Control,
  Description,
  Error: ErrorText,
  Validity: BaseField.Validity,
  Item: BaseField.Item,
});

function FieldsetRoot({ className, ...props }: BaseFieldset.Root.Props) {
  return <BaseFieldset.Root className={mergeClassName('dd-fieldset', className)} {...props} />;
}

function Legend({ className, ...props }: BaseFieldset.Legend.Props) {
  return <BaseFieldset.Legend className={mergeClassName('dd-fieldset-legend', className)} {...props} />;
}

export const Fieldset = Object.assign(FieldsetRoot, {
  Root: FieldsetRoot,
  Legend,
});

export type FormProps = BaseForm.Props;

export function Form({ className, ...props }: FormProps) {
  return <BaseForm className={mergeClassName('dd-form', className)} {...props} />;
}
