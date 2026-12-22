import { OTPField as BaseOTPField } from '@base-ui/react/otp-field';
import { mergeClassName } from '../../../shared/cn';
import './otp-field.css';

function Root({ className, ...props }: BaseOTPField.Root.Props) {
  return <BaseOTPField.Root className={mergeClassName('dd-otp', className)} {...props} />;
}

function Input({ className, ...props }: BaseOTPField.Input.Props) {
  return <BaseOTPField.Input className={mergeClassName('dd-otp-input', className)} {...props} />;
}

function Separator({ className, ...props }: BaseOTPField.Separator.Props) {
  return <BaseOTPField.Separator className={mergeClassName('dd-otp-separator', className)} {...props} />;
}

export const OtpField = Object.assign(Root, {
  Root,
  Input,
  Separator,
});
