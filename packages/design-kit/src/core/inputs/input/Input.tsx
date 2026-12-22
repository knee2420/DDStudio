import type { InputHTMLAttributes, Ref } from 'react';
import './input.css';

export type InputVariant = 'default' | 'inline';
export type InputSize = 'sm' | 'md';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  ref?: Ref<HTMLInputElement>;
  variant?: InputVariant;
  size?: InputSize;
  invalid?: boolean;
}

export function Input({
  variant = 'default',
  size = 'md',
  invalid,
  className,
  ...props
}: InputProps) {
  return (
    <input
      data-variant={variant}
      data-size={size}
      data-invalid={invalid || undefined}
      aria-invalid={invalid || undefined}
      className={className ? `dk-input ${className}` : 'dk-input'}
      {...props}
    />
  );
}
