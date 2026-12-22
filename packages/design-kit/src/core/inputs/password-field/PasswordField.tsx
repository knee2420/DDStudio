import { PasswordFieldPreview as BasePasswordField } from '@base-ui/react/password-field';
import { Eye, EyeOff } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './password-field.css';

function Group({ className, ...props }: BasePasswordField.Group.Props) {
  return <BasePasswordField.Group className={mergeClassName('dd-password-group', className)} {...props} />;
}

function Input({ className, ...props }: BasePasswordField.Input.Props) {
  return <BasePasswordField.Input className={mergeClassName('dd-password-input', className)} {...props} />;
}

function Toggle({ className, children, ...props }: BasePasswordField.Toggle.Props) {
  return (
    <BasePasswordField.Toggle className={mergeClassName('dd-password-toggle', className)} {...props}>
      {children ?? (
        <BasePasswordField.ToggleIndicator
          render={(indProps, state) => <span {...indProps}>{state.revealed ? <EyeOff size={14} /> : <Eye size={14} />}</span>}
        />
      )}
    </BasePasswordField.Toggle>
  );
}

export const PasswordField = Object.assign(BasePasswordField.Root, {
  Root: BasePasswordField.Root,
  Group,
  Input,
  Toggle,
  ToggleIndicator: BasePasswordField.ToggleIndicator,
});
