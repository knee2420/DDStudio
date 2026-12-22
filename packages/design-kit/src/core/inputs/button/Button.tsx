import type { ButtonHTMLAttributes } from 'react';
import './button.css';

export type ButtonVariant = 'ghost' | 'subtle' | 'primary' | 'danger' | 'icon' | 'swatch';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pressed?: boolean;
}

export function Button({
  variant = 'ghost',
  size = 'md',
  pressed,
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-variant={variant}
      data-size={size}
      aria-pressed={pressed}
      className={className ? `dk-button ${className}` : 'dk-button'}
      {...props}
    />
  );
}
